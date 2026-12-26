/**
 * The rounded (Mid) and full (High) shapes of scenery that Low draws as a few
 * flat triangles.
 *
 * Every shape stays inside the footprint its layout reserved, because those
 * reservations are what keep a tree out of the chute: `JUNGLE_BOUNDS` for plants,
 * and the original primitive's own hull for dunes, shards and basalt.
 */
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, OctahedronGeometry, SphereGeometry, Vector3 } from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { stream, type Rng } from '@shared/rng.ts';
import type { PropKind } from '@shared/palette.ts';
import { ATLAS, type AtlasRegion } from '../render/leafAtlas.ts';
import type { JungleLayer } from './JungleLayout.ts';

/** 0 is only for trees too far away to show anything but their outline. */
export type Detail = 0 | 1 | 2;
export type CoverModel = 'oak' | 'shrub' | 'fern' | 'tuft' | 'rock' | 'crystals' | 'scrub';
const UP = new Vector3(0, 1, 0);
/** Bright, because the leaf sheet and the shade inside a crown both darken them. */
export const GREENS = [0x6fbf62, 0x86cc5e, 0xa2d868].map((hex) => new Color(hex));
/** Share of a layer's reserved radius a model may use; the rest is for wind. */
const REACH: Record<JungleLayer, number> = { canopy: 4.2, palm: 4.3, midstory: 2.05, detail: 1.7 };

/** Collects vertices for one merged plant. */
export class Mould {
  private readonly position: number[] = []; private readonly normal: number[] = [];
  private readonly uv: number[] = []; private readonly color: number[] = []; private readonly index: number[] = [];

  private vertex(p: Vector3, n: Vector3, u: number, v: number, c: Color, light: number): number {
    this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.uv.push(u, v);
    this.color.push(c.r * light, c.g * light, c.b * light);
    return this.position.length / 3 - 1;
  }

  /** A leaf card. `n` lights it as part of a crown rather than as a flat sheet. */
  card(origin: Vector3, right: Vector3, up: Vector3, n: Vector3, at: AtlasRegion, color: Color, low: number, high: number): void {
    const p = new Vector3(), corner = (x: number, y: number, u: number, v: number, light: number): number =>
      this.vertex(p.copy(origin).addScaledVector(right, x).addScaledVector(up, y), n, u, v, color, light);
    const a = corner(-.5, 0, at.u0, at.v0, low), b = corner(.5, 0, at.u1, at.v0, low);
    const c = corner(.5, 1, at.u1, at.v1, high), d = corner(-.5, 1, at.u0, at.v1, high);
    this.index.push(a, b, c, a, c, d);
  }

