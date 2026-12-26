/**
 * The soundtrack, as data.
 *
 * This file turns a race into a **score**: a list of timed notes, a list of
 * timed sound effects, and a curve describing how excited the crowd is. It
 * contains no Web Audio, no oscillators and no DOM — exactly the same split the
 * project already makes between `shared/sim.ts` and `client/scene`, and for the
 * same reason. The score is renderer-free, so `npm test` can assert things about
 * the music in node, and a future consumer (a server-side mixdown, a MIDI
 * export, a visualiser) is a second reader rather than a rewrite.
 *
 * ## The three rails
 *
 * 1. **Same seed, same soundtrack.** Every random choice comes from a cosmetic
 *    RNG stream keyed on the seed. Nothing here can reach the simulator, so a
 *    change to the music can never change who wins.
 * 2. **Written against events, never against a clock.** Export runs faster than
 *    realtime, so anything derived from wall-clock playback would desync the
 *    moment a frame took longer than 1/30 s. Every time in this file is a
 *    position in the finished video, measured from frame 0.
 * 3. **We know the whole race before it starts.** The sim is fully computed
 *    before a note is scheduled, so the arrangement can be laid down *against*
 *    the race — the drop lands exactly on lights-out, the breakdown backs off
 *    when the field is strung out, and the last phrase builds into a finish the
 *    music already knows is coming. Live-reactive systems cannot do that.
 *
 * ## Why it is synthesised rather than sampled
 *
 * PLAN §5.1 calls Content ID, not licensing, the real risk: a properly licensed
 * loop can still be *in* YouTube's fingerprint database, and this tool exists to
 * make videos people upload. Procedural drum and bass has no fingerprint to
 * match, ships as a few kilobytes of arithmetic instead of megabytes of audio,
 * and is deterministic for free.
 */
import { planTheme, THEMES, type Rolling, type ThemeName, type ThemePlan } from './themes.ts';
import type { WildCall } from './wildScore.ts';
import { COUNTDOWN, type SimEvent, type SimSummary, type TensionSample } from '../sim.ts';
import { hasPodium, INTRO, PODIUM } from '../ceremony.ts';
import { COSMETIC, stream, type Rng } from '../rng.ts';
import { clamp } from '../vec3.ts';
import type { RaceSpec } from '../spec.ts';

// ---------------------------------------------------------------- tempo

/**
 * 174 BPM — the tempo drum and bass has run at for thirty years, and the reason
 * the arithmetic below lands so cleanly against the race.
 */
export const BPM = 174;
/** Seconds per beat. */
export const BEAT = 60 / BPM;
/** Seconds per 4/4 bar. */
export const BAR = BEAT * 4;
/** Sixteenth note. The grid everything in the arrangement snaps to. */
export const STEP = BAR / 16;

/**
 * Bars of intro before the lights go out.
 *
 * Two bars is 2.759 s against a 3 s countdown, so the bar grid is anchored at
 * `COUNTDOWN - 2 * BAR` and **the drop lands exactly on lights-out** rather than
 * near it. That single alignment is most of what makes the music feel like it
 * belongs to the race instead of being played underneath it.
 */
export const INTRO_BARS = 2;

/** Video time at which the bar grid begins. */
export const BAR_ZERO = COUNTDOWN - INTRO_BARS * BAR;

export const MUSIC_GENRES = [
  'dnb',
  'kids',
  'rock',
  'arcade',
  'electronic',
  'orchestral',
  'latin',
] as const;
export type MusicGenre = (typeof MUSIC_GENRES)[number];
export const DEFAULT_MUSIC_GENRE: MusicGenre = 'dnb';

/** Resolve the setup panel's Random choice without touching simulation RNG. */
export function musicGenreForSeed(seed: string): MusicGenre {
  return stream(seed, `${COSMETIC.music}:genre-choice`).pick(MUSIC_GENRES);
}

export interface MusicGrid {
  bpm: number;
  beat: number;
  bar: number;
  step: number;
  introBars: number;
  barZero: number;
}

const GENRE_TEMPO: Record<MusicGenre, { bpm: number; introBars: number }> = {
  dnb: { bpm: BPM, introBars: INTRO_BARS },
  kids: { bpm: 132, introBars: 1 },
  rock: { bpm: 148, introBars: 1 },
  arcade: { bpm: 156, introBars: 1 },
  electronic: { bpm: 128, introBars: 1 },
  orchestral: { bpm: 120, introBars: 1 },
  latin: { bpm: 126, introBars: 1 },
};

export function isMusicGenre(value: unknown): value is MusicGenre {
  return typeof value === 'string' && MUSIC_GENRES.some((genre) => genre === value);
}

/** The score grid for a genre, anchored so its main section starts at lights-out. */
export function musicGrid(genre: MusicGenre): MusicGrid {
  const profile = GENRE_TEMPO[genre];
  const beat = 60 / profile.bpm;
  const bar = beat * 4;
  return {
    bpm: profile.bpm,
    beat,
    bar,
    step: bar / 16,
    introBars: profile.introBars,
    barZero: COUNTDOWN - profile.introBars * bar,
  };
}

// ---------------------------------------------------------------- music

export type Voice =
  | 'kick'
  | 'snare'
  | 'ghost'
  | 'hat'
  | 'ride'
  | 'sub'
  | 'reese'
  | 'stab'
  | 'bell'
  | 'pluck'
  | 'guitar'
  | 'bassGuitar'
  | 'chip'
  | 'synthLead'
  | 'strings'
  | 'brass'
  | 'marimba'
  | 'conga'
  | 'riser'
  | 'impact';

