/**
 * Shapes of the Dark Forest: temple masonry, the stone face around the cave
 * mouth, giant trees and what the miners left behind.
 *
 * Everything carries its shade in vertex colours, because Low has neither
 * shadows nor textures: tops are mossy, undersides and corners are dark. Mid
 * and High add relief on the same shapes through `surfaceDetail`.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, Color, CylinderGeometry, Euler, IcosahedronGeometry, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { stream, type Rng } from '@shared/rng.ts';
import { ATLAS } from '../render/leafAtlas.ts';
import { crystalCluster, curve, dress, GREENS, Mould, type Detail } from './SceneryModels.ts';
import { TREE } from './DarkForestLayout.ts';

const STONE = new Color(0x8b8f86), MOSS = new Color(0x4d6330), SHADE = new Color(0x23261f);

interface Cut { turn?: number; lean?: number; roll?: number; taperX?: number; taperZ?: number; tone?: Color; moss?: number; rough?: number }
/** Lays painted stones into one mesh. */
export class Mason {
  private readonly position: number[] = []; private readonly color: number[] = [];
  constructor(readonly rng: Rng) {}

  block(x: number, y: number, z: number, w: number, h: number, d: number, cut: Cut = {}): void {
    const g = new BoxGeometry(w, h, d).toNonIndexed(), p = g.getAttribute('position'), chip = cut.rough ?? 0;
    for (let i = 0; i < p.count; i++) {
      const top = p.getY(i) > 0, sx = Math.sign(p.getX(i)), sy = top ? 1 : -1, sz = Math.sign(p.getZ(i));
      // Every corner is chipped once, so the faces that share it still meet.
      const wear = (n: number): number => chip * (Math.sin((x * 7.1 + y * 3.3 + z * 5.7) + sx * 1.9 + sy * 3.1 + sz * 4.7 + n) * .5 - .5);
      p.setXYZ(i, p.getX(i) * (top ? cut.taperX ?? 1 : 1) + sx * wear(0), p.getY(i) + sy * wear(2), p.getZ(i) * (top ? cut.taperZ ?? 1 : 1) + sz * wear(4));
    }
    this.add(g, new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(cut.lean ?? 0, cut.turn ?? 0, cut.roll ?? 0, 'YXZ')), new Vector3(1, 1, 1)), cut.tone ?? STONE, cut.moss ?? .75);
  }

  add(source: BufferGeometry, at: Matrix4, tone: Color, moss = 0, flat = true): void {
    const g = source.index ? source.toNonIndexed() : source; if (g !== source) source.dispose();
    g.applyMatrix4(at); g.computeBoundingBox();
    const p = g.getAttribute('position'), box = g.boundingBox!, high = Math.max(.01, box.max.y - box.min.y), each = .86 + this.rng.next() * .26;
    const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3(), color = new Color();
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); n.copy(b).sub(a).cross(c.clone().sub(a)).normalize();
      for (const v of [a, b, c]) {
        color.copy(tone).multiplyScalar(each).lerp(MOSS, moss * Math.max(0, n.y - .35) * 1.3).lerp(SHADE, (1 - (v.y - box.min.y) / high) * (flat ? .32 : .16) + Math.max(0, -n.y) * .4);
        this.position.push(v.x, v.y, v.z); this.color.push(color.r, color.g, color.b);
      }
    }
    g.dispose();
  }

  build(): BufferGeometry {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(this.position), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(this.color), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const at = (x: number, y: number, z: number, s = 1, sy = s, sz = s, rx = 0, ry = 0, rz = 0): Matrix4 =>
  new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(rx, ry, rz, 'YXZ')), new Vector3(s, sy, sz));

