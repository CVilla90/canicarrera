/**
 * Small things on the road that help or hinder, a little.
 *
 * Each kind has its own switch: `on: false` and new races no longer have it. What a
 * patch does is written into the race itself when it is made (see `Hazard.push`),
 * so races already saved keep theirs. Links rebuild the race from its seed: change
 * these numbers only together with a new generator once this version is public.
 *
 * Space and the Dark Forest have none for now.
 */
import type { ArcTable } from './curve.ts';
import { stream } from './rng.ts';
import type { PaletteName } from './spec.ts';

export type HazardKind = 'mud' | 'leaf' | 'quicksand' | 'gust' | 'ice' | 'snow' | 'vent' | 'ash' | 'turbo' | 'oil';
export interface HazardRule {
  on: boolean; world: PaletteName;
  /** Metres of road it covers. */
  length: number;
  /** Half its width, as a share of half the road. */
  half: number;
  /** Speeds up (positive) or slows down, m/s^2. */
  push: number;
  /** Share of the steering that is left on it. 1: all. */
  grip: number;
  /** Push to one side, m/s^2. */
  drift?: number;
  /** Comes and goes: seconds of a whole turn, and the share of it that it is on. */
  every?: number; open?: number;
}
export const HAZARDS: Record<HazardKind, HazardRule> = {
  mud: { on: true, world: 'jungla', length: 4.6, half: .42, push: -1.9, grip: .7 },
  leaf: { on: true, world: 'jungla', length: 2.6, half: .4, push: 3.2, grip: 1 },
  quicksand: { on: true, world: 'desierto', length: 5, half: .42, push: -1.8, grip: .6 },
  gust: { on: true, world: 'desierto', length: 7, half: 1.2, push: .5, grip: .75, drift: 5, every: 3.4, open: .5 },
  ice: { on: true, world: 'glaciar', length: 6.5, half: .5, push: .7, grip: .12 },
  snow: { on: true, world: 'glaciar', length: 4.4, half: .42, push: -1.9, grip: .8 },
  vent: { on: true, world: 'magma', length: 3.4, half: .42, push: 3.4, grip: .9, every: 2.6, open: .5 },
  ash: { on: true, world: 'magma', length: 5, half: .42, push: -1.7, grip: .8 },
  turbo: { on: true, world: 'grandprix', length: 2.8, half: .34, push: 3.2, grip: 1 },
  oil: { on: true, world: 'grandprix', length: 3.4, half: .4, push: -.4, grip: .1 },
};
/** Pit stops of the Grand Prix, all marbles together, once a race. */
export const PIT_STOPS = { on: true, bays: 8, step: 1.7, lead: 9, out: 3.05, hold: [.85, 1.25], brake: 6.5, launch: 5.5, launchTo: 6 } as const;

/** One patch in one race. Everything the simulator needs is here. */
export interface Hazard {
  kind: HazardKind;
  /** Metres from the start of the course, or of the road `edge` on a split course. */
  from: number; to: number; edge?: string;
  /** Middle and half width across the road, from -1 (one edge) to 1. */
  at: number; half: number;
  push: number; grip: number; drift?: number; every?: number; open?: number; phase?: number;
}
export interface PitStop {
  /** Place of the first bay and distance between bays. Bay `n` is for marble `n`. */
  first: number; step: number;
  /** Side of the road, and seconds each one stands still. */
  side: 1 | -1; hold: number[];
}
/** Seconds after the lights go out, the same for the simulator and the picture. */
export const isOpen = (h: Pick<Hazard, 'every' | 'open' | 'phase'>, raceTime: number): boolean => { if (!h.every) return true; const turn = raceTime / h.every + (h.phase ?? 0); return turn - Math.floor(turn) < h.open!; };
const neat = (v: number): number => Math.round(v * 1000) / 1000;

