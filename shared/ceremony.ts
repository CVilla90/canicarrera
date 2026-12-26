/**
 * What surrounds a race in the video: the podium after it and, if asked for, the
 * "pick your marble" introduction before it.
 *
 * Picture, music, camera and export all read their times from here. Nothing in
 * this file can reach the simulators.
 *
 * Races shared before overtaking existed keep their short ending: an old link still
 * gives the same race, the same music and a video of the same length.
 */
import { OUTRO } from './raceSim.ts';

/** Seconds after the last marble is home. */
export const PODIUM = {
  /** Cut from the finish line to the podium. */
  start: 1.4,
  /** When first, second and third place land on their steps, counted from `start`. The winner is last. */
  landings: [3.1, 1.95, 0.9] as readonly number[],
  /** The winner's crown arrives this long after the winner. */
  crown: 0.75,
  /** The brand card begins, over the podium. */
  card: 10.2,
  /** End of the video. */
  end: 13.8,
} as const;

/** Simulation versions 3 and 4 end on a podium. */
export const hasPodium = (version: number): boolean => version >= 3;
/** Seconds of video after the race ends. */
export const outroSeconds = (version: number): number => (hasPodium(version) ? PODIUM.end : OUTRO);

/** Length of the optional introduction, and its beats counted from its first frame. */
export const INTRO = {
  seconds: 5,
  /** Marbles appear one after another. */
  arrive: 0.1, arriveEach: 0.09, arriveTime: 0.6,
  /** Each one hops in turn while people choose. */
  hop: 1.7, hopEach: 0.22,
  /** They fly to the grid, reaching it exactly as the start lights begin. */
  leave: 3.9, leaveEach: 0.05,
} as const;
