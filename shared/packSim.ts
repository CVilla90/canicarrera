/**
 * The pack simulator: marbles move across the track, touch, and overtake.
 *
 * Version 1 gave every marble a fixed side for the whole race, so nobody could
 * pass the marble ahead on their own side and the front row always won. Here a
 * marble has a real place across the track. What happens in a race:
 *
 *   - the leader pushes the air, whoever follows closely rolls in its shelter
 *     and closes in (`shelter`);
 *   - a marble held up behind another moves to the side with room and goes by
 *     (`chooseLine`);
 *   - a bend throws marbles outwards, and the inside of a bend is shorter;
 *   - contacts are between round bodies, so a hit from behind and off centre
 *     pushes sideways too, and marbles never sink into each other.
 *
 * SAME RESULT EVERYWHERE. Contacts amplify tiny differences, and `Math.sin`,
 * `Math.pow` or `Math.exp` may differ in the last digit between browsers. So the
 * course is first resampled into a table of rounded numbers, and after that the
 * integrator only uses + - * / and sqrt, which are exact everywhere.
 */
import { PHYSICS, type RaceSpec } from './spec.ts';
import { SIM_STREAMS, stream, type Rng } from './rng.ts';
import type { ArcTable } from './curve.ts';
import type { Track } from './track.ts';
import {
  COLLIDE_COOLDOWN, COLLIDE_LOUD_SPEED, COLLIDE_MIN_SPEED, COUNTDOWN, MAX_EVENTS,
  RaceSim, type MarbleState, type SimOptions,
} from './raceSim.ts';
import { clamp } from './vec3.ts';

/** These ARE simulation version 3. Changing one changes every race made with it. */
export const PACK = {
  /** Spacing of the resampled course, metres. */
  tableStep: 0.5,
  /** The bend is averaged over this many table steps, each way. */
  bendReach: 3,
  /** Marbles look around and decide once every this many steps (30 times a second). */
  thinkEvery: 4,
  /** The highest a marble rides up either side, radians from the bottom. */
  maxAngle: 1.34,
  /** Angle of the two starting columns. */
  gridAngle: 0.68,
  /** Distance between starting rows, metres. */
  gridRow: 0.8,
  /** How strongly the sides send a marble back, as a share of a full bowl. */
  bowl: 0.24,
  /** Sideways friction, 1/s. */
  sideDrag: 7,
  /** Bounce off the edge. */
  edgeBounce: 0.3,
  /** Bounce between marbles. Lower than v1: a pack jostles, it does not ping. */
  bounce: 0.25,
  /** Air drag saved right behind another marble. */
  shelter: 0.6,
  /** Full up to this distance and gone at `shelterReach`, metres. */
  shelterFull: 16, shelterReach: 45,
  /** Width of it: 1 ends beside the marble ahead, more keeps helping while passing. */
  shelterWidth: 2,
  /** A marble starts looking for a way past at this distance, metres. */
  passReach: 4.5,
  /** Pull towards the chosen line, 1/s^2. */
  steer: 28,
  /** Seconds a chosen side is kept, so a marble does not dither. */
  commit: 1.6,
  /** Wandering line: drive, decay (1/s) and limit (radians). */
  lineDrive: 5, lineDecay: 0.35, lineLimit: 0.75,
  /** Quick luck, as in v1: drive, decay (1/s) and limit, m/s^2. */
  luckDrive: 8, luckDecay: 1.1, luckLimit: 1.6,
  /** Slow good and bad spells, m/s^2. These are what make an attack last. */
  spellDrive: 1.2, spellDecay: 0.22, spellLimit: 0.5,
  /** Luck grows with speed: whole at this pace (m/s), within these limits. Slow courses would string out otherwise. */
  fullPace: 9, leastLuck: 0.3, mostLuck: 1.3,
} as const;

const DT = PHYSICS.dt;
const RADIUS = PHYSICS.marbleRadius;
const DIAMETER = RADIUS * 2;
const ROLL = PHYSICS.gravity * PHYSICS.rollingFactor;