  /** A frond that droops: the same card bent over `steps` segments. */
  arch(root: Vector3, heading: number, length: number, width: number, rise: number, droop: number,
    at: AtlasRegion, color: Color, light: number, steps: number): void {
    const out = new Vector3(Math.cos(heading), 0, Math.sin(heading)), side = new Vector3(-out.z, 0, out.x), p = new Vector3(), n = new Vector3();
    let previous: [number, number] | null = null;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, y = length * (rise * t - droop * t * t);
      const centre = p.copy(root).addScaledVector(out, length * t * (1 - .14 * t)).addScaledVector(UP, y).clone();
      n.copy(UP).multiplyScalar(.85).addScaledVector(out, (2 * droop * t - rise) * .6).normalize();
      const v = at.v0 + (at.v1 - at.v0) * t, shade = light * (.62 + .45 * t), half = width / 2;
      const row: [number, number] = [
        this.vertex(centre.clone().addScaledVector(side, -half), n, at.u0, v, color, shade),
        this.vertex(centre.clone().addScaledVector(side, half), n, at.u1, v, color, shade)];
      if (previous) this.index.push(previous[0], previous[1], row[1], previous[0], row[1], row[0]);
      previous = row;
    }
  }

  tube(path: readonly Vector3[], radii: readonly number[], sides: number, color: Color, at: AtlasRegion = ATLAS.bark,
    flare?: (angle: number, row: number) => number): void {
    const tangent = new Vector3(), a = new Vector3(), b = new Vector3(), n = new Vector3(), p = new Vector3(); let before = 0;
    for (let row = 0; row < path.length; row++) {
      tangent.copy(path[Math.min(path.length - 1, row + 1)]).sub(path[Math.max(0, row - 1)]).normalize();
      a.crossVectors(tangent, Math.abs(tangent.y) > .9 ? new Vector3(0, 0, 1) : UP).normalize(); b.crossVectors(tangent, a);
      const start = this.position.length / 3;
      for (let i = 0; i <= sides; i++) {
        const angle = i / sides * Math.PI * 2; n.copy(a).multiplyScalar(Math.cos(angle)).addScaledVector(b, Math.sin(angle));
        p.copy(path[row]).addScaledVector(n, radii[row] * (flare?.(angle, row) ?? 1));
        this.vertex(p, n, at.u0 + (at.u1 - at.u0) * i / sides, row % 2 ? at.v1 : at.v0, color, row === 0 ? .6 : 1);
      }
      if (row) for (let i = 0; i < sides; i++) {
        const k = before + i, l = start + i; this.index.push(k, l, k + 1, k + 1, l, l + 1);
      }
      before = start;
    }
  }

  blob(centre: Vector3, radius: Vector3, level: number, color: Color, rng: Rng, at: AtlasRegion = ATLAS.mass): void {
    const g = lumpy(level, rng, .16, 1.7), p = g.getAttribute('position'), n = g.getAttribute('normal'), v = new Vector3(), m = new Vector3();
    const start = this.position.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); m.fromBufferAttribute(n, i).divide(radius).normalize();
      const u = .5 + Math.atan2(v.z, v.x) / (Math.PI * 2), light = .5 + .5 * Math.max(0, v.y * .5 + .5);
      this.vertex(v.multiply(radius).add(centre), m, at.u0 + (at.u1 - at.u0) * Math.abs(u * 2 - 1),
        at.v0 + (at.v1 - at.v0) * (m.y * .5 + .5), color, light);
    }
    const index = g.getIndex()!; for (let i = 0; i < index.count; i++) this.index.push(start + index.getX(i));
    g.dispose();
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(this.normal), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(this.uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3));
    g.setIndex(this.index); g.computeBoundingSphere(); return g;
  }
}

/** Smooth value noise on the unit sphere, cheap and repeatable. */
function field(rng: Rng): (x: number, y: number, z: number) => number {
  const waves = Array.from({ length: 7 }, () => ({ x: rng.range(-1, 1), y: rng.range(-1, 1), z: rng.range(-1, 1), p: rng.range(0, 6.3) }));
  return (x, y, z) => waves.reduce((sum, w, i) => sum + Math.sin((x * w.x + y * w.y + z * w.z) * (2 + i * 1.3) + w.p) / (1.4 + i * .55), 0) / 3.2;
}

/** Unit ball with dents. Only ever dented inward, so it stays inside the unit ball. */
export function lumpy(level: number, rng: Rng, depth: number, frequency: number): BufferGeometry {
  const raw = new IcosahedronGeometry(1, level); raw.deleteAttribute('uv'); raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4); raw.dispose();
  const p = g.getAttribute('position'), n = field(rng), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i); const d = Math.max(-1, Math.min(1, n(v.x * frequency, v.y * frequency, v.z * frequency)));
    v.multiplyScalar(1 - depth * (.5 + .5 * d)); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

export const curve = (from: Vector3, to: Vector3, bend: Vector3, steps: number): Vector3[] => Array.from({ length: steps + 1 }, (_, i) => {
  const t = i / steps; return from.clone().lerp(to, t).addScaledVector(bend, Math.sin(t * Math.PI)); });

