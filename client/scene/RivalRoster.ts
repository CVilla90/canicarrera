/** The rivals as they look. Who they are and how they drive lives in `shared/cast.ts`. */
import { drawCast, RIVAL_NAMES, type RivalName } from '@shared/cast.ts';

export type RivalEmblem = 'flame' | 'snowflake' | 'clover' | 'eye' | 'bolt' | 'spark' | 'coal' | 'wave' | 'heart' | 'pearl' | 'crown' | 'star';
export interface Rival {
  readonly name: RivalName;
  /** On dark panels, beside the name. */
  readonly color: string;
  readonly base: string;
  readonly ink: string;
  readonly accent: string;
  readonly emblem: RivalEmblem;
}
const LOOKS: Record<RivalName, Omit<Rival, 'name'>> = {
  Blaze: { color: '#ff4a2b', base: '#5a0e08', ink: '#ffb44a', accent: '#ff5a1c', emblem: 'flame' },
  Frost: { color: '#74c7ff', base: '#1d74c4', ink: '#f4fcff', accent: '#a9e2ff', emblem: 'snowflake' },
  Clover: { color: '#52cf4c', base: '#0f5c24', ink: '#b8f06a', accent: '#e8bb45', emblem: 'clover' },
  Shadow: { color: '#9a92b8', base: '#0c0c13', ink: '#ffc53a', accent: '#3d3760', emblem: 'eye' },
  Bolt: { color: '#ffd31a', base: '#e0a800', ink: '#14151a', accent: '#fff7d0', emblem: 'bolt' },
  Violet: { color: '#b56cff', base: '#45109c', ink: '#edcfff', accent: '#9b46f5', emblem: 'spark' },
  Ember: { color: '#ff9b2f', base: '#c04a0c', ink: '#4f240f', accent: '#ffd06a', emblem: 'coal' },
  Surge: { color: '#22cfc4', base: '#065a70', ink: '#f2fffd', accent: '#4fe3d2', emblem: 'wave' },
  Pinkie: { color: '#ff80bf', base: '#e8408f', ink: '#fff3f8', accent: '#ffc3e0', emblem: 'heart' },
  Pearl: { color: '#f3e8df', base: '#cfc4bb', ink: '#fffaf2', accent: '#d9a441', emblem: 'pearl' },
  Aurum: { color: '#dca22f', base: '#8f5a10', ink: '#ffe7a0', accent: '#1f57c8', emblem: 'crown' },
  Nova: { color: '#7c86ff', base: '#1b1163', ink: '#f2f4ff', accent: '#ff6ad0', emblem: 'star' },
};
export const RIVALS: readonly Rival[] = RIVAL_NAMES.map((name) => ({ name, ...LOOKS[name] }));
export const rivalNamed = (name: RivalName): Rival => RIVALS[RIVAL_NAMES.indexOf(name)];

/** Enough of a race to know who is who. */
export interface Entry { readonly seed: string; readonly marbles: readonly { readonly id: number; readonly rival?: RivalName }[] }
/** Races from version 10 on carry their cast; before, it was only a draw of looks. */
export function rivalFor(race: Entry, id: number): Rival {
  const known = race.marbles.find((m) => m.id === id)?.rival; if (known) return rivalNamed(known);
  const roster = drawCast(race.seed);
  return rivalNamed(roster[((id % roster.length) + roster.length) % roster.length]);
}