const rounded = (value: number, unit: number): number => Math.round(value / unit) * unit;
/** Decay over one step, rounded so every engine starts from the same number. */
const decay = (rate: number): number => rounded(Math.exp(-rate * DT), 1e-12);
const LUCK_KEEP = decay(PACK.luckDecay), LINE_KEEP = decay(PACK.lineDecay), SPELL_KEEP = decay(PACK.spellDecay);

/** The random side of a marble: quick luck, slow spells and the line it fancies. */
export interface Mood { spell: number; line: number; rng: Rng }
export function advanceMood(m: { wander: number; rng: Rng }, mood: Mood): void {
  m.wander = clamp((m.wander + (m.rng.next() * 2 - 1) * PACK.luckDrive * DT) * LUCK_KEEP, -PACK.luckLimit, PACK.luckLimit);
  mood.spell = clamp((mood.spell + (mood.rng.next() * 2 - 1) * PACK.spellDrive * DT) * SPELL_KEEP, -PACK.spellLimit, PACK.spellLimit);
  mood.line = clamp((mood.line + (mood.rng.next() * 2 - 1) * PACK.lineDrive * DT) * LINE_KEEP, -PACK.lineLimit, PACK.lineLimit);
}
/** What that luck is worth at this speed, m/s^2. */
export const luckAt = (m: { wander: number; v: number }, mood: Mood): number =>
  (m.wander + mood.spell) * clamp(m.v / PACK.fullPace, PACK.leastLuck, PACK.mostLuck);

/** Sine from basic operations only. Good to 1e-9 for the angles used here. */
export function sine(x: number): number {
  const q = x * x;
  return x * (1 - q / 6 * (1 - q / 20 * (1 - q / 42 * (1 - q / 72 * (1 - q / 110 * (1 - q / 156))))));
}
/** Cosine, likewise. */
export function cosine(x: number): number {
  const q = x * x;
  return 1 - q / 2 * (1 - q / 12 * (1 - q / 30 * (1 - q / 56 * (1 - q / 90 * (1 - q / 132)))));
}

/** A stretch of course as evenly spaced rounded numbers. */
export interface PackCourse { slope: Float64Array; bend: Float64Array; total: number }
const courses = new WeakMap<ArcTable, PackCourse>();

/** Slope and bend every `tableStep` metres. Shared by the plain and the split course. */
export function packCourse(table: ArcTable): PackCourse {
  const known = courses.get(table);
  if (known) return known;
  const { cum, tan, total: length, samples } = table, step = PACK.tableStep;
  const total = rounded(length, 1e-6), count = Math.ceil(total / step) + 2;
  const x = new Float64Array(count), y = new Float64Array(count), z = new Float64Array(count);
  for (let i = 0, k = 0; i < count; i++) {
    const s = Math.min(i * step, length);
    while (k < samples - 1 && cum[k + 1] <= s) k++;
    const a = tan[k], b = tan[k + 1], f = clamp((s - cum[k]) / (cum[k + 1] - cum[k] || 1e-9), 0, 1);
    const tx = a.x + (b.x - a.x) * f, ty = a.y + (b.y - a.y) * f, tz = a.z + (b.z - a.z) * f, size = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1;
    x[i] = tx / size; y[i] = ty / size; z[i] = tz / size;
  }
  const slope = new Float64Array(count), bend = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    slope[i] = rounded(y[i], 1e-7);
    // The `side` axis of a track frame is level: tangent x down, made flat.
    const from = Math.max(0, i - PACK.bendReach), to = Math.min(count - 1, i + PACK.bendReach), flat = Math.sqrt(x[i] * x[i] + z[i] * z[i]) || 1;
    // Positive when the course turns towards that side.
    bend[i] = rounded(((x[to] - x[from]) * z[i] - (z[to] - z[from]) * x[i]) / flat / ((to - from) * step), 1e-7);
  }
  const course = { slope, bend, total };
  courses.set(table, course);
  return course;
}