/** Leaf cards over a crown's surface, pulled in where they would leave the reserved radius. */
export function dress(mould: Mould, rng: Rng, centre: Vector3, radius: Vector3, count: number, size: number, color: Color, reach: number): void {
  const d = new Vector3(), at = new Vector3(), right = new Vector3(), up = new Vector3(), n = new Vector3();
  for (let i = 0; i < count; i++) {
    const y = 1 - 1.72 * (i + .5) / count, ring = Math.sqrt(Math.max(0, 1 - y * y)), angle = i * 2.399963 + rng.range(-.3, .3);
    d.set(Math.cos(angle) * ring, y, Math.sin(angle) * ring);
    at.copy(d).multiply(radius).multiplyScalar(rng.range(.78, 1)).add(centre);
    const s = size * rng.range(.75, 1.25), spread = Math.hypot(at.x, at.z), limit = reach - s * .72;
    if (spread > limit) { at.x *= limit / spread; at.z *= limit / spread; }
    n.copy(d).add(new Vector3(rng.range(-.5, .5), rng.range(-.2, .6), rng.range(-.5, .5))).normalize();
    right.crossVectors(Math.abs(n.y) > .95 ? new Vector3(1, 0, 0) : UP, n).normalize(); up.crossVectors(n, right);
    const roll = rng.range(-.8, .8), c = Math.cos(roll), sn = Math.sin(roll), r2 = right.clone().multiplyScalar(c).addScaledVector(up, sn);
    up.multiplyScalar(c).addScaledVector(right, -sn);
    const light = (.5 + .5 * (d.y * .5 + .5)) * rng.range(.86, 1.14), lit = d.clone().multiplyScalar(.75).addScaledVector(UP, .45).normalize();
    mould.card(at.clone().addScaledVector(up, -s / 2), r2.multiplyScalar(s), up.clone().multiplyScalar(s), lit, ATLAS.cluster, color, light * .8, light * 1.12);
  }
}

/** About 100 triangles: solid crowns with a few leaf cards to break the outline. */
function distantTree(mould: Mould, rng: Rng, crowns: readonly number[][], greens: readonly Color[], variant: number, reach: number): void {
  crowns.forEach(([x, y, z, rx, ry, rz], i) => {
    const c = new Vector3(Math.max(-2.3, Math.min(2.3, x)), y, z), r = new Vector3(rx, ry, rz), green = greens[(i + variant) % 3];
    mould.blob(c, r.clone().multiplyScalar(.87), 0, green.clone().multiplyScalar(.85), rng);
    dress(mould, rng, c, r, 5, 2.3, green, reach);
  });
}

