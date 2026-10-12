/** Cosmetic half-log section. The lower running bowl retains v1 marble contact. */
import type { Track } from '@shared/track.ts';

export const LOG_ARC = 1.95;
export const LOG_MOUTH_WIDTH = 1.16;
export const LOG_THICKNESS = .18;

/** Widen only above the racers' full angular envelope; no change to poses/physics. */
export function logSection(radius: number, theta: number, outer = false, s = 0) {
  const t = Math.max(0, Math.min(1, (Math.abs(theta) - 1.2) / (LOG_ARC - 1.2)));
  const width = 1 + (LOG_MOUTH_WIDTH - 1) * t * t * (3 - 2 * t);
  const thickness = outer ? LOG_THICKNESS + .025 * (1 + Math.sin(theta * 23 + Math.sin(s * .17))) : 0;
  return { side: Math.sin(theta) * (radius * width + thickness), down: Math.cos(theta) * (radius + thickness) };
}

export function logSurfaceData(track: Track, outer = false) {
  const steps = Math.max(240, Math.min(2400, Math.ceil(track.total / .5))), radial = 24;
  const positions = new Float32Array((steps + 1) * (radial + 1) * 3);
  const uvs = new Float32Array((steps + 1) * (radial + 1) * 2);
  const indices = new Uint32Array(steps * radial * 6);
  for (let i = 0; i <= steps; i++) {
    const s = i * track.total / steps, f = track.table.frameAt(s);
    for (let j = 0; j <= radial; j++) {
      const theta = -LOG_ARC + j * 2 * LOG_ARC / radial, p = logSection(track.tubeRadius, theta, outer, s);
      const k = i * (radial + 1) + j;
      positions.set([f.p.x + f.d.x * p.down + f.side.x * p.side,
        f.p.y + f.d.y * p.down + f.side.y * p.side,
        f.p.z + f.d.z * p.down + f.side.z * p.side], k * 3);
      uvs.set([s, theta * track.tubeRadius], k * 2);
      if (i < steps && j < radial) {
        const b = k + radial + 1;
        indices.set(outer ? [k, k + 1, b, b, k + 1, b + 1] : [k, b, k + 1, b, b + 1, k + 1], (i * radial + j) * 6);
      }
    }
  }
  return { positions, uvs, indices, steps, radial };
}
