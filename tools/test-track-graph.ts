import { generateSplitGraph, generateSplitTrack, chooseGraphRoute } from '../shared/splitGenerator.ts';
import { advanceGraphCursor, buildTrackGraph, compareGraphStandings, graphPhysicalGap, graphProgress,
  type GraphCursor, type SplitTrackSpec } from '../shared/trackGraph.ts';
import { stream, COSMETIC } from '../shared/rng.ts';
import { Vec3 } from '../shared/vec3.ts';

export function testTrackGraph(check: (name: string, condition: boolean, detail?: string) => void) {
  console.log('\nPlaced fork foundation (internal, not a selectable v2 race)');
  let geometry = true, targets = true, stable = true, bounds = true, choices = true;
  const routes = new Set<string>();
  let minLength = Infinity, maxLength = 0, maxAdvantage = 0;
  for (let i = 1; i <= 200; i++) {
    const seed = `FORK${String(i).padStart(3, '0')}`;
    const spec = generateSplitTrack(seed, [47, 120, -23], i * .47), frozen = JSON.stringify(spec);
    const graph = buildTrackGraph(spec), a = graph.branches[0], b = graph.branches[1];
    stable &&= frozen === JSON.stringify(generateSplitTrack(seed, [47, 120, -23], i * .47)) &&
      JSON.stringify(spec) === frozen && buildTrackGraph(JSON.parse(frozen)).finishProgress === graph.finishProgress;
    const ratio = Math.max(a.length, b.length) / Math.min(a.length, b.length) - 1;
    const pa = a.curve.getPoint(.5), pb = b.curve.getPoint(.5);
    const separation = Math.hypot(pa.x - pb.x, pa.z - pb.z);
    minLength = Math.min(minLength, a.length, b.length); maxLength = Math.max(maxLength, a.length, b.length);
    maxAdvantage = Math.max(maxAdvantage, ratio);
    targets &&= a.length >= 12 && b.length >= 12 && a.length <= 24 && b.length <= 24 &&
      ratio <= .1 && separation >= 3 && separation <= 6 &&
      graph.splitProgress / graph.finishProgress >= .25 && graph.splitProgress / graph.finishProgress <= .65 &&
      graph.finishLocalS >= 25;
    for (const branch of graph.branches) {
      geometry &&= graph.approach.curve.getPoint(1).distanceTo(branch.curve.getPoint(0)) < 1e-8 &&
        graph.exit.curve.getPoint(0).distanceTo(branch.curve.getPoint(1)) < 1e-8 &&
        graph.approach.curve.getTangent(1).distanceTo(branch.curve.getTangent(0)) < 1e-8 &&
        graph.exit.curve.getTangent(0).distanceTo(branch.curve.getTangent(1)) < 1e-8 &&
        graph.approach.table.frameAt(graph.approach.length).side.distanceTo(branch.table.frameAt(0).side) < 1e-8 &&
        graph.exit.table.frameAt(0).d.distanceTo(branch.table.frameAt(branch.length).d) < 1e-8;
    }
    for (const edge of graph.edges.values()) for (let j = 0; j <= 20; j++) {
      const frame = edge.table.frameAt(edge.length * j / 20), p = frame.p;
      bounds &&= [p.x, p.y, p.z].every(Number.isFinite) && frame.t.y <= 0 &&
        p.x >= graph.bounds.min.x - 1e-8 && p.x <= graph.bounds.max.x + 1e-8 &&
        p.y >= graph.bounds.min.y - 1e-8 && p.y <= graph.bounds.max.y + 1e-8 &&
        p.z >= graph.bounds.min.z - 1e-8 && p.z <= graph.bounds.max.z + 1e-8 &&
        Math.abs(frame.t.dot(frame.d)) < 1e-8 && Math.abs(frame.side.length() - 1) < 1e-8;
    }
    for (let id = 0; id < 8; id++) {
      const choice = chooseGraphRoute(graph, seed, id), cosmetic = stream(seed, COSMETIC.props);
      for (let j = 0; j < 50; j++) cosmetic.next();
      choices &&= choice === chooseGraphRoute(graph, seed, id) && choice === chooseGraphRoute(graph, seed, id);
      routes.add(choice);
    }
  }
  check('200 placed forks reconstruct byte-identically, including JSON round trips', stable);
  check('200 forks join both alternatives at identical world positions and exact tangents', geometry);
  check('200 forks meet short-route, <=10% length difference, separation and finish targets', targets,
    `${minLength.toFixed(2)}–${maxLength.toFixed(2)} m; max difference ${(maxAdvantage * 100).toFixed(2)}%`);
  check('200 fork arc tables have finite downhill orthogonal frames inside conservative bounds', bounds);
  check('per-marble entry choices are repeatable, cosmetic-independent and use both routes', choices && routes.size === 2);

  const graph = generateSplitGraph('FORKFIXTURE');
  const [a, b] = graph.branches;
  const ca: GraphCursor = { edgeId: a.spec.id, localS: a.length * .4, routeId: a.spec.id };
  const cb: GraphCursor = { edgeId: b.spec.id, localS: b.length * .4, routeId: b.spec.id };
  check('unequal routes share normalized progress but cannot report a fictitious metre gap',
    a.length !== b.length && Math.abs(graphProgress(graph, ca) - graphProgress(graph, cb)) < 1e-10 &&
    graphPhysicalGap(graph, ca, cb) === null &&
    Math.abs(graphPhysicalGap(graph, { ...ca, localS: ca.localS + 2 }, ca)! - 2) < 1e-10);
  const ra = { ...ca, id: 4, place: 0 }, rb = { ...cb, id: 2, place: 0 };
  const finished = { edgeId: graph.exit.spec.id, localS: graph.finishLocalS, routeId: a.spec.id, id: 6, place: 1 };
  const later = { ...finished, localS: graph.exit.length, id: 1, place: 2 };
  const ranked = [ra, later, rb, finished].sort((x, y) => compareGraphStandings(graph, x, y));
  check('standings use actual finish place, common progress, then stable ID', ranked.map(m => m.id).join(',') === '6,1,2,4');

  const start = { edgeId: graph.approach.spec.id, localS: graph.approach.length - .25, routeId: null };
  const move = advanceGraphCursor(graph, start, .25 + a.length + 3.7, a.spec.id);
  const split = advanceGraphCursor(graph, start, .25, a.spec.id);
  const merge = advanceGraphCursor(graph, split.cursor, a.length);
  check('one call can cross split and merge without losing distance or changing the stored route',
    move.cursor.edgeId === graph.exit.spec.id && Math.abs(move.cursor.localS - 3.7) < 1e-10 &&
    move.cursor.routeId === a.spec.id && move.transitions.length === 2 && move.unusedDistance === 0 &&
    move.transitions[0].distance === .25 && Math.abs(move.transitions[1].distance - (.25 + a.length)) < 1e-10 &&
    split.cursor.edgeId === a.spec.id && split.cursor.localS === 0 &&
    merge.cursor.edgeId === graph.exit.spec.id && merge.cursor.localS === 0 && start.routeId === null);
  const overshoot = advanceGraphCursor(graph, move.cursor, graph.exit.length + 10);
  check('terminal traversal clamps at runoff and reports unused physical distance',
    overshoot.cursor.localS === graph.exit.length && Math.abs(overshoot.unusedDistance - 13.7) < 1e-10 &&
    overshoot.transitions.length === 0);

  // Independent rigid-placement check: local data and rotated/translated data
  // must have the same physical lengths and tangent slopes.
  const local = generateSplitGraph('PLACEMENT'), angle = 1.7, origin: [number, number, number] = [23, 99, -42];
  const placed = generateSplitGraph('PLACEMENT', origin, angle);
  let transformed = true;
  for (const [id, edge] of local.edges) {
    const other = placed.edges.get(id)!;
    transformed &&= Math.abs(edge.length - other.length) < 1e-8;
    for (const t of [0, .13, .5, .88, 1]) {
      const p = edge.curve.getPoint(t), expected = new Vec3(origin[0] + Math.cos(angle) * p.x - Math.sin(angle) * p.z,
        origin[1] + p.y, origin[2] + Math.sin(angle) * p.x + Math.cos(angle) * p.z);
      transformed &&= expected.distanceTo(other.curve.getPoint(t)) < 1e-8;
    }
  }
  check('placed graph rotation/translation preserves physical lengths and world reconstruction', transformed);

  const mutations: ((s: SplitTrackSpec) => void)[] = [
    s => { s.edges[1].to = 'split'; }, s => { s.edges[2].from = 'grid'; },
    s => { s.nodes[0].id = s.nodes[1].id; }, s => { s.branches[1] = s.branches[0]; },
    s => { s.edges[1].cubics[0][0][0] += .1; }, s => { s.edges[1].cubics[0][1][2] += 1; },
    s => { s.edges[1].cubics[1][0][0] += .1; }, s => { s.edges[1].cubics[0][2][2] += 1; },
    s => { s.edges[0].cubics[0][1][1] = NaN; }, s => { s.nodes[0].tangent = [0, 0, 0]; },
    s => { s.finishOffset = 1000; }, s => { s.halfWidth = -1; }, s => { s.edges[0].cubics = []; },
  ];
  let rejected = 0;
  for (const mutate of mutations) {
    const s = generateSplitTrack('INVALID'); mutate(s);
    try { buildTrackGraph(s); } catch { rejected++; }
  }
  check('graph rejects loops, disconnected joins, tangent snaps, NaNs, duplicate roles and invalid finish', rejected === mutations.length,
    `${rejected}/${mutations.length}`);
  let badCursor = 0;
  const invalid = [() => graphProgress(graph, { ...ca, localS: Infinity }),
    () => graphProgress(graph, { ...ca, routeId: b.spec.id }),
    () => advanceGraphCursor(graph, start, 1), () => advanceGraphCursor(graph, start, -1)];
  for (const attempt of invalid) { try { attempt(); } catch { badCursor++; } }
  check('cursor API rejects negative/nonfinite movement and missing or contradictory route choices', badCursor === invalid.length);
}
