/** Ways for a creature to meet the race: run beside it, stand up next to it, leap over it, fly past. */
import { Color, Group, InstancedBufferAttribute, InstancedBufferGeometry, BufferAttribute, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3, type Object3D } from 'three';
import type { Rng } from '@shared/rng.ts';
import { face, onScreen, smooth, toScreen, type Playing, type Room } from './LifeKit.ts';

/** Standing ground inside the picture for something `tall` and `wide`, visible for the next seconds. */
export function standing(room: Room, rng: Rng, from: number, look: { wide: number; tall: number; near: number; far: number; size?: readonly [number, number]; stay?: number; tries?: number; avoid?: readonly (readonly [number, number, number])[] }): { p: Vector3; size: number; turn: number } | null {
  const { site } = room, view = site.view(from + 1.6), later = site.view(from + (look.stay ?? 5));
  for (let i = 0; i < (look.tries ?? 60); i++) {
    const size = rng.range(...(look.size ?? [1, 1])), p = onScreen(view, rng.range(-.82, .82), rng.range(-.3, .3), rng.range(look.near, look.far)); p.y = site.groundAt(p.x, p.z);
    if (room.beside(p.x, p.z) < look.wide * size + 3 || room.gap(new Vector3(p.x, p.y + look.tall * .75 * size, p.z)) < look.wide * size + 1.5) continue;
    const top = toScreen(view, new Vector3(p.x, p.y + look.tall * .85 * size, p.z)), foot = toScreen(view, p.clone()), then = toScreen(later, new Vector3(p.x, p.y + look.tall * .7 * size, p.z));
    if (Math.abs(top.x) > .88 || top.y > .92 || top.y < -.15 || foot.y < -1.1 || then.z < 8 || Math.abs(then.x) > .94 || then.y > 1 || then.y < -.7) continue;
    if (look.avoid?.some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) < r + look.wide * size * .6)) continue;
    const toward = site.leader(from + 2.5); return { p, size, turn: Math.atan2(toward.x - p.x, toward.z - p.z) };
  }
  return null;
}
/** How far a thing at `p`, turned `turn`, has to look aside to follow the race: -1 to 1. */
export function gaze(room: Room, t: number, p: Vector3, turn: number): number { const pack = room.site.leader(t), want = Math.atan2(pack.x - p.x, pack.z - p.z) - turn; return Math.max(-1, Math.min(1, Math.atan2(Math.sin(want), Math.cos(want)))); }

export interface Runner { root: Object3D; /** Metres ahead of the first marble. */ lead: number; size: number; pose: (time: number, run: number) => void }
/** A line of animals on the edge of the course, keeping just ahead of the marbles. */
export function runners(room: Room, rng: Rng, from: number, length: number, make: () => Runner[], lift = .02): Playing | null {
  const { site } = room, { course } = site, side = rng.chance(.5) ? 1 : -1, arcs: [number, number][] = [];
  for (let s = 4; s < course.finishS - 4; s += 2) { const t = room.arrival(s); if (t > from - .5 && t < from + length + .9) arcs.push([t, s]); } if (arcs.length < 12) return null;
  const span = arcs[arcs.length - 1][1] - arcs[0][1]; if (span < 30 || span > 160) return null;
  const where = (t: number): number => { let i = 0; while (i < arcs.length - 2 && arcs[i + 1][0] < t) i++; const [t0, s0] = arcs[i], [t1, s1] = arcs[i + 1]; return s0 + (s1 - s0) * Math.max(0, Math.min(1.5, (t - t0) / Math.max(.01, t1 - t0))); }, crew = make(), p = new Vector3(), q = new Vector3(), to = from + length;
  crew.forEach((r) => { r.root.visible = false; r.root.scale.setScalar(r.size); });
  return { from, to, update: (t) => { const on = t > from && t < to; for (const { root, lead, size, pose } of crew) { root.visible = on; if (!on) continue;
    const enter = 1 - smooth(from, from + .7, t), leave = smooth(to - .8, to, t), s = Math.min(course.finishS - 1, where(t) + lead + leave * 6); site.rim(s, side, p); site.rim(Math.min(course.finishS, s + .8), side, q); q.sub(p); root.position.copy(p); root.position.y += lift * size + Math.sin(Math.PI * leave) * 2.4 - (enter + leave * leave * 1.6) * 3.2; face(root, q); pose(t + lead, 1); } } };
}

