/**
 * The split course with overtaking: the rules of `packSim.ts` on a graph.
 *
 * The road is flat here, so the place across it is plain metres instead of an
 * angle. Marbles on different routes ignore each other; near both ends of the
 * split the two roads overlap, which is why contacts use world positions.
 */
import { GraphRaceSim, type GraphMarbleState, type GraphRaceSpec } from './graphSim.ts';
import { PACK, advanceMood, luckAt, mannerOf, mannerPush, onPatch, packCourse, readCourse, type Manner, type Mood, type PackCourse } from './packSim.ts';
import type { Hazard } from './hazards.ts';
import { COLLIDE_COOLDOWN, COLLIDE_LOUD_SPEED, COLLIDE_MIN_SPEED } from './raceSim.ts';
import { PHYSICS } from './spec.ts';
import { SIM_STREAMS, stream } from './rng.ts';
import type { TrackFrame } from './curve.ts';
import type { PlacedEdge } from './trackGraph.ts';
import { Vec3, clamp } from './vec3.ts';

const DT = PHYSICS.dt, DIAMETER = PHYSICS.marbleRadius * 2, ROLL = PHYSICS.gravity * PHYSICS.rollingFactor;
/** Side by side, with a hair of air between them. */
const BESIDE = DIAMETER * 1.01;
/** The wandering line of `packSim` is an angle; this turns it into metres. */
const METRES_PER_RADIAN = 0.62;

interface Rider extends Mood {
  /** Metres from the middle of the road, and the speed across it. */
  x: number; u: number;
  goal: number; drag: number;
  side: number; target: number; until: number;
  manner: Manner | null;
}
interface Pose { frame: TrackFrame; at: Vec3 }

export class GraphPackSim extends GraphRaceSim {
  private readonly riders = new Map<number, Rider>();
  private readonly courses = new Map<string, PackCourse>();
  private readonly byId = new Map<number, GraphMarbleState>();
  /** Furthest a marble's centre gets from the middle. */
  private readonly edge: number;
  private readonly hazards: readonly Hazard[];
  private readonly whole: number;

  constructor(spec: GraphRaceSpec, trace = false) {
    super(spec, trace);
    this.edge = this.graph.spec.halfWidth - PHYSICS.marbleRadius - 0.05; this.hazards = spec.hazards ?? [];
    this.whole = this.graph.approach.length + this.graph.finishLocalS + this.graph.edges.get(this.graph.spec.branches[0])!.length;
    for (const edge of this.graph.edges.values()) this.courses.set(edge.spec.id, packCourse(edge.table));
    for (const m of this.marbles) {
      const { slot } = this.traits.get(m.id)!;
      m.localS = Math.max(0, 3 - Math.floor(slot / 2) * PACK.gridRow);
      this.byId.set(m.id, m);
      this.riders.set(m.id, { x: (slot % 2 === 0 ? 1 : -1) * BESIDE * .55, u: 0, goal: 0, drag: 1, side: 0, target: -1, until: 0,
        line: 0, spell: 0, rng: stream(spec.simSeed, SIM_STREAMS.line(m.id)), manner: mannerOf(this.traits.get(m.id)!.drive, .45) });
    }
  }

  override position(marble: GraphMarbleState, out = new Vec3()): Vec3 {
    const fr = this.graph.edges.get(marble.edgeId)!.table.frameAt(marble.localS);
    return out.copy(fr.p).addScaled(fr.side, this.riders.get(marble.id)!.x).addScaled(fr.d, -PHYSICS.marbleRadius);
  }

  /** Metres `other` is ahead of `m`, or null when they are on different routes. */
  private gap(m: GraphMarbleState, other: GraphMarbleState): number | null {
    const { branches } = this.graph.spec;
    if (m.edgeId !== other.edgeId && branches.includes(m.edgeId) && branches.includes(other.edgeId)) return null;
    return this.progress(other) - this.progress(m);
  }

  protected override prepare(): void {
    if (this.steps % PACK.thinkEvery === 0) for (const m of this.marbles) this.think(m);
  }

