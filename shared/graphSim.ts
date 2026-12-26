/**
 * Internal v2 engine, intentionally isolated from the public v1 RaceSpec/API.
 * Semi-implicit v1 integration is untouched. This engine uses constant-
 * acceleration pieces within each 120 Hz tick and solves each node crossing,
 * carrying remaining time onto the next physical edge. Contacts use actual
 * positions; normalized standings progress never enters a contact equation.
 */
import type { Hazard } from './hazards.ts';
import { PHYSICS, isSplitGenerator, simVersionOf, type MarbleSpec, type SplitGenerator } from './spec.ts';
import { COUNTDOWN, type RacePhase } from './sim.ts';
import { SIM_STREAMS, stream, type Rng } from './rng.ts';
import { chooseGraphRoute } from './splitGenerator.ts';
import { buildTrackGraph, compareGraphStandings, graphProgress, type GraphCursor, type PlacedEdge, type SplitTrackSpec, type TrackGraph } from './trackGraph.ts';
import { Vec3, clamp } from './vec3.ts';

export interface GraphRaceSpec {
  /** 2: fixed lanes (generator 5). 4: overtaking (9), see `graphPackSim.ts`. 6: rivals and patches (11). */
  version: number;
  generator: SplitGenerator;
  seed: string;
  simSeed: string;
  track: SplitTrackSpec;
  marbles: MarbleSpec[];
  /** From simulation v6 on. */
  hazards?: Hazard[];
}

export interface GraphMarbleState extends GraphCursor {
  id: number;
  name: string;
  v: number;
  wander: number;
  spin: number;
  finished: boolean;
  finishTime: number;
  place: number;
  nextCollideAt: number;
  rng: Rng;
}

export interface GraphSimEvent {
  t: number;
  kind: 'go' | 'route-enter' | 'merge' | 'finish' | 'collide' | 'end';
  marbleId?: number;
  routeId?: string;
  place?: number;
  intensity?: number;
}

/** Time to traverse d under constant acceleration, stable when a is near zero. */
function crossingTime(distance: number, speed: number, acceleration: number): number {
  if (distance <= 1e-10) return 0;
  const discriminant = speed * speed + 2 * acceleration * distance;
  if (discriminant < 0) return Infinity;
  const denominator = speed + Math.sqrt(discriminant);
  return denominator > 1e-12 ? 2 * distance / denominator : Infinity;
}

export class GraphRaceSim {
  readonly graph: TrackGraph;
  readonly marbles: GraphMarbleState[];
  readonly finishOrder: GraphMarbleState[] = [];
  readonly events: GraphSimEvent[] = [];
  readonly mergeOrder: number[] = [];
  protected readonly traits: ReadonlyMap<number, MarbleSpec>;
  time = 0;
  steps = 0;
  phase: RacePhase = 'countdown';
  endTime = 0;

  constructor(readonly spec: GraphRaceSpec, protected readonly trace = false) {
    if (!isSplitGenerator(spec.generator) || spec.version !== simVersionOf(spec.generator)) throw new Error('GraphRaceSim requires a v2/g5, v4/g9 or v6/g11 spec');
    this.graph = buildTrackGraph(spec.track);
    if (this.graph.spec.halfWidth <= PHYSICS.marbleRadius + .05) throw new Error('Graph road is too narrow for marble contact');
    this.traits = new Map(spec.marbles.map(m => [m.id, m]));
    if (spec.marbles.length < 2 || spec.marbles.length > 8 || this.traits.size !== spec.marbles.length ||
      spec.marbles.some(m => !Number.isSafeInteger(m.id) || m.id < 0 ||
        ![m.mass, m.mu, m.cd, m.swayFreq, m.swayPhase, m.swayAmp, m.slot].every(Number.isFinite) ||
        m.mass <= 0 || m.mu < 0 || m.cd < 0 || !Number.isSafeInteger(m.slot) || m.slot < 0 ||
        (m.lane !== 1 && m.lane !== -1))) throw new Error('Invalid graph marble traits');
    this.marbles = spec.marbles.slice().sort((a, b) => a.id - b.id).map(m => ({
      id: m.id, name: m.name, edgeId: this.graph.approach.spec.id,
      localS: Math.max(0, 3 - Math.floor(m.slot / 2) * .95), routeId: null,
      v: 0, wander: 0, spin: 0, finished: false, finishTime: 0, place: 0,
      nextCollideAt: 0, rng: stream(spec.simSeed, SIM_STREAMS.wander(m.id)),
    }));
  }

  get raceTime(): number { return this.time - COUNTDOWN; }
  get countdownLeft(): number { return Math.max(0, COUNTDOWN-this.time); }

  standings(): GraphMarbleState[] {
    return this.marbles.slice().sort((a, b) => compareGraphStandings(this.graph, a, b));
  }
  leader(): GraphMarbleState { return this.standings()[0]; }