export interface Leap { from: number; to: number; s: number; at: (u: number, out: Vector3) => Vector3; /** Seconds in the air, and where it leaves and meets the ground. */ seconds: number; a: Vector3; b: Vector3; top: number }
/** A jump right over the course, just ahead of the first marble: out of the ground on one side, back into it on the other. */
export function leapOver(room: Room, rng: Rng, from: number, look: { radius: number; seconds: number; reach: readonly [number, number]; most: number; ahead?: number }): Leap | null {
  const { site } = room, { course } = site, meet = from + look.seconds * .5 + .2, arcs: number[] = []; for (let s = 24; s < course.finishS - 20; s += 4) { const late = room.arrival(s) - meet; if (late > (look.ahead ?? 1) * .6 && late < (look.ahead ?? 1) + 1.6) arcs.push(s); }
  for (const s of arcs) for (const reach of [look.reach[1], (look.reach[0] + look.reach[1]) / 2, look.reach[0]]) {
    if (site.covered.some((c) => s + 9 > c.startS && s - 9 < c.endS)) continue;
    const f = course.table.frameAt(s), l = Math.hypot(f.side.x, f.side.z) || 1, side = rng.chance(.5) ? 1 : -1, x = f.side.x / l * side, z = f.side.z / l * side, a = new Vector3(f.p.x - x * reach, 0, f.p.z - z * reach), b = new Vector3(f.p.x + x * reach, 0, f.p.z + z * reach); a.y = site.groundAt(a.x, a.z); b.y = site.groundAt(b.x, b.z); const top = f.p.y + look.radius + 4.6; if (top - Math.min(a.y, b.y) > look.most) continue;
    const low = Math.max(3, look.radius * 2.4), at = (u: number, out: Vector3): Vector3 => { const w = u * 2 - 1, base = (u < .5 ? a.y : b.y) - low; return out.set(a.x + (b.x - a.x) * u, base + (top - base) * (1 - Math.pow(Math.abs(w), 2.2)), a.z + (b.z - a.z) * u); }, p = new Vector3(); let ok = true;
    for (let u = .08; u < .93 && ok; u += .03) ok = room.gap(at(u, p)) > look.radius + 2.2;
    const eye = site.view(meet); for (const u of [.25, .5, .75]) { const seen = toScreen(eye, at(u, p)); ok &&= seen.z > 9 && Math.abs(seen.x) < (u === .5 ? .7 : 1.2) && seen.y < (u === .5 ? .92 : 1.1) && seen.y > -.7; } if (!ok) continue;
    return { from: meet - look.seconds / 2, to: meet + look.seconds / 2, s, at, seconds: look.seconds, a, b, top };
  }
  return null;
}

/** Rain, snow or sand all around the camera. Every drop is placed by the clock alone. */
export class Streaks {
  readonly mesh: Mesh; private readonly time = { value: 0 }; private readonly eye = { value: new Vector3() }; private readonly much = { value: 0 };
  constructor(name: string, count: number, box: readonly [number, number, number], velocity: readonly [number, number, number], length: number, width: number, color: number, opacity: number) {
    const g = new InstancedBufferGeometry(), seed = new Float32Array(count * 4); for (let i = 0; i < count; i++) seed.set([(i * .754877) % 1, (i * .569840) % 1, (i * .618034) % 1, (i * .324717) % 1], i * 4);
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4)); g.instanceCount = count;
    this.mesh = new Mesh(g, new ShaderMaterial({ transparent: true, depthWrite: false, fog: true, side: 2, uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: this.time, uEye: this.eye, uMuch: this.much, uBox: { value: new Vector3(...box) }, uSpeed: { value: new Vector3(...velocity) }, uTone: { value: new Color(color) }, uLook: { value: new Vector3(length, width, opacity) } },
      vertexShader: /* glsl */ `attribute vec4 aSeed; uniform float uTime, uMuch; uniform vec3 uEye, uBox, uSpeed, uLook; varying float vShow; varying vec2 vSide;
        #include <fog_pars_vertex>
        void main() {
          vec3 speed = uSpeed * (.8 + .4 * aSeed.w), at = aSeed.xyz * uBox + speed * uTime; at = mod(at - uEye + uBox * .5, uBox) - uBox * .5 + uEye; vec3 way = normalize(speed), wide = normalize(cross(way, at - uEye));
          float gone = length((at - uEye) / (uBox * .5)), far = length(at - uEye); vShow = step(aSeed.w, uMuch) * smoothstep(1., .7, gone) * smoothstep(.6, 2.2, far); vSide = position.xy;
          vec4 mvPosition = viewMatrix * vec4(at + way * position.y * uLook.x + wide * position.x * uLook.y * max(1., far * .06), 1.); gl_Position = vShow > 0. ? projectionMatrix * mvPosition : vec4(2., 2., 2., 1.);
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `uniform vec3 uTone, uLook; varying float vShow; varying vec2 vSide;
        #include <fog_pars_fragment>
        void main() { gl_FragColor = vec4(uTone, uLook.z * vShow * (1. - vSide.x * vSide.x) * smoothstep(0., .4, vSide.y) * smoothstep(1., .75, vSide.y));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` }));
    this.mesh.name = `life-${name}`; this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.raycast = () => {}; this.mesh.visible = false;
  }
  update(time: number, camera: Vector3, much: number): void { this.mesh.visible = much > .003; this.time.value = time; this.eye.value.copy(camera); this.much.value = much; }
}

/** A group that waits out of sight until its turn. */
export function hidden(parent: Object3D, name: string): Group { const g = new Group(); g.name = name; g.visible = false; parent.add(g); return g; }
