/**
 * Entry point of the simulators: which engine runs a spec, and batch runs.
 *
 *   version 1  `raceSim.ts`   fixed lanes. Frozen, for links already shared.
 *   version 2  `graphSim.ts`  the split course, reached through `publicRace.ts`.
 *   version 3  `packSim.ts`   marbles move sideways, touch and overtake.
 *   version 4  the same on the split course, `graphPackSim.ts`.
 *   version 5  version 3 with rivals that drive their own way, patches and pit stops.
 *   version 6  version 5 on the split course, without pit stops.
 */
import { PHYSICS, type RaceMetrics, type RaceSpec } from './spec.ts';
import type { Track } from './track.ts';
import { outroSeconds } from './ceremony.ts';
import { COUNTDOWN, RaceSim, type SimEvent, type SimOptions, type TensionSample } from './raceSim.ts';
import { PackSim } from './packSim.ts';

export * from './raceSim.ts';
export { PackSim } from './packSim.ts';

export interface SimSummary {
  metrics: RaceMetrics;
  /** Sim time when the race ended, including the countdown. */
  endTime: number;
  /** Total video length if this race were exported. */
  videoDuration: number;
  finishOrder: { id: number; name: string; place: number; finishTime: number }[];
  /** Timestamped race events. Contacts appear only when `trace` was requested. */
  events: SimEvent[];
  /** The tension curve. Empty unless `trace` was requested. */
  tension: TensionSample[];
}

/**
 * Runs a race to completion with no rendering. This is what the curator calls
 * 20 times per request, and what the exporter calls once to learn how many
 * frames it is about to draw.
 */
export function simulate(spec: RaceSpec, track?: Track, options: SimOptions = {}): SimSummary {
  const sim = createRaceSim(spec, track, options);
  let guard = Math.ceil((PHYSICS.maxRaceSeconds + COUNTDOWN) / PHYSICS.dt) + 10;
  while (sim.phase !== 'finished' && guard-- > 0) sim.step();
  return {
    metrics: sim.metrics(),
    endTime: sim.endTime,
    videoDuration: sim.endTime + outroSeconds(spec.version),
    finishOrder: sim.finishOrder.map((m) => ({
      id: m.id,
      name: m.name,
      place: m.place,
      finishTime: m.finishTime,
    })),
    events: sim.events,
    tension: sim.tension,
  };
}

export class UnsupportedSimulationVersion extends Error {
  constructor(readonly version: number) {
    super(`Unsupported simulation version: ${String(version)}`);
    this.name = 'UnsupportedSimulationVersion';
  }
}

/** One version boundary for curation, replay, audio tracing and client playback.
 * RaceSim remains the frozen v1 implementation; every engine gets a distinct
 * dispatch case instead of silently running old specs through new equations.
 */
export function createRaceSim(spec: RaceSpec, track?: Track, options: SimOptions = {}): RaceSim {
  switch (spec.version) {
    case 1: return new RaceSim(spec, track, options);
    case 3: case 5: return new PackSim(spec, track, options);
    default: throw new UnsupportedSimulationVersion(spec.version);
  }
}