  progress(marble: GraphMarbleState): number { return graphProgress(this.graph, marble); }

  /** Flat-road contact coordinates, with continuous lanes at both welded nodes. */
  position(marble: GraphMarbleState, out = new Vec3()): Vec3 {
    const trait = this.traits.get(marble.id)!;
    const fr = this.graph.edges.get(marble.edgeId)!.table.frameAt(marble.localS);
    const angle = trait.lane * .55 + Math.sin(Math.max(0, this.raceTime) * trait.swayFreq + trait.swayPhase) * trait.swayAmp;
    const lateral = clamp(angle, -.95, .95) * (this.graph.spec.halfWidth - PHYSICS.marbleRadius - .05);
    return out.copy(fr.p).addScaled(fr.side, lateral).addScaled(fr.d, -PHYSICS.marbleRadius);
  }

  protected emit(event: GraphSimEvent): void {
    // Reserve space for all 26 essential events in an eight-marble race.
    // A prolonged contact trace must never erase a late entrant or finisher.
    if (this.events.length < (event.kind === 'collide' ? 2960 : 3000)) this.events.push(event);
  }

  step(): void {
    const dt = PHYSICS.dt;
    this.steps++; this.time = this.steps * dt;
    if (this.phase === 'finished') return;
    if (this.phase === 'countdown') {
      if (this.time >= COUNTDOWN) { this.phase = 'racing'; this.emit({ t: this.time, kind: 'go' }); }
      return;
    }
    const crossings: GraphSimEvent[] = [];
    this.prepare();
    for (const marble of this.marbles) {
      this.stir(marble);
      this.integrate(marble, crossings);
    }
    // Crossings are physical fractional times. Neither source array order nor
    // normalized progress is allowed to assign merge/finish order.
    const crossingKinds = ['route-enter', 'merge', 'finish'];
    crossings.sort((a, b) => a.t - b.t || a.marbleId! - b.marbleId! || crossingKinds.indexOf(a.kind) - crossingKinds.indexOf(b.kind));
    for (const event of crossings) {
      if (event.kind === 'finish') {
        const marble = this.marbles.find(m => m.id === event.marbleId)!;
        marble.place = this.finishOrder.length + 1; this.finishOrder.push(marble); event.place = marble.place;
      }
      if (event.kind === 'merge') this.mergeOrder.push(event.marbleId!);
      this.emit(event);
    }
    this.contacts();
    if (this.finishOrder.length === this.marbles.length || this.raceTime >= PHYSICS.maxRaceSeconds ||
      (this.finishOrder.length > 0 && this.raceTime > this.finishOrder[0].finishTime + PHYSICS.stragglerTimeout)) {
      this.phase = 'finished'; this.endTime = this.time;
      for (const m of this.standings().filter(m => !m.finished)) { m.place = this.finishOrder.length + 1; this.finishOrder.push(m); }
      this.emit({ t: this.time, kind: 'end' });
    }
  }

  /** Runs once a tick, before anyone moves. The fixed-lane race has nothing to decide. */
  protected prepare(): void {}

  protected stir(marble: GraphMarbleState): void {
    marble.wander += (marble.rng.next() * 2 - 1) * PHYSICS.wanderDrive * PHYSICS.dt;
    marble.wander *= Math.exp(-PHYSICS.wanderDecay * PHYSICS.dt);
    marble.wander = clamp(marble.wander, -PHYSICS.wanderClamp, PHYSICS.wanderClamp);
  }

  protected acceleration(m: GraphMarbleState, edge: PlacedEdge): number {
    const trait = this.traits.get(m.id)!;
    const rolling = -PHYSICS.gravity * edge.table.slopeAt(m.localS) * PHYSICS.rollingFactor -
      trait.mu * m.v - trait.cd * m.v * m.v;
    return rolling + (m.finished ? -PHYSICS.brake * m.v : m.wander);
  }

