/**
 * The race spec is the contract between everything.
 *
 * A seed is the *input* to generation; the spec is the *output*. The spec is
 * fully expanded — every marble trait, every track segment, resolved to numbers
 * — so replaying it needs no generator at all. That is what lets the generator
 * keep evolving without breaking races people already shared, and what lets a
 * future Blender exporter consume a race without importing a line of our
 * simulation code.
 */
import type { Drive, RivalName } from './cast.ts';
import type { Hazard, PitStop } from './hazards.ts';

/**
 * Bump on ANY change that alters race outcomes: physics constants, integration
 * order, arc-table resolution, segment geometry, RNG stream labels.
 *
 * v1 — first production version: every marble keeps its side of the track.
 * v2 — the split course (`graphSim.ts`).
 * v3 — marbles move across the track, touch and overtake (`packSim.ts`).
 * v4 — the same on the split course (`graphPackSim.ts`).
 * v5 — rivals with their own way of driving, patches on the road and pit stops.
 * v6 — v5 on the split course, without pit stops.
 *
 * This is the version new ordinary races get. The engine follows the spec's own
 * `version`, so a race made with v1 still runs on v1.
 */
export const SIM_VERSION = 5;

/**
 * Bump when the generator's taste changes but old specs still replay correctly.
 *
 * v2 — added the jungla / desierto / glaciar worlds. `meta.pick(PALETTE_NAMES)`
 * draws once regardless of how long that list is, and palette only feeds the
 * marbles' saturation and lightness, so a seed keeps its archetype, its track,
 * its marble physics and its winner. Only the *world it is set in* changes.
 * That is a taste change, not a simulation change: `SIM_VERSION` stays 1 and
 * every `?r=<id>` link replays byte-identically.
 *
 * v3 — added the Grand Prix world. This only expands the cosmetic world roll;
 * existing fully-expanded race specs still replay without any physics change.
 * v4 — opt-in open Circuit grammar. Seeded unversioned requests still use v3;
 * new unseeded requests select v4 and shared URLs carry the actual version.
 * v7 — v6 with the Dark Forest in the world roll. Same tracks, same marbles.
 * v8 — races for simulation v3, with real overtaking. Versions 3 to 7 keep
 * making simulation v1 races, so their links keep their results.
 * v10 — simulation v5: every rival drives its own way, the road has patches that
 * help or hinder a little, and the Grand Prix has pit stops. Same tracks as v8.
 */
export const GENERATOR_VERSION = 10;
export type GeneratorVersion = 3 | 4 | 6 | 7 | 8 | 10;
export const PLAIN_GENERATORS: readonly GeneratorVersion[] = [3, 4, 6, 7, 8, 10];
/** The split course has its own numbers. 5: fixed lanes, simulation v2. 9: overtaking, v4. 11: rivals and patches, v6. */
export type SplitGenerator = 5 | 9 | 11;
export const SPLIT_GENERATOR = 11;
export const isSplitGenerator = (generator: unknown): generator is SplitGenerator => generator === 5 || generator === 9 || generator === 11;
/** Simulation version a generator makes races for. */
export const simVersionOf = (generator: GeneratorVersion | SplitGenerator): number => ({ 3: 1, 4: 1, 6: 1, 7: 1, 8: 3, 10: 5, 5: 2, 9: 4, 11: 6 })[generator];

// ---------------------------------------------------------------- track

export type SegmentKind =
  | 'ramp'
  | 'sweep'
  | 'chicane'
  | 'spiral'
  | 'plunge'
  | 'roller'
  | 'hairpin'
  | 'runout';

/** Straight launch or connector. */
export interface RampSegment {
  k: 'ramp';
  /** Horizontal length, metres. */
  len: number;
  /** Vertical drop over the segment, metres. */
  drop: number;
}

/** Long constant-radius bend. `turn` is the signed total heading change, radians. */
export interface SweepSegment {
  k: 'sweep';
  len: number;
  drop: number;
  turn: number;
}

/** Quick left-right-left. `swing` is the lateral amplitude, `beats` the count. */
export interface ChicaneSegment {
  k: 'chicane';
  len: number;
  drop: number;
  swing: number;
  beats: number;
}

/** Helix. Marbles bunch up here, which is where lead changes come from. */
export interface SpiralSegment {
  k: 'spiral';
  radius: number;
  turns: number;
  drop: number;
  dir: 1 | -1;
}

/** Short and steep — the speed injector. */
export interface PlungeSegment {
  k: 'plunge';
  len: number;
  drop: number;
}

/** Undulating floor. Never actually goes uphill; see `buildSegment`. */
export interface RollerSegment {
  k: 'roller';
  len: number;
  drop: number;
  waves: number;
  amp: number;
}

/** 180-degree turn at a tight radius. */
export interface HairpinSegment {
  k: 'hairpin';
  radius: number;
  drop: number;
  dir: 1 | -1;
}