export interface MusicNote {
  /** Seconds from the first frame of the video. */
  t: number;
  voice: Voice;
  /** MIDI note number. Ignored by the percussion voices. */
  note: number;
  /** 0-1. */
  gain: number;
  /** Seconds. The synth may shorten a note but never lengthen it past this. */
  dur: number;
}

// ---------------------------------------------------------------- sfx

export type SfxKind =
  | 'beep'
  | 'go'
  | 'clack'
  | 'whoosh'
  | 'cheer'
  | 'clap'
  | 'chime'
  | 'horn';

export interface SfxHit {
  t: number;
  kind: SfxKind;
  /** 0-1. */
  gain: number;
  /** Stereo position, -1 left to 1 right. */
  pan: number;
}

/**
 * The shape of every one-shot, in one table.
 *
 * **The rail this table exists to enforce: an effect is short, it fades in, and
 * it fades out.** A sound effect that starts at full amplitude clicks, one that
 * stops at full amplitude clicks louder, and one that outstays its welcome turns
 * a race into a noise floor. Putting the envelopes here rather than inside the
 * synth means `npm test` can assert the rule instead of trusting that whoever
 * writes the next effect remembers it — and the music bed is deliberately *not*
 * in this table, because a continuous arrangement is the one thing that is
 * allowed to be long.
 */
export interface SfxShape {
  /** Fade-in, seconds. Never zero. */
  attack: number;
  /** Full-amplitude portion, seconds. May be zero for a transient. */
  hold: number;
  /** Fade-out, seconds. Never zero. */
  release: number;
}

/** Nothing in `SFX_SHAPES` may last longer than this. */
export const SFX_MAX_SECONDS = 1.8;

export const SFX_SHAPES: Record<SfxKind, SfxShape> = {
  // Countdown pip. Tiny, so five of them read as a rhythm rather than a drone.
  beep: { attack: 0.006, hold: 0.05, release: 0.09 },
  // Lights out. The one effect allowed to be a statement.
  go: { attack: 0.004, hold: 0.06, release: 0.7 },
  // Marble on marble. Percussive by nature; the fades exist to stop the click.
  clack: { attack: 0.002, hold: 0.008, release: 0.09 },
  // A marble going past the camera.
  whoosh: { attack: 0.09, hold: 0.02, release: 0.22 },
  // The crowd reacting to something. Swells in, decays out.
  cheer: { attack: 0.18, hold: 0.3, release: 0.75 },
  clap: { attack: 0.01, hold: 0.22, release: 0.45 },
  // Crossing the line.
  chime: { attack: 0.005, hold: 0.04, release: 0.95 },
  horn: { attack: 0.02, hold: 0.34, release: 0.3 },
};

export const sfxSeconds = (kind: SfxKind): number => {
  const shape = SFX_SHAPES[kind];
  return shape.attack + shape.hold + shape.release;
};

// ---------------------------------------------------------------- score

export interface CrowdSwell {
  t: number;
  /** Seconds. Crowd noise is never allowed to become a continuous bed. */
  dur: number;
  /** 0-1. */
  level: number;
}

export interface Score {
  seed: string;
  genre: MusicGenre;
  /** Seconds. Always exactly the video's duration. */
  duration: number;
  bpm: number;
  /** Video time of lights-out, which is also the drop. */
  dropAt: number;
  music: MusicNote[];
  sfx: SfxHit[];
  crowd: CrowdSwell[];
  /** Animal calls, only in the worlds that have them. */
  wild?: WildCall[];
  /** The world's own music. While it plays, `music` stays silent. */
  theme?: ThemePlan;
  rolling?: Rolling;
}

/**
 * Safety valve on the note count.
 *
 * Every note becomes three or four Web Audio nodes, and an `OfflineAudioContext`
 * needs all of them constructed before rendering starts. A 150-second race at
 * the busiest energy would otherwise build tens of thousands of nodes on a phone
 * that is already holding a supersampled frame buffer.
 */
const MAX_NOTES = 6000;

/**
 * Roots to choose from, as MIDI notes.
 *
 * All minor, all low. The choice is cosmetic — it changes the key of the
 * soundtrack and nothing else — but it means two races do not sound like the
 * same track twice.
 */
const ROOTS = [38, 40, 41, 43, 45];

/**
 * Semitone offsets of the four chords, one per two bars.
 *
 * i - VI - III - VII in natural minor: the progression that underpins most of
 * the genre, and it resolves without ever needing a leading tone.
 */
const PROGRESSION = [0, 8, 3, 10];

/** Energy of a bar: 0 intro, 1 breakdown, 2 body, 3 drop. */
type Energy = 0 | 1 | 2 | 3;

export interface ScoreOptions {
  /**
   * Override the seed used for the cosmetic choices (key, fills). Defaults to
   * the spec's seed, which is what makes a shared link sound identical.
   */
  seed?: string;
  /** The piece to play. Without it the score is only its notes. */
  theme?: ThemeName;
  /** Speed of the front of the race, from `pace()` of its timeline. */
  pace?: { step: number; samples: number[] };
  /** Explicit user choice. Defaults to drum and bass for saved-setting compatibility. */
  genre?: MusicGenre;
  /** Seconds of introduction before the countdown. The race's own music is the same with or without it. */
  lead?: number;
}

/**
 * Builds the whole soundtrack for a race.
 *
 * Needs a summary produced with `trace: true` — without the contact events and
 * the tension curve the arrangement still works, it just loses the marble
 * impacts and arranges to a flat race instead of the real one.
 */