/** A stepped temple on the origin with its stairs towards +Z. */
export function templeGeometry(half: number, height: number, tiers: number, detail: Detail, seed: string): BufferGeometry {
  const m = new Mason(stream(seed, 'cosmetic:dark-forest:temple:v1')), { rng } = m, body = height * .76, step = body / tiers, big = half > 6, stone = Math.max(.55, half * .12);
  const width = (i: number): number => half * (1 - i / (tiers + 1.9)), stair = half * .3;
  for (let i = 0; i < tiers; i++) {
    const w = width(i), y = i * step, inner = w - half * .035;
    // Sloping foot, then an upright band that juts out over it: the outline that says "not Egypt".
    m.block(0, y + step * .3, 0, w * 2, step * .6, w * 2, { taperX: 1 - .07 * half / w * .5, taperZ: 1 - .07 * half / w * .5, moss: .2 });
    if (!detail) { m.block(0, y + step * .8, 0, w * 1.97, step * .4, w * 1.97); continue; }
    m.block(0, y + step * .79, 0, inner * 2 - stone * .7, step * .42, inner * 2 - stone * .7, { moss: 1 });
    const count = Math.max(3, Math.round(w * 2 / (stone * 1.5)));
    for (let side = 0; side < 4; side++) for (let n = 0; n < count; n++) {
      const u = ((n + .5) / count - .5) * (inner * 2), corner = n === 0 || n === count - 1;
      if ((side === 0 && Math.abs(u) < stair) || rng.next() < (corner ? .16 : .07)) continue;
      const out = inner - stone * .3 + rng.range(-.05, .05) * stone, sag = rng.next() < .1 ? rng.range(-.12, .02) * step : 0, turn = side * Math.PI / 2;
      m.block(Math.sin(turn) * out + Math.cos(turn) * u, y + step * .8 + sag, Math.cos(turn) * out - Math.sin(turn) * u, inner * 2 / count * .96, step * .4, stone, { turn: turn + rng.range(-.03, .03), rough: detail === 2 ? .07 * stone : 0, roll: sag * .6 });
    }
  }
  const steps = Math.max(8, Math.round(body / (big ? .46 : .3))), top = width(tiers - 1), front = half + half * .1;
  for (let i = 0; i < steps; i++) {
    const t = i / steps, z = front + (top + .05 - front) * t, deep = (front - top) / steps + stone * 1.6;
    m.block(0, body * (i + .5) / steps, z - deep / 2, stair * 2, body / steps * 1.02, deep, { moss: .55 + .4 * rng.next(), rough: detail === 2 ? .05 : 0 });
  }
  const run = front - top, slope = Math.atan2(body, run), long = Math.hypot(body, run), rails = detail ? 7 : 3;
  for (const side of [-1, 1]) {
    for (let i = 0; i < rails; i++) { const t = (i + .5) / rails; m.block(side * (stair + stone * .45), body * t + stone * .12, front - run * t, stone * .9, stone * 1.15, long / rails * .98, { lean: slope, rough: detail === 2 ? .08 * stone : 0 }); }
    // Serpent heads at the foot of the stairs.
    const x = side * (stair + stone * .45), z = front + stone * .8, s = stone * 1.25;
    m.block(x, s * .75, z, s, s * .95, s * 1.7, { taperX: .8, taperZ: .85 }); m.block(x, s * .42, z + s * 1.25, s * .85, s * .34, s); m.block(x, s * .95, z + s * 1.2, s * .8, s * .42, s * 1.1, { taperZ: .75, lean: -.12 });
    if (detail) for (const eye of [-1, 1]) m.add(new SphereGeometry(s * .15, 7, 5), at(x + eye * s * .42, s * 1.12, z + s * .5), new Color(0xd8c98a));
  }
  // The house on top, with a dark doorway and a tall crest.
  const a = top * .78, wall = height * .13, y = body, door = a * .3, thick = a * .28;
  m.block(0, y + wall * .08, 0, a * 2.2, wall * .16, a * 2.2, { moss: 1 });
  for (const side of [-1, 1]) { m.block(side * (a - thick / 2), y + wall / 2, 0, thick, wall, a * 2); m.block(side * (door + (a - door) / 2), y + wall / 2, a - thick / 2, a - door, wall, thick); }
  m.block(0, y + wall / 2, -a + thick / 2, a * 2, wall, thick); m.block(0, y + wall * .88, a - thick / 2, door * 2.1, wall * .28, thick);
  m.block(0, y + wall / 2, -a * .2, a * 1.6, wall * .98, a * .3, { tone: new Color(0x0b0d0c), moss: 0 });
  m.block(0, y + wall * 1.18, 0, a * 2.25, wall * .36, a * 2.25, { taperX: .84, taperZ: .84, moss: 1 });
  const crest = height * .12, posts = detail ? 5 : 3;
  for (let i = 0; i < posts; i++) m.block(((i + .5) / posts - .5) * a * 1.7, y + wall * 1.36 + crest * .4, 0, a * 1.7 / posts * (detail ? .62 : .8), crest * .8, a * .36);
  m.block(0, y + wall * 1.36 + crest * .9, 0, a * 1.8, crest * .26, a * .44, { moss: 1 });
  if (detail) for (let i = 0; i < (big ? 26 : 9); i++) {
    // Fallen stones along the foot.
    const side = rng.int(4) * Math.PI / 2, u = rng.range(-1, 1) * half, out = half * rng.range(1.02, 1.26), s = stone * rng.range(.35, .95); if (Math.abs(side) < .1 && Math.abs(u) < stair * 1.6) continue;
    m.block(Math.sin(side) * out + Math.cos(side) * u, s * .3, Math.cos(side) * out - Math.sin(side) * u, s, s * .7, s * 1.2, { turn: rng.range(0, 3), lean: rng.range(-.4, .4), roll: rng.range(-.4, .4), rough: .05 });
  }
  return m.build();
}

