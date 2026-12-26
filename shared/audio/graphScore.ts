/** Internal v2 score adapter: actual contacts and confirmed common-edge passes. */
import type { GraphRaceSpec } from '../graphSim.ts';
import type { GraphRaceSummary } from '../graphObservation.ts';
import type { SimEvent } from '../sim.ts';
import { buildScore, sfxSeconds, type Score, type ScoreOptions } from './score.ts';

export function buildGraphScore(spec: GraphRaceSpec, summary: GraphRaceSummary, options: ScoreOptions = {}): Score {
  const marbles = spec.marbles.slice().sort((a, b) => a.id - b.id);
  const seats = new Map(marbles.map((m, seat) => [m.id, seat]));
  const events: SimEvent[] = summary.events.flatMap(e => {
    if (e.kind === 'route-enter' || e.kind === 'merge') return [];
    return [{ ...e, kind: e.kind, marbleId: e.marbleId === undefined ? undefined : seats.get(e.marbleId) }];
  });
  events.push(...summary.overtakes.map(e => ({ ...e, marbleId: seats.get(e.marbleId!) })));
  events.sort((a, b) => a.t - b.t || (a.marbleId ?? -1) - (b.marbleId ?? -1) || a.kind.localeCompare(b.kind));
  const score = buildScore({ seed: spec.seed, version: spec.version, marbles: marbles.map((m, id) => ({ ...m, id })) }, { ...summary, events }, options);
  // One quiet spatial cue for the leading split entry, not eight overlapping
  // effects. No false contact or anticipatory winner announcement.
  const entry = summary.events.find(e => e.kind === 'route-enter');
  const lead = options.lead ?? 0;
  if (entry && entry.t + lead + sfxSeconds('whoosh') <= score.duration) score.sfx.push({ t: entry.t + lead, kind: 'whoosh', gain: .22,
    pan: entry.routeId === spec.track.branches[0] ? -.35 : .35 });
  score.sfx.sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind) || a.pan - b.pan);
  return score;
}
