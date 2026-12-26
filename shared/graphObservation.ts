/** Internal fork observation. Reads physics; never consumes or mutates its RNG. */
import type { GraphRaceSim, GraphRaceSpec, GraphSimEvent } from './graphSim.ts';
import { createGraphSim } from './graphPackSim.ts';
import { outroSeconds } from './ceremony.ts';
import { COUNTDOWN, type SimEvent, type TensionSample } from './sim.ts';
import { graphPhysicalGap, graphProgress } from './trackGraph.ts';
import { clamp } from './vec3.ts';

export type GraphBattleGap = { kind: 'metres'; metres: number } | { kind: 'split' } | { kind: 'time'; seconds: number } | { kind: 'unavailable' };
export interface GraphRaceObservation {
  time: number;
  section: 'approach' | 'split' | 'merge' | 'finish';
  leaderId: number;
  battleGap: GraphBattleGap;
  standings: { id: number; edgeId: string; routeId: string | null; progress: number; speed: number; finished: boolean; place: number; finishTime: number }[];
}

/** Official current ranking. No prediction or future winner enters this view. */
export function observeGraphRace(sim: GraphRaceSim): GraphRaceObservation {
  const ordered = sim.standings(), leader = ordered[0], second = ordered[1], graph = sim.graph;
  const gap = second ? graphPhysicalGap(graph, leader, second) : null;
  return { time: sim.time, leaderId: leader.id,
    section: leader.finished ? 'finish' : leader.edgeId === graph.approach.spec.id ? 'approach' :
      leader.edgeId === graph.exit.spec.id ? 'merge' : 'split',
    battleGap: leader.finished ? second?.finished ? { kind: 'time', seconds: Math.max(0, second.finishTime - leader.finishTime) } : { kind: 'unavailable' } :
      gap === null ? { kind: 'split' } : { kind: 'metres', metres: Math.max(0, gap) },
    standings: ordered.map(m => ({ id: m.id, edgeId: m.edgeId, routeId: m.routeId,
      progress: clamp(graphProgress(graph, m) / graph.finishProgress, 0, 1), speed: m.v,
      finished: m.finished, place: m.place, finishTime: m.finishTime })) };
}

export interface GraphRaceMetrics {
  allFinished: boolean;
  duration: number;
  finishMargin: number;
  spread: number;
  /** Stable overtakes confirmed on shared physical edges, not route oscillation. */
  leadChanges: number;
  provisionalChanges: number;
  frontRunning: number;
  routeUse: Record<string, number>;
  /** Pair order reversals between entry and actual merge crossing times. */
  mergeInversions: number;
}
export interface GraphRaceSummary {
  metrics: GraphRaceMetrics;
  endTime: number;
  videoDuration: number;
  finishOrder: { id: number; place: number; finishTime: number; routeId: string | null }[];
  events: GraphSimEvent[];
  overtakes: SimEvent[];
  tension: TensionSample[];
}

/** One per simulation. Advance once per canonical tick, independent of display FPS. */
export class GraphRaceObserver {
  readonly tension: TensionSample[] = [];
  readonly overtakes: SimEvent[] = [];
  private lastStep = -1;
  private acceptedLeader = -1;
  private candidateLeader = -1;
  private candidateSince = 0;
  private acceptedProvisional = -1;
  private provisionalCandidate = -1;
  private provisionalSince = 0;
  private provisionalChanges = 0;
  private readonly ledTicks = new Map<number, number>();
  private racingTicks = 0;

