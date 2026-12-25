/**
 * Where everything in Space hangs. Pure numbers, no renderer.
 *
 * The camera follows the marbles from above and behind, so it looks 20 to 40
 * degrees DOWN for the whole race. Sights placed around the course at random are
 * mostly over its head. Here every sight is chosen by trying places in front of
 * the camera at the moment it should be seen, and keeping the one that is in
 * the picture longest, uncovered and lit.
 */
import { stream, type Rng } from '@shared/rng.ts';
import type { SceneryCourse } from './WorldLayout.ts';

export interface Point { x: number; y: number; z: number }
export type PlanetKind = 'terran' | 'gas' | 'lava' | 'ice' | 'moon' | 'desert';
export type SightKind = PlanetKind | 'ringed' | 'sun' | 'black-hole' | 'galaxy' | 'supernova' | 'pulsar' | 'station';
export interface Sight extends Point {
  /** The first is the great planet the race flies over. */
  role: 'host' | 'sight'; kind: SightKind; radius: number;
  /** Rings, discs and beams included: the course stays outside it. */
  envelope: number;
  /** Axis of its rings, disc or spin. */
  axis: Point; seed: number; phase: number; hue: number;
}
export interface Rock extends Point { size: number; variant: number; axis: Point; spin: number; phase: number; ore: 0 | 1 | 2 }
export type Visitor = 'astronauta' | 'marciano' | 'laika' | 'robot' | 'pulpo';
export interface Berth extends Point { kind: Visitor; s: number; turn: number; scale: number; phase: number }
export interface Flightline { from: Point; to: Point; phase: number; period: number; size: number; kind: 'comet' | 'rocket' | 'saucer' }
export interface SpaceLayout {
  sights: Sight[]; rocks: Rock[]; berths: Berth[]; lines: Flightline[];
  /** Directions of the coloured clouds painted on the sky, and the pole of the Milky Way. */
  clouds: (Point & { size: number })[]; pole: Point;
  dust: Point[]; gate: Point & { dir: Point; radius: number };
}

const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k, z: a.z + b.z * k });
const sub = (a: Point, b: Point): Point => add(a, b, -1);
const dot = (a: Point, b: Point): number => a.x * b.x + a.y * b.y + a.z * b.z;
const long = (a: Point): number => Math.hypot(a.x, a.y, a.z);
const unit = (a: Point): Point => { const l = long(a) || 1; return { x: a.x / l, y: a.y / l, z: a.z / l }; };
const cross = (a: Point, b: Point): Point => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

/** What the follow camera sees at one point of the course. `HALF` is half its view, in units of depth. */
export interface View { at: number; eye: Point; forward: Point; right: Point; up: Point }
const HALF = Math.tan(29 * Math.PI / 180), WIDE = 16 / 9;
export function courseViews(course: SceneryCourse, count = 30): View[] {
  return Array.from({ length: count }, (_, i) => {
    const s = 4 + (course.finishS - 6) * i / (count - 1), f = course.table.frameAt(Math.max(0, s - 8.5)), eye = add(add(f.p, f.d, -4.4), f.t, -1.6 - Math.max(0, 8.5 - s));
    const forward = unit(sub(course.table.frameAt(Math.min(course.total, s + 3.5)).p, eye)), right = unit(cross(forward, { x: 0, y: 1, z: 0 })); return { at: s / course.finishS, eye, forward, right, up: cross(right, forward) }; });
}
/** Position in the picture, where 1 is its top and bottom edge, with depth; null behind the camera. */
export function seen(view: View, p: Point): { x: number; y: number; depth: number } | null {
  const to = sub(p, view.eye), depth = dot(to, view.forward); return depth < 1 ? null : { x: dot(to, view.right) / depth / HALF, y: dot(to, view.up) / depth / HALF, depth };
}

