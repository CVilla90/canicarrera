/**
 * How each world is lit once shadows and air are real.
 *
 * `shared/palette.ts` owns the colours and the base light levels, tuned when
 * nothing cast a shadow: strong sky light everywhere, so nothing went black.
 * With shadows doing that job the sun can be stronger and the sky light can
 * step back, which is where the sense of depth comes from.
 */
import type { PaletteName } from '@shared/spec.ts';

export interface WorldLight {
  /** Multiplies the palette's sun when shadows are on. */
  sun: number;
  /** Multiplies hemisphere + ambient light when shadows are on. */
  sky: number;
  /** Extra sky light on Low, which has neither shadows nor an environment map. */
  lowSky: number;
  /** Light scattered by the air, for the shafts. */
  haze: number;
  /** Towards the sun. */
  direction: readonly [number, number, number];
}

const SURFACE: WorldLight = { sun: 1.5, sky: 1.15, lowSky: 2.1, haze: .0006, direction: [30, 44, 20] };
const ORBIT: WorldLight = { sun: 1, sky: 1, lowSky: 1.35, haze: 0, direction: [30, 60, 20] };

const WORLDS: Partial<Record<PaletteName, Partial<WorldLight>>> = {
  // Its sun is a real one in the sky; the scene turns the light to match.
  space: { lowSky: 2.7 },
  jungla: { sun: 2.3, sky: 1.5, lowSky: 4.2, haze: .0011 },
  // Steep and warm: what little light there is falls almost straight through the canopy.
  selvaoscura: { sun: 2.6, sky: 1, lowSky: 2.1, haze: .0042, direction: [11, 44, 7] },
  desierto: { sun: 1.7, lowSky: 2.9, haze: .0004, direction: [34, 34, 18] },
  glaciar: { sun: 1.45, haze: .0005, direction: [34, 36, 22] },
  magma: { sun: 1.9, sky: 2.4, lowSky: 2.6, haze: .0004 },
  grandprix: { sun: 1.25, lowSky: 1.8, haze: .0002, direction: [40, 62, 30] },
};

export const worldLight = (world: PaletteName, orbit: boolean): WorldLight =>
  ({ ...(orbit ? ORBIT : SURFACE), ...WORLDS[world] });