export function buildScore(
  spec: Pick<RaceSpec, 'seed' | 'marbles'> & { version?: number },
  summary: Pick<SimSummary, 'endTime' | 'videoDuration' | 'events' | 'tension'>,
  options: ScoreOptions = {},
): Score {
  const seed = options.seed ?? spec.seed;
  const genre = options.genre ?? (options.theme ? THEMES[options.theme].fallback : DEFAULT_MUSIC_GENRE);
  const grid = musicGrid(genre);
  const rng = stream(seed, `${COSMETIC.music}:${genre}`);
  const duration = summary.videoDuration;
  const lead = options.lead ?? 0;
  const podium = hasPodium(spec.version ?? 1);

  const tension = tensionLookup(summary.tension, summary.endTime);
  const energies = planEnergy(summary.endTime, duration, tension, rng, grid, podium);

  // Nothing after the flag but the tail of what is already ringing; with a
  // podium, the band plays on and stops together on the first bar of the brand card.
  const barLine = (t: number): number => grid.barZero + Math.ceil((t - grid.barZero) / grid.bar) * grid.bar;
  const until = podium ? barLine(summary.endTime + PODIUM.card) : summary.endTime + 2.2;
  const music = arrange(genre, energies, rng, until, grid);
  const sfx = soundEffects(spec, summary.events, duration);
  const crowd = crowdBed(summary.tension, summary.events, duration, podium ? summary.endTime : null);

  if (podium || lead > 0) {
    const tonic = tonicOf(music, grid), scale = genre === 'kids' || genre === 'latin' ? MAJOR : MINOR, voice = SOLO[genre];
    if (podium) {
      for (const step of [0, scale[1], scale[2], 12]) push(music, { t: until, voice, note: tonic + step, gain: 0.3, dur: Math.min(1.4, duration - until - 0.05) });
      push(music, { t: until, voice: 'impact', note: tonic - 36, gain: 0.55, dur: Math.min(1.2, duration - until - 0.05) });
      sfx.push(...podiumEffects(summary.endTime + PODIUM.start, spec.marbles.length));
    }
    if (lead > 0) {
      music.push(...introMusic(music, grid, lead, tonic, scale, genre, spec.marbles.length));
      sfx.push(...introEffects(lead, spec.marbles.length));
      // Everything was written in race time, where the introduction is negative.
      for (const event of [...music, ...sfx, ...crowd]) event.t += lead;
    }
    music.sort((a, b) => a.t - b.t);
    sfx.sort(inOrder);
  }

  const score: Score = { seed, genre, duration: duration + lead, bpm: grid.bpm, dropAt: COUNTDOWN + lead, music, sfx, crowd };
  if (options.theme) score.theme = planTheme(options.theme, summary, podium, lead);
  return score;
}

// ---------------------------------------------------------------- before and after

/** Who plays alone: one note per marble in the introduction, the last chord after the podium. */
const SOLO: Record<MusicGenre, Voice> = { dnb: 'pluck', kids: 'bell', rock: 'guitar', arcade: 'chip', electronic: 'synthLead', orchestral: 'bell', latin: 'marimba' };
/** Who keeps time underneath until the race begins. */
const PULSE: Record<MusicGenre, Voice> = { dnb: 'sub', kids: 'pluck', rock: 'bassGuitar', arcade: 'sub', electronic: 'sub', orchestral: 'strings', latin: 'bassGuitar' };
/** Five-note scales: whatever order the notes come in, they fit the song. */
const MAJOR = [0, 4, 7, 9, 12], MINOR = [0, 3, 7, 10, 12];

/** The song's home note, near middle C. Drum and bass announces it with its riser; the rest open their main section on it. */
function tonicOf(music: readonly MusicNote[], grid: MusicGrid): number {
  const drop = grid.barZero + grid.introBars * grid.bar;
  const opening = music.filter((n) => n.note > 0 && Math.abs(n.t - drop) < 1e-6).map((n) => n.note);
  const home = music.find((n) => n.voice === 'riser')?.note ?? (opening.length ? Math.min(...opening) : 48);
  return 60 + (((home % 12) + 12) % 12);
}

/** The song's own opening bars, looped back to the first frame, and one rising note as each marble arrives and hops. */
function introMusic(music: readonly MusicNote[], grid: MusicGrid, lead: number, tonic: number, scale: readonly number[], genre: MusicGenre, marbles: number): MusicNote[] {
  const voice = SOLO[genre];
  const span = grid.introBars * grid.bar, notes: MusicNote[] = [];
  const loop = music.filter((n) => n.t < grid.barZero + span - 1e-6 && n.voice !== 'riser' && n.voice !== 'snare');
  for (let back = span; back < lead + COUNTDOWN; back += span) for (const n of loop) if (n.t - back >= -lead) notes.push({ ...n, t: n.t - back });
  const snap = (t: number): number => grid.barZero + Math.round((t - grid.barZero) / grid.step) * grid.step;
  const solo = (age: number, i: number, gain: number): void => {
    notes.push({ t: Math.max(snap(-lead), snap(age - lead)) , voice, note: tonic + scale[i % scale.length] + (i >= scale.length ? 12 : 0), gain, dur: grid.step * 2.5 });
  };
  for (let i = 0; i < marbles; i++) {
    solo(INTRO.arrive + i * INTRO.arriveEach + INTRO.arriveTime * 0.6, i, 0.45);
    solo(INTRO.hop + i * INTRO.hopEach, i, 0.7);
  }
  // Two beats, a rest, and again: enough to nod along, little enough for the start to feel like one.
  for (let beat = Math.ceil((-lead - grid.barZero) / grid.beat); grid.barZero + beat * grid.beat < 0; beat++) if (((beat % 4) + 4) % 4 !== 3) {
    notes.push({ t: grid.barZero + beat * grid.beat, voice: PULSE[genre], note: tonic - 24, gain: 0.6, dur: grid.beat * 0.8 });
    if (beat % 2 === 0) notes.push({ t: grid.barZero + beat * grid.beat, voice, note: tonic - 12 + scale[1 + (((beat / 2) % 2) + 2) % 2], gain: 0.3, dur: grid.beat * 0.9 });
  }
  return notes.filter((n) => n.t >= -lead);
}