/** Radius of the way through the wall, and how far its floor is below the track. */
export const GATE = { opening: 8.4, foot: 10.6, half: 17.5 } as const;
/** The cave mouth: a wall carved as a face whose open jaws are the way in. Faces -Z, the track at the origin. */
export function gateGeometry(detail: Detail): BufferGeometry {
  const m = new Mason(stream('GATE', 'cosmetic:dark-forest:gate:v1')), { rng } = m, course = 1.72, rough = detail === 2 ? .12 : detail ? .06 : 0, z = 0;
  for (let row = 0; row < 15; row++) {
    const y = -GATE.foot + (row + .5) * course, wide = GATE.half - Math.floor(row / 3) * 1.15 - (row > 12 ? 2.2 : 0), rise = y - .4;
    const gap = rise > GATE.opening ? 0 : rise > 0 ? Math.sqrt(GATE.opening ** 2 - rise * rise) : GATE.opening;
    for (const side of [-1, 1]) {
      let x = Math.max(gap, side > 0 ? 0 : .001); if (gap === 0 && side < 0) x = 0;
      while (x < wide - .4) {
        const w = Math.min(wide - x, rng.range(1.9, 3.3)); if (rng.next() > (x + w > wide - 1.4 ? .12 : 0)) m.block(side * (x + w / 2), y, z + rng.range(-.22, .22), w * .985, course * .97, 3.6 + rng.range(-.3, .5), { rough, moss: .95 });
        x += w;
      }
    }
  }
  const warm = new Color(0x9b9a86), dark = new Color(0x14170f);
  for (const side of [-1, 1]) {
    // Eye: hollow, ring and heavy brow. The glowing pupil is a separate mesh.
    m.add(new CylinderGeometry(1.75, 1.75, .5, detail ? 18 : 10), at(side * 5.1, 11.5, -1.95, 1, 1, 1, Math.PI / 2), dark);
    m.add(new TorusGeometry(1.85, .42, detail ? 8 : 5, detail ? 20 : 10), at(side * 5.1, 11.5, -2.15), warm);
    m.block(side * 5.4, 13.75, -2.35, 5.6, 1, 1.9, { roll: side * -.2, rough, tone: warm }); m.block(side * 9.2, 12.3, -2.1, 1.5, 3.4, 1.2, { roll: side * .12, rough });
    // Fangs, clear of the camera's path, and the cheeks' spirals.
    for (const [x, long, w] of [[5.6, 3.3, 1.15], [3.4, 1.5, .95], [1.2, 1.25, 1]] as const) m.block(side * x, Math.sqrt(GATE.opening ** 2 - x * x) + .55 - long / 2, -1.7, w, long, 1.1, { taperX: 1.7, taperZ: 1.5, tone: new Color(0xc9c6ab), moss: 0 });
    m.block(side * 7.6, -GATE.foot + 2.1, -2.2, 1.3, 4.4, 1.3, { taperX: .35, taperZ: .35, tone: new Color(0xc9c6ab), moss: .2 });
    if (detail) { m.add(new TorusGeometry(1.7, .34, 6, 18, 5), at(side * 12.2, 4.6, -2, 1, 1, 1, 0, side > 0 ? 0 : Math.PI), warm); m.add(new TorusGeometry(.75, .3, 6, 12), at(side * 12.2, 4.6, -2), warm); }
    m.add(new CylinderGeometry(1.5, 1.5, 1.1, detail ? 14 : 8), at(side * 14.1, 8.4, -1.5, 1, 1, 1, Math.PI / 2), warm); m.block(side * 14.1, 5.4, -1.7, 1, 4.2, .9, { rough });
    for (let i = 0; i < 4; i++) m.block(side * (1.5 + i * 2.5), 16.6 - i * .55, -.5, 1.7, 4.6 - i * .5, 1.1, { roll: side * -.14 * (i + .4), taperX: .7, rough, moss: 1 });
  }
  // Spout the water falls from, on either side.
  for (const side of [-1, 1]) { m.block(side * 13.4, 13.1, -1.5, 5, .7, 3.4, { rough }); for (const e of [-1, 1]) m.block(side * 13.4 + e * 2.2, 13.8, -1.5, .7, 1.3, 3.6, { rough, moss: 1 }); }
  m.block(0, 10.7, -2.5, 2.7, 2.8, 2, { taperX: .55, taperZ: .5, rough, tone: warm }); m.block(0, 13.9, -2.3, 2.3, 2.3, 1.5, { rough }); m.block(0, 9.45, -2.35, 4.2, .75, 1.5, { rough, tone: warm });
  return m.build();
}

