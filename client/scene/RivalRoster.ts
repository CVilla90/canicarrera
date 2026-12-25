/** Presentation-only cast from the WhatsApp character sheet. Never change RaceSpec. */
import { stream } from '@shared/rng.ts';

export type RivalEmblem = 'flame' | 'snowflake' | 'clover' | 'bolt' | 'spark' | 'wave' | 'heart' | 'pearl' | 'crown' | 'star';
export interface Rival {
  readonly name: string;
  readonly color: string;
  readonly base: string;
  readonly ink: string;
  readonly accent: string;
  readonly emblem: RivalEmblem;
  readonly metalness: number;
  readonly flow: number;
}

export const RIVALS: readonly Rival[] = [
  { name: 'Blaze', color: '#ee3441', base: '#980d1c', ink: '#ff6039', accent: '#ffb97a', emblem: 'flame', metalness: .22, flow: 1.7 },
  { name: 'Frost', color: '#319eff', base: '#0759a3', ink: '#e1f7ff', accent: '#6cd9ff', emblem: 'snowflake', metalness: .14, flow: 2.8 },
  { name: 'Clover', color: '#78c83e', base: '#215b12', ink: '#b5ed55', accent: '#62a92c', emblem: 'clover', metalness: .18, flow: 1.2 },
  { name: 'Shadow', color: '#858b99', base: '#121722', ink: '#e8b647', accent: '#b48e3a', emblem: 'bolt', metalness: .6, flow: 2.2 },
  { name: 'Bolt', color: '#ffcd29', base: '#c68a0e', ink: '#fff2a3', accent: '#ffe35d', emblem: 'bolt', metalness: .55, flow: 2.6 },
  { name: 'Violet', color: '#ae65ff', base: '#4b1396', ink: '#e6b7ff', accent: '#b657ee', emblem: 'spark', metalness: .24, flow: 1.5 },
  { name: 'Ember', color: '#ff8a24', base: '#b63d08', ink: '#ffe199', accent: '#ffb12d', emblem: 'flame', metalness: .2, flow: 2.3 },
  { name: 'Surge', color: '#39cfdf', base: '#076e80', ink: '#c3f7f5', accent: '#51ced7', emblem: 'wave', metalness: .18, flow: 1.8 },
  { name: 'Pinkie', color: '#f381bc', base: '#af286b', ink: '#ffd1e9', accent: '#f09fcd', emblem: 'heart', metalness: .18, flow: 1.4 },
  { name: 'Pearl', color: '#e4e4e2', base: '#bdc5cc', ink: '#fff9e8', accent: '#e5cda1', emblem: 'pearl', metalness: .32, flow: 1.3 },
  { name: 'Aurum', color: '#dba33d', base: '#936018', ink: '#fff0aa', accent: '#e5b342', emblem: 'crown', metalness: .8, flow: 1.6 },
  { name: 'Nova', color: '#37a8b5', base: '#084b60', ink: '#e2f6ff', accent: '#35a4b3', emblem: 'star', metalness: .38, flow: 2.1 },
];

/** A seeded eight-racer cast drawn from all twelve rivals; no physics RNG used. */
export function rivalFor(seed: string, id: number): Rival {
  const roster = stream(seed, 'cosmetic:rolling-rivals:cast').shuffle([...RIVALS]);
  return roster[((id % roster.length) + roster.length) % roster.length];
}