/** Reads one of the course's tables between its points. */
export function readCourse(course: PackCourse, values: Float64Array, s: number): number {
  const at = clamp(s, 0, course.total) / PACK.tableStep, i = Math.floor(at);
  return values[i] + (values[i + 1] - values[i]) * (at - i);
}

/** Private to one marble; `MarbleState` stays the shape everything else reads. */
interface Rider extends Mood {
  /** Angle from the bottom of the track, and its speed. */
  angle: number; turn: number;
  /** What it last decided: the angle to steer for and the share of air drag it feels. */
  goal: number; drag: number;
  /** Side it is passing on (-1, 0, 1), whom, and until when it is committed. */
  side: number; target: number; until: number;
  mu: number; cd: number; lightness: number;
}

export class PackSim extends RaceSim {
  private readonly riders: Rider[];
  private readonly course: PackCourse;
  private readonly finishAt: number;
  /** Distance of a marble's centre from the middle of the tube. */
  private readonly ride: number;
  /** Angle between two marbles rolling side by side. */
  private readonly sideStep: number;
  /** Front to back. Kept between steps: the field is almost sorted already. */
  private readonly order: MarbleState[];

  constructor(spec: RaceSpec, track?: Track, options: SimOptions = {}) {
    super(spec, track, options);
    this.course = packCourse(this.track.table);
    this.finishAt = rounded(this.track.finishS, 1e-6);
    this.ride = this.track.tubeRadius - RADIUS - 0.05;
    let low = 0, high = PACK.maxAngle * 2;
    for (let i = 0; i < 40; i++) { const middle = (low + high) / 2; if (this.across(0, middle) < DIAMETER * 1.01) low = middle; else high = middle; }
    this.sideStep = high;
    this.riders = spec.marbles.map((m) => ({
      angle: (m.slot % 2 === 0 ? 1 : -1) * PACK.gridAngle, turn: 0, line: 0, spell: 0, goal: 0, drag: 1,
      side: 0, target: -1, until: 0, mu: m.mu, cd: m.cd, lightness: 1 / m.mass,
      rng: stream(spec.simSeed, SIM_STREAMS.line(m.id)),
    }));
    for (const m of this.marbles) m.s = 3 - Math.floor(spec.marbles[m.id].slot / 2) * PACK.gridRow;
    this.order = this.marbles.slice().sort((a, b) => b.s - a.s || a.id - b.id);
  }

  override theta(id: number): number {
    return this.riders[id].angle;
  }

  private bendAt(s: number): number {
    return readCourse(this.course, this.course.bend, s);
  }

  /** Straight-line distance across the track between two angles, signed towards the second. */
  private across(from: number, to: number): number {
    return 2 * this.ride * sine((to - from) / 2);
  }

  /** Insertion sort: total order, no allocation, nearly free on a field that barely changed. */
  private rank(): void {
    const { order } = this;
    for (let i = 1; i < order.length; i++) {
      const m = order[i]; let j = i - 1;
      while (j >= 0 && (order[j].s < m.s || (order[j].s === m.s && order[j].id > m.id))) { order[j + 1] = order[j]; j--; }
      order[j + 1] = m;
    }
  }

  override step(): void {
    this.steps++;
    this.time = this.steps * DT;
    if (this.phase === 'countdown') {
      if (this.time >= COUNTDOWN) { this.phase = 'racing'; this.emit({ t: this.time, kind: 'go' }); }
      return;
    }
    if (this.phase === 'finished') return;

    // Everyone decides from the same picture of the race, then everyone moves.
    if (this.steps % PACK.thinkEvery === 0) for (let i = 0; i < this.order.length; i++) this.think(i);
    let crossed: { marble: MarbleState; time: number }[] | null = null;
    for (const m of this.order) {
      const time = this.roll(m);
      if (time !== null) (crossed ??= []).push({ marble: m, time });
    }
    if (crossed) for (const { marble, time } of crossed.sort((a, b) => a.time - b.time || b.marble.s - a.marble.s || a.marble.id - b.marble.id)) {
      marble.finished = true;
      marble.finishTime = time;
      marble.place = this.finishOrder.length + 1;
      this.finishOrder.push(marble);
      this.emit({ t: this.time, kind: 'finish', marbleId: marble.id, place: marble.place });
    }
    this.rank();
    this.touch();
    this.sample(DT);

    if (this.finishOrder.length === this.marbles.length ||
      (this.finishOrder.length > 0 && this.raceTime > this.finishOrder[0].finishTime + PHYSICS.stragglerTimeout) ||
      this.raceTime > PHYSICS.maxRaceSeconds) this.end();
  }

