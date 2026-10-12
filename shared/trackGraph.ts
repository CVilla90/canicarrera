/**
 * Internal v2 foundation. Exactly one placed fork; not a v1 Track replacement.
 * All control points are absolute world coordinates. Ranking progress is never
 * a physical arc distance. No generator/API currently accepts this as a race.
 */
import { ArcTable, type Curve3 } from './curve.ts';
import { Vec3, clamp } from './vec3.ts';

export type Point3 = [number, number, number];
export type Cubic3 = [Point3, Point3, Point3, Point3];

export interface GraphNodeSpec {
  id: string;
  position: Point3;
  /** Forward unit tangent shared by every attached edge. */
  tangent: Point3;
}

export interface PlacedEdgeSpec {
  id: string;
  from: string;
  to: string;
  /** Cubic Beziers, already placed; adjacent cubics must join smoothly. */
  cubics: Cubic3[];
}

export interface SplitTrackSpec {
  kind: 'split';
  schema: 1;
  nodes: GraphNodeSpec[];
  edges: PlacedEdgeSpec[];
  approach: string;
  branches: [string, string];
  exit: string;
  halfWidth: number;
  finishOffset: number;
}

export interface PlacedEdge {
  spec: PlacedEdgeSpec;
  curve: PlacedBezierCurve;
  table: ArcTable;
  length: number;
}

export interface TrackGraph {
  spec: SplitTrackSpec;
  edges: ReadonlyMap<string, PlacedEdge>;
  approach: PlacedEdge;
  branches: [PlacedEdge, PlacedEdge];
  exit: PlacedEdge;
  splitProgress: number;
  /** Normalized ranking interval only, not a collision/velocity coordinate. */
  branchProgressSpan: number;
  mergeProgress: number;
  finishLocalS: number;
  finishProgress: number;
  bounds: { min: Vec3; max: Vec3 };
}

export interface GraphCursor {
  edgeId: string;
  localS: number;
  /** Retained after merging. Null before the split; branch edge ID afterwards. */
  routeId: string | null;
}

const point = (p: Point3) => new Vec3(...p);
const finitePoint = (p: Point3) => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const JOIN_TOLERANCE = 1e-6;

function requireGraph(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(`Invalid split graph: ${message}`);
}

function tangentMatches(a: Vec3, b: Vec3): boolean {
  return a.lengthSq() > 1e-12 && b.lengthSq() > 1e-12 &&
    a.clone().normalize().distanceTo(b.clone().normalize()) < JOIN_TOLERANCE;
}

/** Exact cubic endpoints/tangents; unlike independently built Catmull splines. */
export class PlacedBezierCurve implements Curve3 {
  constructor(readonly cubics: readonly Cubic3[]) {}

  private parameter(t: number): [Cubic3, number] {
    const scaled = clamp(t, 0, 1) * this.cubics.length;
    const index = Math.min(Math.floor(scaled), this.cubics.length - 1);
    return [this.cubics[index], scaled - index];
  }

  getPoint(t: number, out = new Vec3()): Vec3 {
    const [p, u] = this.parameter(t), v = 1 - u;
    const a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u;
    return out.set(
      a * p[0][0] + b * p[1][0] + c * p[2][0] + d * p[3][0],
      a * p[0][1] + b * p[1][1] + c * p[2][1] + d * p[3][1],
      a * p[0][2] + b * p[1][2] + c * p[2][2] + d * p[3][2],
    );
  }

  getTangent(t: number, out = new Vec3()): Vec3 {
    const [p, u] = this.parameter(t), v = 1 - u;
    const a = 3 * v * v, b = 6 * v * u, c = 3 * u * u;
    return out.set(
      a * (p[1][0] - p[0][0]) + b * (p[2][0] - p[1][0]) + c * (p[3][0] - p[2][0]),
      a * (p[1][1] - p[0][1]) + b * (p[2][1] - p[1][1]) + c * (p[3][1] - p[2][1]),
      a * (p[1][2] - p[0][2]) + b * (p[2][2] - p[1][2]) + c * (p[3][2] - p[2][2]),
    ).normalize();
  }
}