/** A fallen head, taller than a person, looking up at whoever passes. */
export function headGeometry(detail: Detail): BufferGeometry {
  const m = new Mason(stream('HEAD', 'cosmetic:dark-forest:head:v1')), warm = new Color(0x97988a), n = detail === 2 ? 3 : detail ? 2 : 1;
  m.add(new IcosahedronGeometry(1.55, n), at(0, 1.7, 0, 1, 1.12, .92), STONE, .8, false);
  m.add(new CylinderGeometry(1.62, 1.5, .85, detail ? 20 : 9), at(0, 2.75, -.05, 1, 1, .95), warm, .9);
  for (const side of [-1, 1]) {
    m.add(new SphereGeometry(.36, 10, 7), at(side * .56, 1.95, 1.18, 1, .55, .6), new Color(0x5c6058)); m.block(side * .58, 2.28, 1.3, .95, .2, .4, { roll: side * -.1, tone: warm });
    m.block(side * 1.5, 1.7, .1, .34, 1.1, .8, { tone: warm });
  }
  m.block(0, 1.5, 1.42, .56, .85, .5, { taperX: .5, taperZ: .4, tone: warm }); m.block(0, .88, 1.3, 1.15, .22, .45, { tone: warm }); m.block(0, .64, 1.28, 1, .2, .42, { tone: warm });
  if (detail) for (let i = 0; i < 7; i++) { const a = (i / 6 - .5) * 2.4; m.block(Math.sin(a) * 1.6, 2.75, Math.cos(a) * 1.5, .3, .5, .2, { turn: a }); }
  return m.build();
}

/** Carved slab, broken column, and a stack of glyph blocks. */
export function stoneGeometry(variant: number, detail: Detail): BufferGeometry {
  const m = new Mason(stream(`STONE${variant}`, 'cosmetic:dark-forest:stone:v1')), rough = detail ? .07 : 0;
  if (variant === 0) {
    m.block(0, .22, 0, 2, .5, 1.5, { rough }); m.block(0, 2.1, 0, 1.45, 3.5, .62, { taperX: .92, rough });
    m.block(0, 3.95, 0, 1.6, .34, .8, { rough, moss: 1 });
    if (detail) { m.add(new TorusGeometry(.42, .1, 6, 14), at(0, 3, .34), STONE); for (const s of [-1, 1]) m.block(s * .18, 3.05, .34, .14, .12, .14, { tone: SHADE }); for (let i = 0; i < 8; i++) m.block((i % 2 - .5) * .6, 2.2 - Math.floor(i / 2) * .45, .33, .42, .32, .12, { rough: .04 }); }
  } else if (variant === 1) {
    for (let i = 0; i < 4; i++) m.add(new CylinderGeometry(.62, .66, .78, detail ? 14 : 8), at(Math.sin(i * 2.1) * .05, .5 + i * .8, 0, 1, 1, 1, 0, i * .6, i === 3 ? .16 : 0), STONE, .8);
    m.block(0, .12, 0, 1.9, .35, 1.9, { rough });
    if (detail) m.add(new CylinderGeometry(.62, .66, .8, 14), at(1.7, .5, .6, 1, 1, 1, 1.5, .8), STONE, .9);
  } else for (let i = 0; i < 3; i++) { m.block(Math.sin(i * 5) * .1, .55 + i * 1.02, 0, 1.3 - i * .12, 1, 1.2 - i * .1, { turn: i * .13, rough, moss: i === 2 ? 1 : .3 }); if (detail) m.block(Math.sin(i * 5) * .1, .55 + i * 1.02, .62 - i * .05, .7, .6, .14, { turn: i * .13 }); }
  return m.build();
}