  update(sim: GraphRaceSim): void {
    if (sim.steps === this.lastStep) return;
    if (sim.steps !== this.lastStep + 1) throw Error('Graph observer needs every canonical tick starting at zero');
    this.lastStep = sim.steps;
    if (sim.phase !== 'racing') return;
    const ordered = sim.standings(), leader = ordered[0], second = ordered[1];
    this.racingTicks++; this.ledTicks.set(leader.id, (this.ledTicks.get(leader.id) ?? 0) + 1);
    if (this.acceptedLeader < 0) this.acceptedLeader = leader.id;
    if (this.acceptedProvisional < 0) this.acceptedProvisional = leader.id;
    if (leader.id !== this.provisionalCandidate) { this.provisionalCandidate = leader.id; this.provisionalSince = sim.time; }
    if (leader.id !== this.acceptedProvisional && sim.time - this.provisionalSince >= .35) {
      this.provisionalChanges++; this.acceptedProvisional = leader.id;
    }
    const physicalGap = second ? graphPhysicalGap(sim.graph, leader, second) : null;
    // A cross-route order change remains provisional until a stable common
    // edge lead. No false overtake sound from normalized branch progress.
    const confirmed = physicalGap !== null && physicalGap >= .2 && !leader.finished;
    if (leader.id !== this.candidateLeader || !confirmed) { this.candidateLeader = leader.id; this.candidateSince = sim.time; }
    if (confirmed && leader.id !== this.acceptedLeader && sim.time - this.candidateSince >= .35) {
      this.acceptedLeader = leader.id; this.overtakes.push({ t: sim.time, kind: 'overtake', marbleId: leader.id });
    }
    if (sim.steps % 24 === 0) {
      const closeness = physicalGap !== null ? 1 - clamp(physicalGap / 6, 0, 1) : second ?
        1 - clamp(Math.abs(sim.progress(leader) - sim.progress(second)) / sim.graph.branchProgressSpan / .3, 0, 1) : 0;
      const last = ordered.at(-1)!;
      const pack = 1 - clamp((sim.progress(leader) - sim.progress(last)) / sim.graph.finishProgress / .12, 0, 1);
      this.tension.push({ t: sim.time, level: clamp(closeness * .7 + pack * .3, 0, 1) });
    }
  }

  summary(sim: GraphRaceSim): GraphRaceSummary {
    if (sim.phase !== 'finished' || sim.steps !== this.lastStep) throw Error('Graph summary requires the completely observed finished race');
    const finish = sim.finishOrder, entries = sim.events.filter(e => e.kind === 'route-enter'), merges = sim.events.filter(e => e.kind === 'merge');
    const entryRank = new Map(entries.map((e, i) => [e.marbleId!, i]));
    let mergeInversions = 0;
    for (let i = 0; i < merges.length; i++) for (let j = i + 1; j < merges.length; j++)
      if (entryRank.get(merges[i].marbleId!)! > entryRank.get(merges[j].marbleId!)!) mergeInversions++;
    const routeUse = Object.fromEntries(sim.graph.spec.branches.map(id => [id, sim.marbles.filter(m => m.routeId === id).length]));
    const allFinished = finish.length === sim.marbles.length && finish.every(m => m.finished && Number.isFinite(m.finishTime) && m.finishTime > 0);
    return { metrics: { allFinished, duration: finish[0].finished ? finish[0].finishTime : sim.endTime - COUNTDOWN,
      finishMargin: allFinished ? finish[1].finishTime - finish[0].finishTime : Infinity,
      spread: allFinished ? finish.at(-1)!.finishTime - finish[0].finishTime : Infinity,
      leadChanges: this.overtakes.length, provisionalChanges: this.provisionalChanges,
      frontRunning: (this.ledTicks.get(finish[0].id) ?? 0) / Math.max(1, this.racingTicks), routeUse, mergeInversions },
      endTime: sim.endTime, videoDuration: sim.endTime + outroSeconds(sim.spec.version),
      finishOrder: finish.map(({ id, place, finishTime, routeId }) => ({ id, place, finishTime, routeId })),
      events: sim.events, overtakes: this.overtakes, tension: this.tension };
  }
}

export function simulateGraphRace(spec: GraphRaceSpec): GraphRaceSummary {
  const sim = createGraphSim(spec, true), observer = new GraphRaceObserver(); observer.update(sim);
  while (sim.phase !== 'finished') { sim.step(); observer.update(sim); }
  return observer.summary(sim);
}

/** Distinct v2 taste. Undefined cross-route metres never enter v1 metrics. */
export function scoreGraphRace(metrics: GraphRaceMetrics, durationShift=0): { score: number; parts: Record<string, number> } {
  const parts = { duration: clamp(1 - Math.abs(metrics.duration - durationShift - 58) / 24, 0, 1),
    margin: 1 - clamp(metrics.finishMargin / 3, 0, 1), spread: 1 - clamp(metrics.spread / 16, 0, 1),
    routeUse: Object.values(metrics.routeUse).every(n => n > 0) ? 1 : 0,
    mergeInterest: clamp(metrics.mergeInversions / 4, 0, 1),
    racing: clamp(metrics.leadChanges / 4, 0, 1), runaway: 1 - clamp((metrics.frontRunning - .4) / .4, 0, 1) };
  if (!metrics.allFinished || !Number.isFinite(metrics.duration) || metrics.duration - durationShift < 38 || metrics.duration - durationShift > 82) return { score: 0, parts };
  return { score: parts.duration * .15 + parts.margin * .22 + parts.spread * .12 + parts.routeUse * .12 +
    parts.mergeInterest * .14 + parts.racing * .12 + parts.runaway * .13, parts };
}