const seatOf = (i: number, count: number): number => ((i / Math.max(1, count - 1)) * 2 - 1) * 0.55;

/** Marbles popping into view, then flying off to the grid. */
function introEffects(lead: number, marbles: number): SfxHit[] {
  const hits: SfxHit[] = [];
  for (let i = 0; i < marbles; i++) hits.push({ t: INTRO.arrive + i * INTRO.arriveEach + INTRO.arriveTime * 0.6 - lead, kind: 'clack', gain: 0.3, pan: seatOf(i, marbles) });
  for (const i of [0, 3, 6]) hits.push({ t: INTRO.leave + i * INTRO.leaveEach - lead, kind: 'whoosh', gain: 0.4, pan: seatOf(i, 7) });
  return hits;
}

/** Third, second and first landing on their steps, each one louder than the last. */
function podiumEffects(start: number, marbles: number): SfxHit[] {
  const hits: SfxHit[] = [], sides = [0, -0.4, 0.4];
  PODIUM.landings.slice(0, marbles).forEach((landing, place) => {
    const t = start + landing, pan = sides[place];
    hits.push({ t: t - 0.4, kind: 'whoosh', gain: 0.35, pan }, { t, kind: 'clack', gain: 0.6, pan }, { t: t + 0.04, kind: 'clap', gain: [0.9, 0.45, 0.35][place], pan: pan / 2 });
    if (place === 0) hits.push({ t, kind: 'chime', gain: 0.8, pan: 0 }, { t: t + 0.05, kind: 'cheer', gain: 0.9, pan: 0 },
      { t: t + PODIUM.crown, kind: 'horn', gain: 0.45, pan: 0 }, { t: t + PODIUM.crown + 0.35, kind: 'clap', gain: 0.7, pan: 0.3 });
  });
  return hits;
}

// ---------------------------------------------------------------- arrangement

/**
 * Reads the tension curve at any video time.
 *
 * Returns 0 before lights-out (nothing has happened yet) and holds the final
 * value through the outro, so the last phrase of music does not deflate the
 * instant the winner crosses the line.
 */
function tensionLookup(samples: TensionSample[], endTime: number): (t: number) => number {
  if (samples.length === 0) return () => 0.5;
  return (t: number): number => {
    if (t < COUNTDOWN) return 0;
    if (t >= endTime) return samples[samples.length - 1].level;
    // The samples are evenly spaced at 5 Hz, so this is an index rather than a
    // search — worth it because the planner calls it once per bar per race and
    // the crowd bed calls it a few hundred times.
    const first = samples[0].t;
    const spacing = samples.length > 1 ? (samples[samples.length - 1].t - first) / (samples.length - 1) : 1;
    const index = clamp(Math.round((t - first) / spacing), 0, samples.length - 1);
    return samples[index].level;
  };
}

/**
 * One energy value per bar, for the whole video.
 *
 * The 16-bar cycle underneath is the genre's own structure — eight bars of drop,
 * four of breakdown, four building back — and the race is then allowed to
 * override it: a bar where the front two are fighting is a drop bar whatever the
 * cycle says, and the last few bars before the finish always are. That ordering
 * is the point. The form gives it shape; the race gives it meaning.
 */
function planEnergy(
  endTime: number,
  duration: number,
  tension: (t: number) => number,
  rng: Rng,
  grid: MusicGrid,
  podium: boolean,
): Energy[] {
  const bars = Math.max(grid.introBars + 1, Math.ceil((duration - grid.barZero) / grid.bar));
  const finishBar = (endTime - grid.barZero) / grid.bar;
  // A phrase offset drawn from the seed, so two races of the same length do not
  // put the breakdown in the same place.
  const offset = rng.int(4) * 4;

  const energies: Energy[] = [];
  for (let bar = 0; bar < bars; bar++) {
    if (bar < grid.introBars) {
      energies.push(0);
      continue;
    }
    if (bar >= finishBar && podium) {
      // A breath at the line, a build while third and second go up, and the
      // chorus from the winner's landing to the brand card.
      const since = grid.barZero + (bar + 0.5) * grid.bar - endTime;
      energies.push(since < PODIUM.start ? 1 : since < PODIUM.start + PODIUM.landings[0] ? 2 : 3);
      continue;
    }
    if (bar >= finishBar) {
      // After the flag: one bar of aftermath, then out of the way of the crowd.
      energies.push(bar >= finishBar + 2 ? 0 : 1);
      continue;
    }

    const phase = (bar - grid.introBars + offset) % 16;
    let energy: Energy = phase < 8 ? 3 : phase < 12 ? 1 : 2;

    const level = tension(grid.barZero + (bar + 0.5) * grid.bar);
    if (level > 0.66) energy = 3;
    else if (level < 0.34 && energy === 3) energy = 2;
    // The run-in is always full: the finish is the loudest thing in the race.
    if (bar >= finishBar - 4) energy = 3;

    energies.push(energy);
  }
  return energies;
}

/** Appends a note if there is room in the budget. */
function push(notes: MusicNote[], note: MusicNote): void {
  if (notes.length < MAX_NOTES) notes.push(note);
}

/** Routes the shared race-energy plan into the selected genre vocabulary. */
function arrange(
  genre: MusicGenre,
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  switch (genre) {
    case 'kids':
      return arrangeKids(energies, rng, until, grid);
    case 'rock':
      return arrangeRock(energies, rng, until, grid);
    case 'arcade':
      return arrangeArcade(energies, rng, until, grid);
    case 'electronic':
      return arrangeElectronic(energies, rng, until, grid);
    case 'orchestral':
      return arrangeOrchestral(energies, rng, until, grid);
    case 'latin':
      return arrangeLatin(energies, rng, until, grid);
    case 'dnb':
      return arrangeDnb(energies, rng, until, grid);
  }
}