  /** What a marble makes of the race around it: the air it rolls in and where to steer. */
  private think(index: number): void {
    const { order, riders } = this, m = order[index], rider = riders[m.id];
    let shelter = 0, ahead: MarbleState | null = null;
    for (let i = index - 1; i >= 0; i--) {
      const gap = order[i].s - m.s;
      if (gap > PACK.shelterReach) break;
      const apart = Math.abs(this.across(rider.angle, riders[order[i].id].angle));
      if (!ahead && gap < PACK.passReach && apart < DIAMETER * 1.02) ahead = order[i];
      shelter = Math.max(shelter, clamp((PACK.shelterReach - gap) / (PACK.shelterReach - PACK.shelterFull), 0, 1) * clamp(PACK.shelterWidth - apart / DIAMETER, 0, 1));
    }
    rider.drag = 1 - shelter * PACK.shelter;
    rider.goal = m.finished ? rider.angle : this.chooseLine(m, rider, ahead);
  }

  /** How free the track is at this angle, from here to `upTo` metres ahead. 1 is free. */
  private roomAt(m: MarbleState, angle: number, upTo: number): number {
    let room = 1;
    for (const other of this.order) {
      const gap = other.s - m.s;
      if (other === m || gap > upTo) continue;
      if (gap < -DIAMETER * 1.1) break;
      room = Math.min(room, Math.abs(this.across(angle, this.riders[other.id].angle)) / DIAMETER);
    }
    return room;
  }

  /** The angle this marble steers for: its own line, or the way past whoever holds it up. */
  private chooseLine(m: MarbleState, rider: Rider, ahead: MarbleState | null): number {
    // A move in progress is finished before a new one is considered.
    if (rider.side !== 0 && this.time < rider.until) {
      const gap = this.marbles[rider.target].s - m.s;
      if (gap > -DIAMETER && gap < PACK.passReach) return this.beside(rider.target, rider.side);
    }
    rider.side = 0;
    if (!ahead || ahead.finished || m.v < ahead.v - .5) return rider.line;
    const upTo = ahead.s - m.s + DIAMETER, bend = this.bendAt(m.s + 4);
    let best = .82;
    for (let way = -1; way <= 1; way += 2) {
      const angle = this.beside(ahead.id, way);
      // The inside of the coming bend is shorter, and changing sides costs time.
      const value = this.roomAt(m, angle, upTo) + way * clamp(bend * 2, -.08, .08) - Math.abs(angle - rider.angle) * .03;
      if (value > best) { best = value; rider.side = way; }
    }
    if (rider.side === 0) return rider.angle;
    rider.target = ahead.id; rider.until = this.time + PACK.commit;
    return this.beside(ahead.id, rider.side);
  }

  /** The angle right next to a marble, on one of its sides. */
  private beside(id: number, side: number): number {
    return clamp(this.riders[id].angle + side * this.sideStep, -PACK.maxAngle, PACK.maxAngle);
  }

