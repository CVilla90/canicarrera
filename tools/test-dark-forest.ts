import assert from 'node:assert/strict';
import { InstancedMesh, Mesh, type BufferGeometry } from 'three';
import { generateSpec, ARCHETYPE_NAMES } from '../shared/generator.ts';
import { buildRaceScore, generateRaceSpec, isGraphRace, simulateRace } from '../shared/publicRace.ts';
import { curate } from '../shared/curate.ts';
import { CAVE, forestPoints, planForest } from '../shared/darkForest.ts';
import { PALETTES, PUBLIC_WORLD_NAMES, WORLD_NAMES_V7 } from '../shared/palette.ts';
import { readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { simulate } from '../shared/sim.ts';
import { buildTrack } from '../shared/track.ts';
import { WILD_SECONDS } from '../shared/audio/wildScore.ts';
import { buildGraphWorld } from '../client/scene/GraphWorld.ts';
import { buildDarkForestLayout, TREE, type DarkForest } from '../client/scene/DarkForestLayout.ts';
import { PERCH_CLEARANCE, planCast } from '../client/scene/DarkForestCastLayout.ts';
import { planWildlife } from '../client/scene/DarkForestLife.ts';
import { PUPPETS } from '../client/scene/DarkForestPuppets.ts';
import { buildDarkForest } from '../client/scene/DarkForestWorld.ts';
import { buildDarkGraphTrack, buildDarkTrack } from '../client/scene/DarkTrack.ts';
import { distanceToTrackPlan, sampleTrackPlan } from '../client/scene/WorldLayout.ts';
import { buildTrackGraph } from '../shared/trackGraph.ts';

const COURSES: readonly [string, (typeof ARCHETYPE_NAMES)[number]][] = [['CAVE2', 'guantelete'], ['CAVE1', 'helice'], ['CAVE0', 'descenso'], ['CAVE4', 'serpiente']];
const finite = (g: BufferGeometry): boolean => ['position', 'normal', 'color'].every((name) => { const a = g.getAttribute(name); return !a || Array.from(a.array).every(Number.isFinite); });
const triangles = (g: BufferGeometry): number => (g.index?.count ?? g.getAttribute('position').count) / 3;

export function testDarkForest(check: (name: string, ok: boolean, detail?: string) => void): void {
  console.log('\nDark Forest');
  const test = (name: string, run: () => string | void): void => { try { check(name, true, run() ?? undefined); } catch (e) { check(name, false, String(e)); } };
  const forests: { track: ReturnType<typeof buildTrack>; forest: DarkForest }[] = COURSES.map(([seed, archetype]) => { const track = buildTrack(generateSpec(seed, { generator: 7, palette: 'selvaoscura', archetype }).track); return { track, forest: buildDarkForestLayout(track, seed) }; });

  test('only generator 7 can draw it at random; version 6 keeps its six worlds', () => {
    assert.ok(!(PUBLIC_WORLD_NAMES as readonly string[]).includes('selvaoscura')); assert.ok((WORLD_NAMES_V7 as readonly string[]).includes('selvaoscura'));
    const drawn = new Set<string>(); for (let i = 0; i < 60; i++) { assert.notEqual(generateSpec(`ROLL${i}`, { generator: 6 }).palette, 'selvaoscura'); drawn.add(generateSpec(`ROLL${i}`, { generator: 7 }).palette); }
    assert.ok(drawn.has('selvaoscura')); assert.equal(drawn.size, WORLD_NAMES_V7.length);
  });
  test('a shared link opens the same race, and the world does not change who wins', () => {
    const spec = generateSpec('CAVE2', { generator: 7, palette: 'selvaoscura', archetype: 'guantelete' }), params = new URLSearchParams(); writeRaceLink(params, spec); const fields = readRaceLink(params);
    assert.equal(fields.generator, 7); assert.deepEqual(generateRaceSpec(fields.seed!, fields), spec);
    const other = generateSpec('CAVE2', { generator: 7, palette: 'jungla', archetype: 'guantelete' }); assert.deepEqual(simulate(other).finishOrder, simulate(spec).finishOrder);
  });
  test('the server prefers courses with room for the cave', () => {
    let caves = 0; const seen: string[] = [];
    for (let k = 0; k < 4; k++) { const { best } = curate({ seeds: Array.from({ length: 6 }, (_, i) => `PICK${k}x${i}`), palette: 'selvaoscura', generator: 7 }), track = buildTrack(best.spec.track); const cave = planForest(forestPoints(track.total, (s) => track.table.frameAt(s)), track.total, track.finishS).cave; if (cave) caves++; seen.push(best.spec.archetype); }
    assert.equal(caves, 4, seen.join()); return seen.join(', ');
  });
  test('the same seed plants the same forest, crowd and wildlife', () => {
    const { track, forest } = forests[0], again = buildDarkForestLayout(track, 'CAVE2'); assert.deepEqual(again.trees, forest.trees); assert.deepEqual(again.rays, forest.rays); assert.deepEqual(planCast(again), planCast(forest)); assert.deepEqual(planWildlife(again), planWildlife(forest));
  });
  test('the ground stays below the track all the way to the cave', () => {
    let least = Infinity; for (const { track, forest } of forests) for (let s = 0; s < (forest.mouth?.s ?? track.total) - 2; s += 1) { const { p } = track.table.frameAt(s), ground = forest.terrain.meshHeightAt(p.x, p.z); if (!forest.opens(p.x, ground, p.z)) least = Math.min(least, p.y - ground); }
    assert.ok(least > 1.5, `least ${least}`); return `${least.toFixed(1)} m at the closest`;
  });
  test('no rock crosses the track or the space the camera needs inside the cave', () => {
    let caves = 0;
    for (const { track, forest } of forests) { const { cavern, mouth } = forest; if (!cavern || !mouth) continue; caves++;
      for (let s = mouth.s + 4; s < track.finishS; s += 1.5) { const { p, side } = track.table.frameAt(s), l = Math.hypot(side.x, side.z) || 1; for (const out of [-3, 0, 3]) for (const up of [-1.5, 0, 3, 6]) assert.ok(cavern.at(p.x + side.x / l * out, p.y + up, p.z + side.z / l * out) < 0, `rock at ${s.toFixed(0)} m, ${out} aside, ${up} up`); } }
    assert.ok(caves >= 2, `${caves} caves`); assert.ok(CAVE.lowRoof > 6); return `${caves} caves`;
  });
  test('trunks and ruins stand clear of every stretch of track', () => {
    for (const { track, forest } of forests) { const flat = sampleTrackPlan(track).filter((p) => !forest.mouth || forest.points.some((q) => q.s <= forest.mouth!.s && Math.hypot(q.x - p.x, q.z - p.z) < 3));
      for (const t of forest.trees) assert.ok(distanceToTrackPlan(t.x, t.z, flat) > TREE.trunk * t.scale + 3, 'tree'); for (const t of [...forest.stones, ...forest.heads]) assert.ok(distanceToTrackPlan(t.x, t.z, flat) > 4, 'stone'); }
  });
  test('spectators fill every course, never over the track nor inside a wall', () => {
    const counts: number[] = [];
    for (const { track, forest } of forests) { const flat = sampleTrackPlan(track), cast = planCast(forest); counts.push(cast.length); assert.ok(cast.length >= 8, `${cast.length} spectators`); assert.ok(new Set(cast.map((c) => c.kind)).size >= 4);
      for (const c of cast) { assert.ok(distanceToTrackPlan(c.x, c.z, flat) >= PERCH_CLEARANCE - 1e-6); if (forest.mouth && c.s > forest.mouth.s) assert.ok(forest.cavern!.at(c.x, c.y + 1, c.z) < 0 && c.support === 'column'); } }
    return counts.join(', ');
  });
  test('each puppet has a finite model on every tier, finer from Low to High', () => {
    const sizes: string[] = [];
    for (const [kind, parts] of Object.entries(PUPPETS)) { const total = ([0, 1, 2] as const).map((detail) => parts.reduce((sum, part) => { const g = part.shape(detail); assert.ok(finite(g), `${kind} ${part.slot}`); const n = triangles(g); g.dispose(); return sum + n; }, 0));
      assert.ok(total[0] < total[1] && total[1] <= total[2], `${kind} ${total}`); assert.ok(total[0] < 6500, `${kind} Low ${total[0]}`); sizes.push(`${kind} ${Math.round(total[0])}`); }
    return `Low: ${sizes.join(', ')}`;
  });
  test('bats stay inside the rock', () => { for (const { forest } of forests) for (const f of planWildlife(forest).flights) if (f.kind === 'bat') for (let a = 0; a < 6.3; a += .8) assert.ok(forest.cavern!.at(f.x + Math.cos(a) * f.radius, f.y, f.z + Math.sin(a) * f.radius * .72) < 0); });
  test('everything drawn is finite, Low stays light and every tier can be switched', () => {
    const { track, forest } = forests[0], world = buildDarkForest(forest, 'ligero'), road = buildDarkTrack(track, forest); road.setPreset('ligero'); let count = 0; const totals: number[] = [];
    // Node has no canvas, so the painted leaves of the upper tiers are checked in the browser.
    for (const root of [world.group, road.group]) root.traverse((o) => { if (!(o instanceof Mesh) || !o.visible) return; assert.ok(finite(o.geometry), o.name); count += triangles(o.geometry) * (o instanceof InstancedMesh ? o.count : 1); });
    totals.push(count); assert.ok(count < 560_000, `${Math.round(count / 1000)}k triangles`); world.dispose(); road.dispose(); return `${Math.round(count / 1000)}k triangles on Low, whole course`;
  });
  test('the split course goes underground only after its routes meet', () => {
    for (const seed of ['FORK3', 'FORK5']) { const spec = generateRaceSpec(seed, { generator: 5, archetype: 'bifurcacion', palette: 'selvaoscura' }); assert.ok(isGraphRace(spec)); const graph = buildTrackGraph(spec.track), world = buildGraphWorld(graph, PALETTES.selvaoscura, seed, 'ligero'), { forest } = world.dark!;
      assert.ok(planCast(forest).length >= 6); const road = buildDarkGraphTrack(graph, forest); for (const root of [world.group, road.group]) root.traverse((o) => { if (o instanceof Mesh) assert.ok(finite(o.geometry), o.name); });
      if (forest.mouth) { const merged = graph.approach.length + Math.max(...graph.branches.map((b) => b.length)); assert.ok(forest.mouth.s > Math.min(merged, graph.approach.length + 1)); } }
  });
  test('its sounds repeat exactly, end with the video and follow the leader underground', () => {
    const spec = generateRaceSpec('CAVE2', { generator: 7, palette: 'selvaoscura', archetype: 'guantelete' }), summary = simulateRace(spec), score = buildRaceScore(spec, summary), wild = score.wild!; assert.deepEqual(buildRaceScore(spec, summary).wild, wild); assert.ok(wild.length > 30 && wild.length < 160, `${wild.length} calls`);
    for (const c of wild) assert.ok(c.t >= 0 && c.t + WILD_SECONDS[c.kind] <= score.duration && Math.abs(c.pan) <= 1 && c.gain <= 1); const drip = wild.find((c) => c.kind === 'drip')!, lastCricket = wild.filter((c) => c.kind === 'cricket').at(-1)!; assert.ok(drip.t > lastCricket.t);
    const jungle = generateRaceSpec('CAVE2', { generator: 7, palette: 'jungla', archetype: 'guantelete' }); assert.equal(buildRaceScore(jungle, simulateRace(jungle)).wild, undefined); return `${wild.length} calls`;
  });
}