const BARK = new Color(0x6b5a47), WET = new Color(0x3d4a2e);
/** Straight trunk up to the crown, held by wall-like roots. */
export function trunkGeometry(variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`trunk:${variant}`, 'cosmetic:dark-forest:model:v1'), rows = [-1.4, 0, .5, 1.1, 1.9, 3, 4.6, 7, 12, 22, 40], sides = [15, 30, 50][detail], fins = 5, phase = rng.range(0, 6);
  const reach = Array.from({ length: fins }, () => rng.range(.65, 1)), position: number[] = [], color: number[] = [], index: number[] = [], c = new Color();
  rows.forEach((y, row) => {
    for (let i = 0; i <= sides; i++) {
      const a = i / sides * Math.PI * 2, f = a / (Math.PI * 2) * fins, k = Math.round(f) % fins, near = Math.abs(f - Math.round(f)) * 2, fin = Math.max(0, 1 - near * 2.1);
      const spread = (TREE.roots - TREE.trunk) * reach[k] * Math.exp(-Math.max(0, y) / (1.5 + reach[k])) * fin ** .7;
      const r = TREE.trunk * (1 - .4 * Math.max(0, y) / 40) * (1 + .05 * Math.sin(a * 3 + y * .4 + phase)) + spread + (y < 0 ? .3 : 0), lean = Math.sin(y * .11 + phase) * .22 * Math.min(1, y / 8);
      position.push(Math.cos(a) * r + lean, y, Math.sin(a) * r); c.copy(BARK).lerp(WET, Math.max(0, .75 - y / 9) * (.6 + .4 * Math.sin(a + phase))).multiplyScalar((y < .6 ? .55 : .9) * (fin > 0 && fin < .4 && y < 4 ? .7 : 1) * (.93 + .1 * Math.sin(a * 11 + row)));
      color.push(c.r, c.g, c.b); if (row && i) { const v = row * (sides + 1) + i, w = v - sides - 1; index.push(w - 1, v - 1, w, v - 1, v, w); }
    }
  });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3));
  g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