interface Wish { kind: SightKind; at: number; radius: number; envelope: number; depth: readonly [number, number]; spread: number }
/** The tour, in order of travel. Bigger things are placed first, so smaller ones fill the gaps. */
const tour = (rng: Rng): Wish[] => {
  const worlds = rng.shuffle<PlanetKind>(['lava', 'ice', 'desert', 'terran']);
  return [
    { kind: 'black-hole', at: .7, radius: 34, envelope: 9, depth: [520, 760], spread: .2 },
    { kind: 'ringed', at: .3, radius: 78, envelope: 2.5, depth: [430, 640], spread: .2 },
    { kind: 'galaxy', at: .88, radius: 620, envelope: 1.05, depth: [2100, 2700], spread: .3 },
    { kind: 'supernova', at: .5, radius: 210, envelope: 1.1, depth: [1300, 1700], spread: .22 },
    { kind: 'station', at: .06, radius: 24, envelope: 1.5, depth: [70, 120], spread: .1 },
    { kind: 'moon', at: .1, radius: 26, envelope: 1.25, depth: [230, 340], spread: .16 },
    { kind: worlds[0], at: .45, radius: 40, envelope: 1.3, depth: [300, 460], spread: .16 }, { kind: worlds[1], at: .82, radius: 46, envelope: 1.3, depth: [320, 500], spread: .16 },
    { kind: 'pulsar', at: .58, radius: 7, envelope: 13, depth: [420, 640], spread: .2 }, { kind: worlds[2], at: .2, radius: 30, envelope: 1.3, depth: [380, 620], spread: .2 }, { kind: 'moon', at: .74, radius: 15, envelope: 1.3, depth: [200, 340], spread: .16 },
  ];
};

