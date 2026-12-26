/** v2 taste with the same renderer-free composition gate as the actual client. */
import type { GraphRaceSpec } from './graphSim.ts';
import { createGraphSim } from './graphPackSim.ts';
import { GraphRaceObserver, scoreGraphRace, type GraphRaceSummary } from './graphObservation.ts';
import { buildGraphSplitShot, graphSplitReadability, type GraphCompositionTrace } from './graphComposition.ts';
import { COUNTDOWN } from './sim.ts';
import { PHYSICS } from './spec.ts';

export function evaluateGraphRace(spec: GraphRaceSpec) {
  const sim = createGraphSim(spec, true), observer = new GraphRaceObserver(), graph = sim.graph;
  const ids = sim.marbles.map(m => m.id), edgeIds = [...graph.edges.keys()], count = ids.length;
  const rows = new Map(ids.map((id, row) => [id, row]));
  const maxTicks = Math.ceil((PHYSICS.maxRaceSeconds + COUNTDOWN) / PHYSICS.dt) + 3;
  const poses = new Float32Array(maxTicks * count * 2), edges = new Uint8Array(maxTicks * count), order = new Uint8Array(maxTicks * count);
  let tick = 0;
  for (; tick < maxTicks; tick++) {
    if (tick) sim.step(); observer.update(sim);
    sim.marbles.forEach((m, row) => {
      const f = graph.edges.get(m.edgeId)!.table.frameAt(m.localS);
      const offset = (tick * count + row) * 2;
      poses[offset] = m.localS; poses[offset + 1] = sim.position(m).sub(f.p).dot(f.side);
      edges[tick * count + row] = edgeIds.indexOf(m.edgeId);
    });
    order.set(sim.standings().map(m => rows.get(m.id)!), tick * count);
    if (sim.phase === 'finished') break;
  }
  if (tick >= maxTicks) throw Error('Graph candidate exceeded bounded simulation');
  const summary = observer.summary(sim);
  const trace: GraphCompositionTrace = { ticks: tick + 1, endTime: sim.endTime, events: sim.events,
    orderAt: t => Array.from({ length: count }, (_, row) => ids[order[t * count + row]]),
    poseAt: (t, id) => { const row = rows.get(id)!, k = (t * count + row) * 2;
      return { id, localS: poses[k], lateral: poses[k + 1], edgeId: edgeIds[edges[t * count + row]] }; } };
  const composition = buildGraphSplitShot(graph, trace), readability = graphSplitReadability(graph, composition, trace);
  const scored = scoreGraphRace(summary.metrics, 'archetype' in spec && spec.archetype === 'bifurcacion' ? 20 : 0);
  return { spec, summary, scored, composition, readability, eligible: summary.metrics.allFinished && readability.readable && scored.score > 0 };
}

export interface GraphCuratedCandidate {
  spec: GraphRaceSpec; summary: GraphRaceSummary; scored: ReturnType<typeof scoreGraphRace>;
  readability: ReturnType<typeof graphSplitReadability>; eligible: boolean;
}

/** Explicitly rejects an unreadable candidate even in the exploration arm. */
export function curateGraphRaces(specs: readonly GraphRaceSpec[], options: { budgetMs?: number; now?: () => number; exploration?: boolean } = {}) {
  if (!specs.length) throw Error('Graph curation needs candidates');
  const now = options.now ?? Date.now, started = now(), considered: { seed: string; score: number; eligible: boolean; portraitMinPixels: number }[] = [];
  let best: GraphCuratedCandidate | null = null;
  for (const spec of specs) {
    const candidate = evaluateGraphRace(spec);
    considered.push({ seed: spec.seed, score: candidate.scored.score, eligible: candidate.eligible, portraitMinPixels: candidate.readability.portraitMinPixels });
    if (candidate.eligible && (!best || candidate.scored.score > best.scored.score)) best = candidate;
    if (best && options.exploration) break;
    if (now() - started >= (options.budgetMs ?? 4000)) break;
  }
  if (!best) throw Error('No readable complete branch race in candidate budget');
  return { best, considered, elapsedMs: now() - started, exploration: options.exploration ?? false };
}