const CROWN: readonly (readonly number[])[] = [[0, 6, 0, 6.6, 3.6, 6.4], [-4.2, 3.6, 2.2, 4.2, 2.6, 4], [4, 4.4, -2.4, 4.4, 2.8, 4.2], [.8, 9.8, 1.2, 4.6, 3, 4.4], [1.6, 2.6, 4.6, 3.6, 2.1, 3.4]];
/** Leaves only, its lowest point at the origin. */
export function crownGeometry(variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`crown:${variant}`, 'cosmetic:dark-forest:model:v1'), turn = variant * 2.1;
  const spots = CROWN.map(([x, y, z, rx, ry, rz]) => ({ c: new Vector3(x * Math.cos(turn) - z * Math.sin(turn), y, x * Math.sin(turn) + z * Math.cos(turn)), r: new Vector3(rx, ry, rz) }));
  if (!detail) {
    const position: number[] = [], color: number[] = [], c = new Color();
    spots.slice(0, 4).forEach(({ c: centre, r }, i) => { const g = new IcosahedronGeometry(1, 0), p = g.getAttribute('position');
      for (let v = 0; v < p.count; v++) { position.push(p.getX(v) * r.x + centre.x, p.getY(v) * r.y + centre.y, p.getZ(v) * r.z + centre.z); c.copy(GREENS[(i + variant) % 3]).multiplyScalar(.42 + .3 * (p.getY(v) * .5 + .5)); color.push(c.r, c.g, c.b); } g.dispose(); });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
  const mould = new Mould(), full = detail === 2;
  spots.forEach(({ c, r }, i) => {
    mould.blob(c, r.clone().multiplyScalar(.72), full ? 2 : 1, GREENS[(i + variant) % 3].clone().multiplyScalar(.55), rng);
    dress(mould, rng, c, r, full ? 58 : 20, full ? 2.9 : 3.8, GREENS[(i + variant) % 3], TREE.crown);
  });
  const dark = new Color(0x8d7c66);
  for (let i = 0; i < 4; i++) { const { c } = spots[i]; mould.tube(curve(new Vector3(0, -7, 0), c.clone().multiplyScalar(.8), new Vector3(0, -.6, 0), full ? 5 : 3), full ? [.75, .6, .46, .34, .22, .12] : [.7, .45, .28, .12], full ? 8 : 5, dark); }
  return mould.build();
}

