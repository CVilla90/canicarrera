/**
 * Plays the recorded pieces of `client/public/music`: a world's theme in layers,
 * and the marbles rolling over its ground.
 *
 * Like the synthesiser, everything here schedules against `BaseAudioContext`, so
 * the preview and the exported file are the same performance. The pieces were
 * calculated by `tools/music`, note by note: nobody else owns any part of them.
 */
import { THEMES, type Rolling, type ThemeName, type ThemePlan } from '@shared/audio/themes.ts';
import type { Score } from '@shared/audio/score.ts';
import type { AudioBuses } from './synth.ts';

/** Music around the loop on both sides, so that the seam never shows. */
const PAD = .25;
const ROLL_SECONDS = 6;
/** What an MP3 encoder puts in front, when the browser does not take it away again. */
const PRIMING = 1105 / 44100;
const LAYERS = ['base', 'full', 'fire'] as const;

interface Piece { buffer: AudioBuffer; /** Seconds of silence the decoder left in front. */ skew: number }
export interface Recordings { theme: { start: Piece; win: Piece; base: Piece; full: Piece; fire: Piece } | null; rolling: Piece | null }

const cache = new Map<string, Promise<Piece>>();
function piece(file: string, seconds: number): Promise<Piece> {
  let wanted = cache.get(file);
  if (!wanted) {
    wanted = (async () => {
      const response = await fetch(`/music/${file}.mp3?v=1`);
      if (!response.ok) throw Error(`music/${file}: ${response.status}`);
      // A one-frame offline context decodes without needing a gesture first.
      const buffer = await new OfflineAudioContext(2, 1, 48000).decodeAudioData(await response.arrayBuffer());
      return { buffer, skew: buffer.duration > seconds + .02 ? PRIMING : 0 };
    })();
    wanted.catch(() => cache.delete(file));
    cache.set(file, wanted);
  }
  return wanted;
}

/** Everything one score needs. A piece that cannot be had is null, and the synthesiser takes over. */
export async function loadRecordings(score: Pick<Score, 'theme' | 'rolling'>): Promise<Recordings> {
  const name = score.theme?.name, ground = score.rolling && `rodar.${score.rolling.ground}`;
  // Decoded music is large: keep only what this race plays.
  for (const file of cache.keys()) if (!(name && file.startsWith(`${name}.`)) && file !== ground) cache.delete(file);
  const [theme, rolling] = await Promise.allSettled([name ? loadTheme(name) : null, ground ? piece(ground, ROLL_SECONDS + PAD * 2) : null]);
  return { theme: theme.status === 'fulfilled' ? theme.value : null, rolling: rolling.status === 'fulfilled' ? rolling.value : null };
}
async function loadTheme(name: ThemeName): Promise<NonNullable<Recordings['theme']>> {
  const loop = 240 / THEMES[name].bpm * 16 + PAD * 2;
  const [start, win, base, full, fire] = await Promise.all([piece(`${name}.start`, 3), piece(`${name}.win`, 12.4), ...LAYERS.map((layer) => piece(`${name}.${layer}`, loop))]);
  return { start, win, base, full, fire };
}

/** Sets a gain so that it is right at `from`, then follows `points` (time, level, seconds of slide). */
function follow(param: AudioParam, points: readonly [number, number, number][], t0: number, from: number): void {
  let level = 0;
  for (const [t, value] of points) if (t <= from) level = value;
  param.setValueAtTime(level, Math.max(0, t0 + from));
  for (const [t, value, slide] of points) {
    if (t <= from) continue;
    const begin = Math.max(from, t - slide);
    param.setValueAtTime(level, t0 + begin); param.linearRampToValueAtTime(value, t0 + t); level = value;
  }
}

/** Starts every layer at once, `from` seconds into the video. Returns what has to be stopped to silence it. */
export function scheduleTheme(ctx: BaseAudioContext, buses: AudioBuses, plan: ThemePlan, theme: NonNullable<Recordings['theme']>, t0: number, from: number): AudioBufferSourceNode[] {
  const sources: AudioBufferSourceNode[] = [];
  const voice = (sound: Piece, at: number, points: readonly [number, number, number][], loop = 0, turn = 0, end = Infinity, into: AudioNode = buses.music): void => {
    if (end <= from) return;
    const late = Math.max(0, from - at), front = sound.skew + (loop ? PAD : 0);
    if (!loop && late >= sound.buffer.duration - front) return;
    const source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = sound.buffer;
    if (loop) { source.loop = true; source.loopStart = front; source.loopEnd = front + loop; }
    follow(gain.gain, points, t0, from);
    source.connect(gain).connect(into);
    source.start(t0 + Math.max(at, from), front + (loop ? (turn + late) % loop : late));
    if (end < Infinity) source.stop(t0 + end);
    sources.push(source);
  };
  // People choosing their marble: the drums, heard from the next room, coming closer.
  if (plan.startAt > from) {
    const door = ctx.createBiquadFilter(); door.type = 'lowpass'; door.connect(buses.music);
    door.frequency.setValueAtTime(380, Math.max(0, t0)); door.frequency.exponentialRampToValueAtTime(3200, t0 + plan.startAt);
    voice(theme.base, 0, [[0, 0, 0], [.6, .75, .6], [plan.startAt, 0, .12]], plan.loop, plan.loop - plan.startAt % plan.loop, plan.startAt + .02, door);
  }
  voice(theme.start, plan.startAt, [[plan.startAt, 1, 0]], 0, 0, plan.loopAt + .05);
  for (const layer of LAYERS) {
    const points: [number, number, number][] = [];
    let level = 0;
    for (const section of plan.sections) {
      const value = section[layer];
      // In on the beat; out slowly enough not to be noticed leaving.
      if (value !== level || !points.length) points.push(points.length ? [section.t + (value > level ? .01 : .3), value, value > level ? .05 : .4] : [section.t, value, 0]);
      level = value;
    }
    points.push([plan.loopEnd, 0, plan.winAt === null ? 2 : .25]);
    voice(theme[layer], plan.loopAt, points, plan.loop, 0, plan.loopEnd + .02);
  }
  if (plan.winAt !== null) voice(theme.win, plan.winAt, [[plan.winAt, 1, 0]]);
  return sources;
}

/** Louder and higher the faster they go. */
export function scheduleRolling(ctx: BaseAudioContext, buses: AudioBuses, rolling: Rolling, sound: Piece, t0: number, from: number): AudioBufferSourceNode[] {
  const { step, pace } = rolling, first = Math.max(0, Math.ceil((from - rolling.from) / step));
  if (pace.length - first < 2) return [];
  const left = pace.slice(first), source = ctx.createBufferSource(), gain = ctx.createGain(), begin = t0 + Math.max(from, rolling.from + first * step), length = (left.length - 1) * step;
  source.buffer = sound.buffer; source.loop = true; source.loopStart = PAD + sound.skew; source.loopEnd = source.loopStart + ROLL_SECONDS;
  gain.gain.setValueCurveAtTime(Float32Array.from(left, (v, i) => i === left.length - 1 ? 0 : v * v * .55), begin, length);
  source.playbackRate.setValueCurveAtTime(Float32Array.from(left, (v) => .62 + .6 * v), begin, length);
  source.connect(gain).connect(buses.sfx);
  source.start(begin, source.loopStart); source.stop(begin + length + .02);
  return [source];
}
