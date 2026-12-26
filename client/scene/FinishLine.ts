/**
 * The finish: a black and white line on the track, a chequered hoop around it
 * and a banner held up by balloons, high enough for the camera to pass under.
 *
 * Every world and every kind of track uses the same one, so the end of a race is
 * never in doubt. The Grand Prix has its own gantry and painted line.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DoubleSide, Group, LinearMipmapLinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { TrackFrame } from '@shared/curve.ts';
import { VIDEO_ATTRIBUTION } from '../branding.ts';

const WHITE = 0xf5f3ec, BLACK = 0x15181d, GOLD = 0xf5bd42;

/** One flat colour for every corner of a shape. */
export function painted(geometry: BufferGeometry, color: number): BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, n = g.getAttribute('position').count, c = new Color(color), data = new Float32Array(n * 3);
  if (g !== geometry) geometry.dispose();
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new BufferAttribute(data, 3)); g.deleteAttribute('uv'); return g;
}

/** Quads in alternating black and white. `at` places a corner; both run from 0 to 1. */
export function chequers(columns: number, rows: number, at: (u: number, v: number) => Vector3, steps = 1): BufferGeometry {
  const points: number[] = [], colors: number[] = [], white = new Color(WHITE), black = new Color(BLACK);
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) for (let step = 0; step < steps; step++) {
    const u0 = (column + step / steps) / columns, u1 = (column + (step + 1) / steps) / columns, v0 = row / rows, v1 = (row + 1) / rows, c = (row + column) % 2 ? black : white;
    for (const p of [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v0), at(u1, v1), at(u0, v1)]) { points.push(p.x, p.y, p.z); colors.push(c.r, c.g, c.b); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3)); g.computeVertexNormals(); return g;
}

/** The name on a dark plate. Null where there is nothing to draw with, as in the node tests. */
export function plateTexture(text: string, width: number, height: number): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext('2d')!; ctx.fillStyle = '#10141a'; ctx.fillRect(0, 0, width, height); ctx.fillStyle = '#f5bd42'; ctx.fillRect(0, 0, width, height * .06); ctx.fillRect(0, height * .94, width, height * .06);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `italic 900 ${Math.round(height * .56)}px Arial, sans-serif`; ctx.fillStyle = '#fff6df'; ctx.fillText(text, width / 2, height * .53, width * .92);
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.minFilter = LinearMipmapLinearFilter; map.anisotropy = 8; return map;
}

/** A chequered board with the brand in the middle, facing both ways. Its centre is the origin. */
export function chequeredBanner(width: number, height: number): Group {
  const group = new Group(), side = width * .27, faces: BufferGeometry[] = [];
  for (const face of [1, -1]) for (const end of [-1, 1]) {
    const from = end < 0 ? -width / 2 : width / 2 - side;
    faces.push(chequers(4, 3, (u, v) => new Vector3(face * (from + u * side), (v - .5) * height, face * .062)));
  }
  faces.push(painted(new BoxGeometry(width, height, .1), BLACK).translate(0, 0, 0));
  for (const y of [-1, 1]) faces.push(painted(new BoxGeometry(width + .12, .07, .16), GOLD).translate(0, y * height / 2, 0));
  const board = new Mesh(joined(faces), new MeshStandardMaterial({ vertexColors: true, roughness: .8, emissive: 0xffffff, emissiveIntensity: 0 }));
  // A little light of its own keeps it readable in caves and in space.
  glowFromColors(board.material as MeshStandardMaterial, .24); board.name = 'chequered-banner'; group.add(board);
  const middle = width - side * 2, map = plateTexture(VIDEO_ATTRIBUTION.brand, 1024, Math.round(1024 * height / middle));
  if (map) for (const face of [0, Math.PI]) {
    const plate = new Mesh(new PlaneGeometry(middle, height * .96), new MeshBasicMaterial({ map })); plate.rotation.y = face; plate.position.z = face ? -.066 : .066; plate.name = 'banner-name'; group.add(plate);
  }
  return group;
}

