/**
 * Render presets — the SECOND quality axis.
 *
 * `export/quality.ts` owns the video *format* (resolution, fps, bitrate). This
 * file owns how good each frame *looks*. They are independent on purpose: 4K of
 * flat shading and 720p of full shading are both legitimate choices, and which
 * one someone wants depends on where the video is going.
 *
 * Three rules hold this file together:
 *
 *   1. **A preset can never touch the simulation.** Nothing here is an input to
 *      `RaceSpec`, `RaceSim` or curation. Same seed renders the same race on a
 *      phone and on a workstation; only the pixels differ. That is what keeps
 *      share links honest and `SIM_VERSION` still at 1.
 *   2. **Everything is data.** Adding, retuning or deleting a preset is an edit
 *      to the array below. No other file enumerates them.
 *   3. **Nothing costs us anything.** Every technique here runs on the user's
 *      GPU. The server bill does not move when someone picks High.
 *
 * Two of these techniques are only possible because export is *offline* — it
 * has no clock and can take as long as it likes per frame. Supersampling and
 * accumulation motion blur are what a real renderer does and what a realtime
 * game cannot afford. That is the whole reason the exported MP4 can look better
 * than the live preview.
 */

export type PresetId = 'ligero' | 'estandar' | 'alto';

export interface RenderPreset {
  id: PresetId;
  /** Shown in the UI. */
  label: { es: string; en: string };
  /** One line on what you get. */
  blurb: { es: string; en: string };

  // ---- scene features (apply to live playback AND export)
  /** Bloom. The single cheapest thing that makes glass read as glass. */
  bloom: boolean;
  /** Image-based lighting from a procedural environment. Marbles gain reflections. */
  env: boolean;
  /** Physical marble material: clearcoat + low roughness instead of flat standard. */
  glossyMarbles: boolean;
  /**
   * Edge samples for the off-screen scene buffer.
   *
   * The canvas asks the browser for antialiasing, but everything with bloom is
   * drawn into our own buffer first, which the canvas setting does not reach.
   */
  msaa: 0 | 2 | 4;
  /** Real sun shadows: none, one map around the pack, or near + far maps. */
  shadows: 'none' | 'near' | 'cascaded';
  /** Contact darkening, light shafts and lens blur, all read from scene depth. */
  screenEffects: boolean;
  /** Marbles mirror the course around them instead of a generic studio sky. */
  marbleReflections: boolean;
  /** Photo-scanned bark, rock, soil... Downloaded only when this tier is used. */
  surfaceTextures: boolean;
  /** Scenery geometry: 0 silhouettes, 1 rounded, 2 full. */
  detail: 0 | 1 | 2;

  // ---- export-only luxuries (impossible in realtime, free offline)
  /** Linear supersampling factor. 2 means render 4x the pixels and downsample. */
  supersample: number;
  /** Sub-frames accumulated per output frame. 1 disables motion blur. */
  motionBlur: number;

  /**
   * Draw cost relative to `estandar`, before supersampling and motion blur are
   * applied. Only used until this machine has been measured.
   */
  sceneCost: number;
}

export const PRESETS: RenderPreset[] = [
  {
    id: 'ligero',
    label: { es: 'Bajo', en: 'Low' },
    blurb: { es: 'Lo más rápido. Pensado para teléfonos.', en: 'Fastest. Built for phones.' },
    bloom: false,
    env: false,
    glossyMarbles: false,
    msaa: 0,
    shadows: 'none',
    screenEffects: false,
    marbleReflections: false,
    surfaceTextures: false,
    detail: 0,
    supersample: 1,
    motionBlur: 1,
    sceneCost: 0.6,
  },
  {
    id: 'estandar',
    label: { es: 'Medio', en: 'Mid' },
    blurb: { es: 'Sombras, brillo y reflejos. El equilibrio.', en: 'Shadows, glow and reflections. The balance.' },
    bloom: true,
    env: true,
    glossyMarbles: false,
    msaa: 2,
    shadows: 'near',
    screenEffects: false,
    marbleReflections: false,
    surfaceTextures: false,
    detail: 1,
    supersample: 1,
    motionBlur: 1,
    sceneCost: 1,
  },
  {
    id: 'alto',
    label: { es: 'Alto', en: 'High' },
    blurb: {
      es: 'Todo: texturas reales, rayos de luz, vidrio y desenfoque de cine.',
      en: 'Everything: real textures, light rays, glass and cinematic blur.',
    },
    bloom: true,
    env: true,
    glossyMarbles: true,
    msaa: 4,
    shadows: 'cascaded',
    screenEffects: true,
    marbleReflections: true,
    surfaceTextures: true,
    detail: 2,
    // The four blended draws are sub-pixel shifted, which already smooths edges.
    supersample: 1,
    motionBlur: 4,
    sceneCost: 2.2,
  },
];

/**
 * What the capability probe measures against.
 *
 * The benchmark always runs at this preset and the cost model extrapolates to
 * the others, so changing preset never forces a re-measurement — and one slow
 * measurement cannot poison every ETA on the panel.
 */
export const BASELINE_PRESET_ID: PresetId = 'estandar';

export const DEFAULT_PRESET_ID: PresetId = 'estandar';

/** `ultra` was folded into `alto`; the name still arrives from saved settings. */
export const presetById = (id: string): RenderPreset =>
  PRESETS.find((p) => p.id === (id === 'ultra' ? 'alto' : id)) ?? PRESETS[1];

export const baselinePreset = (): RenderPreset => presetById(BASELINE_PRESET_ID);

/**
 * Per-frame draw cost relative to the baseline measurement.
 *
 * Supersampling is quadratic (it is a linear scale on both axes) and motion
 * blur is linear (it is N full draws averaged together). Both multiply the
 * *draw*, never the encode — the encoder still sees exactly one frame per
 * output frame, which is why `estimateSeconds` splits the two.
 */
export function drawCost(preset: RenderPreset): number {
  return preset.sceneCost * preset.supersample * preset.supersample * preset.motionBlur;
}

/** True when this preset needs the post-processing pipeline at all. */
export const needsPostFX = (preset: RenderPreset, forExport: boolean): boolean =>
  preset.bloom || (forExport && (preset.supersample > 1 || preset.motionBlur > 1));
