import assert from 'node:assert/strict';
import { Mesh, Points, InstancedMesh, Matrix4, Vector3 } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { evaluateGraphRace, curateGraphRaces } from '../shared/graphCuration.ts';
import { graphSplitReadability } from '../shared/graphComposition.ts';
import { PALETTES, PALETTE_NAMES } from '../shared/palette.ts';
import { buildTrackGraph } from '../shared/trackGraph.ts';
import { buildGraphWorldLayout } from '../client/scene/GraphWorldLayout.ts';
import { buildGraphWorld } from '../client/scene/GraphWorld.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';
import { clearsTrackPlan, sampleTrackPlan } from '../client/scene/WorldLayout.ts';

export function testGraphIntegration(check: (label: string, ok: boolean, detail?: string) => void) {
  console.log('\nGraph curation and world integration');
  const test = (name: string, run: () => void) => { try { run(); check(name, true); } catch (e) { check(name, false, String(e)); } };
  const specs = ['FORK002', 'FORK003', 'FORK007'].map(seed => ({ version: 2 as const, generator: 5 as const, seed,
    simSeed: seed, track: generateSplitTrack(seed), marbles: generateSpec(seed).marbles }));
  const candidates = specs.map(evaluateGraphRace);
  test('server composition and pixel timeline select the same subjects, bounds and readable cases', () => {
    specs.forEach((spec, i) => {
      const timeline = new GraphPresentationTimeline(spec);
      assert.deepEqual(timeline.splitShot, candidates[i].composition);
      assert.deepEqual(timeline.summary, candidates[i].summary);
      assert.deepEqual(graphSplitReadability(timeline.graph, timeline.splitShot, timeline.compositionTrace()), candidates[i].readability);
    });
  });
  test('v2 curation rejects unreadable races even when exploration is requested', () => {
    assert.equal(candidates[0].eligible, false);
    assert.throws(() => curateGraphRaces([specs[0]]), /No readable/);
    const result = curateGraphRaces(specs, { exploration: true });
    assert.equal(result.best.eligible, true); assert.notEqual(result.best.spec.seed, specs[0].seed);
  });
  test('graph decoration anchors every real edge and preserves deterministic all-edge clearance', () => {
    const graph = buildTrackGraph(specs[2].track);
    for (const name of PALETTE_NAMES) {
      const palette = PALETTES[name], layout = buildGraphWorldLayout(graph, palette, specs[2].seed);
      assert.deepEqual(layout.props, buildGraphWorldLayout(graph, palette, specs[2].seed).props);
      const plan = sampleTrackPlan(layout.course);
      assert.equal(plan.filter(p => p.move).length, 4);
      assert.ok(layout.props.every(p => clearsTrackPlan(p.x, p.z, p.radius, plan)));
      assert.ok(layout.plants.every(p => clearsTrackPlan(p.x, p.z, p.radius, plan)));
      for (const edge of graph.edges.values()) for (let s = 0; s <= edge.length; s += 3) {
        const p = edge.table.frameAt(s).p; assert.ok(p.y - layout.terrain.meshHeightAt(p.x, p.z) > 5.5);
      }
    }
  });
  test('all ten graph worlds draw finite geometry and preserve resources through preset/seek changes', () => {
    const graph = buildTrackGraph(specs[2].track), matrix = new Matrix4(), p = new Vector3();
    for (const name of PALETTE_NAMES) {
      const world = buildGraphWorld(graph, PALETTES[name], specs[2].seed, 'estandar');
      for (const preset of ['ligero', 'alto', 'ultra', 'estandar']) world.setPreset!(preset);
      for (const time of [0, 16.125, 30, 2, 16.125]) { world.updateForest?.(time); world.updateVolcanoes?.(time); world.updateWater?.(time); }
      world.group.traverse(object => {
        if (object instanceof Mesh || object instanceof Points) {
          assert.ok(object.geometry.getAttribute('position').array.every(Number.isFinite));
          if (object instanceof InstancedMesh) for (let i = 0; i < object.count; i++) {
            object.getMatrixAt(i, matrix); p.setFromMatrixPosition(matrix); assert.ok([p.x, p.y, p.z].every(Number.isFinite));
          }
        }
      });
      world.group.traverse(object => { if (object instanceof InstancedMesh) object.dispose();
        if (object instanceof Mesh || object instanceof Points) { object.geometry.dispose();
          (Array.isArray(object.material) ? object.material : [object.material]).forEach(m => m.dispose()); } });
    }
  });
}
