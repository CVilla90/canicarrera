/** Exact Float32 graph road/contact, shared by server framing and client pixels. */
import { PHYSICS } from './spec.ts';
import type { PlacedEdge, TrackGraph } from './trackGraph.ts';
import { Vec3, clamp } from './vec3.ts';

export const GRAPH_ROAD_SAMPLE_SPACING = .25;
export const GRAPH_CONTACT_GAP = .005;
export interface GraphRoadSurface { positions: Float32Array; indices: Uint32Array; steps: number }
const surfaces = new WeakMap<TrackGraph, Map<string, GraphRoadSurface>>();

export function graphRoadSurface(graph: TrackGraph, edgeId: string): GraphRoadSurface {
  let cache = surfaces.get(graph);
  if (!cache) { cache = new Map(); surfaces.set(graph, cache); }
  let data = cache.get(edgeId);
  if (data) return data;
  const edge = graph.edges.get(edgeId);
  if (!edge) throw Error(`Unknown graph surface ${edgeId}`);
  const steps = Math.max(1, Math.ceil(edge.length / GRAPH_ROAD_SAMPLE_SPACING));
  const positions = new Float32Array((steps + 1) * 6), indices = new Uint32Array(steps * 6);
  for (let i = 0; i <= steps; i++) {
    const f = edge.table.frameAt(i * edge.length / steps);
    for (let side = 0; side < 2; side++) {
      const p = f.p.clone().addScaled(f.side, (side ? 1 : -1) * graph.spec.halfWidth);
      positions.set([p.x, p.y, p.z], i * 6 + side * 3);
    }
    if (i < steps) { const a = i * 2; indices.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6); }
  }
  data = { positions, indices, steps }; cache.set(edgeId, data); return data;
}

// Closest point using barycentric regions, including degenerate shared-node faces.
function closestTriangle(p: Vec3, a: Vec3, b: Vec3, c: Vec3): Vec3 {
  const ab = b.clone().sub(a), ac = c.clone().sub(a), normal = ab.clone().cross(ac);
  const n2 = normal.lengthSq();
  if (n2 > 1e-20) {
    const projected = p.clone().addScaled(normal, -p.clone().sub(a).dot(normal) / n2);
    const ap = projected.clone().sub(a), aa = ab.dot(ab), bb = ac.dot(ac), cross = ab.dot(ac);
    const den = aa * bb - cross * cross;
    const u = (bb * ap.dot(ab) - cross * ap.dot(ac)) / den;
    const v = (aa * ap.dot(ac) - cross * ap.dot(ab)) / den;
    if (u >= 0 && v >= 0 && u + v <= 1) return projected;
  }
  let result = a.clone(), best = Infinity;
  for (const [from, to] of [[a, b], [b, c], [c, a]]) {
    const edge = to.clone().sub(from), n = edge.lengthSq();
    const q = from.clone().addScaled(edge, n > 1e-20 ? clamp(p.clone().sub(from).dot(edge) / n, 0, 1) : 0);
    const d = q.clone().sub(p).lengthSq(); if (d < best) { best = d; result = q; }
  }
  return result;
}

export function graphRoadContact(graph: TrackGraph, edge: PlacedEdge, localS: number, lateral: number, out = new Vec3()): Vec3 {
  const road = graphRoadSurface(graph, edge.spec.id), f = edge.table.frameAt(localS);
  const up = f.d.clone().scale(-1), clearance = PHYSICS.marbleRadius + GRAPH_CONTACT_GAP;
  out.copy(f.p).addScaled(f.side, lateral).addScaled(up, clearance);
  const segment = clamp(Math.floor(localS / edge.length * road.steps), 0, road.steps - 1);
  const vertex = (face: number, j: number) => {
    const k = road.indices[face * 3 + j] * 3; return new Vec3(road.positions[k], road.positions[k + 1], road.positions[k + 2]);
  };
  for (let pass = 0; pass < 4; pass++) {
    let distance = Infinity, derivative = 1;
    for (let t = Math.max(0, segment * 2 - 2); t < Math.min(road.steps * 2, segment * 2 + 4); t++) {
      const closest = closestTriangle(out, vertex(t, 0), vertex(t, 1), vertex(t, 2)), delta = out.clone().sub(closest), d = delta.length();
      if (d < distance) { distance = d; derivative = d > 1e-9 ? delta.dot(up) / d : 1; }
    }
    if (Math.abs(clearance - distance) < 1e-7) break;
    out.addScaled(up, (clearance - distance) / Math.max(.25, derivative));
  }
  return out;
}
