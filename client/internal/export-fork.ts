/** Internal fixture export using the production codecs/audio, not public UI. */
import type { WebGLRenderer } from 'three';
import type { Score } from '@shared/audio/score.ts';
import type { GraphPresentationTimeline } from '../scene/GraphPresentationTimeline.ts';
import { WebCodecsEncoder } from '../export/encoder.ts';
import { qualityById } from '../export/quality.ts';
import { renderScore, encodeAudioBuffer, pickAudioConfig } from '../audio/render.ts';
import { DEFAULT_MIX } from '../audio/synth.ts';
import { makeYield } from '../lib/yield.ts';

export async function exportForkFixture(timeline: GraphPresentationTimeline, score: Score, renderer: WebGLRenderer,
  resize: (width: number, height: number) => void, draw: (time: number) => unknown) {
  const quality = qualityById('1080p30'), totalFrames = Math.round(timeline.summary.videoDuration * quality.fps);
  const yieldToLoop = makeYield(), shot = timeline.splitShot!, keys = new Set<number>(), references: { frame: number; time: number; data: string }[] = [];
  const wanted = new Set([0, 90, Math.round((shot.start + shot.end) / 2 * 30), Math.ceil(timeline.firstFinishTime * 30), totalFrames - 15, totalFrames - 1]);
  const cutFrames: number[] = [];
  for (const time of [shot.start, shot.end]) {
    const cut = Math.ceil(time * 30 - 1e-7); keys.add(cut - 1); keys.add(cut);
    for (const frame of [cut - 1, cut, cut + 1]) { wanted.add(frame); cutFrames.push(frame); }
  }
  for (const event of timeline.summary.events.filter(e => e.kind === 'route-enter' || e.kind === 'merge'))
    if (shot.subjectIds.includes(event.marbleId!)) wanted.add(Math.ceil(event.t * 30));
  let encoder: WebCodecsEncoder | null = null, lost = false;
  const contextLost = () => { lost = true; };
  const canvas = renderer.domElement, started = performance.now(); canvas.addEventListener('webglcontextlost', contextLost);
  const original = { width: canvas.width, height: canvas.height };
  try {
    resize(quality.width, quality.height);
    const audioConfig = await pickAudioConfig();
    if (!audioConfig) throw Error('Internal acceptance fixture requires AAC support');
    encoder = await WebCodecsEncoder.create(quality, audioConfig);
    const buffer = await renderScore(score, DEFAULT_MIX);
    if (lost) throw Error('Fork export context lost');
    await encodeAudioBuffer(buffer, encoder.audioEncoder!);
    for (let frame = 0; frame < totalFrames; frame++) {
      if (lost) throw Error('Fork export context lost');
      draw(frame / quality.fps);
      if (wanted.has(frame)) references.push({ frame, time: frame / quality.fps, data: canvas.toDataURL('image/png') });
      const videoFrame = new VideoFrame(canvas, { timestamp: Math.round(frame * 1e6 / 30), duration: Math.round(1e6 / 30) });
      try { encoder.encode(videoFrame, frame % 60 === 0 || keys.has(frame)); } finally { videoFrame.close(); }
      while (encoder.queueSize > 4) { if (lost) throw Error('Fork export context lost'); await yieldToLoop(); }
      await yieldToLoop();
    }
    const blob = await encoder.finish();
    return { blob, references, totalFrames, elapsedMs: performance.now() - started,
      coverage: { expected: wanted.size, cuts: true, cutFrames,
        cameraPlan: { shots: [{ startTime: 0 }, { startTime: shot.start }, { startTime: shot.end }] } } };
  } finally {
    encoder?.abort(); yieldToLoop.dispose(); canvas.removeEventListener('webglcontextlost', contextLost);
    if (!lost) resize(original.width, original.height);
  }
}