export function plantGeometry(layer: JungleLayer, variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`${layer}:${variant}`, 'cosmetic:plant-model:v1'), mould = new Mould(), full = detail === 2, reach = REACH[layer];
  const bark = new Color(0xcdb491), greens = GREENS;
  if (layer === 'canopy') {
    const lean = [-.7, .85, -1.1][variant], top = new Vector3(lean, 8.6, 0), sides = full ? 12 : 7;
    const trunk = curve(new Vector3(0, -.6, 0), top, new Vector3(-lean * .25, 0, .22), full ? 8 : detail ? 4 : 1);
    // Buttresses: the wall-like roots that hold up tall trees in thin jungle soil.
    mould.tube(trunk, trunk.map((_, i) => { const t = i / (trunk.length - 1); return .5 - .28 * t + (full ? .62 : .3) * Math.exp(-t * 9); }), detail ? sides : 4, bark, ATLAS.bark,
      full ? (angle, row) => 1 + .55 * Math.exp(-row * 1.1) * Math.max(0, Math.cos(angle * 5 + variant)) : undefined);
    const crowns: [number, number, number, number, number, number][] = [
      [lean * .5, 9.5, 0, 3.4, 2, 3.2], [lean - 1.9, 8.2, 1.2, 2.2, 1.5, 2.1], [lean + 1.8, 10.2, -1, 2.3, 1.6, 2.1],
      ...(full ? [[lean + .5, 7.6, -2, 2, 1.25, 1.9], [lean - .6, 11.3, .6, 2.1, 1.3, 2]] as [number, number, number, number, number, number][] : [])];
    if (!detail) { distantTree(mould, rng, crowns.map(([x, y, z, rx, ry, rz]) => [x, y, z, rx, ry, rz]), greens, variant, reach); return mould.build(); }
    crowns.forEach(([x, y, z, rx, ry, rz], i) => {
      const c = new Vector3(Math.max(-2.3, Math.min(2.3, x)), y, z), r = new Vector3(rx, ry, rz), green = greens[(i + variant) % 3];
      if (full || i) mould.tube(curve(trunk[Math.floor(trunk.length * .6)], c.clone().addScaledVector(UP, -ry * .5), new Vector3(0, -.35, 0), full ? 4 : 2),
        full ? [.2, .16, .13, .1, .07] : [.18, .13, .08], full ? 7 : 4, bark);
      mould.blob(c, r.clone().multiplyScalar(full ? .74 : .86), full ? 2 : 1, green.clone().multiplyScalar(full ? .7 : .85), rng);
      dress(mould, rng, c, r, full ? 60 : 16, full ? 1.5 : 2, green, reach);
    });
    if (full) for (let i = 0; i < 4; i++) {
      const a = rng.range(0, 6.28), r = rng.range(1.2, 2.6), from = new Vector3(Math.cos(a) * r, 8.4, Math.sin(a) * r);
      const vine = curve(from, new Vector3(from.x + rng.range(-.3, .3), rng.range(3.2, 5.6), from.z + rng.range(-.3, .3)), new Vector3(.12, 0, .1), 4);
      mould.tube(vine, vine.map(() => .03), 4, new Color(0x5d7440));
    }
  } else if (layer === 'palm') {
    const lean = variant % 2 ? 1.5 : -1.35, top = new Vector3(lean, 8.7, 0), trunk = curve(new Vector3(0, -.5, 0), top, new Vector3(-lean * .3, 0, 0), full ? 12 : 5);
    mould.tube(trunk, trunk.map((_, i) => .32 - .17 * i / (trunk.length - 1) + (i === 0 ? .12 : 0) + (full && i % 2 ? .02 : 0)), full ? 10 : 6, bark);
    const fronds = full ? 17 : 9;
    for (let i = 0; i < fronds; i++) {
      const tier = i % 3, heading = i * 2.399963 + variant, out = Math.cos(heading) * Math.sign(lean), length = (3.35 - Math.max(0, out) * Math.abs(lean) * .5) * rng.range(.86, 1);
      mould.arch(top, heading, Math.min(length, reach - Math.abs(lean) * Math.max(0, out)), 1.5, .62 - tier * .22, .72 + tier * .16, ATLAS.frond, greens[i % 3], rng.range(.85, 1.1), full ? 6 : 3);
    }
  } else if (layer === 'midstory') {
    const stems = full ? 3 : 1;
    for (let s = 0; s < stems; s++) {
      const a = s * 2.1 + variant, top = new Vector3(Math.cos(a) * .4 * (stems > 1 ? 1 : 0), 2.1 + s * .4, Math.sin(a) * .4 * (stems > 1 ? 1 : 0));
      mould.tube(curve(new Vector3(0, -.3, 0), top, new Vector3(.08, 0, 0), full ? 4 : 2), full ? [.12, .1, .08, .07, .05] : [.13, .09, .06], full ? 7 : 5, bark);
      const leaves = full ? 7 : 7;
      for (let i = 0; i < leaves; i++) mould.arch(top, i * 2.399963 + s, 1.45 * rng.range(.8, 1), .78, .75 - i % 3 * .25, .85, ATLAS.leaf, greens[(i + s) % 3], rng.range(.8, 1.1), full ? 4 : 2);
    }
  } else ferns(mould, rng, greens, full ? 13 : 7, 1.45, full ? 5 : 2);
  return mould.build();
}

function ferns(mould: Mould, rng: Rng, greens: readonly Color[], count: number, length: number, steps: number): void {
  for (let i = 0; i < count; i++) mould.arch(new Vector3(0, -.05, 0), i * 2.399963, length * rng.range(.72, 1), length * .42,
    .95 - i % 3 * .22, .75, ATLAS.frond, greens[i % 3], rng.range(.8, 1.1), steps);
}

