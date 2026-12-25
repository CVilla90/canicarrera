/**
 * Where the small and distant scenery goes on Mid and High. Pure data, no three.js.
 *
 * Candidates sit on a jittered grid instead of being redrawn until they fit, so
 * a plant's position depends only on the seed and its own cell. That is what
 * keeps Mid a strict subset of High: changing tier adds plants, never moves one.
 *
 * Tall models keep the same track clearance as every other prop. Low ones may
 * grow under the course, because terrain already stays 5.5 m below it.
 */
import type { PaletteName } from '@shared/spec.ts';
import { stream } from '@shared/rng.ts';
import { clearsPropExclusions, distanceToTrackPlan, ORDINARY_PROP_TRACK_CLEARANCE, sampleTrackPlan,
  type GroundHeightAt, type PlanPoint, type PropExclusionZone, type SceneryCourse } from './WorldLayout.ts';
import type { CoverModel } from './SceneryModels.ts';

export interface CoverSite {
  course: SceneryCourse;
  groundAt: GroundHeightAt;
  exclusions: readonly PropExclusionZone[];
  /** Camera-to-subject lines of the cinematic shots. Nothing tall may stand in one. */
  sightlines?: readonly Sightline[];
  /** Level venue ground beside the road: cover needs its own distance rule there. */
  venue?: (x: number, z: number, distance: number, radius: number) => boolean;
}
export interface Sightline { ax: number; ay: number; az: number; bx: number; by: number; bz: number }
export type CoverKind = CoverModel | 'tree';
interface CoverLayer {
  kind: CoverKind;
  /** Grid step in metres, and how far from the course the layer reaches. */
  step: number; from: number; to: number;
  /** Share of cells that grow something, before the clearings are cut. */
  chance: number;
  scale: readonly [number, number];
  /** Share of High's plants that Mid keeps. */
  mid: number;
  tints: readonly number[];
}
export interface CoverPlant { x: number; y: number; z: number; scale: number; rotation: number; variant: number; tint: number; rank: number; distance: number }

const JUNGLE_TINT = [0xffffff, 0xd9ecc4, 0xbfdcab, 0xeee3b0];
const LAYERS: Partial<Record<PaletteName, readonly CoverLayer[]>> = {
  jungla: [
    { kind: 'tree', step: 6.4, from: 0, to: 215, chance: .95, scale: [.72, 1.15], mid: .36, tints: JUNGLE_TINT },
    { kind: 'shrub', step: 3.1, from: 0, to: 58, chance: .8, scale: [.8, 1.9], mid: .28, tints: JUNGLE_TINT },
    { kind: 'fern', step: 2.2, from: 0, to: 42, chance: .8, scale: [.8, 1.7], mid: .22, tints: JUNGLE_TINT },
  ],
  // Thin on purpose: little grows where so little light lands, and the layout already plants the ferns that every tier shows.
  selvaoscura: [
    { kind: 'fern', step: 2.7, from: 0, to: 40, chance: .72, scale: [.7, 1.8], mid: .14, tints: [0x9fb58c, 0x86a07c, 0xb2b487, 0x7d9d88] },
    { kind: 'shrub', step: 4.6, from: 0, to: 46, chance: .55, scale: [.7, 1.6], mid: .16, tints: [0x9fb58c, 0x86a07c, 0x7d9d88] },
  ],
  desierto: [
    { kind: 'rock', step: 4.6, from: 0, to: 70, chance: .3, scale: [.12, .75], mid: .5, tints: [0xb9713f, 0xc98a55, 0xa8633a] },
    { kind: 'scrub', step: 3.8, from: 0, to: 60, chance: .34, scale: [.7, 1.5], mid: .4, tints: [0xffffff, 0xe6d6a8, 0xc9c79a] },
  ],
  glaciar: [
    { kind: 'crystals', step: 6.2, from: 0, to: 70, chance: .3, scale: [.7, 2.4], mid: .5, tints: [0xffffff, 0xd8eefc, 0xc2e2f5] },
    { kind: 'rock', step: 6.8, from: 0, to: 64, chance: .26, scale: [.2, 1.1], mid: .4, tints: [0x8d9ca8, 0x72828f, 0xdfeaf2] },
  ],
  magma: [
    { kind: 'rock', step: 3.7, from: 0, to: 62, chance: .42, scale: [.14, .95], mid: .4, tints: [0x4a4247, 0x3b353a, 0x5b4c4b] },
  ],
  grandprix: [
    { kind: 'oak', step: 7.8, from: 17, to: 97, chance: .72, scale: [.55, 1.02], mid: .5, tints: [0xffffff, 0xe3edc0, 0xcfe0b2, 0xf0dfa6] },
    { kind: 'shrub', step: 4.4, from: 9.5, to: 40, chance: .2, scale: [.45, .9], mid: .45, tints: JUNGLE_TINT },
    { kind: 'tuft', step: .62, from: 2.75, to: 12, chance: 1.15, scale: [.13, .34], mid: .22, tints: [0xffffff, 0xe8f0c0, 0xd2e6b0] },
  ],
};

