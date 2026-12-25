/**
 * What can this machine actually do? (PLAN §2.3-2.4, W7)
 *
 * Never gate on user-agent. Two browsers with the same UA string can differ by
 * a GPU driver, and the support matrix changes under you. We ask the browser
 * whether it can encode, then we MEASURE the real scene — the translucent tube
 * is the expensive part, so a synthetic triangle benchmark would tell us
 * nothing useful.
 *
 * The measurement is not a proxy for the ETA. Export runs offline, as fast as
 * the machine allows, so measured seconds-per-frame times frame count IS the
 * ETA. That is what goes on the button.
 *
 * ## Two numbers, not one
 *
 * `rasterFps` (draw only) and `pipelineFps` (draw + encode + mux) are both
 * measured, and the difference between them is the encoder's share of a frame.
 * That split is what makes the render presets estimable: supersampling and
 * motion blur multiply the DRAW and leave the encode alone, because the encoder
 * still receives exactly one frame per output frame however many sub-frames
 * were averaged to make it. Charging preset cost to the whole pipeline would
 * over-estimate High badly on machines with slow software encoders.
 */
import type { RaceScene } from '../scene/RaceScene.ts';
import { WebCodecsEncoder, hasWebCodecs, pickCodec } from './encoder.ts';
import { QUALITIES, qualityById, pixelFactor, type Quality } from './quality.ts';
import {
  PRESETS,
  baselinePreset,
  drawCost,
  needsPostFX,
  type RenderPreset,
} from '../render/presets.ts';
import { exportSeconds, resolveDrawCost } from '../render/cost.ts';
import { deviceProfile } from '../render/device.ts';

export { pixelFactor };

/** Tier A/B still export for free; C is slow but free; only D would cost us. */
export type Tier = 'A' | 'B' | 'C' | 'D';

export interface Benchmark {
  /** Draw-only throughput at 1920x1080, baseline preset, frames per second. */
  rasterFps: number;
  /** Full draw -> VideoFrame -> encode -> mux throughput at the same settings. */
  pipelineFps: number;
  /** Measured draw cost per preset id, relative to the baseline preset. */
  presetCost?: Record<string, number>;
  /** Milliseconds per live frame at 1920x1080, by tier. */
  liveMs?: Record<string, number>;
  measuredAt: number;
}

export interface Capability {
  tier: Tier;
  webCodecs: boolean;
  codec: string | null;
  hardwareAccelerated: boolean;
  /** Quality ids the browser confirmed it can configure. */
  supported: string[];
  /** Can this GPU render into a half-float target? Gates every preset above Low. */
  postFX: boolean;
  benchmark: Benchmark | null;
  /** Spanish, shown to the user when it matters. */
  note: string | null;
}

// v2: measurements became relative to a known baseline preset.
// v3: added measured per-preset draw cost. A v2 entry still works — the cost
//     model falls back to the static guess — but it is worth retaking once.
// v4: the probe now measures at a device-appropriate resolution and normalises
//     to 1080p. The numbers mean the same thing but are no longer produced the
//     same way, so old entries are discarded rather than reinterpreted.
// v5: patterned marbles/GP venue. Cache the measured scene class, not every world.
const CACHE_KEY = 'canicarrera.capability.v6';

/**
 * Seconds this machine needs to export `frames` frames at `quality` + `preset`.
 *
 * draw scales with pixels AND preset cost; encode scales with pixels only.
 */
export function estimateSeconds(
  capability: Capability,
  quality: Quality,
  preset: RenderPreset,
  frames: number,
): number | null {
  const cost = resolveDrawCost(
    preset.id,
    drawCost(preset),
    capability.benchmark?.presetCost,
  );
  return exportSeconds(capability.benchmark, pixelFactor(quality), cost, frames);
}

function tierFor(webCodecs: boolean, hardware: boolean, pipelineFps: number): Tier {
  if (!webCodecs) return 'C';
  if (hardware && pipelineFps >= 25) return 'A';
  if (pipelineFps >= 8) return 'B';
  return 'C';
}

/**
 * Runs a real, small export and times it.
 *
 * Always measured at the BASELINE preset, whatever the user currently has
 * selected. The cost model extrapolates from there, so changing a setting never
 * silently invalidates the number on the button — and a single measurement
 * taken while High happened to be selected cannot make every other row look
 * four times slower than it is.
 *
 * Deliberately destructive to the scene's sim state — it restarts the race
 * before and after, so the caller can run this immediately before the countdown
 * without the user seeing a jump.
 */