/** Broad wet leaves, ferns and a spiky fan. Drawn on the leaf sheet, or as plain blades on Low. */
export function undergrowthGeometry(variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`growth:${variant}`, 'cosmetic:dark-forest:model:v1');
  if (!detail) {
    const position: number[] = [], color: number[] = [], c = new Color(), blades = variant === 1 ? 7 : 5;
    for (let i = 0; i < blades; i++) {
      const a = i * 2.399963, long = rng.range(1, 1.5), rise = variant === 2 ? 1.1 : .75, w = variant === 0 ? .42 : .2, o = [Math.cos(a), Math.sin(a)], p = (t: number, y: number, s: number): number[] => [o[0] * long * t - o[1] * w * s, y, o[1] * long * t + o[0] * w * s];
      c.copy(GREENS[i % 3]).multiplyScalar(.5 + .2 * rng.next()); for (const v of [p(0, 0, 0), p(.5, rise * .75, 1), p(1, rise * .55, 0), p(0, 0, 0), p(1, rise * .55, 0), p(.5, rise * .75, -1)]) { position.push(...v); color.push(c.r, c.g, c.b); }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
  const mould = new Mould(), full = detail === 2, count = (variant === 0 ? 8 : variant === 1 ? 12 : 10) * (full ? 1 : .7), root = new Vector3(0, -.05, 0);
  for (let i = 0; i < count; i++) {
    const long = rng.range(1, 1.55), heading = i * 2.399963;
    if (variant === 0) mould.arch(root, heading, long * 1.05, long * .72, 1.05 - i % 3 * .2, .82, ATLAS.leaf, GREENS[i % 3], rng.range(.75, 1.05), full ? 6 : 3);
    else mould.arch(root, heading, long, long * (variant === 1 ? .46 : .26), variant === 1 ? 1 - i % 3 * .22 : 1.5, variant === 1 ? .8 : .62, variant === 1 ? ATLAS.frond : ATLAS.leaf, GREENS[(i + variant) % 3], rng.range(.8, 1.05), full ? 5 : 3);
  }
  return mould.build();
}

/** Glowing toadstool, one metre tall. Bright where it is meant to shine. */
export function mushroomGeometry(variant: number, detail: Detail): BufferGeometry {
  const sides = [6, 10, 18][detail], profile: [number, number, number][] = [[.09, 0, .12], [.07, .3, .16], [.06, .66, .3], [.07, .7, .9], [.36 + variant * .05, .66 - variant * .04, 1], [.4 + variant * .05, .72, .75], [.3, .88 + variant * .05, .42], [.12, .98 + variant * .06, .3], [0, 1 + variant * .06, .28]];
  const position: number[] = [], color: number[] = [], index: number[] = [], cool = new Color(variant === 2 ? 0x74b8ff : 0x4dffc9);
  profile.forEach(([r, y, light], row) => { for (let i = 0; i <= sides; i++) { const a = i / sides * Math.PI * 2; position.push(Math.cos(a) * r, y, Math.sin(a) * r); color.push(cool.r * light, cool.g * light, cool.b * light); if (row && i) { const v = row * (sides + 1) + i, w = v - sides - 1; index.push(w - 1, v - 1, w, v - 1, v, w); } } });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

export const gemGeometry = (variant: number, detail: Detail): BufferGeometry => crystalCluster(stream(`gem:${variant}`, 'cosmetic:dark-forest:model:v1'), [4, 7, 11][detail]);

/** Dripstone: one unit tall, standing. Hanging ones are the same shape upside down. */
export function spikeGeometry(variant: number, detail: Detail): BufferGeometry {
  const rng = stream(`spike:${variant}`, 'cosmetic:dark-forest:model:v1'), sides = [5, 8, 14][detail], rows = [3, 6, 12][detail], position: number[] = [], color: number[] = [], index: number[] = [], bend = rng.range(-.05, .05), phase = rng.range(0, 6);
  for (let row = 0; row <= rows; row++) for (let i = 0; i <= sides; i++) {
    const t = row / rows, a = i / sides * Math.PI * 2, r = (.26 * (1 - t) ** 1.35 + .03 * Math.exp(-t * 14)) * (1 + (detail ? .13 : 0) * Math.sin(t * 23 + phase) + .12 * Math.sin(a * 3 + phase)) + (row === rows ? 0 : .012);
    position.push(Math.cos(a) * r + bend * t, t, Math.sin(a) * r); const light = .5 + .45 * t; color.push(.62 * light, .57 * light, .55 * light);
    if (row && i) { const v = row * (sides + 1) + i, w = v - sides - 1; index.push(w - 1, v - 1, w, v - 1, v, w); }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

const RUST = new Color(0x7a4a2e), IRON = new Color(0x4b4d50), TIMBER = new Color(0x7a5c3d);
/** Ore cart on four wheels, along Z. */
export function cartGeometry(full: boolean, detail: Detail): BufferGeometry {
  const m = new Mason(stream('CART', 'cosmetic:dark-forest:cart:v1')), plain = { moss: 0 };
  for (const s of [-1, 1]) { m.block(s * .62, 1.02, 0, .1, .95, 1.9, { ...plain, tone: TIMBER, roll: s * -.16 }); m.block(0, 1.02, s * .95, 1.35, .95, .1, { ...plain, tone: TIMBER, lean: s * .16 }); m.block(s * .72, 1.5, 0, .12, .1, 2.2, { ...plain, tone: RUST }); m.block(0, 1.5, s * 1.05, 1.5, .1, .12, { ...plain, tone: RUST });
    for (const e of [-1, 1]) { m.add(new CylinderGeometry(.27, .27, .1, detail ? 14 : 8), at(s * .56, .27, e * .55, 1, 1, 1, 0, 0, Math.PI / 2), IRON); m.block(s * .74, 1.02, e * .5, .06, 1, .12, { ...plain, tone: RUST, roll: s * -.16 }); } }
  m.block(0, .52, 0, 1.15, .12, 1.8, { ...plain, tone: TIMBER }); for (const e of [-1, 1]) m.block(0, .28, e * .55, 1.1, .08, .08, { ...plain, tone: IRON });
  if (full) for (let i = 0; i < (detail ? 16 : 7); i++) { const { rng } = m, s = rng.range(.17, .34); m.add(new IcosahedronGeometry(s, 0), at(rng.range(-.42, .42), 1.42 + rng.range(-.05, .2), rng.range(-.7, .7), 1, .8, 1, rng.range(0, 3), rng.range(0, 3)), new Color(i % 3 ? 0x5a5660 : 0xbfe9f5)); }
  return m.build();
}

/** Post with an iron bowl for a flame, 2.6 m tall. */
export function torchGeometry(detail: Detail): BufferGeometry {
  const m = new Mason(stream('TORCH', 'cosmetic:dark-forest:torch:v1')); m.block(0, .2, 0, 1, .4, 1); m.block(0, 1.15, 0, .5, 1.7, .5, { taperX: .8, taperZ: .8 });
  m.block(0, 2.08, 0, .8, .22, .8); m.add(new CylinderGeometry(.52, .28, .38, detail ? 12 : 7), at(0, 2.36, 0), IRON); return m.build();
}
