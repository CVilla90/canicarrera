/** Canonical tropical vegetation candidates with full crown/lean/wind bounds. */
import { stream } from '@shared/rng.ts';
import { clearsTrackPlan, clearsPropExclusions, sampleTrackPlan, type GroundHeightAt, type PropExclusionZone, type SceneryCourse } from './WorldLayout.ts';

export type JungleLayer = 'canopy' | 'palm' | 'midstory' | 'detail';
export interface JunglePlant {
  id: number; layer: JungleLayer; variant: number;
  x: number; y: number; z: number; scale: number; rotation: number;
  radius: number; height: number; chunk: string; color: number;
}
export const JUNGLE_CHUNK_SIZE = 40;
export const JUNGLE_BOUNDS = {
  canopy: { radius: 4.4, height: 15.2 }, palm: { radius: 4.5, height: 12.2 },
  midstory: { radius: 2.2, height: 4.5 }, detail: { radius: 1.8, height: 1.7 },
} as const;

export function buildJungleLayout(track: SceneryCourse, seed: string, heightAt: GroundHeightAt,
  exclusions: readonly PropExclusionZone[] = [],
  lowExclusions: readonly PropExclusionZone[] = exclusions): JunglePlant[] {
  const rng = stream(seed, 'cosmetic:jungle:vegetation:v1'), spine = sampleTrackPlan(track);
  const result: JunglePlant[] = [];
  const layers: [JungleLayer, number][] = [['canopy', 190], ['palm', 36], ['midstory', 72], ['detail', 110]];
  const clusters = Array.from({ length: 24 }, () => {
    const frame = track.table.frameAt(rng.range(0, track.total));
    const side = rng.next() < .5 ? -1 : 1, offset = rng.range(16, 58);
    return { x: frame.p.x + frame.side.x * offset * side, z: frame.p.z + frame.side.z * offset * side };
  });
  for (const [layer, count] of layers) for (let id = 0; id < count; id++) {
    const scale = rng.range(.75, 1.15), bounds = JUNGLE_BOUNDS[layer];
    for (let attempt = 0; attempt < 120; attempt++) {
      const cluster = clusters[rng.int(clusters.length)], angle = rng.range(0, Math.PI * 2), distance = Math.sqrt(rng.next()) * 16;
      const x = cluster.x + Math.cos(angle) * distance, z = cluster.z + Math.sin(angle) * distance;
      const radius = bounds.radius * scale;
      const reservations = layer === 'canopy' || layer === 'palm' ? exclusions : lowExclusions;
      if (!clearsTrackPlan(x, z, radius, spine) || !clearsPropExclusions(x, z, radius, reservations)) continue;
      // Masses with openings, not a regular carpet; crowns may overlap modestly.
      if (result.some(p => p.layer === layer && Math.hypot(p.x - x, p.z - z) < radius * (layer === 'canopy' ? .8 : .55))) continue;
      result.push({ id: result.length, layer, variant: id % 3, x, y: heightAt(x, z), z,
        scale, rotation: rng.range(0, Math.PI * 2), radius, height: bounds.height * scale,
        chunk: `${Math.floor(x / JUNGLE_CHUNK_SIZE)}:${Math.floor(z / JUNGLE_CHUNK_SIZE)}`,
        color: rng.int(4) });
      break;
    }
  }
  return result;
}

/** Stable prefixes inside each layer: preset changes never relocate a plant. */
export function junglePlantVisible(plant: JunglePlant, preset: string): boolean {
  if (preset === 'ligero') return plant.layer === 'canopy' ? plant.id % 5 < 3 : plant.layer === 'detail' ? plant.id % 4 === 0 : plant.id % 3 === 0;
  if (preset === 'estandar') return plant.layer !== 'detail' || plant.id % 4 !== 3;
  return true;
}