async function benchmarkScene(scene: RaceScene): Promise<Benchmark | null> {
  if (!scene.sim) return null;
  // Never measure a hidden tab. Browsers deprioritise GPU work there, so the
  // number would be wrong AND we would cache that wrong number for a month —
  // permanently recommending 720p to someone who opened the page in a
  // background tab.
  if (typeof document !== 'undefined' && document.hidden) return null;

  // Measure at a resolution this device can hold, not always at 1080p.
  //
  // The probe is the most memory-hungry thing the app ever does — it renders
  // every preset, including the 2x-supersampled ones, and it does it during
  // boot. At 1080p that means allocating a 3840x2160 half-float pair on a phone
  // before the user has watched a single race. Phones measure at 720p and the
  // result is normalised below, so the cost model still speaks in 1080p terms.
  const reference = qualityById(deviceProfile().benchmarkQualityId);
  const referenceScale = pixelFactor(reference);
  const codec = await pickCodec(reference);
  if (!codec) return null;

  const canvas = scene.renderer.domElement;
  const previousWidth = canvas.width;
  const previousHeight = canvas.height;
  const previousRatio = scene.renderer.getPixelRatio();
  const previousPreset = scene.renderPreset;

  let encoder: WebCodecsEncoder | null = null;
  try {
    scene.setRenderPreset(baselinePreset());
    scene.beginExportRender(1);
    scene.setPixelRatio(1);
    scene.setSize(reference.width, reference.height, false);
    scene.restart();
    await scene.warmUp();

    const rasterMs = drawMs(scene);
    if (rasterMs === null) return null;
    const rasterMeasured = 1000 / rasterMs;
    // Normalised to 1080p, which is the unit `cost.ts` works in. Measuring at
    // 720p produces a HIGHER frame rate for the same machine, so scaling by the
    // reference's pixel factor (0.44 at 720p) converts it back. Getting this
    // backwards would make every phone look twice as fast as it is and print an
    // ETA half the truth on the export button.
    const rasterFps = rasterMeasured * referenceScale;

    const activeEncoder = await WebCodecsEncoder.create(reference);
    encoder = activeEncoder;
    let frameIndex = 0;
    const pump = async (keyFrame: boolean): Promise<void> => {
      scene.renderFrameAt((20 + frameIndex) / 30, 1 / 30);
      const frame = new VideoFrame(canvas, {
        timestamp: Math.round((frameIndex * 1_000_000) / 30),
        duration: Math.round(1_000_000 / 30),
      });
      try {
        activeEncoder.encode(frame, keyFrame);
      } finally {
        frame.close();
      }
      frameIndex++;
      // Backpressure IS part of real throughput, so it stays inside the timed
      // window — it is the encoder's drain rate we are trying to learn.
      while (activeEncoder.queueSize > 8) await nextTick();
    };

    // Untimed warm-up through the full pipeline: the first frame is a keyframe
    // and the hardware encoder needs a moment to reach steady state.
    for (let i = 0; i < 6; i++) await pump(i === 0);

    const pipelineFrames = 30;
    const pipelineStart = performance.now();
    for (let i = 0; i < pipelineFrames; i++) await pump(false);
    const pipelineFps =
      (pipelineFrames / ((performance.now() - pipelineStart) / 1000)) * referenceScale;

    // Flush AFTER timing. A flush is a fixed cost paid once per export; charging
    // it to 30 frames made this ~15x pessimistic, and the ETA on the export
    // button is a promise, so it has to be measured the way exports actually run.
    await encoder.finish();

    // Per-preset draw cost, measured rather than modelled. Done last so a
    // failure here cannot cost us the two numbers that matter most.
    let presetCost: Record<string, number> | undefined, liveMs: Record<string, number> | undefined;
    try {
      // Against the RAW measurement, not the normalised one. These are ratios
      // between presets timed at the same resolution, so normalising the
      // denominator alone would scale every preset's cost by 2.25 on a phone.
      ({ presetCost, liveMs } = await benchmarkPresets(scene, 1000 / rasterMeasured, referenceScale));
    } catch {
      presetCost = liveMs = undefined;
    }

    return { rasterFps, pipelineFps, presetCost, liveMs, measuredAt: Date.now() };
  } catch {
    return null;
  } finally {
    encoder?.abort();
    scene.endExportRender();
    scene.setRenderPreset(previousPreset);
    scene.setPixelRatio(previousRatio);
    scene.setSize(previousWidth / previousRatio, previousHeight / previousRatio, false);
    scene.restart();
  }
}

const nextTick = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

/** Stop timing a preset once it has cost this long; slow machines must not stall. */
const PRESET_PROBE_BUDGET_MS = 60;
const PRESET_PROBE_FRAMES = 6;
/** High costs two to three times Mid, so a slower Mid than this rules it out. */
const HIGH_WORTH_TRYING_MS = 12;

/**
 * Milliseconds this scene takes to draw one frame, as it is set up now.
 *
 * Uploads and the first use of each shader would libel the machine, and a laptop
 * GPU needs a moment of work before it leaves its idle speed, so some frames are
 * thrown away first. Of two batches the quicker counts: interruptions only ever
 * add time. The GPU is waited for once per batch, not per frame, which lets it
 * overlap work the way it does in a race.
 */
function drawMs(scene: RaceScene): number | null {
  for (let i = 0; i < 6; i++) scene.renderFrameAt(i / 60, 1 / 60);
  scene.waitForGpu();
  let best = Infinity, next = 6;
  for (let batch = 0; batch < 2; batch++) {
    const start = performance.now();
    let frames = 0;
    while (frames < PRESET_PROBE_FRAMES && (!frames || performance.now() - start < PRESET_PROBE_BUDGET_MS)) {
      scene.renderFrameAt(next++ / 60, 1 / 60);
      frames++;
    }
    scene.waitForGpu();
    best = Math.min(best, (performance.now() - start) / frames);
  }
  return best > 0 ? best : null;
}

