/**
 * What the Dark Forest's track stands on, as pure numbers.
 *
 * The running bowl is the same as everywhere else. Only what surrounds it
 * changes: a branch among the treetops, then a ridge of earth, a stone aqueduct
 * and a wall of cave rock, each reaching down to whatever ground is below. Where
 * another stretch or the river passes underneath, the ridge closes into a bridge.
 */
import type { ForestZone } from '@shared/darkForest.ts';
import type { DarkForest } from './DarkForestLayout.ts';

export interface TrackFrame { p: Vec; t: Vec; d: Vec; side: Vec }
interface Vec { x: number; y: number; z: number }
/** One stretch to dress. `courseS` maps its own metres to the course the zones were planned on. */
export interface DarkPath {
  length: number; frameAt: (s: number) => TrackFrame; courseS: (s: number) => number;
  /** Lip of the running surface: how far out and how far below the axis. */
  lip: { side: number; down: number };
  /** Hides the raised lip where two split routes overlap. */
  rim?: (s: number) => number;
}
/** Two materials that meet inside one strip, and how far along the second one is. */
export type SurfacePair = 'WoodMud' | 'MudStone' | 'StoneRock';
export interface Strip { pair: SurfacePair; from: number; to: number }

const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const ORDER: readonly ForestZone[] = ['wood', 'mud', 'stone', 'rock'], PAIRS: readonly SurfacePair[] = ['WoodMud', 'MudStone', 'StoneRock'];

/** Share of each material at a place on the course. They fade into each other over nine metres. */
export function zoneMix(forest: DarkForest, s: number): [number, number, number, number] {
  const mix: [number, number, number, number] = [0, 0, 0, 0], { zones } = forest.plan;
  zones.forEach((zone, i) => {
    const enter = i ? smooth((s - zone.from + 4.5) / 9) : 1, leave = i < zones.length - 1 ? 1 - smooth((s - zone.to + 4.5) / 9) : 1; mix[ORDER.indexOf(zone.kind)] += enter * leave; });
  const sum = mix.reduce((a, b) => a + b, 0) || 1; return mix.map((v) => v / sum) as typeof mix;
}

/** Cuts the course where only one material shows, so every strip needs two at most. */
export function surfaceStrips(forest: DarkForest, total: number): Strip[] {
  const { zones } = forest.plan, strips: Strip[] = [];
  for (let i = 0; i < zones.length - 1; i++) {
    const a = ORDER.indexOf(zones[i].kind), b = ORDER.indexOf(zones[i + 1].kind);
    strips.push({ pair: PAIRS[Math.min(a, b)], from: i ? (zones[i].from + zones[i].to) / 2 : 0, to: i === zones.length - 2 ? total : (zones[i + 1].from + zones[i + 1].to) / 2 });
  }
  return strips;
}
export function blendIn(mix: readonly number[], pair: SurfacePair): number { const i = PAIRS.indexOf(pair), a = mix[i], b = mix[i + 1]; return a + b > 0 ? b / (a + b) : 0; }

/** Ground straight below a point of the track, whether that is forest or cave floor. */
export function footing(forest: DarkForest, s: number, x: number, y: number, z: number): number | null {
  if (forest.mouth && forest.cavern && s > forest.mouth.s + 2) return forest.cavern.floorAt(x, y - 1.6, z);
  return forest.terrain.meshHeightAt(x, z);
}

const ARCH: Record<'mud' | 'stone' | 'rock', { period: number; pillar: number; top: number }> = {
  mud: { period: 19, pillar: .62, top: 2.7 }, stone: { period: 10.5, pillar: .3, top: 1.9 }, rock: { period: 23, pillar: .48, top: 2.9 } };
