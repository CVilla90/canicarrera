/**
 * The shape of the cave under the Dark Forest. Pure data, no three.js.
 *
 * A cave has to follow whatever course the race drew: bends, spirals and
 * stretches that pass under themselves. So it is not modelled, it is dug. Every
 * couple of metres of track hollows out a rounded room, the rooms are joined in
 * a coarse grid of distances to rock, and the wall is the surface where that
 * distance is zero. Anything placed in the cave asks the same grid where the
 * floor, roof and walls are.
 */
import { stream } from '@shared/rng.ts';
import { CAVE, headingAt, roofUnder, type ForestPlan, type ForestPoint } from '@shared/darkForest.ts';

export interface CaveRoom {
  s: number; x: number; y: number; z: number;
  radius: number; roof: number; floor: number;
  /** Horizontal direction of travel. */
  hx: number; hz: number;
}
export interface CaveMouth { s: number; x: number; y: number; z: number; hx: number; hz: number }

/** Side of the track the underground stream runs on; the old railway takes the other. */
export const STREAM_OFFSET = 8.6;
const STREAM_BED = 1.5;

export function planRooms(points: readonly ForestPoint[], plan: ForestPlan, finishS: number, seed: string): { rooms: CaveRoom[]; mouth: CaveMouth; chambers: CaveRoom[] } | null {
  if (!plan.cave) return null;
  const { mouthS, roof } = plan.cave, rng = stream(seed, 'cosmetic:dark-forest:cave:v1'), phase = rng.range(0, 20);
  const forest = points.filter((p) => p.s < mouthS), rooms: CaveRoom[] = [];
  const first = points.findIndex((p) => p.s >= mouthS), h = headingAt(points, first);
  const mouth: CaveMouth = { s: mouthS, x: points[first].x, y: points[first].y, z: points[first].z, hx: h.x, hz: h.z };
  for (let i = first; i < points.length; i++) {
    const p = points[i], next = points[Math.min(points.length - 1, i + 1)], heading = headingAt(points, i), into = p.s - mouthS;
    for (const half of i === points.length - 1 ? [0] : [0, .5]) {
      const x = p.x + (next.x - p.x) * half, y = p.y + (next.y - p.y) * half, z = p.z + (next.z - p.z) * half;
      // Narrow behind the wall, then breathing in and out.
      const open = Math.min(1, into / 18), wave = Math.sin(into * .085 + phase) * .5 + .5;
      rooms.push({ s: p.s, x, y, z, hx: heading.x, hz: heading.z, floor: CAVE.floor,
        radius: 9.5 + (CAVE.radius - 9.5 - 1.2 + wave * 2.4) * open, roof: Math.min(roof, 9.5 + (CAVE.roof - 9.5) * open * (.55 + .45 * wave)) });
    }
  }
  // Two side chambers where nothing overhead forbids them. The small temples go here.
  const chambers: CaveRoom[] = [];
  for (let tries = 0; tries < 40 && chambers.length < 2; tries++) {
    const room = rooms[rng.int(rooms.length)], side = rng.chance(.5) ? 1 : -1, radius = 15.5;
    if (room.s < mouthS + 34 || room.s > finishS - 34 || chambers.some((c) => Math.abs(c.s - room.s) < 40)) continue;
    const c: CaveRoom = { ...room, x: room.x - room.hz * side * 11, z: room.z + room.hx * side * 11, radius, roof: Math.min(roof, 15) };
    if (forest.some((q) => roofUnder(q, c, radius) < c.roof)) continue;
    chambers.push(c);
  }
  const last = points[points.length - 1], end = headingAt(points, points.length - 1, 4), hall = Math.min(roof, CAVE.hallRoof);
  const halls: CaveRoom[] = [];
  for (const q of points) if (q.s > finishS - 16 && q.s < last.s) halls.push({ ...q, hx: end.x, hz: end.z, radius: 17 + 5 * Math.min(1, (q.s - finishS + 16) / 14), roof: hall * .9, floor: CAVE.floor });
  for (const ahead of [0, 6, 12]) halls.push({ s: last.s, x: last.x + end.x * ahead, y: last.y, z: last.z + end.z * ahead, hx: end.x, hz: end.z, radius: 23.5, roof: hall, floor: CAVE.floor });
  return { rooms: [...rooms, ...chambers, ...halls], mouth, chambers };
}

