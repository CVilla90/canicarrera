/** Scenery every world builds with: a far horizon, and places beside the course where something fits. */
import { BufferAttribute, BufferGeometry, Color, Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import type { Rng } from '@shared/rng.ts';
import type { Room, Site } from './LifeKit.ts';

export interface Extent { x: number; z: number; low: number; reach: number }
export function extentOf(site: Site): Extent {
  let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity, low = Infinity;
  for (let i = 0; i <= 120; i++) { const p = site.course.table.frameAt(site.course.total * i / 120).p; a = Math.min(a, p.x); b = Math.max(b, p.x); c = Math.min(c, p.z); d = Math.max(d, p.z); low = Math.min(low, p.y); }
  return { x: (a + b) / 2, z: (c + d) / 2, low: Math.min(low, site.groundAt((a + b) / 2, (c + d) / 2)), reach: Math.hypot(b - a, d - c) / 2 };
}

export interface Peak { angle: number; far: number; wide: number; tall: number; /** Height (0 to 1) of a point: `u` around, `r` out from the middle, 0 to 1. */ shape: (u: number, r: number) => number; /** Pushes the outline in and out: 1 is a circle. */ outline?: (u: number, r: number) => number; paint: (u: number, r: number, h: number, c: Color, slope: number) => void }
/**
 * Mountains behind the fog, where the terrain ends. Real shapes, lit once here from the
 * world's sun and faded towards the sky by hand, all in one draw.
 */
export function horizon(site: Site, at: Extent, peaks: readonly Peak[], sun: Vector3, air: Color, haze: number, name: string): Mesh {
  const position: number[] = [], color: number[] = [], index: number[] = [], sides = [28, 48, 72][site.detail], rows = [7, 12, 18][site.detail], c = new Color(), light = sun.clone().normalize();
  for (const peak of peaks) {
    const x0 = at.x + Math.cos(peak.angle) * peak.far, z0 = at.z + Math.sin(peak.angle) * peak.far, first = position.length / 3, y0 = at.low - 26, grid: Vector3[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= sides; i++) { const u = i / sides, r = j / rows, w = r * peak.wide * (peak.outline?.(u % 1, r) ?? 1); grid.push(new Vector3(x0 + Math.cos(u * 6.28318) * w, y0 + peak.tall * peak.shape(u % 1, r), z0 + Math.sin(u * 6.28318) * w)); }
    const e1 = new Vector3(), e2 = new Vector3(), n = new Vector3(), w = sides + 1;
    grid.forEach((p, k) => {
      const i = k % w, j = Math.floor(k / w), right = grid[j * w + (i + 1) % sides], left = grid[j * w + (i + sides - 1) % sides], out = grid[Math.min(rows, j + 1) * w + i], inn = grid[Math.max(0, j - 1) * w + i]; e1.copy(right).sub(left); e2.copy(out).sub(inn); n.crossVectors(e1, e2).normalize(); if (n.y < 0) n.negate(); if (!j) n.set(0, 1, 0);
      const h = (p.y - y0) / peak.tall; peak.paint(i / sides, j / rows, h, c, 1 - n.y); const glow = c.r > 1; if (!glow) c.multiplyScalar(.28 + .95 * Math.max(0, n.dot(light))); c.lerp(air, haze * (glow ? .35 : 1) * (1.12 - .35 * h)); position.push(p.x, p.y, p.z); color.push(c.r, c.g, c.b);
    });
    for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) { const k = first + j * w + i; index.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index);
  const veil = { value: air.clone() }, haze2 = { value: 0 }, mesh = new Mesh(g, new ShaderMaterial({ side: 2, fog: false, uniforms: { uAir: veil, uHaze: haze2, uLow: { value: at.low } }, vertexShader: 'attribute vec3 color; varying vec3 vTone; varying float vHigh; void main() { vTone = color; vHigh = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    // The foot of a far mountain is always lost in the air.
    fragmentShader: 'varying vec3 vTone; varying float vHigh; uniform vec3 uAir; uniform float uHaze, uLow; void main() { gl_FragColor = vec4(mix(uAir, vTone, smoothstep(uLow - 14., uLow + 34., vHigh) * (1. - uHaze)), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  mesh.name = `life-horizon-${name}`; mesh.frustumCulled = false; mesh.renderOrder = -.5; mesh.raycast = () => {}; /** The weather's air: its colour, and how much of it stands before the mountains. */
  mesh.userData.weather = (tone: Color, amount: number): void => { veil.value.copy(tone); haze2.value = amount; }; return mesh;
}
/** Bumps around a mountain: the same everywhere for the same numbers. */
export const ridges = (u: number, seed: number, count = 7): number => .5 + .5 * Math.sin(u * 6.28318 * count + seed) * (.6 + .4 * Math.sin(u * 6.28318 * (count * 2 + 1) + seed * 2.3)) ;

export interface Place { x: number; y: number; z: number; s: number; turn: number; scale: number }
/** `count` places along the whole course, `near` to `far` metres beside it, each kept free for the rest. */
export function line(room: Room, rng: Rng, count: number, near: number, far: number, radius: number, scale: readonly [number, number] = [1, 1], keep = false): Place[] {
  const { site } = room, out: Place[] = [];
  for (let i = 0; i < count; i++) {
    const size = rng.range(...scale), p = room.spot(rng, (i + rng.next()) / count * site.course.finishS, near, far, radius * size, 8); if (!p) continue;
    out.push({ ...p, scale: size }); if (keep) site.reserved.push({ points: [{ x: p.x, z: p.z }], radius: radius * size });
  }
  return out;
}
/** Free arcs of `length` metres, those nearest the ground first. */
export function lowArcs(room: Room, length: number, most: number, from = 30): { s: number; height: number }[] {
  const { course, groundAt, covered } = room.site, out: { s: number; height: number }[] = [];
  for (let s = from; s < course.finishS - length - 14; s += 5) {
    if (covered.some((c) => s + length + 6 > c.startS && s - 6 < c.endS)) continue; let height = 0, bend = 0; const a = course.table.frameAt(s), b = course.table.frameAt(s + length);
    for (let k = 0; k <= length; k += 4) { const f = course.table.frameAt(s + k); height = Math.max(height, f.p.y - groundAt(f.p.x, f.p.z)); } bend = Math.acos(Math.max(-1, Math.min(1, a.t.x * b.t.x + a.t.y * b.t.y + a.t.z * b.t.z)));
    // Nothing else of the course may pass through the same place.
    let crossed = false; for (let k = 0; k <= length && !crossed; k += 4) { const f = course.table.frameAt(s + k); for (let q = 0; q < course.total; q += 4) if (Math.abs(q - s - k) > 34) { const o = course.table.frameAt(q).p; if (Math.hypot(o.x - f.p.x, o.z - f.p.z) < 13) { crossed = true; break; } } }
    if (!crossed && height < most && bend < .42) out.push({ s, height });
  }
  return out.sort((p, q) => p.height - q.height);
}
export function disposeTree(root: Group): void { root.traverse((o) => { const m = o as Mesh; m.geometry?.dispose?.(); if ((m as unknown as { isInstancedMesh?: boolean }).isInstancedMesh) (m as unknown as { dispose: () => void }).dispose(); const material = m.material as ShaderMaterial | undefined; if (material?.type === 'ShaderMaterial') material.dispose(); }); }