/** Adds part of the vertex colour as emitted light. */
export function glowFromColors(material: MeshStandardMaterial, share: number): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * ${share.toFixed(3)};`); };
  material.customProgramCacheKey = () => `glow-from-colors-${share.toFixed(3)}`; return material;
}
export function joined(parts: BufferGeometry[]): BufferGeometry { const g = mergeGeometries(parts.map((p) => { p.deleteAttribute('uv'); return p.index ? p.toNonIndexed() : p; }))!; parts.forEach((p) => p.dispose()); return g; }

export interface FinishSite {
  frame: TrackFrame;
  /** A point on the running surface: `across` from -1 to 1, `along` in metres from the line. */
  surface: (across: number, along: number, lift: number) => { x: number; y: number; z: number };
  /** Radius of the hoop. */
  radius: number;
  colors: readonly [number, number];
  /** Length of the painted line, in metres. */
  length?: number;
}
/** Height of the banner above the track. The camera follows the winner underneath it. */
export const BANNER_HEIGHT = 6.4;

export function buildFinishLine(site: FinishSite): Group {
  const group = new Group(), { frame } = site, length = site.length ?? 1.36, corner = new Vector3(); group.name = 'finish-line';
  const line = new Mesh(chequers(8, 4, (u, v) => { const p = site.surface(u * 2 - 1, (v - .5) * length, .014); return corner.clone().set(p.x, p.y, p.z); }, 3),
    glowFromColors(new MeshStandardMaterial({ vertexColors: true, roughness: .75, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), .16));
  line.name = 'finish-paint'; group.add(line);

  const ring = new TorusGeometry(site.radius, .15, 10, 56).toNonIndexed(), uv = ring.getAttribute('uv'), tint = new Float32Array(uv.count * 3), white = new Color(WHITE), black = new Color(BLACK);
  for (let i = 0; i < uv.count; i += 3) {
    const u = (uv.getX(i) + uv.getX(i + 1) + uv.getX(i + 2)) / 3, v = (uv.getY(i) + uv.getY(i + 1) + uv.getY(i + 2)) / 3, c = (Math.floor(u * 28) + Math.floor(v * 2)) % 2 ? black : white;
    for (let k = 0; k < 3; k++) tint.set([c.r, c.g, c.b], (i + k) * 3);
  }
  ring.setAttribute('color', new BufferAttribute(tint, 3));
  const hoop = new Mesh(ring, new MeshBasicMaterial({ vertexColors: true })); hoop.name = 'finish-arch'; hoop.position.set(frame.p.x, frame.p.y, frame.p.z);
  hoop.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(frame.t.x, frame.t.y, frame.t.z).normalize()); group.add(hoop);

  // The banner hangs level whatever the track is doing.
  const sky = new Group(), width = 5.4, height = 1; sky.name = 'finish-banner'; sky.position.set(frame.p.x, frame.p.y + BANNER_HEIGHT, frame.p.z); sky.rotation.y = Math.atan2(-frame.t.x, -frame.t.z);
  sky.add(chequeredBanner(width, height));
  const balloons: BufferGeometry[] = [], up = new Vector3(0, 1, 0), turn = new Quaternion(), place = new Matrix4();
  for (const end of [-1, 1]) for (const [x, y, size, color] of [[.05, 2.1, .62, site.colors[0]], [.62, 1.55, .48, GOLD], [-.52, 1.6, .5, site.colors[1]]] as const) {
    const top = new Vector3(end * (width / 2 - .15) + x * end, height / 2 + y, 0), knot = new Vector3(end * (width / 2 - .1), height / 2, 0), base = top.clone().addScaledVector(up, -size * 1.12), rope = base.clone().sub(knot), long = rope.length();
    balloons.push(painted(new SphereGeometry(size, 16, 12).scale(1, 1.14, 1).translate(top.x, top.y, top.z), color));
    turn.setFromUnitVectors(up, rope.normalize()); balloons.push(painted(new CylinderGeometry(.015, .015, long, 4).applyMatrix4(place.makeRotationFromQuaternion(turn)).translate((base.x + knot.x) / 2, (base.y + knot.y) / 2, 0), 0xe9e4d6));
  }
  const bunch = new Mesh(joined(balloons), glowFromColors(new MeshStandardMaterial({ vertexColors: true, roughness: .35, metalness: 0 }), .2)); bunch.name = 'finish-balloons'; sky.add(bunch); group.add(sky);
  return group;
}