/** Two to four patches over a stretch of road, apart from each other and from what is already there. */
export function placeHazards(seed: string, world: PaletteName, stretches: readonly { from: number; to: number; edge?: string }[], pits?: PitStop | null): Hazard[] {
  const kinds = (Object.keys(HAZARDS) as HazardKind[]).filter((k) => HAZARDS[k].world === world && HAZARDS[k].on); if (!kinds.length) return [];
  const rng = stream(seed, 'hazards:v1'), out: Hazard[] = [], total = stretches.reduce((sum, r) => sum + r.to - r.from, 0), wanted = 2 + rng.int(3);
  for (let i = 0; i < 40 && out.length < wanted; i++) {
    const kind = i < kinds.length && !rng.chance(.3) ? kinds[i] : rng.pick(kinds), rule = HAZARDS[kind]; let s = rng.next() * total, place = stretches[0];
    for (const r of stretches) { place = r; if (s <= r.to - r.from) break; s -= r.to - r.from; }
    const from = place.from + s, to = from + rule.length, wide = rule.half >= 1, at = wide ? 0 : rng.pick([-.46, 0, .46]);
    const phase = rng.next(), side = rng.chance(.5) ? 1 : -1; if (to > place.to) continue;
    if (out.some((h) => h.edge === place.edge && from < h.to + 14 && to > h.from - 14)) continue;
    if (pits && from < pits.first + pits.step * PIT_STOPS.bays + 16 && to > pits.first - 18) continue;
    out.push({ kind, from: neat(from), to: neat(to), ...(place.edge ? { edge: place.edge } : {}), at, half: rule.half, push: rule.push, grip: rule.grip, ...(rule.drift ? { drift: rule.drift * side } : {}), ...(rule.every ? { every: rule.every, open: rule.open, phase: neat(phase) } : {}) });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** The straightest and most level stretch of the middle of the race, on the side with room. */
export function placePits(seed: string, table: ArcTable, finishS: number, marbles: number): PitStop | null {
  if (!PIT_STOPS.on) return null;
  const rng = stream(seed, 'pits:v1'), span = PIT_STOPS.step * PIT_STOPS.bays, points: { x: number; y: number; z: number; s: number }[] = []; for (let s = 0; s <= table.total; s += 1.5) { const { p } = table.frameAt(s); points.push({ x: p.x, y: p.y, z: p.z, s }); }
  let best: { value: number; first: number; side: 1 | -1 } | null = null;
  for (let first = finishS * .3; first < finishS * .76 - span; first += 2) {
    const a = table.frameAt(first - PIT_STOPS.lead); let turn = 0; for (let s = first - PIT_STOPS.lead; s < first + span + PIT_STOPS.lead; s += 2) turn = Math.max(turn, 1 - (table.frameAt(s).t.x * a.t.x + table.frameAt(s).t.z * a.t.z) / Math.hypot(a.t.x, a.t.z) / Math.hypot(table.frameAt(s).t.x, table.frameAt(s).t.z));
    for (const side of [1, -1] as const) {
      // Room for the bays and their roofs: no other road passes there.
      let free = 9; for (let s = first - 2; s < first + span + 2; s += 2.5) { const f = table.frameAt(s), l = Math.hypot(f.side.x, f.side.z) || 1; for (const out of [4, 7.5]) { const x = f.p.x + f.side.x / l * side * out, z = f.p.z + f.side.z / l * side * out; for (const p of points) if (Math.abs(p.s - s) > 14) free = Math.min(free, Math.hypot(p.x - x, p.z - z)); } }
      if (free < 4.4) continue; const slope = Math.abs(a.t.y), value = -turn * 20 - slope * 2 + free * .04 + rng.next() * .2; if (turn < .5 && (!best || value > best.value)) best = { value, first, side };
    }
  }
  if (!best) return null; const [low, high] = PIT_STOPS.hold;
  return { first: neat(best.first), step: PIT_STOPS.step, side: best.side, hold: Array.from({ length: marbles }, () => neat(rng.range(low, high))) };
}