const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
/** Rock is lumpy at two sizes. Between -1 and 1. */
export const lumps = (x: number, y: number, z: number, p: number): number =>
  Math.sin(x * .31 + p) * Math.sin(z * .27 - p * .7 + y * .12) * .5 + Math.sin(x * .73 + y * .61 + p * 1.7) * Math.sin(z * .69 - y * .43) * .33
  + Math.sin((x + z) * 1.31 + y * 1.1) * .17;

export class Cavern {
  readonly positions: Float32Array; readonly normals: Float32Array; readonly indices: Uint32Array;
  readonly cell: number;
  private readonly field: Float32Array;
  private readonly size: readonly [number, number, number];
  private readonly origin: readonly [number, number, number];

  constructor(readonly rooms: readonly CaveRoom[], readonly mouth: CaveMouth, seed: string, streamSide: number) {
    const pad = 5, low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (const r of rooms) {
      const reach = r.radius + pad;
      [r.x - reach, r.y - r.floor - pad, r.z - reach].forEach((v, i) => { low[i] = Math.min(low[i], v); });
      [r.x + reach, r.y + r.roof + pad, r.z + reach].forEach((v, i) => { high[i] = Math.max(high[i], v); });
    }
    const volume = (high[0] - low[0]) * (high[1] - low[1]) * (high[2] - low[2]);
    const cell = this.cell = Math.max(1.6, Math.cbrt(volume / 1.5e6));
    const n = [0, 1, 2].map((i) => Math.ceil((high[i] - low[i]) / cell) + 1) as [number, number, number];
    this.size = n; this.origin = [low[0], low[1], low[2]];
    const field = this.field = new Float32Array(n[0] * n[1] * n[2]).fill(6);
    for (const r of rooms) {
      const reach = r.radius * 1.12 + 1, under = r.floor * 1.5, nearMouth = r.s - mouth.s < 45;
      const x0 = Math.max(0, Math.floor((r.x - reach - low[0]) / cell)), x1 = Math.min(n[0] - 1, Math.ceil((r.x + reach - low[0]) / cell));
      const y0 = Math.max(0, Math.floor((r.y - r.floor - 3.5 - low[1]) / cell)), y1 = Math.min(n[1] - 1, Math.ceil((r.y + r.roof * 1.12 + 1 - low[1]) / cell));
      const z0 = Math.max(0, Math.floor((r.z - reach - low[2]) / cell)), z1 = Math.min(n[2] - 1, Math.ceil((r.z + reach - low[2]) / cell));
      for (let k = z0; k <= z1; k++) for (let i = x0; i <= x1; i++) {
        const x = low[0] + i * cell, z = low[2] + k * cell, dx = x - r.x, dz = z - r.z, flat = (dx * dx + dz * dz) / (r.radius * r.radius);
        if (flat > 1.35) continue;
        const lateral = (-dx * r.hz + dz * r.hx) * streamSide, bed = STREAM_BED * smooth(1 - Math.abs(lateral - STREAM_OFFSET) / 4.2);
        const wall = nearMouth ? -((x - mouth.x) * mouth.hx + (z - mouth.z) * mouth.hz) - 1.2 : -Infinity;
        for (let j = y0; j <= y1; j++) {
          const y = low[1] + j * cell, dy = y - r.y, tall = dy > 0 ? r.roof : under, e = Math.sqrt(flat + dy * dy / (tall * tall));
          const d = Math.max((e - 1) * Math.min(r.radius, tall), -r.floor - bed - dy, wall), at = (k * n[1] + j) * n[0] + i;
          if (d < field[at]) field[at] = d;
        }
      }
    }
    // Lumps grow into the passage by at most a metre, so the camera's room stays open.
    const p = stream(seed, 'cosmetic:dark-forest:rock:v1').range(0, 50);
    for (let k = 0, at = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++, at++) if (field[at] < 5.9 && field[at] > -5)
      field[at] += lumps(low[0] + i * cell, low[1] + j * cell, low[2] + k * cell, p) * 1.5 - .5;
    const mesh = this.skin(); this.positions = mesh.positions; this.normals = mesh.normals; this.indices = mesh.indices;
  }

