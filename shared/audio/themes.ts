/**
 * Which piece of music a race gets, and how that piece follows the race.
 *
 * Each world has one theme, rendered beforehand by `tools/music` in layers that
 * loop together. This file only decides, bar by bar, how loud each layer is; the
 * same plan drives the preview and the exported video. If a theme cannot be
 * loaded, the notes of `score.ts` in the `fallback` style are played instead.
 */
import { COUNTDOWN } from '../sim.ts';
import type { SimSummary } from '../sim.ts';
import type { PaletteName } from '../spec.ts';
import { stream } from '../rng.ts';
import { PODIUM } from '../ceremony.ts';
import type { MusicGenre } from './score.ts';

export type ThemeName = 'jungla' | 'desierto' | 'glaciar' | 'magma' | 'grandprix' | 'space' | 'selvaoscura';
export type Ground = 'madera' | 'piedra' | 'arena' | 'hielo' | 'asfalto' | 'cristal';
export const THEMES: Record<ThemeName, { bpm: number; fallback: MusicGenre; ground: Ground }> = {
  jungla: { bpm: 124, fallback: 'latin', ground: 'madera' },
  desierto: { bpm: 132, fallback: 'orchestral', ground: 'arena' },
  glaciar: { bpm: 126, fallback: 'electronic', ground: 'hielo' },
  magma: { bpm: 142, fallback: 'rock', ground: 'piedra' },
  grandprix: { bpm: 156, fallback: 'rock', ground: 'asfalto' },
  space: { bpm: 120, fallback: 'electronic', ground: 'cristal' },
  selvaoscura: { bpm: 112, fallback: 'orchestral', ground: 'madera' },
};
export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];
/** Bars in one turn of every theme. */
export const THEME_BARS = 16;

/** `mapa`: the theme of the world the race is in. */
export type ThemeChoice = 'mapa' | ThemeName;
export const isThemeChoice = (value: unknown): value is ThemeChoice => value === 'mapa' || THEME_NAMES.includes(value as ThemeName);
/** The old orbit worlds, still reachable through their links, share the music and the ground of space. */
export const themeOf = (world: PaletteName): ThemeName => world in THEMES ? world as ThemeName : 'space';
export const themeFor = (choice: ThemeChoice, world: PaletteName): ThemeName => choice === 'mapa' ? themeOf(world) : choice;
export const themeForSeed = (seed: string): ThemeName => stream(seed, 'cosmetic:theme:v1').pick(THEME_NAMES);

export interface Section { t: number; base: number; full: number; fire: number }
export interface ThemePlan {
  name: ThemeName;
  /** Seconds of one turn of the loop. */
  loop: number;
  /** The countdown piece; three seconds, and it ends at lights-out. */
  startAt: number;
  loopAt: number;
  loopEnd: number;
  /** The podium piece, or null in races from before there was one. */
  winAt: number | null;
  sections: Section[];
}

/** Two bars at a time: long enough to be heard as a decision. */
const SECTION_BARS = 2;
export function planTheme(name: ThemeName, race: Pick<SimSummary, 'endTime' | 'videoDuration' | 'tension'>, podium: boolean, lead = 0): ThemePlan {
  const bar = 240 / THEMES[name].bpm, step = bar * SECTION_BARS, over = podium ? race.endTime + PODIUM.start : Math.min(race.videoDuration, race.endTime + 2.2);
  const count = Math.max(1, Math.ceil((over - COUNTDOWN) / step)), length = race.endTime - COUNTDOWN;
  const heat = Array.from({ length: count }, (_, i) => {
    const from = COUNTDOWN + i * step, inside = race.tension.filter((sample) => sample.t >= from && sample.t < from + step);
    return inside.length ? inside.reduce((sum, sample) => sum + sample.level, 0) / inside.length : .5;
  });
  // Compared with the rest of its own race: every race has quiet and loud, whatever its numbers.
  const rank = heat.map((value) => heat.filter((other) => other < value).length / Math.max(1, count - 1));
  const at = (i: number): number => i * step / length;
  let rest = -1;
  heat.forEach((value, i) => { if (at(i) > .3 && at(i) < .66 && (rest < 0 || value < heat[rest])) rest = i; });
  const sections = heat.map((_, i): Section => {
    const t = COUNTDOWN + lead + i * step;
    if (i === 0) return { t, base: 1, full: 0, fire: .8 };                    // off the line
    if (at(i + 1) > .8) return { t, base: 1, full: 1, fire: 1 };              // the last stretch
    if (i === rest) return { t, base: .3, full: 1, fire: 0 };                 // one breath
    if (i === 1) return { t, base: 1, full: .9, fire: 0 };
    return { t, base: 1, full: 1, fire: rank[i] > .55 ? .9 : rank[i] > .35 ? .4 : 0 };
  });
  return { name, loop: bar * THEME_BARS, startAt: lead, loopAt: COUNTDOWN + lead, loopEnd: over + lead, winAt: podium ? over + lead : null, sections };
}

/** How fast the front of the race is going, 0 to 1: the marbles are heard rolling. */
export interface Rolling { ground: Ground; /** Seconds between samples. */ step: number; pace: number[]; from: number }