/** Classic two-step DnB, with its kick/snare grid and rolling half-time feel. */
function arrangeDnb(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(ROOTS);

  for (let bar = 0; bar < energies.length; bar++) {
    const barStart = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const chord = PROGRESSION[Math.floor(bar / 2) % PROGRESSION.length];
    const at = (step: number): number => barStart + step * grid.step;
    const last = bar === energies.length - 1;

    if (energy === 0) {
      // ---- intro: air, a pulse, and a riser that resolves on the drop.
      push(notes, { t: barStart, voice: 'hat', note: 0, gain: 0.16, dur: 0.05 });
      push(notes, { t: at(4), voice: 'hat', note: 0, gain: 0.12, dur: 0.05 });
      push(notes, { t: at(8), voice: 'hat', note: 0, gain: 0.16, dur: 0.05 });
      push(notes, { t: at(12), voice: 'hat', note: 0, gain: 0.12, dur: 0.05 });
      if (bar === 0) {
        push(notes, {
          t: barStart,
          voice: 'riser',
          note: root + 12,
          gain: 0.34,
          dur: grid.introBars * grid.bar,
        });
      }
      if (bar === grid.introBars - 1) {
        push(notes, { t: at(12), voice: 'snare', note: 0, gain: 0.4, dur: 0.2 });
        push(notes, { t: at(14), voice: 'snare', note: 0, gain: 0.55, dur: 0.2 });
      }
      continue;
    }

    // The downbeat of every drop bar that follows a quieter one gets the impact.
    if (energy === 3 && (bar === 0 || energies[bar - 1] < 3)) {
      push(notes, { t: barStart, voice: 'impact', note: root - 12, gain: 0.7, dur: 1.6 });
    }

    // ---- drums
    if (energy >= 2) {
      push(notes, { t: barStart, voice: 'kick', note: 0, gain: 0.9, dur: 0.3 });
      push(notes, { t: at(10), voice: 'kick', note: 0, gain: 0.8, dur: 0.3 });
      push(notes, { t: at(4), voice: 'snare', note: 0, gain: 0.85, dur: 0.25 });
      push(notes, { t: at(12), voice: 'snare', note: 0, gain: 0.85, dur: 0.25 });
      if (energy === 3) {
        // Fills, drawn from the seed so a phrase does not repeat verbatim.
        if (rng.chance(0.4)) push(notes, { t: at(6), voice: 'kick', note: 0, gain: 0.6, dur: 0.3 });
        if (rng.chance(0.5)) push(notes, { t: at(14), voice: 'ghost', note: 0, gain: 0.3, dur: 0.1 });
        if (rng.chance(0.3)) push(notes, { t: at(7), voice: 'ghost', note: 0, gain: 0.22, dur: 0.1 });
      }
    } else {
      push(notes, { t: at(12), voice: 'snare', note: 0, gain: 0.5, dur: 0.25 });
    }

    // ---- hats: eighths as the floor, extra sixteenths only where it lifts.
    for (let step = 0; step < 16; step += 2) {
      const accent = step % 8 === 0;
      push(notes, {
        t: at(step),
        voice: energy === 1 ? 'ride' : 'hat',
        note: 0,
        gain: (accent ? 0.3 : 0.19) * (energy === 1 ? 0.8 : 1),
        dur: energy === 1 ? 0.3 : 0.05,
      });
    }
    if (energy === 3) {
      for (const step of [6, 7, 14, 15]) {
        push(notes, { t: at(step), voice: 'hat', note: 0, gain: 0.13, dur: 0.04 });
      }
    }

    // ---- bass
    const bassNote = root + chord - 12;
    if (energy >= 2) {
      push(notes, { t: barStart, voice: 'sub', note: bassNote, gain: 0.85, dur: grid.step * 9 });
      push(notes, { t: at(10), voice: 'sub', note: bassNote, gain: 0.75, dur: grid.step * 5 });
    } else {
      push(notes, { t: barStart, voice: 'sub', note: bassNote, gain: 0.6, dur: grid.bar * 0.9 });
    }
    if (energy === 3) {
      push(notes, { t: barStart, voice: 'reese', note: bassNote + 12, gain: 0.34, dur: grid.bar });
    }

    // ---- chords
    //
    // One stab per bar at full energy, one every other bar below it. Three
    // voiced notes each, so this is the densest thing in the arrangement after
    // the hats — and it was twice this, which was both muddier to listen to and
    // several hundred extra Web Audio nodes per race.
    if (energy >= 2 && (energy === 3 || bar % 2 === 1)) {
      const third = chord === 0 ? 3 : 4; // minor tonic, major everywhere else
      for (const interval of [0, third, 7]) {
        push(notes, {
          t: at(11),
          voice: 'stab',
          note: root + chord + interval + 12,
          gain: 0.16,
          dur: grid.step * 3,
        });
      }
    }

    // A riser into the next drop, so the return is announced rather than abrupt.
    if (!last && energy < 3 && energies[bar + 1] === 3) {
      push(notes, { t: barStart, voice: 'riser', note: root + 12, gain: 0.28, dur: grid.bar });
    }
  }

  return notes.filter((note) => note.t < until - 1e-6);
}

const KIDS_ROOTS = [60, 62, 65, 67];
const KIDS_PROGRESSION = [0, 5, 7, 0];
const KIDS_SCALE = [0, 2, 4, 7, 9];