  /** Metres to rock, negative in the open. Smooth between grid points. */
  at(x: number, y: number, z: number): number {
    const [nx, ny, nz] = this.size, gx = (x - this.origin[0]) / this.cell, gy = (y - this.origin[1]) / this.cell, gz = (z - this.origin[2]) / this.cell;
    const i = Math.floor(gx), j = Math.floor(gy), k = Math.floor(gz);
    if (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1) return 6;
    const u = gx - i, v = gy - j, w = gz - k, f = this.field, a = (k * ny + j) * nx + i, b = a + nx, c = a + nx * ny, d = c + nx;
    const mix = (q: number): number => f[q] + (f[q + 1] - f[q]) * u;
    const front = mix(a) + (mix(b) - mix(a)) * v, back = mix(c) + (mix(d) - mix(c)) * v;
    return front + (back - front) * w;
  }

  /** Walks from an open point until it meets rock. Null when it starts inside rock or never arrives. */
  reach(x: number, y: number, z: number, dx: number, dy: number, dz: number, limit = 45): number | null {
    if (this.at(x, y, z) >= 0) return null;
    for (let t = .5; t < limit; t += .5) if (this.at(x + dx * t, y + dy * t, z + dz * t) >= 0) {
      let a = t - .5, b = t; for (let i = 0; i < 5; i++) { const m = (a + b) / 2; if (this.at(x + dx * m, y + dy * m, z + dz * m) >= 0) b = m; else a = m; }
      return b;
    }
    return null;
  }
  floorAt(x: number, from: number, z: number): number | null { const t = this.reach(x, from, z, 0, -1, 0); return t === null ? null : from - t; }
  roofAt(x: number, from: number, z: number): number | null { const t = this.reach(x, from, z, 0, 1, 0); return t === null ? null : from + t; }

  /** Out of the rock, towards the open. */
  normalAt(x: number, y: number, z: number): [number, number, number] {
    const e = this.cell * .6, a = this.at(x - e, y, z) - this.at(x + e, y, z), b = this.at(x, y - e, z) - this.at(x, y + e, z), c = this.at(x, y, z - e) - this.at(x, y, z + e);
    const l = Math.hypot(a, b, c) || 1; return [a / l, b / l, c / l];
  }

  /** One vertex per grid cell the wall passes through, joined into quads. */
  private skin(): { positions: Float32Array; normals: Float32Array; indices: Uint32Array } {
    const [nx, ny, nz] = this.size, f = this.field, { cell } = this, [ox, oy, oz] = this.origin, id = new Int32Array(nx * ny * nz).fill(-1);
    const p: number[] = [], normal: number[] = [], index: number[] = [], step = [1, nx, nx * ny];
    const corner = [0, step[0], step[1], step[1] + 1, step[2], step[2] + 1, step[2] + step[1], step[2] + step[1] + 1];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const at = (k * ny + j) * nx + i; let inside = 0;
      for (const c of corner) if (f[at + c] < 0) inside++;
      if (inside === 0 || inside === 8) continue;
      let x = 0, y = 0, z = 0, hits = 0;
      for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) {
        if (a & bit) continue; const b = a | bit, fa = f[at + corner[a]], fb = f[at + corner[b]];
        if (fa < 0 === fb < 0) continue; const t = fa / (fa - fb); hits++;
        x += (a & 1) + (bit === 1 ? t : 0); y += (a >> 1 & 1) + (bit === 2 ? t : 0); z += (a >> 2 & 1) + (bit === 4 ? t : 0);
      }
      id[at] = p.length / 3; const wx = ox + (i + x / hits) * cell, wy = oy + (j + y / hits) * cell, wz = oz + (k + z / hits) * cell;
      p.push(wx, wy, wz); normal.push(...this.normalAt(wx, wy, wz));
    }
    // The room is cut flat at the wall around the mouth. That cut is the way in, not a surface.
    const cap = (v: number): boolean => { const x = p[v * 3] - this.mouth.x, y = p[v * 3 + 1] - this.mouth.y, z = p[v * 3 + 2] - this.mouth.z;
      return x * this.mouth.hx + z * this.mouth.hz < -.45 && Math.hypot(x, y, z) < 24; };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const at = (k * ny + j) * nx + i, here = f[at] < 0;
      for (let axis = 0; axis < 3; axis++) {
        if (here === f[at + step[axis]] < 0) continue;
        const u = step[(axis + 1) % 3], v = step[(axis + 2) % 3], a = id[at], b = id[at - u], c = id[at - u - v], d = id[at - v];
        if (a < 0 || b < 0 || c < 0 || d < 0 || [a, b, c, d].every(cap)) continue;
        if (here) index.push(a, c, b, a, d, c); else index.push(a, b, c, a, c, d);
      }
    }
    return { positions: new Float32Array(p), normals: new Float32Array(normal), indices: new Uint32Array(index) };
  }
}
