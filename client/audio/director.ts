/**
 * Live audio playback.
 *
 * Everything hard about this is scheduling, and there are exactly two hard
 * parts:
 *
 * **Autoplay policy.** Every browser refuses to make noise before a user
 * gesture, and Safari is the strictest. So the `AudioContext` is not created at
 * boot — it is created the first time the user turns sound on, inside the click
 * handler. Audio therefore ships off by default, which is also the right default
 * for a page that starts playing a video the moment it loads.
 *
 * **Lookahead, not per-frame.** Web Audio has its own clock, accurate to the
 * sample; `requestAnimationFrame` is accurate to whenever the browser feels like
 * it. Triggering a note when the frame loop notices it is due produces audible
 * jitter, so instead a timer runs ahead of playback and hands the audio clock a
 * slice of the score to perform. The frame loop never touches audio.
 *
 * The whole score is precomputed, which is what makes the anchor trivial: one
 * `t0` mapping score time to context time, established when playback starts.
 */
import type { Score } from '@shared/audio/score.ts';
import { isThemeChoice, type ThemeChoice } from '@shared/audio/themes.ts';
import { loadRecordings, scheduleRolling, scheduleTheme, type Recordings } from './themes.ts';
import {
  applyMix,
  createBuses,
  scheduleCrowd,
  scheduleScore,
  DEFAULT_MIX,
  type AudioBuses,
  type Mix,
} from './synth.ts';

/** How far ahead of the audio clock notes are scheduled. */
const LOOKAHEAD = 0.7;
/** How often the scheduler wakes up. Well inside the lookahead. */
const TICK_MS = 90;
/** A beat of headroom so the first notes are never scheduled in the past. */
const START_LATENCY = 0.08;

export interface AudioSettings extends Mix {
  /** Master switch. When false no context is created at all. */
  enabled: boolean;
  /** Which piece plays: the world's own, or always the same one. */
  theme: ThemeChoice;
}

export const DEFAULT_SETTINGS: AudioSettings = {
  enabled: false,
  theme: 'mapa',
  ...DEFAULT_MIX,
};

const STORAGE_KEY = 'canicarrera.audio.v1';

export function loadSettings(): AudioSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AudioSettings>;
    return {
      enabled: parsed.enabled === true,
      theme: isThemeChoice(parsed.theme) ? parsed.theme : 'mapa',
      master: clamp01(parsed.master, DEFAULT_MIX.master),
      music: clamp01(parsed.music, DEFAULT_MIX.music),
      sfx: clamp01(parsed.sfx, DEFAULT_MIX.sfx),
      crowd: clamp01(parsed.crowd, DEFAULT_MIX.crowd),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AudioSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Private browsing. The setting just will not survive the tab.
  }
}

const clamp01 = (value: unknown, fallback: number): number =>
  typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback;

/**
 * Owns the live `AudioContext` and performs a score against it.
 *
 * Deliberately knows nothing about React, the scene or the sim — it is handed a
 * score and told what time the race is at.
 */
export class AudioDirector {
  private ctx: AudioContext | null = null;
  private buses: AudioBuses | null = null;
  private score: Score | null = null;
  /** Long sounds, already handed over whole: they have to be stopped by hand. */
  private sources: AudioBufferSourceNode[] = [];
  /** The recorded music of this score: still loading, or settled with what could be had. */
  private recordings: Recordings | null = null;
  /** The recordings are playing, or are known to be missing. */
  private joined = false;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** Context time at which score time zero happens. */
  private t0 = 0;
  /** How much of the score has already been handed to the audio clock. */
  private scheduledTo = 0;
  private playing = false;
  private settings: AudioSettings;

  constructor(settings: AudioSettings = DEFAULT_SETTINGS) {
    this.settings = { ...settings };
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  /** True once the browser really lets sound out. */
  get audible(): boolean {
    return this.ctx?.state === 'running';
  }

  get enabled(): boolean {
    return this.settings.enabled;
  }

  /**
   * Creates or resumes the context.
   *
   * Outside a user gesture most browsers leave the context suspended, and the
   * promise of `resume()` then waits for a gesture, perhaps for ever. So this
   * answers `false` after a moment; the caller tries again on the next touch.
   */
  async unlock(): Promise<boolean> {
    try {
      if (!this.ctx) {
        const Ctor: typeof AudioContext =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!Ctor) return false;
        this.ctx = new Ctor({ latencyHint: 'interactive' });
        this.buses = createBuses(this.ctx, this.ctx.destination);
        applyMix(this.buses, this.settings);
      }
      if (this.ctx.state !== 'running') await Promise.race([this.ctx.resume(), new Promise((done) => setTimeout(done, 350))]);
      return this.ctx.state === 'running';
    } catch {
      this.ctx = null;
      this.buses = null;
      return false;
    }
  }

  setSettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (this.buses) applyMix(this.buses, this.settings);
    if (!settings.enabled) this.stop();
    else this.fetch();
  }

  /** Swaps in a new race. Always stops whatever was playing first. */
  load(score: Score | null): void {
    this.stop();
    this.score = score;
    this.recordings = null;
    if (this.settings.enabled) this.fetch();
  }

  /** Brings the recordings of this score, only for people who have the sound on. */
  private fetch(): void {
    const score = this.score;
    if (!score || this.recordings || this.fetching === score) return;
    this.fetching = score;
    void loadRecordings(score).then((recordings) => {
      if (this.score !== score) return;
      this.recordings = recordings;
      if (this.playing && !this.joined && this.ctx) this.join(this.ctx.currentTime - this.t0 + START_LATENCY);
    });
  }
  private fetching: Score | null = null;

  /** Recorded music comes in where the race is by now, even if it took a moment to arrive. */
  private join(scoreTime: number): void {
    const { ctx, buses, score, recordings } = this;
    if (!ctx || !buses || !score || !recordings) return;
    this.joined = true;
    if (score.theme && recordings.theme) this.sources.push(...scheduleTheme(ctx, buses, score.theme, recordings.theme, this.t0, scoreTime));
    if (score.rolling && recordings.rolling) this.sources.push(...scheduleRolling(ctx, buses, score.rolling, recordings.rolling, this.t0, scoreTime));
  }

  /** The synthesiser plays the notes only when the recorded music could not be had. */
  private get notes(): boolean {
    return !this.score?.theme || (this.recordings !== null && !this.recordings.theme);
  }

  /**
   * Starts performing from `scoreTime` seconds into the race.
   *
   * Anything already scheduled is dropped, so this doubles as "seek": a replay
   * calls it with 0, and it is safe to call while playing.
   */
  start(scoreTime: number): void {
    if (!this.settings.enabled || !this.score || !this.ctx || !this.buses) return;
    if (this.ctx.state !== 'running') {
      // The tab was backgrounded or the gesture never landed. Fail quiet — a
      // race that plays silently is fine; one that throws is not.
      void this.ctx.resume().catch(() => undefined);
      return;
    }
    this.cancel();

    this.t0 = this.ctx.currentTime + START_LATENCY - scoreTime;
    this.scheduledTo = scoreTime;
    this.playing = true;
    this.sources = scheduleCrowd(
      this.ctx,
      this.buses,
      this.score.crowd.filter((swell) => swell.t + swell.dur >= scoreTime),
      this.t0,
      this.score.duration,
    );
    this.joined = false;
    this.fetch();
    this.join(scoreTime);
    this.pump();
    this.timer = setInterval(() => this.pump(), TICK_MS);
  }

  /** Silences everything immediately and forgets the anchor. */
  stop(): void {
    this.cancel();
    this.playing = false;
  }

  /**
   * Tears down every scheduled voice.
   *
   * Rebuilding the buses is the trick: hundreds of oscillators may already be
   * scheduled minutes ahead, and there is no API to un-schedule them. Cutting
   * the graph they feed into silences all of them at once, and they release
   * themselves when their own `stop()` time passes.
   */
  private cancel(): void {
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    for (const source of this.sources) {
      try {
        source.stop();
      } catch {
        // Already stopped.
      }
    }
    this.sources = [];
    if (this.ctx && this.buses) {
      this.buses.master.disconnect();
      this.buses = createBuses(this.ctx, this.ctx.destination);
      applyMix(this.buses, this.settings);
    }
  }

  /** Hands the audio clock the next slice of the score. */
  private pump(): void {
    const ctx = this.ctx;
    const score = this.score;
    const buses = this.buses;
    if (!ctx || !score || !buses || !this.playing) return;

    const horizon = ctx.currentTime - this.t0 + LOOKAHEAD;
    if (horizon <= this.scheduledTo) return;

    scheduleScore(ctx, buses, score, this.t0, { from: this.scheduledTo, to: horizon }, { music: this.notes, sfx: true });
    this.scheduledTo = horizon;

    if (this.scheduledTo >= score.duration) {
      // Everything is scheduled; the audio clock will finish it without us.
      if (this.timer !== null) {
        clearInterval(this.timer);
        this.timer = null;
      }
    }
  }

  dispose(): void {
    this.stop();
    const ctx = this.ctx;
    this.ctx = null;
    this.buses = null;
    void ctx?.close().catch(() => undefined);
  }
}
