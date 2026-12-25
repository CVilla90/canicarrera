/**
 * Where the Dark Forest changes along a course: treetops, forest floor, temple
 * causeway, cave, plaza. Pure geometry, no renderer and no randomness.
 *
 * It lives here and not in the client because the server uses it too. A cave
 * needs rock above it, so it only fits where no earlier stretch of track runs
 * low over a later one. `curate` prefers the seeds where it does.
 */
export interface ForestPoint { s: number; x: number; y: number; z: number }

/** Metres. The cave's own shape is built from the same numbers. */
export const CAVE = {
  /** Half width of an ordinary passage, and of the hall at the finish. */
  radius: 13.5, hall: 25,
  /** The hall reaches this far past the end of the track, where the last temple stands. */
  beyond: 36,
  /** From the track down to the cave floor. */
  floor: 9,
  /** Lowest roof that still clears the highest camera, the usual one, and the hall's. */
  lowRoof: 9, roof: 15, hallRoof: 21,
  /** Rock left between a roof and the forest floor above it. */
  crust: 2.5,
  /** Forest floor below the track that runs over it. */
  forestFloor: 7,
  /** Half width of the temple wall around the mouth. */
  gate: 18,
} as const;

export interface CavePlan {
  mouthS: number;
  /** Highest roof every part of the cave can have, in metres above the track. */
  roof: number;
}
export type ForestZone = 'wood' | 'mud' | 'stone' | 'rock';
export interface ForestPlan {
  cave: CavePlan | null;
  /** End of the giant branch, and of the high canopy around it. */
  treetopEnd: number;
  /** Start of the temple's stone causeway. */
  stoneStart: number;
  /** What the track is made of, in order, covering the whole course. */
  zones: readonly { kind: ForestZone; from: number; to: number }[];
}

export const FOREST_POINT_SPACING = 3;

export function forestPoints(total: number, frameAt: (s: number) => { p: { x: number; y: number; z: number } }): ForestPoint[] {
  const count = Math.max(2, Math.ceil(total / FOREST_POINT_SPACING));
  return Array.from({ length: count + 1 }, (_, i) => {
    const s = total * i / count, { p } = frameAt(s); return { s, x: p.x, y: p.y, z: p.z };
  });
}

/** Horizontal direction of travel at a point, over a few metres so a wiggle does not turn a wall. */
export function headingAt(points: readonly ForestPoint[], index: number, reach = 2): { x: number; z: number; slope: number } {
  const a = points[Math.max(0, index - reach)], b = points[Math.min(points.length - 1, index + reach)];
  const x = b.x - a.x, z = b.z - a.z, length = Math.hypot(x, z) || 1;
  return { x: x / length, z: z / length, slope: (a.y - b.y) / length };
}

/** How high a cave of this radius may reach at `c` without breaking the ground, which is cut low around the track at `q`. */
export function roofUnder(q: ForestPoint, c: { x: number; y: number; z: number }, radius: number): number {
  return Math.hypot(q.x - c.x, q.z - c.z) > radius + 18 ? Infinity : q.y - c.y - CAVE.crust - CAVE.forestFloor;
}

/**
 * The best place to go underground, or null when this course has none.
 * `earliest` keeps the mouth behind the point where split routes have merged.
 */
export function planCave(points: readonly ForestPoint[], finishS: number, earliest = 0): CavePlan | null {
  let best: (CavePlan & { cost: number }) | null = null;
  for (let m = 3; m < points.length - 3; m++) {
    const mouth = points[m], along = mouth.s / finishS;
    if (mouth.s < earliest || along < .5 || along > .76) continue;
    const before = headingAt(points, m - 3), here = headingAt(points, m), after = headingAt(points, m + 3);
    const turn = Math.min(before.x * here.x + before.z * here.z, after.x * here.x + after.z * here.z);
    if (turn < .82 || here.slope > .62) continue;
    let roof: number = CAVE.hallRoof;
    for (let i = m; i < points.length && roof >= CAVE.lowRoof; i++) {
      const c = points[i], hall = i === points.length - 1 ? CAVE.beyond : c.s > finishS - 16 ? CAVE.hall : CAVE.radius;
      const behind = (c.x - mouth.x) * here.x + (c.z - mouth.z) * here.z > (c.s - mouth.s > 30 ? hall + 2 : -1);
      for (let j = 0; j < m; j++) {
        const q = points[j], ahead = (q.x - mouth.x) * here.x + (q.z - mouth.z) * here.z;
        // The approach stands in front of the wall and the cave behind it, whatever their distance.
        if (behind && ahead < 1 && mouth.s - q.s < 30) continue;
        roof = Math.min(roof, roofUnder(q, c, hall));
      }
    }
    if (roof < CAVE.lowRoof) continue;
    // Nothing else may run through the wall around the mouth.
    let crossed = false;
    for (let j = 0; j < points.length && !crossed; j++) {
      const q = points[j]; if (Math.abs(q.s - mouth.s) < 22) continue;
      const dx = q.x - mouth.x, dz = q.z - mouth.z, ahead = dx * here.x + dz * here.z, aside = Math.abs(dz * here.x - dx * here.z);
      crossed = Math.abs(ahead) < 7 && aside < CAVE.gate + 6 && q.y - mouth.y > -14 && q.y - mouth.y < 24;
    }
    if (crossed) continue;
    const cost = Math.abs(along - .6) * 4 + (1 - turn) * 3 + Math.max(0, here.slope - .3) * 2 + Math.max(0, CAVE.roof - roof) * .06;
    if (!best || cost < best.cost) best = { mouthS: mouth.s, roof, cost };
  }
  return best && { mouthS: best.mouthS, roof: best.roof };
}

export function planForest(points: readonly ForestPoint[], total: number, finishS: number, earliest = 0): ForestPlan {
  const cave = planCave(points, finishS, earliest), end = cave?.mouthS ?? finishS;
  const treetopEnd = finishS * .17, stoneStart = treetopEnd + (end - treetopEnd) * .56, plaza = finishS - 30;
  const zones: { kind: ForestZone; from: number; to: number }[] = [
    { kind: 'wood', from: 0, to: treetopEnd }, { kind: 'mud', from: treetopEnd, to: stoneStart }];
  if (cave) zones.push({ kind: 'stone', from: stoneStart, to: cave.mouthS + 6 }, { kind: 'rock', from: cave.mouthS + 6, to: plaza }, { kind: 'stone', from: plaza, to: total });
  else zones.push({ kind: 'stone', from: stoneStart, to: total });
  return { cave, treetopEnd, stoneStart, zones };
}