/** Bright, melodic and deliberately sparse: toy-box colour without shrillness. */
function arrangeKids(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(KIDS_ROOTS);
  const motifOffset = rng.int(KIDS_SCALE.length);

  for (let bar = 0; bar < energies.length; bar++) {
    const barStart = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const chord = KIDS_PROGRESSION[Math.floor(bar / 2) % KIDS_PROGRESSION.length];
    const at = (step: number): number => barStart + step * grid.step;

    if (energy === 0) {
      for (const [index, step] of [0, 5, 10].entries()) {
        push(notes, {
          t: at(step),
          voice: 'bell',
          note: root + KIDS_SCALE[(motifOffset + index) % KIDS_SCALE.length],
          gain: 0.22,
          dur: grid.step * 3,
        });
      }
      continue;
    }

    // A simple marching pulse leaves room for the melody and avoids a wall of hats.
    if (energy >= 2) {
      for (const step of [0, 8]) {
        push(notes, { t: at(step), voice: 'kick', note: 0, gain: 0.55, dur: 0.24 });
      }
      for (const step of [4, 12]) {
        push(notes, { t: at(step), voice: 'snare', note: 0, gain: 0.42, dur: 0.18 });
      }
    } else {
      push(notes, { t: at(8), voice: 'kick', note: 0, gain: 0.35, dur: 0.2 });
      push(notes, { t: at(12), voice: 'snare', note: 0, gain: 0.3, dur: 0.16 });
    }

    for (const step of [2, 6, 10, 14]) {
      push(notes, { t: at(step), voice: 'hat', note: 0, gain: 0.08, dur: 0.04 });
    }

    push(notes, {
      t: barStart,
      voice: 'pluck',
      note: root + chord - 12,
      gain: 0.42,
      dur: grid.step * 7,
    });
    push(notes, {
      t: at(8),
      voice: 'pluck',
      note: root + chord - 12,
      gain: 0.36,
      dur: grid.step * 6,
    });

    const melodySteps = energy === 3 ? [1, 4, 7, 10, 13] : [2, 6, 10, 14];
    for (let i = 0; i < melodySteps.length; i++) {
      const direction = bar % 2 === 0 ? i : melodySteps.length - 1 - i;
      const scale = KIDS_SCALE[(motifOffset + direction + bar) % KIDS_SCALE.length];
      push(notes, {
        t: at(melodySteps[i]),
        voice: i % 2 === 0 ? 'bell' : 'pluck',
        note: root + chord + scale + 12,
        gain: energy === 3 ? 0.27 : 0.21,
        dur: grid.step * (i % 2 === 0 ? 2.5 : 1.7),
      });
    }
  }

  return notes.filter((note) => note.t < until - 1e-6);
}

const ROCK_ROOTS = [40, 41, 43, 45];
const ROCK_PROGRESSION = [0, 3, 8, 10];

/** Driving live-band profile: drums, picked bass and short filtered power chords. */
function arrangeRock(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(ROCK_ROOTS);

  for (let bar = 0; bar < energies.length; bar++) {
    const barStart = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const chord = ROCK_PROGRESSION[Math.floor(bar / 2) % ROCK_PROGRESSION.length];
    const at = (step: number): number => barStart + step * grid.step;

    if (energy === 0) {
      for (const step of [0, 4, 8, 12]) {
        push(notes, {
          t: at(step),
          voice: 'guitar',
          note: root + chord + 12,
          gain: step === 0 ? 0.28 : 0.2,
          dur: grid.step * 2.5,
        });
      }
      continue;
    }

    const kickSteps = energy === 3 ? [0, 6, 8, 10] : [0, 8];
    for (const step of kickSteps) {
      push(notes, { t: at(step), voice: 'kick', note: 0, gain: 0.75, dur: 0.28 });
    }
    for (const step of [4, 12]) {
      push(notes, { t: at(step), voice: 'snare', note: 0, gain: 0.72, dur: 0.2 });
    }
    for (let step = 0; step < 16; step += 2) {
      push(notes, {
        t: at(step),
        voice: step === 14 && energy === 1 ? 'ride' : 'hat',
        note: 0,
        gain: step % 4 === 0 ? 0.18 : 0.12,
        dur: 0.05,
      });
    }

    for (const step of [0, 4, 8, 12]) {
      push(notes, {
        t: at(step),
        voice: 'bassGuitar',
        note: root + chord - 12,
        gain: energy === 3 ? 0.58 : 0.45,
        dur: grid.step * 3.4,
      });
    }

    const chordSteps = energy === 3 ? [0, 6, 8, 14] : [0, 8];
    for (const step of chordSteps) {
      for (const interval of [0, 7, 12]) {
        push(notes, {
          t: at(step),
          voice: 'guitar',
          note: root + chord + interval + 12,
          gain: interval === 0 ? 0.28 : 0.19,
          dur: grid.step * (energy === 3 ? 2.5 : 5.5),
        });
      }
    }

    if (energy === 3 && rng.chance(0.35)) {
      push(notes, { t: at(15), voice: 'ghost', note: 0, gain: 0.3, dur: 0.08 });
    }
  }

  return notes.filter((note) => note.t < until - 1e-6);
}

const ARCADE_ROOTS = [48, 50, 53, 55];
const ARCADE_SCALE = [0, 3, 5, 7, 10, 12];