/** Validate before allocating tables. The four-edge topology precludes cycles. */
export function buildTrackGraph(spec: SplitTrackSpec): TrackGraph {
  requireGraph(spec.kind === 'split' && spec.schema === 1, 'unsupported schema');
  requireGraph(spec.nodes.length === 4 && spec.edges.length === 4, 'expected four nodes and four edges');
  requireGraph(Number.isFinite(spec.halfWidth) && spec.halfWidth > 0 && spec.halfWidth <= 3, 'invalid half width');
  requireGraph(Number.isFinite(spec.finishOffset) && spec.finishOffset > 0, 'invalid finish offset');
  const nodes = new Map(spec.nodes.map(n => [n.id, n]));
  requireGraph(nodes.size === 4 && spec.nodes.every(n => n.id.length > 0 && finitePoint(n.position) &&
    finitePoint(n.tangent) && Math.abs(point(n.tangent).length() - 1) < JOIN_TOLERANCE), 'invalid/duplicate nodes');
  const rawEdges = new Map(spec.edges.map(e => [e.id, e]));
  const ids = [spec.approach, ...spec.branches, spec.exit];
  requireGraph(spec.branches.length === 2 && new Set(ids).size === 4 && rawEdges.size === 4 &&
    ids.every(id => id.length > 0 && rawEdges.has(id)), 'invalid/duplicate edge roles');
  const a = rawEdges.get(spec.approach)!, b = spec.branches.map(id => rawEdges.get(id)!), x = rawEdges.get(spec.exit)!;
  requireGraph(new Set([a.from, a.to, x.from, x.to]).size === 4 && b.every(e => e.from === a.to && e.to === x.from),
    'expected approach -> two branches -> exit');
  const min = new Vec3(Infinity, Infinity, Infinity), max = new Vec3(-Infinity, -Infinity, -Infinity);
  const edges = new Map<string, PlacedEdge>();
  for (const e of spec.edges) {
    const from = nodes.get(e.from), to = nodes.get(e.to);
    requireGraph(!!from && !!to && e.from !== e.to, `unknown/self node on ${e.id}`);
    requireGraph(e.cubics.length > 0 && e.cubics.length <= 64 && e.cubics.every(c => c.length === 4 && c.every(finitePoint)),
      `invalid cubic data on ${e.id}`);
    const curve = new PlacedBezierCurve(e.cubics);
    requireGraph(curve.getPoint(0).distanceTo(point(from.position)) < JOIN_TOLERANCE &&
      curve.getPoint(1).distanceTo(point(to.position)) < JOIN_TOLERANCE, `disconnected endpoint on ${e.id}`);
    requireGraph(tangentMatches(curve.getTangent(0), point(from.tangent)) &&
      tangentMatches(curve.getTangent(1), point(to.tangent)), `node tangent mismatch on ${e.id}`);
    for (let i = 1; i < e.cubics.length; i++) {
      const previous = e.cubics[i - 1], next = e.cubics[i];
      requireGraph(point(previous[3]).distanceTo(point(next[0])) < JOIN_TOLERANCE &&
        tangentMatches(point(previous[3]).addScaled(point(previous[2]), -1),
          point(next[1]).addScaled(point(next[0]), -1)), `disconnected cubic join on ${e.id}`);
    }
    for (const cubic of e.cubics) for (const p of cubic) {
      min.set(Math.min(min.x, p[0]), Math.min(min.y, p[1]), Math.min(min.z, p[2]));
      max.set(Math.max(max.x, p[0]), Math.max(max.y, p[1]), Math.max(max.z, p[2]));
    }
    const table = new ArcTable(curve);
    // The v1 table remains untouched. V2's declared endpoint tangents make
    // contact frames identical on either side of the welded split/merge.
    table.tan[0].copy(curve.getTangent(0));
    table.tan[table.samples].copy(curve.getTangent(1));
    requireGraph(Number.isFinite(table.total) && table.total >= 10 && table.total <= 1500 &&
      table.tan.every(t => t.lengthSq() > .99 && t.y <= 1e-6 && t.y >= -.65), `degenerate/uphill/steep edge ${e.id}`);
    edges.set(e.id, { spec: e, curve, table, length: table.total });
  }
  const approach = edges.get(spec.approach)!, branches = spec.branches.map(id => edges.get(id)!) as [PlacedEdge, PlacedEdge];
  const exit = edges.get(spec.exit)!;
  const span = (branches[0].length + branches[1].length) / 2;
  const mergeProgress = approach.length + span, finishLocalS = exit.length - spec.finishOffset;
  requireGraph(finishLocalS >= 25, 'finish must be at least 25 m past merge');
  return { spec, edges, approach, branches, exit, splitProgress: approach.length,
    branchProgressSpan: span, mergeProgress, finishLocalS, finishProgress: mergeProgress + finishLocalS,
    bounds: { min, max } };
}

