/** Deterministic volcano footprints, including the entire animated eruption envelope. */
import { stream } from '@shared/rng.ts';
import { clearsTrackPlan, clearsPropExclusions, sampleTrackPlan, type GroundHeightAt, type SceneryCourse, type PropExclusionZone } from './WorldLayout.ts';

export interface Volcano {
  id: number; x: number; y: number; z: number; radius: number; height: number;
  rotation: number; phase: number; period: number; streams: number;
}
export interface MagmaLayout { seed: string; volcanoes: Volcano[] }

export function buildMagmaLayout(track: SceneryCourse, seed: string, groundAt: GroundHeightAt, exclusions: readonly PropExclusionZone[] = []): MagmaLayout {
  const rng = stream(seed, 'cosmetic:magma:volcanoes:v1'), plan = sampleTrackPlan(track);
  const volcanoes: Volcano[] = [];
  for (let id = 0; id < 7; id++) {
    for (let attempt = 0; attempt < 64; attempt++) {
      const f = track.table.frameAt(track.total * ((id + rng.range(.1, .9)) / 7));
      const radius = rng.range(15, 25), distance = radius + rng.range(17, 40);
      const angle = Math.atan2(f.side.z, f.side.x) + (id % 2 ? Math.PI : 0) + rng.range(-.7, .7);
      const x = f.p.x + Math.cos(angle) * distance, z = f.p.z + Math.sin(angle) * distance;
      // Radius contains jagged base, flowing ribbons, spark trajectories and drifting smoke.
      if (!clearsTrackPlan(x, z, radius, plan) || !clearsPropExclusions(x,z,radius,exclusions) || volcanoes.some(v => Math.hypot(x - v.x, z - v.z) < radius + v.radius + 3)) continue;
      let y = groundAt(x, z);
      for (let i = 0; i < 16; i++) y = Math.min(y, groundAt(x + Math.cos(i * Math.PI / 8) * radius,
        z + Math.sin(i * Math.PI / 8) * radius));
      volcanoes.push({ id, x, y: y - .5, z, radius, height: rng.range(23, 40),
        rotation: rng.range(0, Math.PI * 2), phase: rng.range(0, 1), period: rng.range(9, 15), streams: rng.int(3) + 3 });
      break;
    }
  }
  return { seed, volcanoes };
}

/** Same radial mountain profile is used by the rock and its flowing lava. */
export function volcanoHeight(v: Volcano, fraction: number, angle: number): number {
  const r = Math.max(0, Math.min(1, fraction));
  const crest = 1 + .04 * Math.sin(angle * 5 + v.phase * 7) + .025 * Math.sin(angle * 9 + v.rotation);
  if (r < .19) return v.y + v.height * (.81 + r / .19 * .19) * crest;
  return v.y + v.height * Math.pow((1 - r) / .81, 1.38) * crest;
}

/** Analytical ballistic burst; any frame/seek order yields the same particles. */
export function eruptionParticle(v: Volcano, index: number, time: number) {
  const phase = ((time / v.period + v.phase) % 1 + 1) % 1;
  const start = (index % 13) * .027, age = phase * v.period - start;
  const alive = age >= 0 && age < 3.7;
  const angle = index * 2.399963 + v.rotation, speed = 1.2 + (index % 9) * .32;
  const distance = alive ? speed * age : 0;
  return { x: v.x + Math.cos(angle) * distance,
    y: volcanoHeight(v, .19, angle) + (alive ? (12 + index % 7 * .8) * age - 4.9 * age * age : -v.height),
    z: v.z + Math.sin(angle) * distance, alive };
}
