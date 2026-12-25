/**
 * What can be heard in the Dark Forest besides the race: calls among the trees,
 * drips and bats once the leader is under the rock.
 *
 * Separate calls with silence between them, never a constant bed: the same rule
 * the crowd follows, because a loop that never stops is tiring.
 */
import { stream } from '../rng.ts';
import { forestPoints, planForest } from '../darkForest.ts';
import type { RaceSpec } from '../spec.ts';
import { COUNTDOWN, createRaceSim } from '../sim.ts';
import { buildTrack } from '../track.ts';

export type WildKind = 'cricket' | 'frog' | 'macaw' | 'howler' | 'leaves' | 'drip' | 'bats' | 'cavern';
export interface WildCall { t: number; kind: WildKind; gain: number; pan: number; /** 0.8 to 1.2: no two animals share a voice. */ pitch: number }
/** Longest each one lasts, in seconds, echo not included. */
export const WILD_SECONDS: Record<WildKind, number> = { cricket: .6, frog: .45, macaw: .75, howler: 2.2, leaves: 2.4, drip: .16, bats: .4, cavern: 4.2 };

/** Seconds into the video at which the leader enters the cave, or null if this course has none. */
export function caveEntry(spec: RaceSpec): number | null {
  const track = buildTrack(spec.track), plan = planForest(forestPoints(track.total, (s) => track.table.frameAt(s)), track.total, track.finishS); if (!plan.cave) return null;
  const sim = createRaceSim(spec, track), mouth = plan.cave.mouthS;
  for (let t = 0; t < 240; t += .25) { sim.advanceTo(t); if (sim.marbles.some((m) => m.s >= mouth)) return t; if (sim.phase === 'finished') break; }
  return null;
}

export function wildCalls(seed: string, duration: number, cave: number | null): WildCall[] {
  const rng = stream(seed, 'cosmetic:dark-forest:sound:v1'), calls: WildCall[] = [], under = cave ?? Infinity;
  const every = (kind: WildKind, from: number, to: number, gap: readonly [number, number], gain: readonly [number, number]): void => {
    for (let t = from + rng.range(0, gap[1]); t < Math.min(to, duration - WILD_SECONDS[kind] - .3); t += WILD_SECONDS[kind] + rng.range(gap[0], gap[1]))
      calls.push({ t, kind, gain: rng.range(gain[0], gain[1]), pan: rng.range(-.85, .85), pitch: rng.range(.82, 1.2) }); };
  // The forest is loudest before the start, and goes quiet at the mouth of the cave.
  every('cricket', 0, under - 1, [.7, 2.2], [.1, .26]); every('frog', 1, under - 1, [2.2, 5.5], [.2, .42]); every('leaves', 0, under, [3.5, 7], [.25, .5]);
  every('macaw', .6, Math.min(under, COUNTDOWN + 22), [4.5, 9], [.22, .4]); every('howler', COUNTDOWN + 6, under - 3, [11, 19], [.3, .5]);
  if (cave !== null) { every('drip', cave, duration, [.5, 1.9], [.25, .6]); every('bats', cave + .4, duration, [5, 10], [.16, .32]); every('cavern', cave - .5, duration, [2.5, 5], [.4, .7]); }
  return calls.sort((a, b) => a.t - b.t || a.kind.localeCompare(b.kind) || a.pan - b.pan);
}