/** Gentle final straight, where a close finish gets decided. */
export interface RunoutSegment {
  k: 'runout';
  len: number;
  drop: number;
}

export type Segment =
  | RampSegment
  | SweepSegment
  | ChicaneSegment
  | SpiralSegment
  | PlungeSegment
  | RollerSegment
  | HairpinSegment
  | RunoutSegment;

export interface TrackSpec {
  /** Where the grid sits and which way it points (radians in the xz plane). */
  heading: number;
  segments: Segment[];
  /** Inner radius of the glass chute, metres. */
  tubeRadius: number;
  /** Finish line this many metres before the end of the tube (run-off room). */
  finishOffset: number;
}

// ---------------------------------------------------------------- marbles

export interface MarbleSpec {
  id: number;
  name: string;
  /** HSL, 0-1 each. Kept as numbers so any renderer can interpret them. */
  hue: number;
  sat: number;
  light: number;
  /** Rolling resistance coefficient. */
  mu: number;
  /** Aerodynamic drag coefficient. */
  cd: number;
  mass: number;
  /** Lateral sway — cosmetic-looking, but it feeds collision geometry. */
  swayFreq: number;
  swayPhase: number;
  swayAmp: number;
  /** Grid slot, 0 = front row. */
  slot: number;
  /** Which side of the tube it starts on. */
  lane: 1 | -1;
  /** From simulation v5 on: who it is and how it drives, copied from `cast.ts` when the race is made. */
  rival?: RivalName;
  drive?: Drive;
}

// ---------------------------------------------------------------- spec

export const LEGACY_ARCHETYPE_NAMES = ['descenso', 'helice', 'guantelete', 'acantilado', 'serpiente'] as const;
export type LegacyArchetypeName = typeof LEGACY_ARCHETYPE_NAMES[number];
export type ArchetypeName = LegacyArchetypeName | 'circuito';

export type PaletteName =
  | 'space'
  // Orbit worlds — star fields, no ground, the original six.
  | 'neon'
  | 'citrico'
  | 'hielo'
  | 'magma'
  | 'bruma'
  | 'arcade'
  // Surface worlds — gradient sky, terrain, scenery, drifting motes.
  | 'jungla'
  | 'selvaoscura'
  | 'desierto'
  | 'glaciar'
  | 'grandprix';

export interface RaceSpec {
  version: number;
  generator: number;
  /** The seed the user sees and shares. */
  seed: string;
  /** Stream root for the per-substep wander noise. Usually equal to `seed`. */
  simSeed: string;
  archetype: ArchetypeName;
  palette: PaletteName;
  track: TrackSpec;
  marbles: MarbleSpec[];
  /** From simulation v5 on. */
  hazards?: Hazard[];
  pits?: PitStop | null;
}

/** Everything the curator measured while choosing this race. */
export interface RaceMetrics {
  /** Winner's finish time, seconds. */
  duration: number;
  /** Time between 1st and 2nd, seconds. Small is exciting. */
  finishMargin: number;
  /** Time between 1st and last, seconds. */
  spread: number;
  /** How many times the leader changed (with hysteresis, so no jitter). */
  leadChanges: number;
  /** Lead changes in the final quarter. */
  lateChanges: number;
  /** Fraction of the race the eventual winner spent in front. 1 = runaway. */
  frontRunning: number;
  /** Largest leader-to-last gap seen, metres. */
  maxGap: number;
  /** Whether every marble crossed the line. */
  allFinished: boolean;
}

export interface RaceRecord {
  id: string;
  spec: import('./publicRace.ts').PublicRaceSpec;
  metrics: RaceMetrics | import('./graphObservation.ts').GraphRaceMetrics;
  /** Curation score, 0-1. Useful later for the data flywheel (PLAN §2b). */
  score: number;
  /** True when this race skipped curation — the exploration arm (PLAN §2b). */
  exploration: boolean;
  createdAt: number;
}

// ---------------------------------------------------------------- physics constants
//
// These ARE the sim version. Changing any of them changes every race ever run.

export const PHYSICS = {
  /** m/s^2 */
  gravity: 9.8,
  /** A solid sphere rolling without slipping only converts 5/7 of gravity. */
  rollingFactor: 5 / 7,
  /** Fixed simulation substep. */
  dt: 1 / 120,
  marbleRadius: 0.34,
  /** Ornstein-Uhlenbeck luck term. */
  wanderDrive: 9,
  wanderDecay: 1.1,
  wanderClamp: 1.6,
  /** Restitution when a marble rear-ends another. */
  restitution: 0.85,
  /** Deceleration applied after crossing the line. */
  brake: 2.2,
  /** Give up on stragglers this long after the winner. */
  stragglerTimeout: 25,
  /** Hard ceiling so a broken track can never hang the curator. */
  maxRaceSeconds: 150,
} as const;

export const MARBLE_COUNT = 8;