/** Small things that cover the ground. Each fits a 1.7 m radius at scale 1. */
export function coverGeometry(model: CoverModel, variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`${model}:${variant}`, 'cosmetic:cover-model:v1'), full = detail === 2, mould = new Mould();
  const greens = GREENS;
  if (model === 'rock') return rockGeometry(full ? 3 : 1, `cover:${variant}`);
  if (model === 'crystals') return crystalCluster(rng, full ? 9 : 5);
  if (model === 'fern') ferns(mould, rng, greens, full ? 12 : 6, 1.4, full ? 4 : 2);
  else if (model === 'oak') {
    const trunk = curve(new Vector3(0, -.4, 0), new Vector3(.25, 4.4, 0), new Vector3(.12, 0, .1), full ? 5 : detail ? 3 : 1);
    mould.tube(trunk, trunk.map((_, i) => .42 - .2 * i / (trunk.length - 1) + (i ? 0 : .16)), full ? 10 : detail ? 6 : 4, new Color(0xcdb491));
    const crowns: [number, number, number, number, number][] = [[0, 6.4, 0, 3.1, 2.6], [-1.7, 5.1, .9, 2, 1.6], [1.8, 5.4, -.7, 2, 1.7], [.4, 8.2, .5, 2, 1.6], ...(full ? [[-.6, 5, -1.9, 1.8, 1.4]] as [number, number, number, number, number][] : [])];
    if (!detail) { distantTree(mould, rng, crowns.map(([x, y, z, r, h]) => [x, y, z, r, h, r]), greens, variant, 4.2); return mould.build(); }
    crowns.forEach(([x, y, z, r, h], i) => {
      const c = new Vector3(x, y, z), size = new Vector3(r, h, r), green = greens[(i + variant) % 3];
      mould.blob(c, size.clone().multiplyScalar(full ? .76 : .88), full ? 2 : 1, green.clone().multiplyScalar(full ? .7 : .85), rng);
      dress(mould, rng, c, size, full ? 62 : 15, full ? 1.25 : 1.8, green, 4.2);
    });
  } else if (model === 'shrub') {
    for (let i = 0; i < (full ? 3 : 2); i++) {
      const a = i * 2.2 + variant, c = new Vector3(Math.cos(a) * .55, .62 + i * .12, Math.sin(a) * .55), r = new Vector3(.95, .78, .95);
      mould.blob(c, r.clone().multiplyScalar(.72), 1, greens[i % 3].clone().multiplyScalar(.6), rng);
      dress(mould, rng, c, r, full ? 22 : 9, full ? .85 : 1.1, greens[(i + variant) % 3], 1.65);
    }
  } else {
    const dry = model === 'scrub', blades = dry ? (full ? 30 : 14) : full ? 26 : 12, tint = new Color(dry ? 0xd8bd7c : 0x9cc85e);
    // Blades use the bark strip: a solid part of the sheet, so nothing needs cutting out.
    for (let i = 0; i < blades; i++) {
      const heading = i * 2.399963, lean = rng.range(.15, dry ? 1.1 : .7), length = rng.range(.55, 1) * (dry ? .9 : 1);
      const out = new Vector3(Math.cos(heading), 0, Math.sin(heading)), root = out.clone().multiplyScalar(rng.range(.02, dry ? .2 : .62));
      const up = out.clone().multiplyScalar(lean).addScaledVector(UP, 1).normalize().multiplyScalar(length);
      mould.card(root, new Vector3(-out.z, 0, out.x).multiplyScalar(dry ? .04 : .075), up, UP, ATLAS.mass, tint, .9, 1.7);
    }
  }
  return mould.build();
}

export function rockGeometry(level: number, seed: string): BufferGeometry {
  const rng = stream(seed, 'cosmetic:rock-model:v1'), g = lumpy(level, rng, .34, 1.5);
  const p = g.getAttribute('position'), v = new Vector3();
  // A few flat cuts: broken stone has planes, a dented ball looks like dough.
  const cuts = Array.from({ length: 7 }, () => ({ n: new Vector3(rng.range(-1, 1), rng.range(-.5, 1), rng.range(-1, 1)).normalize(), d: rng.range(.56, .8) }));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const cut of cuts) { const over = v.dot(cut.n) - cut.d; if (over > 0) v.addScaledVector(cut.n, -over * .92); }
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals(); return g;
}

function prism(position: number[], root: Vector3, tip: Vector3, radius: number, twist: number): void {
  const axis = tip.clone().sub(root), length = axis.length(); axis.normalize();
  const a = new Vector3().crossVectors(axis, Math.abs(axis.y) > .9 ? new Vector3(1, 0, 0) : UP).normalize(), b = new Vector3().crossVectors(axis, a);
  const ring = (at: number, r: number): Vector3[] => Array.from({ length: 6 }, (_, i) => { const angle = i * Math.PI / 3 + twist, uneven = 1 - .16 * (i % 2);
    return root.clone().addScaledVector(axis, at).addScaledVector(a, Math.cos(angle) * r * uneven).addScaledVector(b, Math.sin(angle) * r * uneven); });
  const low = ring(0, radius * .8), high = ring(length * .74, radius), peak = tip.clone();
  for (let i = 0; i < 6; i++) { const j = (i + 1) % 6;
    for (const v of [low[i], low[j], high[j], low[i], high[j], high[i], high[i], high[j], peak]) position.push(v.x, v.y, v.z); }
}
const fromTriangles = (position: number[]): BufferGeometry => {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.computeVertexNormals(); return g; };