  /** Moves one marble by one step. Returns its race time if it crossed the line. */
  private roll(m: MarbleState): number | null {
    const rider = this.riders[m.id], { course } = this;
    const slope = readCourse(course, course.slope, m.s), bend = readCourse(course, course.bend, m.s);
    const sin = sine(rider.angle), cos = cosine(rider.angle);

    advanceMood(m, rider);
    const forward = -ROLL * slope - rider.mu * m.v - rider.cd * rider.drag * m.v * m.v +
      (m.finished ? -PHYSICS.brake * m.v : luckAt(m, rider));
    m.v = Math.max(0, m.v + forward * DT);

    // Across the track: back to the bottom, out of the bend, and towards its line.
    const sideways = -PACK.bowl * ROLL * sin - PACK.bowl * PHYSICS.rollingFactor * m.v * m.v * bend * cos;
    rider.turn += (sideways / this.ride + (m.finished ? 0 : PACK.steer * (rider.goal - rider.angle)) - PACK.sideDrag * rider.turn) * DT;
    rider.angle += rider.turn * DT;
    if (rider.angle > PACK.maxAngle || rider.angle < -PACK.maxAngle) {
      rider.angle = clamp(rider.angle, -PACK.maxAngle, PACK.maxAngle);
      rider.turn *= -PACK.edgeBounce;
    }

    // Rolling nearer the inside of a bend covers more course for the same metres.
    const before = m.s, moved = m.v * DT / (1 - bend * this.ride * sin), last = course.total - 0.8;
    m.s += moved;
    m.spin += (m.v * DT) / RADIUS;
    if (m.s > last) { m.s = last; m.v = 0; }
    if (m.finished || m.s < this.finishAt) return null;
    return this.raceTime - DT + (moved > 0 ? clamp((this.finishAt - before) / moved, 0, 1) : 0) * DT;
  }

  /** Contacts between round bodies, along and across the track at once. */
  private touch(): void {
    const { order, riders } = this, reach = DIAMETER * 1.2, limit = DIAMETER * DIAMETER;
    for (let pass = 0; pass < 10; pass++) {
      let moved = false;
      // From the back of the field forwards; `b` is ahead of `a`.
      for (let i = order.length - 1; i > 0; i--) for (let j = i - 1; j >= 0; j--) {
        const a = order[i], b = order[j];
        if (b.s - a.s > reach) break;
        const ra = riders[a.id], rb = riders[b.id], across = this.across(ra.angle, rb.angle);
        if (across * across >= limit) continue;
        const stretch = 1 - this.bendAt((a.s + b.s) / 2) * this.ride * sine((ra.angle + rb.angle) / 2);
        const along = (b.s - a.s) * stretch, squared = along * along + across * across;
        if (squared >= limit) continue;
        const distance = Math.sqrt(squared), wa = ra.lightness, wb = rb.lightness, sum = wa + wb;
        const na = distance > 1e-6 ? along / distance : 1, nc = distance > 1e-6 ? across / distance : 0;
        const closing = (a.v - b.v) * na + (ra.turn - rb.turn) * this.ride * nc;
        if (closing > 0) {
          if (this.trace && closing >= COLLIDE_MIN_SPEED && this.time >= a.nextCollideAt && this.time >= b.nextCollideAt && this.events.length < MAX_EVENTS - 60) {
            a.nextCollideAt = b.nextCollideAt = this.time + COLLIDE_COOLDOWN;
            this.emit({ t: this.time, kind: 'collide', marbleId: a.id, intensity: clamp(closing / COLLIDE_LOUD_SPEED, 0, 1) });
          }
          const push = (1 + PACK.bounce) * closing / sum;
          a.v = Math.max(0, a.v - push * na * wa); b.v = Math.max(0, b.v + push * na * wb);
          ra.turn -= push * nc * wa / this.ride; rb.turn += push * nc * wb / this.ride;
        }
        const overlap = (DIAMETER - distance) / sum;
        a.s -= overlap * na * wa / stretch; b.s += overlap * na * wb / stretch;
        ra.angle = clamp(ra.angle - overlap * nc * wa / this.ride, -PACK.maxAngle, PACK.maxAngle);
        rb.angle = clamp(rb.angle + overlap * nc * wb / this.ride, -PACK.maxAngle, PACK.maxAngle);
        moved = true;
      }
      if (!moved) return;
      this.rank();
    }
    const last = this.course.total - 0.8;
    for (const m of order) if (m.s > last) m.s = last;
  }
}
