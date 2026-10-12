/** A short connected river crossing, waterfall and pool. Pure presentation data. */
import { stream } from '@shared/rng.ts';
import type { GroundHeightAt, PropExclusionZone, SceneryCourse } from './WorldLayout.ts';

export interface WaterPoint { x: number; y: number; z: number; width: number }
export interface WaterFeatureLayout {
  seed: string;
  crossingS: number;
  revealS: number;
  arcExclusion: { startS: number; endS: number };
  propExclusion: PropExclusionZone;
  bankExclusion: PropExclusionZone;
  river: WaterPoint[];
  /** The lip and pool lie at the ends of one descending river segment. */
  waterfallSegment: number;
  waterfallHeight: number;
  bridge: { centre: WaterPoint; tangent: { x: number; y: number; z: number }; span: number; roadY: number };
}

export function buildWaterFeatureLayout(track: SceneryCourse, seed: string, baseHeightAt: GroundHeightAt,
  reserved: readonly { startS: number; endS: number }[] = []): WaterFeatureLayout | null {
  const rng = stream(seed, 'cosmetic:jungle:water:v1');
  const otherTrack: { s: number; x: number; z: number }[] = [];
  for (let q = 0; q <= track.total; q += 2) {
    const p = track.table.frameAt(q).p;
    otherTrack.push({ s: q, x: p.x, z: p.z });
  }
  const candidates: number[] = [];
  for (let s = Math.max(25, track.finishS * .2); s < Math.min(track.finishS - 30, track.finishS * .8); s += 2.5) candidates.push(s);
  rng.shuffle(candidates);
  for (const s of candidates) {
    if (reserved.some(interval => s > interval.startS - 24 && s < interval.endS + 24)) continue;
    const frame = track.table.frameAt(s), before = track.table.frameAt(s - 6), after = track.table.frameAt(s + 6);
    const forward = Math.hypot(frame.t.x, frame.t.z), sideways = Math.hypot(frame.side.x, frame.side.z);
    if (forward < .5 || sideways < .5) continue;
    if (frame.t.dot(before.t) < .8 || frame.t.dot(after.t) < .8) continue;
    if (Math.abs(before.p.y - after.p.y) > 5) continue;
    const sx = frame.side.x / sideways, sz = frame.side.z / sideways;
    const point = (offset: number) => ({ x: frame.p.x + sx * offset, z: frame.p.z + sz * offset });
    // A second course branch cannot run through the stream/bridge set piece.
    let clear = true;
    for (let u = -33; u <= 25 && clear; u += 5) {
      const p = point(u);
      for (const other of otherTrack) {
        if (Math.abs(other.s - s) < 15) continue;
        if (Math.hypot(other.x - p.x, other.z - p.z) < 7) { clear = false; break; }
      }
    }
    if (!clear) continue;
    // A short horizontal run at the lip produces a waterfall, rather than
    // the former 8 m ramp with only 9 m of drop. The pool reconnects downstream.
    const offsets = [25, 17, 9, 0, -9, -17, -18.3, -25, -34];
    const upper = Math.min(...offsets.slice(0, 6).map(u => { const p = point(u); return baseHeightAt(p.x, p.z); }), frame.p.y - 6.5) - .6;
    const fall = 9;
    const river = offsets.map((offset, i) => {
      const p = point(offset);
      const y = i <= 5 ? upper - i * .12 : upper - .6 - fall - (i - 6) * .12;
      return { ...p, y, width: i === 6 || i === 7 ? 6.5 : i === 8 ? 4.5 : 4.2 };
    });
    return {
      seed, crossingS: s, revealS: Math.max(0, s - 15),
      arcExclusion: { startS: s - 10, endS: s + 10 },
      // Keep the waterfall camera corridor open as well as the wet banks.
      propExclusion: { points: river.map(({ x, z }) => ({ x, z })), radius: 28 },
      bankExclusion: { points: river.map(({ x, z }) => ({ x, z })), radius: 5 },
      river, waterfallSegment: 5, waterfallHeight: fall,
      bridge: { centre: river[3], tangent: { x: frame.t.x, y: frame.t.y, z: frame.t.z },
        span: 9, roadY: frame.p.y },
    };
  }
  return null;
}

/** Carve a continuous bank under the actual water instead of drawing a floating strip. */
export function carvedWaterHeight(base: GroundHeightAt, layout: WaterFeatureLayout, cellSize = 5): GroundHeightAt {
  return (x, z) => {
    const original = base(x, z);
    let height = original;
    for (let i = 0; i < layout.river.length - 1; i++) {
      const a = layout.river[i], b = layout.river[i + 1];
      const dx = b.x - a.x, dz = b.z - a.z, length2 = dx * dx + dz * dz;
      const t = length2 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / length2)) : 0;
      const distance = Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
      // Every vertex of the terrain cell under the ribbon must be carved;
      // otherwise a coarse ground triangle hides a thin river between vertices.
      const inner = (a.width + (b.width - a.width) * t) * .5 + cellSize * Math.SQRT2 + 1;
      const outer = inner + 4;
      if (distance >= outer) continue;
      const blend = distance <= inner ? 1 : 1 - (distance - inner) / (outer - inner);
      const floorY = Math.min(a.y, b.y) - 1.5;
      height = Math.min(height, original + (floorY - original) * blend);
    }
    return height;
  };
}