export function crystalCluster(rng: Rng, count: number): BufferGeometry {
  const position: number[] = [];
  for (let i = 0; i < count; i++) {
    const heading = i * 2.399963, lean = i ? rng.range(.25, .85) : .06, length = i ? rng.range(.45, 1) : 1.35;
    const root = new Vector3(Math.cos(heading), 0, Math.sin(heading)).multiplyScalar(i ? .22 : 0).setY(-.2);
    prism(position, root, root.clone().add(new Vector3(Math.cos(heading) * lean, 1, Math.sin(heading) * lean).normalize().multiplyScalar(length)), i ? rng.range(.09, .17) : .22, rng.range(0, 1));
  }
  return fromTriangles(position);
}

/** Inside |x|+|y|+|z| <= 1, the hull `tiltedOctahedronRadius` reserves for a shard. */
function shardGeometry(detail: Detail): BufferGeometry {
  const rng = stream('shard', 'cosmetic:shard-model:v1'), position: number[] = [], count = detail === 2 ? 9 : 5;
  const inside = (v: Vector3): Vector3 => { const sum = Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z); return sum > .99 ? v.multiplyScalar(.99 / sum) : v; };
  for (let i = 0; i < count; i++) {
    const a = i * 2.399963, out = i ? .3 : 0, root = new Vector3(Math.cos(a) * out, i ? -.6 : -.97, Math.sin(a) * out);
    const height = i ? rng.range(-.1, .42) : .97, tip = new Vector3(Math.cos(a) * out * 1.35, height, Math.sin(a) * out * 1.35);
    prism(position, root, inside(tip), i ? rng.range(.1, .17) : .31, rng.range(0, 1));
  }
  const v = new Vector3();
  for (let i = 0; i < position.length; i += 3) { inside(v.fromArray(position, i)); v.toArray(position, i); }
  return fromTriangles(position);
}

/** Wind-cut sandstone: soft on top, layered down the sides, inside the original half-ball. */
/** A dune: a long slope up the wind, a sharp winding crest and a steep slip behind it. Never leaves the unit ball. */
function duneGeometry(detail: Detail): BufferGeometry {
  const g = detail === 2 ? new SphereGeometry(1, 72, 40) : new SphereGeometry(1, 36, 20), p = g.getAttribute('position'), v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    // Drawn in a little, so that its foot can go down into the sand instead of ending in a rim.
    v.fromBufferAttribute(p, i); const wide = Math.hypot(v.x, v.z), foot = -.62 * Math.pow(wide, 3); p.setX(i, v.x * .78); p.setZ(i, v.z * .78); if (v.y <= 0) { p.setY(i, Math.min(v.y, foot) * .98); continue; }
    const half = Math.sqrt(Math.max(1e-6, 1 - v.x * v.x)), crest = Math.min(half * .8, .22 + .14 * Math.sin(v.x * 3.4 + .8)), roof = Math.sqrt(Math.max(0, 1 - v.x * v.x - v.z * v.z));
    const up = v.z < crest ? Math.pow(Math.max(0, (v.z + half) / (crest + half)), 1.35) : Math.max(0, (half - v.z) / Math.max(.02, half - crest));
    p.setY(i, foot + Math.min(roof, half * .96 * up * (.8 + .2 * Math.cos(v.x * 2.2 + .4))) * (1 - foot) * .8);
  }
  return mergeSeam(g);
}
function mergeSeam(g: BufferGeometry): BufferGeometry {
  g.deleteAttribute('uv'); g.deleteAttribute('normal'); const merged = mergeVertices(g, 1e-4); g.dispose(); merged.computeVertexNormals(); return merged; }

export function propModel(kind: PropKind, detail: Detail): BufferGeometry | null {
  if (kind === 'dunes') return duneGeometry(detail);
  if (kind === 'shards') return shardGeometry(detail);
  if (kind === 'basalt') return rockGeometry(detail === 2 ? 5 : 2, 'basalt');
  return null;
}

/** For tests: the original primitive's hull, which a replacement may not leave. */
export const shardHull = (): BufferGeometry => new OctahedronGeometry(1, 0);
