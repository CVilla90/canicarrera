/** Renderer-free desert railway construction and conservative support placement. */
import type { Track } from '@shared/track.ts';
import { surfaceFrame, roadPoint, ROAD_SAMPLE_SPACING } from './TrackPresentation.ts';
import { supportClearsCourse, type GPSample, type GPSupport } from './GrandPrixLayout.ts';
import type { GroundHeightAt, PropExclusionZone } from './WorldLayout.ts';

export const RAILWAY = {
  railOffset: 1.5, railHalfWidth: .065, railTop: .13,
  sleeperWidth: 3.7, sleeperHeight: .12, sleeperSpacing: .8,
  ballastHalfWidth: 1.92, supportSpacing: 12,
} as const;

export interface RailwayLayout {
  supports: GPSupport[];
  propExclusions: PropExclusionZone[];
}

export function buildRailwayLayout(track: Track, heightAt: GroundHeightAt,
  reserved: readonly { startS: number; endS: number }[] = []): RailwayLayout {
  const count = Math.ceil(track.total / ROAD_SAMPLE_SPACING);
  const samples: GPSample[] = Array.from({ length: count + 1 }, (_, i) => {
    const s = i * track.total / count, frame = surfaceFrame(track, s);
    return { s, centre: frame.centre, right: frame.right, up: frame.up,
      forward: frame.forward, kind: 'railway', turn: 0, bridge: false };
  });
  const supports: GPSupport[] = [];
  for (let s = 6; s < track.total - 3; s += RAILWAY.supportSpacing) {
    if (reserved.some(r => s >= r.startS - 8 && s <= r.endS + 8)) continue;
    const frame = track.table.frameAt(s);
    for (const side of [-1, 1]) {
      const deck = roadPoint(frame, track.tubeRadius, side * 1.8, -.32);
      for (const offset of [5.2, 6.2, 7.2]) {
        const foot = roadPoint(frame, track.tubeRadius, side * offset);
        const top = { x: foot.x, y: deck.y, z: foot.z };
        const bottom = { x: foot.x, y: heightAt(foot.x, foot.z) - .12, z: foot.z };
        const support = { top, bottom, deck };
        if (supportClearsCourse(support, samples)) { supports.push(support); break; }
      }
    }
  }
  return { supports, propExclusions: supports.map(({ top }) => ({
    points: [{ x: top.x, z: top.z }], radius: .55,
  })) };
}