  private think(m: GraphMarbleState): void {
    const rider = this.riders.get(m.id)!;
    let shelter = 0, ahead: GraphMarbleState | null = null, nearest: number = rider.manner?.reach ?? PACK.passReach;
    const gaps = new Map<number, number>();
    for (const other of this.marbles) {
      if (other === m) continue;
      const gap = this.gap(m, other);
      if (gap === null) continue;
      gaps.set(other.id, gap);
      if (gap <= 0 || gap > PACK.shelterReach) continue;
      const apart = Math.abs(this.riders.get(other.id)!.x - rider.x);
      if (gap < nearest && apart < DIAMETER * 1.02) { ahead = other; nearest = gap; }
      shelter = Math.max(shelter, clamp((PACK.shelterReach - gap) / (PACK.shelterReach - PACK.shelterFull), 0, 1) *
        clamp(PACK.shelterWidth - apart / DIAMETER, 0, 1));
    }
    rider.drag = 1 - shelter * PACK.shelter;
    rider.goal = m.finished ? rider.x : this.chooseLine(m, rider, ahead, gaps);
  }

  private chooseLine(m: GraphMarbleState, rider: Rider, ahead: GraphMarbleState | null, gaps: ReadonlyMap<number, number>): number {
    const beside = (id: number, side: number): number => clamp(this.riders.get(id)!.x + side * BESIDE, -this.edge, this.edge);
    if (rider.side !== 0 && this.time < rider.until) {
      const gap = gaps.get(rider.target);
      if (gap !== undefined && gap > -DIAMETER && gap < PACK.passReach) return beside(rider.target, rider.side);
    }
    rider.side = 0;
    if (!ahead || ahead.finished || m.v < ahead.v - .5) return clamp(rider.line * (rider.manner?.line ?? 1) * METRES_PER_RADIAN, -this.edge, this.edge);
    const upTo = gaps.get(ahead.id)! + DIAMETER;
    let best = rider.manner?.gap ?? .82;
    for (let way = -1; way <= 1; way += 2) {
      const x = beside(ahead.id, way);
      let room = 1;
      for (const [id, gap] of gaps) if (gap >= -DIAMETER * 1.1 && gap <= upTo) room = Math.min(room, Math.abs(this.riders.get(id)!.x - x) / DIAMETER);
      const value = room - Math.abs(x - rider.x) * .05;
      if (value > best) { best = value; rider.side = way; }
    }
    if (rider.side === 0) return rider.x;
    rider.target = ahead.id; rider.until = this.time + PACK.commit;
    return beside(ahead.id, rider.side);
  }

  /** Luck, and the move across the road. The parent then rolls the marble along it. */
  protected override stir(m: GraphMarbleState): void {
    const rider = this.riders.get(m.id)!, course = this.courses.get(m.edgeId)!, bend = readCourse(course, course.bend, m.localS);
    advanceMood(m, rider);
    let grip = 1; const patch = this.patchUnder(m, rider); if (patch) { grip = patch.grip; if (patch.drift) rider.u += patch.drift * DT; }
    const sideways = -PACK.bowl * ROLL * rider.x - PACK.bowl * PHYSICS.rollingFactor * m.v * m.v * bend;
    rider.u += (sideways + (m.finished ? 0 : PACK.steer * grip * (rider.goal - rider.x)) - PACK.sideDrag * grip * rider.u) * DT;
    rider.x += rider.u * DT;
    if (rider.x > this.edge || rider.x < -this.edge) { rider.x = clamp(rider.x, -this.edge, this.edge); rider.u *= -PACK.edgeBounce; }
  }

  protected override acceleration(m: GraphMarbleState, edge: PlacedEdge): number {
    const trait = this.traits.get(m.id)!, rider = this.riders.get(m.id)!, course = this.courses.get(edge.spec.id)!;
    const roll = -ROLL * readCourse(course, course.slope, m.localS) - trait.mu * m.v - trait.cd * rider.drag * m.v * m.v;
    if (m.finished) return roll - PHYSICS.brake * m.v;
    if (!rider.manner) return roll + luckAt(m, rider);
    const patch = this.patchUnder(m, rider);
    return roll + luckAt(m, rider) * rider.manner.luck + mannerPush(rider.manner, course, readCourse(course, course.bend, m.localS), this.progress(m) / this.whole) +
      (patch ? patch.push * clamp((m.v - 1.5) / 5, patch.push < 0 ? 0 : .4, 1) : 0);
  }