/** Metres from the axis down to the underside, every `step` metres of a path. */
export function undersides(forest: DarkForest, path: DarkPath, steps: number): Float32Array {
  const depth = new Float32Array(steps + 1), open = new Float32Array(steps + 1).fill(Infinity), gap = path.length / steps, floor = new Float32Array(steps + 1);
  for (let i = 0; i <= steps; i++) {
    const s = i * gap, f = path.frameAt(s), course = path.courseS(s), l = Math.hypot(f.side.x, f.side.z) || 1;
    let low = Infinity; for (const off of [-3.4, 0, 3.4]) { const y = footing(forest, course, f.p.x + f.side.x / l * off, f.p.y, f.p.z + f.side.z / l * off); if (y !== null) low = Math.min(low, y); }
    floor[i] = low === Infinity ? 0 : f.p.y - low + .7;
    // Something runs underneath: another stretch of the course, or the river.
    const below = floor[i] <= 0 || floor[i] > 19 || forest.points.some((q) => Math.abs(q.s - course) > 12 && f.p.y - q.y > 2.5 && f.p.y - q.y < 22 && Math.hypot(q.x - f.p.x, q.z - f.p.z) < 9.5)
      || (forest.water?.river ?? []).some((q) => Math.hypot(q.x - f.p.x, q.z - f.p.z) < 5.5) || zoneMix(forest, course)[0] > .5;
    if (below) open[i] = 0;
  }
  for (let i = 1; i <= steps; i++) open[i] = Math.min(open[i], open[i - 1] + gap);
  for (let i = steps - 1; i >= 0; i--) open[i] = Math.min(open[i], open[i + 1] + gap);
  for (let i = 0; i <= steps; i++) {
    const course = path.courseS(i * gap), mix = zoneMix(forest, course); let sum = mix[0] * 1.5;
    (['mud', 'stone', 'rock'] as const).forEach((kind, k) => {
      const { period, pillar, top } = ARCH[kind], phase = course / period + (kind === 'stone' ? 0 : .13 * Math.sin(course * .11)), u = Math.abs(phase - Math.floor(phase) - .5) * 2, x = Math.min(1, u / (1 - pillar));
      const arch = Math.min(1 - Math.sqrt(1 - x * x), smooth(open[i] / 7)); sum += mix[k + 1] * (top + Math.max(0, floor[i] - top) * arch); });
    depth[i] = sum;
  }
  return depth;
}

/** Cross-section from the left lip, down and under, to the right lip. */
export const RIDGE_ROWS = 21;
export function ridgePoint(mix: readonly number[], lip: { side: number; down: number }, bottom: number, row: number, s: number): { side: number; down: number } {
  const half = (RIDGE_ROWS - 1) / 2, k = half - Math.abs(row - half), sign = Math.sign(row - half), wide = lip.side;
  if (k === 0) return { side: sign * lip.side, down: lip.down };
  const bump = Math.sin(s * 1.3 + row * 2.1) * .5 + Math.sin(s * .47 + row * 4.7) * .5; let side = 0, down = 0;
  // Branch: round, with bark ridges.
  const angle = Math.atan2(lip.side, -Math.abs(lip.down)) * (1 - (k - .35) / (half - .35)), r = wide * 1.36 + .09 * bump;
  side += mix[0] * Math.sin(angle) * r; down += mix[0] * (Math.cos(angle) * r * .98 + .06);
  const shapes = [{ out: .95, spread: .36, rough: .42 }, { out: .72, spread: .05, rough: .06 }, { out: .85, spread: .27, rough: .75 }];
  shapes.forEach(({ out, spread, rough }, i) => {
    const w = mix[i + 1]; if (w <= 0) return;
    if (k === 1) { side += w * (wide + out * .62); down += w * (lip.down + .02 + (i === 1 ? 0 : .05 * bump)); return; }
    if (k === 2) { side += w * (wide + out); down += w * (lip.down + .5); return; }
    if (k === half) { down += w * bottom; return; }
    const t = (k - 3) / (half - 4), y = lip.down + 1 + (bottom - lip.down - 1) * t;
    side += w * (wide + out * (i === 1 && k === 3 ? .7 : 1) + Math.max(0, y - .8) * spread + rough * bump * Math.min(1, t * 3 + .2)); down += w * y;
  });
  return { side: sign * Math.max(0, side), down };
}
