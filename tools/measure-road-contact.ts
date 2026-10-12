/** CPU-only whole-course measurement; never interpret this as browser FPS. */
import { cpus } from 'node:os';
import { performance } from 'node:perf_hooks';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { RaceSim, simulate } from '../shared/sim.ts';
import { LEGACY_ARCHETYPE_NAMES, PHYSICS } from '../shared/spec.ts';
import { Vec3 } from '../shared/vec3.ts';
import { roadContactPosition, writeRoadShadow, ROAD_CONTACT_GAP, ROAD_SHADOW_VERTICES } from '../client/scene/TrackPresentation.ts';

export function measureRoadContact() {
  const specs = [
    ...['APEXGP04', 'APEXGP09', 'APEXGP12'].map(seed =>
      generateSpec(seed, { palette: 'grandprix', archetype: 'circuito', generator: 4 })),
    ...LEGACY_ARCHETYPE_NAMES.map(archetype =>
      generateSpec('ANALYSISF1', { palette: 'grandprix', archetype, generator: 3 })),
  ];
  const rows = specs.flatMap(spec => {
    const track = buildTrack(spec.track), duration = simulate(spec, track).videoDuration;
    return [30, 60].map(fps => {
      // Precompute actual poses so timings exclude simulation and sample allocation.
      const sim = new RaceSim(spec, track);
      const frames = Array.from({ length: Math.max(1, Math.round(duration * fps)) }, (_, i) => {
        sim.advanceTo(i / fps);
        return sim.marbles.map(m => ({ s: m.s,
          lateral: sim.theta(m.id) * (track.tubeRadius - PHYSICS.marbleRadius - .05) }));
      });
      const out = new Vec3();
      const positions = new Float32Array(ROAD_SHADOW_VERTICES * 3);
      const uvs = new Float32Array(ROAD_SHADOW_VERTICES * 2);
      let checksum = 0;
      const contact = (frame: typeof frames[number]) => {
        for (const pose of frame) {
          roadContactPosition(track, pose.s, pose.lateral, PHYSICS.marbleRadius + ROAD_CONTACT_GAP, out);
          checksum += out.y;
        }
      };
      const shadow = (frame: typeof frames[number]) => {
        for (const pose of frame) {
          writeRoadShadow(track, pose.s, pose.lateral, positions, uvs);
          checksum += positions[1] + uvs[0];
        }
      };
      // Warm the weak surface cache and JIT over the entire course, including bends.
      for (const frame of frames) { contact(frame); shadow(frame); }
      const measure = (operation: typeof contact) => {
        const batches: number[] = [];
        let totalMs = 0;
        // Batch 30 frames to reduce timer overhead; report batch means honestly.
        for (let start = 0; start < frames.length; start += 30) {
          const end = Math.min(start + 30, frames.length), began = performance.now();
          for (let i = start; i < end; i++) operation(frames[i]);
          const elapsed = performance.now() - began;
          totalMs += elapsed;
          batches.push(elapsed / (end - start));
        }
        batches.sort((a, b) => a - b);
        return { totalMs, meanMsPerFrame: totalMs / frames.length,
          medianBatchMsPerFrame: batches[Math.floor((batches.length - 1) * .5)],
          p95BatchMsPerFrame: batches[Math.floor((batches.length - 1) * .95)] };
      };
      const contactTiming = measure(contact), shadowTiming = measure(shadow);
      if (!Number.isFinite(checksum)) throw Error(`Non-finite road output: ${spec.seed}`);
      return { seed: spec.seed, archetype: spec.archetype, fps, frames: frames.length,
        marbles: spec.marbles.length, contact: contactTiming, shadow: shadowTiming, checksum };
    });
  });
  return { measuredAt: new Date().toISOString(), node: process.version, cpu: cpus()[0]?.model,
    scope: 'Node CPU only; warm whole-course poses; excludes simulation, GPU upload/draw, browser scheduling and cold surface creation. Percentiles are 30-frame batch means, not individual-frame tails.', rows };
}