export const coverLayers = (world: PaletteName): readonly CoverLayer[] => LAYERS[world] ?? [];
/** Footprint at scale 1. */
export const COVER_RADIUS: Record<CoverKind, number> = { tree: 4.4, oak: 4.3, shrub: 1.8, fern: 1.6, tuft: .8, rock: 1, crystals: 1.2, scrub: 1 };

/** Every plant of one layer, in the order the tiers reveal them. */
export function buildCoverLayer(site: CoverSite, layer: CoverLayer, seed: string): CoverPlant[] {
  const rng = stream(seed, `cosmetic:cover:${layer.kind}:v1`), spine = sampleTrackPlan(site.course), plants: CoverPlant[] = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const p of spine) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); }
  const near = nearSpine(spine, layer.to), px = rng.range(0, 40), pz = rng.range(0, 40);
  const columns = Math.ceil((maxX - minX + layer.to * 2) / layer.step), rows = Math.ceil((maxZ - minZ + layer.to * 2) / layer.step);
  for (let row = 0; row < rows; row++) for (let column = 0; column < columns; column++) {
    // Six draws per cell, used or not, so no cell can shift the next one's luck.
    const jx = rng.next(), jz = rng.next(), grows = rng.next(), size = rng.next(), turn = rng.next(), rank = rng.next();
    const x = minX - layer.to + (column + .1 + jx * .8) * layer.step, z = minZ - layer.to + (row + .1 + jz * .8) * layer.step;
    // Clearings and thickets, tens of metres wide.
    const patch = Math.sin(x * .071 + px) * Math.sin(z * .063 + pz) + .5 * Math.sin((x - z) * .13 + px);
    if (grows > layer.chance * Math.max(.08, Math.min(1.3, .8 + patch * .75))) continue;
    const local = near(x, z); if (!local) continue;
    const distance = distanceToTrackPlan(x, z, local); if (distance > layer.to || distance < layer.from) continue;
    // Thin out towards the far edge rather than stopping on a line.
    if (rank < (distance / layer.to - .72) * 2.6) continue;
    const scale = layer.scale[0] + (layer.scale[1] - layer.scale[0]) * size * size, radius = COVER_RADIUS[layer.kind] * scale;
    const tree = layer.kind === 'tree' || layer.kind === 'oak', tall = tree || (layer.kind === 'crystals' && scale > 1.5);
    if (tall && distance < ORDINARY_PROP_TRACK_CLEARANCE + radius + .15) continue;
    if (site.venue && !site.venue(x, z, distance, radius)) continue;
    if (!clearsPropExclusions(x, z, radius, site.exclusions)) continue;
    const y = site.groundAt(x, z);
    if (tall && site.sightlines?.some((line) => blocks(line, x, y, z, radius + .8, tree ? 12.5 * scale : 1.6 * scale))) continue;
    plants.push({ x, y, z, scale, rotation: turn * Math.PI * 2, rank, distance,
      variant: Math.floor(jx * 997) % 3, tint: layer.tints[Math.floor(jz * 991) % layer.tints.length] });
  }
  return plants.sort((a, b) => a.rank - b.rank);
}

/** Would an upright model of this size cut the line anywhere along its length? */
export function blocks(line: Sightline, x: number, y: number, z: number, radius: number, height: number): boolean {
  const dx = line.bx - line.ax, dz = line.bz - line.az, length = dx * dx + dz * dz;
  const t = length > 1e-9 ? Math.max(0, Math.min(1, ((x - line.ax) * dx + (z - line.az) * dz) / length)) : 0;
  const reach = length > 1e-9 ? radius / Math.sqrt(length) : 0;
  if (Math.hypot(line.ax + dx * t - x, line.az + dz * t - z) > radius) return false;
  const low = Math.min(...[t - reach, t, t + reach].map((at) => line.ay + (line.by - line.ay) * Math.max(0, Math.min(1, at))));
  return low < y + height;
}

/** The stretch of course that can be within `reach` of a point, looked up by 24 m cell. */
function nearSpine(spine: readonly PlanPoint[], reach: number): (x: number, z: number) => PlanPoint[] | null {
  const CELL = 24, limit = reach + CELL, cache = new Map<string, PlanPoint[] | null>();
  return (x, z) => {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), key = `${i}:${j}`;
    let found = cache.get(key);
    if (found === undefined) {
      const cx = (i + .5) * CELL, cz = (j + .5) * CELL, distance = distanceToTrackPlan(cx, cz, spine), half = CELL * Math.SQRT1_2;
      if (distance > limit) found = null;
      else {
        // Any segment that could be nearest from inside this cell starts within this range.
        const range = distance + half * 2 + 4; found = []; let broken = true;
        for (let k = 0; k < spine.length; k++) {
          const p = spine[k];
          if (Math.hypot(p.x - cx, p.z - cz) > range) { broken = true; continue; }
          found.push(broken || p.move ? { x: p.x, z: p.z, move: true } : { x: p.x, z: p.z }); broken = false;
        }
        if (!found.length) found = null;
      }
      cache.set(key, found);
    }
    return found;
  };
}