  private patchUnder(m: GraphMarbleState, rider: Rider): Hazard | null {
    if (m.finished) return null;
    for (const h of this.hazards) if (h.edge === m.edgeId && onPatch(h, m.localS, rider.x / this.edge, this.raceTime)) return h;
    return null;
  }

  private pose(m: GraphMarbleState, out: Pose): Pose {
    this.graph.edges.get(m.edgeId)!.table.frameAt(m.localS, out.frame);
    out.at.copy(out.frame.p).addScaled(out.frame.side, this.riders.get(m.id)!.x);
    return out;
  }
  private readonly poses: Pose[] = this.marbles.map(() => ({ frame: { p: new Vec3(), t: new Vec3(), d: new Vec3(), side: new Vec3() }, at: new Vec3() }));
  private readonly normal = new Vec3();

  protected override contacts(): void {
    const { marbles, poses, normal } = this;
    marbles.forEach((m, i) => this.pose(m, poses[i]));
    for (let pass = 0; pass < 10; pass++) {
      let moved = false;
      for (let i = 0; i < marbles.length; i++) for (let j = i + 1; j < marbles.length; j++) {
        const a = marbles[i], b = marbles[j], pa = poses[i], pb = poses[j];
        const dx = pb.at.x - pa.at.x, dy = pb.at.y - pa.at.y, dz = pb.at.z - pa.at.z, squared = dx * dx + dy * dy + dz * dz;
        if (squared >= DIAMETER * DIAMETER) continue;
        const distance = Math.sqrt(squared);
        if (distance > 1e-6) normal.set(dx / distance, dy / distance, dz / distance); else normal.copy(pa.frame.t);
        const ra = this.riders.get(a.id)!, rb = this.riders.get(b.id)!;
        const wa = 1 / this.traits.get(a.id)!.mass, wb = 1 / this.traits.get(b.id)!.mass, sum = wa + wb;
        const ta = pa.frame.t.dot(normal), tb = pb.frame.t.dot(normal), ca = pa.frame.side.dot(normal), cb = pb.frame.side.dot(normal);
        const closing = a.v * ta + ra.u * ca - b.v * tb - rb.u * cb;
        if (closing > 0) {
          if (this.trace && closing >= COLLIDE_MIN_SPEED && this.time >= a.nextCollideAt && this.time >= b.nextCollideAt) {
            a.nextCollideAt = b.nextCollideAt = this.time + COLLIDE_COOLDOWN;
            this.emit({ t: this.time, kind: 'collide', marbleId: a.id, intensity: clamp(closing / COLLIDE_LOUD_SPEED, 0, 1) });
          }
          const push = (1 + PACK.bounce) * closing / sum;
          a.v = Math.max(0, a.v - push * ta * wa); b.v = Math.max(0, b.v + push * tb * wb);
          ra.u -= push * ca * wa; rb.u += push * cb * wb;
        }
        const overlap = (DIAMETER - distance) / sum;
        this.shift(a, ra, -overlap * ta * wa, -overlap * ca * wa); this.shift(b, rb, overlap * tb * wb, overlap * cb * wb);
        this.pose(a, pa); this.pose(b, pb);
        moved = true;
      }
      if (!moved) return;
    }
  }

  /** Pushes a marble out of another. A push never carries it over a node or the finish line. */
  private shift(m: GraphMarbleState, rider: Rider, along: number, across: number): void {
    const edge = this.graph.edges.get(m.edgeId)!, line = this.graph.finishLocalS;
    const end = edge === this.graph.exit && !m.finished && m.localS < line ? line - 1e-8 : edge.length;
    m.localS = clamp(m.localS + along, 0, end);
    rider.x = clamp(rider.x + across, -this.edge, this.edge);
  }
}

/** The engine a split race was made with. */
export function createGraphSim(spec: GraphRaceSpec, trace = false): GraphRaceSim {
  return spec.version >= 4 ? new GraphPackSim(spec, trace) : new GraphRaceSim(spec, trace);
}