/** Fast chiptune pulse with stepped arpeggios and compact drum-machine hits. */
function arrangeArcade(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(ARCADE_ROOTS);
  const turn = rng.int(ARCADE_SCALE.length);
  for (let bar = 0; bar < energies.length; bar++) {
    const start = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const at = (step: number): number => start + step * grid.step;
    const chord = PROGRESSION[Math.floor(bar / 2) % PROGRESSION.length];
    if (energy > 0) {
      for (const step of energy === 3 ? [0, 6, 8, 14] : [0, 8]) {
        push(notes, { t: at(step), voice: 'kick', note: 0, gain: 0.58, dur: 0.2 });
      }
      for (const step of [4, 12]) {
        push(notes, { t: at(step), voice: 'snare', note: 0, gain: 0.48, dur: 0.16 });
      }
      push(notes, { t: start, voice: 'sub', note: root + chord - 24, gain: 0.42, dur: grid.step * 7 });
      push(notes, { t: at(8), voice: 'sub', note: root + chord - 24, gain: 0.38, dur: grid.step * 7 });
    }
    const spacing = energy === 3 ? 1 : 2;
    for (let step = 0; step < 16; step += spacing) {
      const scale = ARCADE_SCALE[(turn + step / spacing + bar) % ARCADE_SCALE.length];
      push(notes, {
        t: at(step),
        voice: 'chip',
        note: root + chord + scale + 12,
        gain: energy === 0 ? 0.13 : energy === 3 ? 0.23 : 0.18,
        dur: grid.step * Math.min(1.45, spacing * 0.75),
      });
    }
  }
  return notes.filter((note) => note.t < until - 1e-6);
}

const ELECTRONIC_ROOTS = [38, 41, 43, 45];

/** Four-on-the-floor electronic profile with long pads and syncopated lead. */
function arrangeElectronic(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(ELECTRONIC_ROOTS);
  for (let bar = 0; bar < energies.length; bar++) {
    const start = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const at = (step: number): number => start + step * grid.step;
    const chord = PROGRESSION[Math.floor(bar / 2) % PROGRESSION.length];
    if (energy > 0) {
      for (const step of [0, 4, 8, 12]) {
        push(notes, { t: at(step), voice: 'kick', note: 0, gain: energy === 3 ? 0.7 : 0.55, dur: 0.24 });
      }
      for (const step of [4, 12]) push(notes, { t: at(step), voice: 'snare', note: 0, gain: 0.38, dur: 0.17 });
      for (const interval of [0, chord === 0 ? 3 : 4, 7]) {
        push(notes, { t: start, voice: 'strings', note: root + chord + interval + 12, gain: 0.12, dur: grid.bar * 0.92 });
      }
      for (const step of energy === 3 ? [2, 5, 7, 10, 13, 15] : [2, 6, 10, 14]) {
        push(notes, { t: at(step), voice: 'synthLead', note: root + chord + (step % 8) + 12, gain: 0.2, dur: grid.step * 1.5 });
      }
      push(notes, { t: start, voice: 'sub', note: root + chord - 12, gain: 0.42, dur: grid.bar * 0.88 });
    } else {
      push(notes, { t: start, voice: 'strings', note: root + 12, gain: 0.1, dur: grid.bar * 0.85 });
    }
  }
  return notes.filter((note) => note.t < until - 1e-6);
}

const ORCHESTRAL_ROOTS = [41, 43, 45, 48];
const ORCHESTRAL_PROGRESSION = [0, 5, 8, 7];

/** Cinematic profile with sustained strings, brass calls, and restrained impacts. */
function arrangeOrchestral(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(ORCHESTRAL_ROOTS);
  for (let bar = 0; bar < energies.length; bar++) {
    const start = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const at = (step: number): number => start + step * grid.step;
    const chord = ORCHESTRAL_PROGRESSION[Math.floor(bar / 2) % ORCHESTRAL_PROGRESSION.length];
    for (const interval of [0, chord === 0 ? 3 : 4, 7]) {
      push(notes, { t: start, voice: 'strings', note: root + chord + interval, gain: energy === 3 ? 0.2 : 0.13, dur: grid.bar * 0.94 });
    }
    if (energy >= 2) {
      for (const step of [0, 8]) push(notes, { t: at(step), voice: 'impact', note: root - 12, gain: energy === 3 ? 0.48 : 0.32, dur: 0.9 });
      for (const step of energy === 3 ? [0, 6, 10, 14] : [0, 8]) {
        push(notes, { t: at(step), voice: 'brass', note: root + chord + 12, gain: 0.25, dur: grid.step * 2.4 });
      }
    }
    if (bar % 2 === 1) {
      push(notes, { t: at(12), voice: 'brass', note: root + chord + 19, gain: 0.18, dur: grid.step * 3 });
    }
  }
  return notes.filter((note) => note.t < until - 1e-6);
}

const LATIN_ROOTS = [48, 50, 53, 55];
const LATIN_PROGRESSION = [0, 5, 7, 5];

/** Syncopated Latin profile led by congas and a warm marimba ostinato. */
function arrangeLatin(
  energies: Energy[],
  rng: Rng,
  until: number,
  grid: MusicGrid,
): MusicNote[] {
  const notes: MusicNote[] = [];
  const root = rng.pick(LATIN_ROOTS);
  for (let bar = 0; bar < energies.length; bar++) {
    const start = grid.barZero + bar * grid.bar;
    const energy = energies[bar];
    const at = (step: number): number => start + step * grid.step;
    const chord = LATIN_PROGRESSION[Math.floor(bar / 2) % LATIN_PROGRESSION.length];
    for (const step of energy === 3 ? [0, 3, 6, 10, 12, 15] : [0, 3, 8, 11]) {
      push(notes, { t: at(step), voice: 'conga', note: 0, gain: step % 3 === 0 ? 0.52 : 0.4, dur: 0.16 });
    }
    if (energy > 0) {
      for (const step of [0, 6, 10]) {
        push(notes, { t: at(step), voice: 'bassGuitar', note: root + chord - 24, gain: 0.4, dur: grid.step * 2.6 });
      }
    }
    for (const [index, step] of [0, 3, 6, 10, 13].entries()) {
      push(notes, {
        t: at(step),
        voice: 'marimba',
        note: root + chord + [0, 4, 7, 9, 7][(index + bar) % 5],
        gain: energy === 3 ? 0.3 : 0.22,
        dur: grid.step * 1.9,
      });
    }
  }
  return notes.filter((note) => note.t < until - 1e-6);
}

