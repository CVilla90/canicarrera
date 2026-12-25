/** Grass, shrubs and trees for the circuit: the one world whose ground meets the road. */
import type { Track } from '@shared/track.ts';
import type { GrandPrixLayout, GPSample } from './GrandPrixLayout.ts';
import { grandPrixGroundHeight } from './GrandPrixLayout.ts';
import { vergePoint } from './GrandPrixWorld.ts';
import type { CoverSite } from './GroundCoverLayout.ts';

export function grandPrixCoverSite(track: Track, layout: GrandPrixLayout): CoverSite {
  const verge = layout.circuit ? 7 : 4;
  let lastX = NaN, lastZ = NaN, nearest: GPSample = layout.samples[0];
  const find = (x: number, z: number): { p: GPSample; lateral: number } => {
    if (x !== lastX || z !== lastZ) {
      let best = Infinity;
      for (const p of layout.samples) { const d = (p.centre.x - x) ** 2 + (p.centre.z - z) ** 2; if (d < best) { best = d; nearest = p; } }
      lastX = x; lastZ = z;
    }
    return { p: nearest, lateral: (x - nearest.centre.x) * nearest.right.x + (z - nearest.centre.z) * nearest.right.z };
  };
  return {
    course: track,
    exclusions: layout.propExclusions,
    groundAt: (x, z) => {
      const ground = grandPrixGroundHeight(layout.ground, x, z), { p, lateral } = find(x, z), across = Math.abs(lateral);
      // The verge strip lies over the graded earth between the road and its outer edge.
      return across > 2.4 && across < verge && !p.bridge ? Math.max(ground, vergePoint(layout, p, lateral).y) : ground;
    },
    venue: (x, z, distance, radius) => {
      const { p, lateral } = find(x, z), side = Math.sign(lateral), across = Math.abs(lateral);
      if (distance < 12 && p.bridge) return false;
      if (side === layout.pitSide && p.s > layout.pitStart - 1.5 && p.s < layout.pitEnd + 1.5 && across < 7.6 + radius) return false;
      return !layout.runoff.some((run) => run.side === side && p.s > run.startS - 1 && p.s < run.endS + 1 && across < 3.4 + run.width + radius);
    },
  };
}
