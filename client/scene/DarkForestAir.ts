/**
 * What the air and light are like at each point of the descent.
 *
 * Everything is a function of one number, the distance along the course of what
 * the camera is looking at. No clock and no history, so a preview, a seek and an
 * exported frame agree.
 */
import { Color } from 'three';
import type { DarkForest } from './DarkForestLayout.ts';

export interface AirState {
  fog: Color; near: number; far: number;
  skyLight: Color; earthLight: Color;
  /** Multiply the palette's hemisphere, ambient and sun levels. */
  sky: number; sun: number;
  /** Strength of the environment reflections. */
  mirror: number;
  /** The light that travels with the marbles. */
  company: number; companyColor: Color;
  /** 0 in the forest, 1 deep in the cave; and how open the canopy is. */
  cave: number; open: number;
}
interface Look { fog: number; near: number; far: number; skyLight: number; earthLight: number; sky: number; sun: number; mirror: number; company: number; companyColor: number }

const LOOKS: Record<'treetops' | 'floor' | 'cave' | 'plaza', Look> = {
  treetops: { fog: 0x5d7a62, near: 16, far: 190, skyLight: 0xdff0cf, earthLight: 0x33452c, sky: 3.1, sun: 1, mirror: .95, company: .1, companyColor: 0xffe8b8 },
  floor: { fog: 0x1b3d38, near: 8, far: 126, skyLight: 0x7cc4b4, earthLight: 0x223422, sky: 2.5, sun: 1, mirror: .6, company: 1, companyColor: 0xffdfa6 },
  cave: { fog: 0x141a34, near: 9, far: 112, skyLight: 0x6f86cc, earthLight: 0x33283a, sky: 1.9, sun: 0, mirror: .5, company: 1.25, companyColor: 0xffd49a },
  plaza: { fog: 0x2c1710, near: 16, far: 140, skyLight: 0xa07a70, earthLight: 0x442a18, sky: 1.9, sun: 0, mirror: .4, company: 1, companyColor: 0xffc987 },
};
const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };

export function forestAir(forest: DarkForest): (s: number) => AirState {
  const mouth = forest.mouth?.s ?? Infinity, top = forest.plan.treetopEnd, finish = forest.course.finishS;
  const state: AirState = { fog: new Color(), near: 0, far: 0, skyLight: new Color(), earthLight: new Color(), sky: 0, sun: 0, mirror: 0, company: 0, companyColor: new Color(), cave: 0, open: 0 };
  const tint = new Color(), colors = ['fog', 'skyLight', 'earthLight', 'companyColor'] as const, levels = ['near', 'far', 'sky', 'sun', 'mirror', 'company'] as const;
  return (s) => {
    const open = 1 - smooth((s - top * .55) / (top * .75)), cave = smooth((s - mouth + 14) / 30), plaza = cave * smooth((s - finish + 52) / 40);
    const weights = { treetops: open * (1 - cave), floor: (1 - open) * (1 - cave), cave: cave - plaza, plaza };
    for (const c of colors) state[c].setRGB(0, 0, 0);
    for (const l of levels) state[l] = 0;
    for (const name of Object.keys(LOOKS) as (keyof typeof LOOKS)[]) {
      const w = weights[name]; if (w <= 0) continue;
      for (const c of colors) { tint.setHex(LOOKS[name][c]); state[c].r += tint.r * w; state[c].g += tint.g * w; state[c].b += tint.b * w; }
      for (const l of levels) state[l] += LOOKS[name][l] * w;
    }
    state.cave = cave; state.open = open; return state;
  };
}