export function buildSpaceLayout(course: SceneryCourse, seed: string): SpaceLayout {
  const rng = stream(seed, 'cosmetic/space-tour-v2'), views = courseViews(course), count = Math.ceil(course.total / 3) + 1, track = Array.from({ length: count }, (_, i) => course.table.frameAt(i / (count - 1) * course.total).p);
  const nearest = (p: Point): number => { let best = Infinity; for (const q of track) best = Math.min(best, (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2); return Math.sqrt(best); };
  const sights: Sight[] = [], middle = views[views.length >> 1];
  const place = (view: View, x: number, y: number, depth: number): Point => add(add(add(view.eye, view.forward, depth), view.right, x * HALF * depth), view.up, y * HALF * depth);
  const axis = (lean: number): Point => unit({ x: rng.range(-lean, lean), y: 1, z: rng.range(-lean, lean) });
  const finish = (role: Sight['role'], kind: SightKind, p: Point, radius: number, envelope: number, lean: number): Sight => ({ role, kind, ...p, radius, envelope, axis: axis(lean), seed: rng.range(0, 100), phase: rng.range(0, 6.283), hue: rng.next() });

  // ---- the great planet. What makes it beautiful is its edge, so its edge is what should cross the picture.
  let host: Sight | null = null, best = -Infinity; const hostKind = rng.pick<PlanetKind>(['terran', 'terran', 'gas', 'ice', 'desert']);
  for (let i = 0; i < 260; i++) {
    const view = views[rng.int(views.length)], radius = rng.range(330, 460), depth = radius * rng.range(1.75, 2.35), p = place(view, rng.range(-1.7, 1.7), rng.range(-1.6, -.1), depth); let score = 0;
    for (const v of views) { const q = seen(v, p); if (!q) continue; const size = radius / q.depth / HALF, edge = Math.hypot(q.x, q.y + .1) - size; score += Math.exp(-((edge - .35) ** 2) / .28) - (edge < -.9 ? .6 : 0); }
    if (score > best && nearest(p) > radius * 1.12 + 40) { best = score; host = finish('host', hostKind, p, radius, radius * 1.08, .5); }
  }
  if (host) {
    // Its equator faces the race: seen from above a pole, an ocean world is one white cap.
    const at = host, face = unit(views.reduce((sum, v) => add(sum, unit(sub(v.eye, at))), { x: 0, y: 0, z: 0 })), side = unit(cross(face, middle.up)), up = cross(side, face), roll = rng.range(-.55, .55);
    host.axis = unit(add(add({ x: face.x * .16, y: face.y * .16, z: face.z * .16 }, up, Math.cos(roll)), side, Math.sin(roll))); sights.push(host);
  }

  // ---- the sun: in the picture now and then, and never behind the great planet's back
  const lit = (p: Point, sun: Point): number => { let sum = 0; for (const v of views) sum += .5 + .5 * dot(unit(sub(sun, p)), unit(sub(v.eye, p))); return sum / views.length; };
  let sun: Point = add(middle.eye, { x: 300, y: 500, z: 200 }); best = -Infinity;
  for (let i = 0; i < 260; i++) {
    const view = views[rng.int(views.length)], p = place(view, rng.range(-1.9, 1.9), rng.range(-.2, 1.5), rng.range(900, 1500)); if (nearest(p) < 380 || (host && long(sub(p, host)) < host.radius + 420)) continue;
    let shown = 0; for (const v of views) { const q = seen(v, p); if (q && Math.abs(q.x) < WIDE && Math.abs(q.y) < 1 && !(host && hidden(v, p, host))) shown++; }
    const share = shown / views.length, score = (host ? 1.6 - Math.abs(lit(host, p) - .7) * 4 : 1) - Math.abs(share - .3) * 1.6; if (score > best) { best = score; sun = p; }
  }
  sights.push(finish('sight', 'sun', sun, 62, 330, .4));

  for (const wish of tour(rng)) {
    let choice: Sight | null = null, top = -Infinity; const envelope = wish.radius * wish.envelope;
    const close = views.filter((v) => Math.abs(v.at - wish.at) < wish.spread + .04);
    for (let i = 0; i < 150; i++) {
      const view = close[rng.int(close.length)], side = rng.chance(.5) ? 1 : -1, p = place(view, side * rng.range(.25, 1.25), rng.range(-.15, .82), rng.range(...wish.depth)); let score = 0, shown = 0, open = 0;
      for (const v of views) {
        const q = seen(v, p); if (!q || Math.abs(q.x) > WIDE + .1 || Math.abs(q.y) > 1.05) continue;
        const size = envelope / q.depth / HALF, when = Math.exp(-(((v.at - wish.at) / wish.spread) ** 2)), upright = Math.abs(q.x) < .52 ? 1.35 : 1;
        let clear = 1; for (const other of sights) { const o = seen(v, other); if (!o) continue; const reach = other.radius * (other.role === 'host' ? 1 : 1.3) / o.depth / HALF, gap = Math.hypot(o.x - q.x, o.y - q.y) - reach - size * .8; if (gap < 0) clear = Math.min(clear, other.role === 'host' ? (o.depth < q.depth ? 0 : .75) : Math.max(0, 1 + gap / (size * .8))); }
        shown++; open += clear; score += (.25 + when) * upright * clear * Math.min(1, size * 5);
      }
      if (shown) score *= Math.min(1, (open / shown) ** 2 * 1.4);
      if (['terran', 'gas', 'lava', 'ice', 'moon', 'desert', 'ringed'].includes(wish.kind)) score *= .35 + lit(p, sun);
      if (score <= top || nearest(p) < envelope + 26 || sights.some((o) => long(sub(o, p)) < o.envelope * (o.kind === 'sun' ? .6 : 1) + envelope * .8 + 8)) continue;
      top = score; choice = finish('sight', wish.kind, p, wish.radius * rng.range(.88, 1.12), envelope * 1.12, wish.kind === 'galaxy' ? 1.1 : wish.kind === 'black-hole' ? .35 : .55);
    }
    if (choice) {
      // A disc seen flat on is a circle and seen edge on is a line. Lean it towards the camera until it is neither.
      if (choice.kind === 'galaxy' || choice.kind === 'ringed' || choice.kind === 'black-hole') { const v = views.reduce((a, b) => Math.abs(a.at - wish.at) < Math.abs(b.at - wish.at) ? a : b), back = unit(sub(v.eye, choice)), lift = choice.kind === 'galaxy' ? .78 : choice.kind === 'ringed' ? .34 : .17, roll = rng.range(-.5, .5); choice.axis = unit(add(add({ x: back.x * lift, y: back.y * lift, z: back.z * lift }, v.up, Math.cos(roll)), v.right, Math.sin(roll))); }
      sights.push(choice);
    }
  }

  // ---- a belt of asteroids the track dives through
  const rocks: Rock[] = [], stones = stream(seed, 'cosmetic/space-belt-v2'), spots = new Set<string>(); for (const q of track) spots.add(`${Math.floor(q.x / 24)}:${Math.floor(q.y / 24)}:${Math.floor(q.z / 24)}`);
  const from = .16, to = .5, station = sights.find((o) => o.kind === 'station');
  for (let i = 0; i < 1400 && rocks.length < 460; i++) {
    const far = stones.next(), s = course.finishS * (from + (to - from) * stones.next()), f = course.table.frameAt(s), a = stones.range(0, 6.283), off = 9 + far * far * 88, size = stones.next() ** 3 * (off < 24 ? 2.4 : off < 48 ? 5 : 11) + .3, p = add(add(f.p, f.side, Math.cos(a) * off), f.d, Math.sin(a) * off);
    if (nearest(p) < size * 1.35 + 6.4 || (station && long(sub(station, p)) < station.envelope + size)) continue;
    rocks.push({ ...p, size, variant: stones.int(4), axis: unit({ x: stones.range(-1, 1), y: stones.range(-1, 1), z: stones.range(-1, 1) }), spin: stones.range(.05, .5) / Math.max(1, size * .5), phase: stones.range(0, 6.283), ore: stones.chance(.12) ? (stones.chance(.5) ? 1 : 2) : 0 });
  }

  // ---- visitors, on little rocks of their own beside the track
  const berths: Berth[] = [], guests = stream(seed, 'cosmetic/space-visitors-v2'), order = guests.shuffle<Visitor>(['astronauta', 'marciano', 'laika', 'robot', 'pulpo']);
  for (let s = 14 + guests.range(0, 6), n = 0; s < course.finishS; s += guests.range(20, 27)) {
    const f = course.table.frameAt(s), first = guests.chance(.5) ? 1 : -1;
    for (const [side, off] of [[first, 6.4], [-first, 6.4], [first, 7.6], [-first, 7.6]] as const) {
      const l = Math.hypot(f.side.x, f.side.z) || 1, p = { x: f.p.x + f.side.x / l * side * off, y: f.p.y - .9, z: f.p.z + f.side.z / l * side * off };
      if (nearest(p) < 5.6 || rocks.some((r) => long(sub(r, p)) < r.size * 1.4 + 3)) continue;
      const look = course.table.frameAt(Math.max(0, s - 3.5)).p; berths.push({ ...p, kind: order[n++ % order.length], s, turn: Math.atan2(look.x - p.x, look.z - p.z), scale: guests.range(.92, 1.12), phase: guests.range(0, 6.283) }); break;
    }
  }

  // ---- traffic: comets far away, rockets and saucers near, each crossing the picture where the race will be
  const lines: Flightline[] = [];
  for (let i = 0; i < 13; i++) {
    const kind = i < 4 ? 'comet' as const : i < 9 ? 'rocket' as const : 'saucer' as const, near = kind === 'comet' ? 420 : 62, reach = kind === 'comet' ? 520 : 150;
    for (let tries = 0; tries < 30; tries++) {
      const view = views[Math.min(views.length - 1, Math.floor((i * .618 % 1) * views.length))], depth = near * rng.range(1, 1.9), a = place(view, rng.range(-.7, .7), rng.range(.05, .75), depth), way = unit(add(add({ x: 0, y: 0, z: 0 }, view.right, rng.chance(.5) ? 1 : -1), view.up, rng.range(-.35, .35)));
      const p = add(a, way, -reach), q = add(a, way, reach); let clear = true; for (let k = 0; k <= 12 && clear; k++) clear = nearest(add(p, sub(q, p), k / 12)) > (kind === 'comet' ? 60 : 17); if (!clear) continue;
      lines.push({ kind, from: p, to: q, phase: rng.next(), period: kind === 'comet' ? rng.range(26, 40) : rng.range(9, 17), size: kind === 'comet' ? rng.range(5, 9) : rng.range(1.3, 2.4) }); break;
    }
  }

  // ---- specks close to the track: nothing else shows how fast the marbles go
  const dust: Point[] = [], specks = stream(seed, 'cosmetic/space-dust-v2');
  for (let i = 0; i < 520; i++) { const f = course.table.frameAt(course.total * specks.next()), a = specks.range(0, 6.283), off = 3.6 + specks.next() ** 1.6 * 26; dust.push(add(add(f.p, f.side, Math.cos(a) * off), f.d, Math.sin(a) * off)); }

  const cloudAt = (at: number, x: number, y: number, size: number): Point & { size: number } => { const v = views[Math.round(at * (views.length - 1))]; return { ...unit(sub(place(v, x, y, 1000), v.eye)), size }; };
  const clouds = [cloudAt(.12, -.7, .4, .5), cloudAt(.4, .5, .3, .7), cloudAt(.55, -.4, .1, .62), cloudAt(.8, .8, .35, .55), cloudAt(.95, -.6, .3, .6)], v = middle;
  const roll = rng.range(-.9, .9), end = course.table.frameAt(course.total);
  // The Milky Way runs across the picture, leaning.
  return { sights, rocks, berths, lines, clouds, dust, pole: unit(add(add({ x: 0, y: 0, z: 0 }, v.up, Math.cos(roll)), v.right, Math.sin(roll))), gate: { ...add(end.p, end.t, 9), dir: end.t, radius: 6.2 } };
}
function hidden(view: View, p: Point, by: Sight): boolean { const a = seen(view, p), b = seen(view, by); return !!a && !!b && b.depth < a.depth && Math.hypot(a.x - b.x, a.y - b.y) < by.radius / b.depth / HALF; }