/** High waits this long for its textures before being timed without them. */
const ASSET_WAIT_MS = 2500;

/**
 * Times each preset on this machine twice: as an export draws it, relative to
 * the baseline, and as the live race draws it, in milliseconds.
 *
 * This replaces a static model that was wrong by 6x on real hardware — see
 * `resolveDrawCost` for the measurements. The whole thing is bounded: each
 * timing is two batches of at most 6 frames that stop early after 60 ms.
 *
 * Draw only, no encoder. The encoder's share is already known from
 * `pipelineFps`, and it does not vary with preset — however many sub-frames get
 * averaged, exactly one frame per output frame reaches the encoder.
 *
 * A phone, or a computer that already struggles with Mid, is not asked about High.
 * Finding out would download its textures and build its scenery, which is exactly
 * what a phone on mobile data should not do; left unmeasured, the planner assumes
 * it is expensive.
 */
async function benchmarkPresets(scene: RaceScene, baselineMsPerFrame: number, referenceScale: number): Promise<{
  presetCost: Record<string, number>; liveMs: Record<string, number>;
}> {
  const presetCost: Record<string, number> = {}, liveMs: Record<string, number> = {};
  if (!(baselineMsPerFrame > 0)) return { presetCost, liveMs };

  for (const preset of PRESETS) {
    if (needsPostFX(preset, true) && !scene.supportsPostFX) continue;
    // Not worth a download and a wait where the answer is already known to be no.
    if (preset.surfaceTextures && (deviceProfile().constrained || !(liveMs.estandar < HIGH_WORTH_TRYING_MS))) continue;
    scene.endExportRender();
    scene.setRenderPreset(preset);
    await Promise.race([scene.assetsReady(), new Promise((resolve) => setTimeout(resolve, ASSET_WAIT_MS))]);
    scene.restart();
    const live = drawMs(scene);
    if (live !== null) liveMs[preset.id] = live / referenceScale;
    const richer = preset.supersample > 1 || preset.motionBlur > 1;
    if (richer) scene.beginExportRender(preset.motionBlur);
    const offline = richer ? drawMs(scene) : live;
    scene.endExportRender();
    if (offline !== null) presetCost[preset.id] = offline / baselineMsPerFrame;
  }
  return { presetCost, liveMs };
}

export interface ProbeOptions {
  /** Ignore any cached measurement. The "volver a medir" button sets this. */
  force?: boolean;
}

export async function probeCapability(
  scene: RaceScene,
  options: ProbeOptions = {},
): Promise<Capability> {
  const webCodecs = hasWebCodecs();
  const postFX = scene.supportsPostFX;

  if (!webCodecs) {
    return {
      tier: 'C',
      webCodecs: false,
      codec: null,
      hardwareAccelerated: false,
      supported: [],
      postFX,
      benchmark: null,
      note: 'Tu navegador no puede generar video todavía. Puedes ver la carrera y copiar el enlace para exportarla desde Chrome, Edge o Safari.',
    };
  }

  const supported: string[] = [];
  let codec: string | null = null;
  let hardware = false;
  for (const quality of QUALITIES) {
    const choice = await pickCodec(quality);
    if (choice) {
      supported.push(quality.id);
      if (!codec) {
        codec = choice.codec;
        hardware = choice.hardwareAccelerated;
      }
    }
  }

  const cached = options.force ? null : readCache(scene.workloadKey);
  const benchmark = cached ?? (await benchmarkScene(scene));
  if (benchmark && benchmark !== cached) writeCache(benchmark,scene.workloadKey);

  const tier = tierFor(webCodecs, hardware, benchmark?.pipelineFps ?? 0);

  let note: string | null = null;
  if (!postFX) {
    note = 'Tu GPU no admite los efectos avanzados, así que solo está disponible la calidad Baja. El video se exporta igual.';
  } else if (tier === 'C') {
    note = 'Tu equipo puede exportar, pero despacio. Prueba 720p30 primero.';
  } else if (!hardware) {
    note = 'Tu navegador está codificando por software. Funciona, pero tarda más.';
  }

  return { tier, webCodecs, codec, hardwareAccelerated: hardware, supported, postFX, benchmark, note };
}

function readCache(workload:string): Benchmark | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as {workload:string;benchmark:Benchmark};
    if(cached.workload!==workload)return null;
    const parsed=cached.benchmark;
    // A month-old measurement is probably still true; a year-old one is not
    // worth trusting after a driver or hardware change.
    if (Date.now() - parsed.measuredAt > 30 * 24 * 3600 * 1000) return null;
    return parsed.pipelineFps > 0 && parsed.rasterFps > 0 ? parsed : null;
  } catch {
    return null;
  }
}

function writeCache(benchmark: Benchmark,workload:string): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({workload,benchmark}));
  } catch {
    // Private browsing, storage full — the measurement just won't persist.
  }
}