  private integrate(m: GraphMarbleState, crossings: GraphSimEvent[]): void {
    const dt = PHYSICS.dt;
    let remaining = dt, elapsed = 0;
    for (let part = 0; part < 3 && remaining > 1e-12; part++) {
      const edge = this.graph.edges.get(m.edgeId)!;
      const acceleration = this.acceleration(m, edge);
      const stopTime = acceleration < 0 ? m.v / -acceleration : Infinity;
      const available = Math.min(remaining, stopTime);
      const nodeTime = crossingTime(edge.length - m.localS, m.v, acceleration);
      const crosses = edge !== this.graph.exit && nodeTime <= available;
      const duration = crosses ? nodeTime : available;
      const oldS = m.localS, oldV = m.v;
      const distance = Math.min(edge.length - oldS, Math.max(0, oldV * duration + .5 * acceleration * duration * duration));
      m.localS = Math.min(edge.length, oldS + distance);
      m.v = Math.max(0, oldV + acceleration * duration);
      m.spin += distance / PHYSICS.marbleRadius;
      if (!m.finished && edge === this.graph.exit && oldS < this.graph.finishLocalS && m.localS >= this.graph.finishLocalS) {
        const t = this.time - dt + elapsed + crossingTime(this.graph.finishLocalS - oldS, oldV, acceleration);
        m.finished = true; m.finishTime = t - COUNTDOWN;
        crossings.push({ t, kind: 'finish', marbleId: m.id, routeId: m.routeId! });
      }
      elapsed += duration; remaining -= duration;
      if (crosses) {
        const t = this.time - dt + elapsed;
        if (edge === this.graph.approach) {
          m.routeId = chooseGraphRoute(this.graph, this.spec.simSeed, m.id); m.edgeId = m.routeId;
          crossings.push({ t, kind: 'route-enter', marbleId: m.id, routeId: m.routeId });
        } else {
          m.edgeId = this.graph.exit.spec.id;
          crossings.push({ t, kind: 'merge', marbleId: m.id, routeId: m.routeId! });
        }
        m.localS = 0;
      } else {
        if (m.localS === edge.length || available < remaining + duration) m.v = 0;
        return;
      }
    }
    if (remaining > 1e-10) throw new Error('Graph integration exceeded bounded node transitions');
  }

  protected contacts(): void {
    const diameter = PHYSICS.marbleRadius * 2 * .96;
    // Eight marbles need only 28 pairs. Twelve bounded passes handle convergence
    // without a generic engine. Corrections clamp inside the committed edge.
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      for (let i = 0; i < this.marbles.length; i++) for (let j = i + 1; j < this.marbles.length; j++) {
        const a = this.marbles[i], b = this.marbles[j];
        if (a.edgeId === b.edgeId && Math.abs(a.localS - b.localS) > diameter * 1.2) continue;
        const ea = this.graph.edges.get(a.edgeId)!, eb = this.graph.edges.get(b.edgeId)!;
        if (ea !== eb && ea.spec.from !== eb.spec.from && ea.spec.to !== eb.spec.to &&
          ea.spec.to !== eb.spec.from && eb.spec.to !== ea.spec.from) continue;
        const pa = this.position(a), pb = this.position(b), normal = pb.clone().addScaled(pa, -1);
        const separation = normal.length();
        if (separation >= diameter) continue;
        const ta = ea.table.frameAt(a.localS).t, tb = eb.table.frameAt(b.localS).t;
        if (separation < 1e-10) normal.copy(ta); else normal.scale(1 / separation);
        const da = ta.dot(normal), db = tb.dot(normal), massA = this.traits.get(a.id)!.mass, massB = this.traits.get(b.id)!.mass;
        const closing = a.v * da - b.v * db, inverseMass = da * da / massA + db * db / massB;
        if (closing > 0 && inverseMass > 1e-8) {
          const impulse = (1 + PHYSICS.restitution) * closing / inverseMass;
          a.v = Math.max(0, a.v - impulse * da / massA); b.v = Math.max(0, b.v + impulse * db / massB);
          if (this.trace && closing >= .45 && this.time >= a.nextCollideAt && this.time >= b.nextCollideAt) {
            a.nextCollideAt = b.nextCollideAt = this.time + .13;
            this.emit({ t: this.time, kind: 'collide', marbleId: a.id, intensity: clamp(closing / 4.5, 0, 1) });
          }
        }
        const canMoveA = da >= 0 ? a.localS > 0 : a.localS < ea.length;
        const canMoveB = db >= 0 ? b.localS < eb.length : b.localS > 0;
        const denominator = (canMoveA ? da * da : 0) + (canMoveB ? db * db : 0);
        if (denominator > 1e-8) {
          const correction = (diameter - separation) / denominator;
          // Near a lateral graze, tangent projections can be tiny. Dividing
          // by them must not turn millimetres of overlap into metres of travel.
          const nextA = clamp(a.localS + (canMoveA ? clamp(-correction * da, -diameter * .5, diameter * .5) : 0), 0, ea.length);
          const nextB = clamp(b.localS + (canMoveB ? clamp(correction * db, -diameter * .5, diameter * .5) : 0), 0, eb.length);
          // Finish crossing is always an integration event, never an overlap
          // push. Stop correction just before an uncommitted finish crossing.
          a.localS = ea === this.graph.exit && !a.finished ? Math.min(nextA, this.graph.finishLocalS - 1e-8) : nextA;
          b.localS = eb === this.graph.exit && !b.finished ? Math.min(nextB, this.graph.finishLocalS - 1e-8) : nextB;
          changed = true;
        }
      }
      if (!changed) break;
    }
  }

  advanceTo(target: number): void {
    if (!Number.isFinite(target) || target < 0 || target > PHYSICS.maxRaceSeconds + COUNTDOWN + 10)
      throw new Error('Invalid graph simulation target');
    while (this.time < target) this.step();
  }
}