// ---------------------------------------------------------------- effects

/**
 * Sound effects, straight off the event list.
 *
 * Pan comes from the marble id rather than its position on screen. Position
 * would be more correct and less useful: the chase camera swings constantly, so
 * a correctly-panned impact slides across the stereo field for reasons the
 * listener cannot see. A fixed per-marble seat keeps eight simultaneous events
 * separable, which is the actual job.
 */
function soundEffects(spec: Pick<RaceSpec, 'marbles'>, events: SimEvent[], duration: number): SfxHit[] {
  const hits: SfxHit[] = [];
  const count = Math.max(1, spec.marbles.length - 1);
  const seat = (id: number | undefined): number =>
    id === undefined ? 0 : ((id / count) * 2 - 1) * 0.55;

  const add = (t: number, kind: SfxKind, gain: number, pan = 0): void => {
    // Never schedule an effect that would be cut off by the end of the file: a
    // truncated release is exactly the click the envelopes exist to prevent.
    if (t < 0 || t + sfxSeconds(kind) > duration) return;
    hits.push({ t, kind, gain: clamp(gain, 0, 1), pan: clamp(pan, -1, 1) });
  };

  // Five lights, matching `StartLights` exactly: one every COUNTDOWN/6 seconds.
  for (let light = 1; light <= 5; light++) {
    add((light * COUNTDOWN) / 6, 'beep', 0.5, 0);
  }

  for (const event of events) {
    switch (event.kind) {
      case 'go':
        add(event.t, 'go', 1);
        add(event.t + 0.05, 'cheer', 0.7);
        break;
      case 'collide':
        add(event.t, 'clack', 0.25 + (event.intensity ?? 0) * 0.6, seat(event.marbleId));
        break;
      case 'overtake':
        add(event.t, 'whoosh', 0.55, seat(event.marbleId));
        // A pass is worth a reaction, but a modest one — the crowd bed is
        // already rising underneath, and stacking a full cheer on every one of
        // a dozen overtakes is how a soundtrack turns into a slot machine.
        add(event.t + 0.14, 'cheer', 0.32, seat(event.marbleId) * -0.5);
        break;
      case 'finish':
        if (event.place === 1) {
          add(event.t, 'chime', 0.85);
          add(event.t + 0.06, 'cheer', 1);
          add(event.t + 0.18, 'horn', 0.5);
          add(event.t + 0.5, 'clap', 0.85);
          add(event.t + 1.15, 'clap', 0.5, 0.3);
        } else if ((event.place ?? 9) <= 3) {
          add(event.t, 'clap', 0.3, seat(event.marbleId));
        }
        break;
      default:
        break;
    }
  }

  // Total order, so two effects at the same instant always schedule the same
  // way — the same rule the sim's sorts follow, for the same reason.
  hits.sort(inOrder);
  return hits;
}
const inOrder = (a: SfxHit, b: SfxHit): number => a.t - b.t || a.kind.localeCompare(b.kind) || a.pan - b.pan;

/**
 * Finite crowd swells with real silence between them.
 *
 * The old implementation kept one broadband-noise loop audible for the entire
 * race. Even at low gain that becomes a tiring static floor. A crowd now enters
 * only for lights-out, sufficiently tense battles, and the finish; every source
 * has a bounded envelope and stops before the next one begins.
 */
function crowdBed(tension: TensionSample[], events: SimEvent[], duration: number, podiumAfter: number | null): CrowdSwell[] {
  const swells: CrowdSwell[] = [];
  const minimumRest = 0.8;
  let availableAt = 0;

  const add = (t: number, dur: number, level: number): void => {
    const start = Math.max(0, t);
    const boundedDuration = Math.min(dur, duration - start - 0.05);
    if (boundedDuration < 0.35 || start < availableAt) return;
    swells.push({ t: start, dur: boundedDuration, level: clamp(level, 0, 1) });
    availableAt = start + boundedDuration + minimumRest;
  };

  add(COUNTDOWN, 1.25, 0.5);

  // Tension is sampled at 5 Hz. Inspect every fifth sample and require a real
  // threshold so a quiet race is allowed to stay quiet.
  for (let i = 0; i < tension.length; i += 5) {
    const sample = tension[i];
    if (sample.t <= COUNTDOWN || sample.level < 0.38) continue;
    add(sample.t, 0.85 + sample.level * 1.35, 0.24 + sample.level * 0.55);
  }

  const finish = events.find((event) => event.kind === 'finish' && event.place === 1);
  if (finish) {
    // The finish owns its space. Remove a battle swell that would blur into it,
    // then leave the final celebration enough outro to decay completely.
    while (swells.length > 0) {
      const previous = swells[swells.length - 1];
      if (previous.t + previous.dur + minimumRest <= finish.t) break;
      swells.pop();
    }
    availableAt = swells.length === 0
      ? 0
      : swells[swells.length - 1].t + swells[swells.length - 1].dur + minimumRest;
    add(finish.t, 2.7, 1);
    // The winner's landing, and a last round of applause under it.
    if (podiumAfter !== null) { const landing = podiumAfter + PODIUM.start + PODIUM.landings[0]; add(landing, 2.7, 0.9); add(landing + 3.6, 2.2, 0.5); }
  }

  return swells;
}
