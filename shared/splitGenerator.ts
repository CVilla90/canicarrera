/** Frozen raw fork layout. Public g5 wraps this with duration/readability fitting. */
import { stream } from './rng.ts';
import { Vec3 } from './vec3.ts';
import { buildTrackGraph, type Cubic3, type Point3, type SplitTrackSpec, type TrackGraph } from './trackGraph.ts';

/** Absolute placement; a scene transform is never needed to reconstruct physics. */
export function generateSplitTrack(seed: string, origin: Point3 = [0, 0, 0], heading = 0): SplitTrackSpec {
  if (!origin.every(Number.isFinite) || !Number.isFinite(heading)) throw new Error('Invalid fork placement');
  const rng = stream(seed, 'track:v2:fork');
  const approach = rng.range(140, 170), exit = rng.range(180, 210), span = rng.range(17, 20);
  const grade = rng.range(.13, .19), narrow = rng.range(1.65, 2.2), wide = rng.range(2.3, 2.8);
  const widths = rng.chance(.5) ? [narrow, -wide] : [wide, -narrow];
  const placed = (x: number, z = 0): Point3 => [origin[0] + Math.cos(heading) * x - Math.sin(heading) * z,
    origin[1] - grade * x, origin[2] + Math.sin(heading) * x + Math.cos(heading) * z];
  const tangent = new Vec3(Math.cos(heading), -grade, Math.sin(heading)).normalize().toArray();
  const straight = (from: number, to: number): Cubic3 =>
    [placed(from), placed(from + (to - from) / 3), placed(from + 2 * (to - from) / 3), placed(to)];
  const branch = (z: number): Cubic3[] => {
    const middle = approach + span / 2;
    return [[placed(approach), placed(approach + span / 6), placed(middle - span / 6, z), placed(middle, z)],
      [placed(middle, z), placed(middle + span / 6, z), placed(approach + 5 * span / 6), placed(approach + span)]];
  };
  return { kind: 'split', schema: 1, halfWidth: 1.3, finishOffset: 12,
    approach: 'approach', branches: ['route-a', 'route-b'], exit: 'exit',
    nodes: [{ id: 'grid', position: placed(0), tangent }, { id: 'split', position: placed(approach), tangent },
      { id: 'merge', position: placed(approach + span), tangent },
      { id: 'end', position: placed(approach + span + exit), tangent }],
    edges: [{ id: 'approach', from: 'grid', to: 'split', cubics: [straight(0, approach)] },
      { id: 'route-a', from: 'split', to: 'merge', cubics: branch(widths[0]) },
      { id: 'route-b', from: 'split', to: 'merge', cubics: branch(widths[1]) },
      { id: 'exit', from: 'merge', to: 'end', cubics: [straight(approach + span, approach + span + exit)] }] };
}

/** Stable per-marble/per-split stream. Call once on entry and store the result. */
export function chooseGraphRoute(graph: TrackGraph, simSeed: string, marbleId: number): string {
  if (!Number.isSafeInteger(marbleId) || marbleId < 0) throw new Error('Invalid fork marble ID');
  const splitId = graph.approach.spec.to;
  return graph.spec.branches[stream(simSeed, `route:v2:${splitId}:marble:${marbleId}`).int(2)];
}

/** Internal raw-layout convenience; public races use generateRaceSpec. */
export const generateSplitGraph = (seed: string, origin?: Point3, heading?: number): TrackGraph =>
  buildTrackGraph(generateSplitTrack(seed, origin, heading));
