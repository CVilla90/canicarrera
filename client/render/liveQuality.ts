/**
 * Which tier the race on screen uses.
 *
 * Kept apart from the export's tier. An export may take ten times longer than
 * real time and nobody sees it stutter; the live race may not. Tying them
 * together meant a machine that can export High in half a minute was also asked
 * to play High at 60 frames per second.
 *
 * Pure decisions, no browser: `npm test` covers all of it.
 */
import { PRESETS, presetById, type PresetId } from './presets.ts';

export type LiveChoice = 'auto' | PresetId;

/** One screen refresh at 60 Hz is 16.7 ms; the rest is for the race and the page. */
const TARGET_MS = 14.5;
/** Drawing a little smaller costs less than dropping a whole tier. */
export const SOFTER = .8;
/** A frame slower than this on average reads as stutter: under 42 per second. */
export const SLOW_FRAME_MS = 24;

export interface LiveMeasurement {
  /** Milliseconds per live frame at 1920x1080, by tier. Missing means not measured. */
  liveMs?: Record<string, number>;
}

export interface LivePlan { presetId: PresetId; /** Multiplies the canvas resolution. */ sharpness: number }

/**
 * Richest tier this machine can play smoothly at this canvas size.
 *
 * `ceiling` is what a live slowdown has already ruled out for this visit.
 */
export function autoLivePlan(measured: LiveMeasurement | null, pixels: number, ceiling: PresetId | null = null): LivePlan {
  const rank = (id: PresetId): number => PRESETS.findIndex((preset) => preset.id === id);
  const limit = ceiling === null ? PRESETS.length - 1 : rank(ceiling);
  // Unmeasured: the middle tier, which is also what the measurement is based on.
  if (!measured?.liveMs || !Object.keys(measured.liveMs).length) return { presetId: PRESETS[Math.min(1, limit)].id, sharpness: 1 };
  // Part of a frame does not shrink with the picture (geometry, shadow maps).
  const scale = (sharpness: number): number => .35 + .65 * pixels * sharpness ** 2 / (1920 * 1080);
  for (let i = limit; i > 0; i--) {
    const cost = measured.liveMs[PRESETS[i].id];
    // High keeps full sharpness or gives way to Mid: its fine leaves need the pixels.
    for (const sharpness of i === 1 ? [1, SOFTER] : [1])
      if (cost > 0 && cost * scale(sharpness) <= TARGET_MS) return { presetId: PRESETS[i].id, sharpness };
  }
  return { presetId: PRESETS[0].id, sharpness: 1 };
}

export const livePlan = (choice: LiveChoice, automatic: LivePlan): LivePlan => choice === 'auto' ? automatic : { presetId: choice, sharpness: 1 };

export const oneTierDown = (id: PresetId): PresetId => PRESETS[Math.max(0, PRESETS.findIndex((preset) => preset.id === id) - 1)].id;

/**
 * Notices sustained slowness without reacting to one hiccup.
 *
 * A second and a half of frames is judged by its median, so loading a texture or
 * switching tabs back costs nothing. After each verdict it starts over.
 */
export class FrameWatch {
  private samples: number[] = [];
  private settling = 30;

  /** True once the race has been too slow for a full window. */
  push(ms: number): boolean {
    if (this.settling > 0) { this.settling--; return false; }
    // The tab was hidden or the machine slept: not a rendering cost.
    if (ms > 240) return false;
    this.samples.push(ms);
    if (this.samples.length < 60) return false;
    const median = this.samples.sort((a, b) => a - b)[30];
    this.samples = [];
    return median > SLOW_FRAME_MS;
  }

  /** After a change of race or tier: shaders compile, textures upload. */
  reset(): void { this.samples = []; this.settling = 30; }
}

const KEY = 'canicarrera.graphics';
export function loadLiveChoice(): LiveChoice {
  try {
    const saved = localStorage.getItem(KEY);
    return saved === null || saved === 'auto' ? 'auto' : presetById(saved).id;
  } catch { return 'auto'; }
}
export function saveLiveChoice(choice: LiveChoice): void {
  try { localStorage.setItem(KEY, choice); } catch { /* Private browsing: it lasts for this visit. */ }
}