function cursorEdge(graph: TrackGraph, cursor: GraphCursor): PlacedEdge {
  const edge = graph.edges.get(cursor.edgeId);
  requireGraph(!!edge && Number.isFinite(cursor.localS) && cursor.localS >= 0 && cursor.localS <= edge.length + JOIN_TOLERANCE,
    'invalid cursor distance/edge');
  requireGraph(cursor.routeId === null || graph.spec.branches.includes(cursor.routeId), 'unknown cursor route');
  requireGraph(edge === graph.approach ? cursor.routeId === null :
    edge === graph.exit ? cursor.routeId !== null : cursor.routeId === edge.spec.id, 'cursor route disagrees with edge');
  return edge;
}

export function graphProgress(graph: TrackGraph, cursor: GraphCursor): number {
  const edge = cursorEdge(graph, cursor);
  if (edge === graph.approach) return cursor.localS;
  if (edge === graph.exit) return graph.mergeProgress + cursor.localS;
  return graph.splitProgress + clamp(cursor.localS / edge.length, 0, 1) * graph.branchProgressSpan;
}

/** Undefined between different edges: never subtract normalized ranking metres. */
export function graphPhysicalGap(graph: TrackGraph, ahead: GraphCursor, behind: GraphCursor): number | null {
  cursorEdge(graph, ahead); cursorEdge(graph, behind);
  return ahead.edgeId === behind.edgeId ? ahead.localS - behind.localS : null;
}

export function compareGraphStandings(graph: TrackGraph,
  a: GraphCursor & { id: number; place: number }, b: GraphCursor & { id: number; place: number }): number {
  return (a.place || Infinity) - (b.place || Infinity) || graphProgress(graph, b) - graphProgress(graph, a) || a.id - b.id;
}

export interface GraphTransition {
  from: string;
  to: string;
  /** Actual travelled distance to the crossing, within this call. */
  distance: number;
}

/**
 * Distance-only traversal primitive. A v2 integrator must separately solve the
 * remaining time against each active edge's slope; this is not a simulator.
 * Caller supplies one route at first entry, never a fresh draw at each frame.
 */
export function advanceGraphCursor(graph: TrackGraph, cursor: GraphCursor, distance: number, choice?: string):
  { cursor: GraphCursor; transitions: GraphTransition[]; unusedDistance: number } {
  requireGraph(Number.isFinite(distance) && distance >= 0, 'invalid movement');
  const next = { ...cursor }, transitions: GraphTransition[] = [];
  let edge = cursorEdge(graph, next), remaining = distance, travelled = 0;
  for (let crossings = 0; crossings < 3; crossings++) {
    const room = Math.max(0, edge.length - next.localS);
    if (remaining < room || edge === graph.exit) {
      const applied = Math.min(remaining, room);
      next.localS += applied;
      return { cursor: next, transitions, unusedDistance: remaining - applied };
    }
    remaining -= room; travelled += room;
    const from = edge.spec.id;
    if (edge === graph.approach) {
      requireGraph(!!choice && graph.spec.branches.includes(choice), 'route choice required exactly at split');
      next.routeId = choice; edge = graph.edges.get(choice)!;
    } else edge = graph.exit;
    next.edgeId = edge.spec.id; next.localS = 0;
    transitions.push({ from, to: next.edgeId, distance: travelled });
  }
  throw new Error('Invalid split graph: traversal exceeded two transitions');
}
