import assert from 'node:assert/strict';
import { Mesh, PerspectiveCamera, Triangle, Vector3 } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { GraphRaceSim, type GraphRaceSpec } from '../shared/graphSim.ts';
import { PHYSICS } from '../shared/spec.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';
import { buildGraphRoad, graphRoadSurface } from '../client/scene/GraphTrackPresentation.ts';
import { buildGraphTerrainHeightfield, TERRAIN_VERTICAL_CLEARANCE } from '../client/scene/TerrainLayout.ts';
import { simulateGraphRace } from '../shared/graphObservation.ts';

export function testGraphPresentation(check: (name: string, condition: boolean, detail?: string) => void) {
  console.log('\nInternal fork presentation');
  const test = (name: string, run: () => void) => { try { run(); check(name, true); } catch (e) { check(name, false, String(e)); } };
  const fixtures: GraphRaceSpec[] = [0, 1, 2, 3].map(i => {
    const seed = `FORK${String(i + 1).padStart(3, '0')}`;
    return { version: 2, generator: 5, seed, simSeed: seed,
      track: generateSplitTrack(seed, [i * 41, i * 7, -i * 13], i * .8), marbles: generateSpec(seed).marbles };
  });
  fixtures.push({ ...fixtures[0], marbles: fixtures[0].marbles.slice(0, 3).map(m => ({ ...m, id: m.id + 500 })) });
  for (const spec of fixtures) {
    const timeline = new GraphPresentationTimeline(spec), graph = timeline.graph;
    test(`${spec.seed}/${spec.marbles.length}: actual terrain triangles reserve all four physical edges`, () => {
      const terrain = buildGraphTerrainHeightfield(graph, 18);
      for (const edge of graph.edges.values()) for (let s = 0; s <= edge.length; s += .3) {
        const frame = edge.table.frameAt(s);
        for (const lateral of [-graph.spec.halfWidth, 0, graph.spec.halfWidth]) {
          const p = frame.p.clone().addScaled(frame.side, lateral);
          assert.ok(p.y - terrain.meshHeightAt(p.x, p.z) >= TERRAIN_VERTICAL_CLEARANCE);
        }
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: presentation preserves v2 outcomes and event times`, () => {
      const sim = new GraphRaceSim(spec, true); while (sim.phase !== 'finished') sim.step();
      assert.deepEqual(timeline.summary.events, sim.events);
      assert.deepEqual(timeline.summary.finishOrder, sim.finishOrder.map(({ id, place, finishTime, routeId }) => ({ id, place, finishTime, routeId })));
      assert.equal(timeline.summary.endTime, sim.endTime); assert.ok(timeline.byteLength <= 8 * 1024 * 1024);
      assert.deepEqual(timeline.summary, simulateGraphRace(spec));
    });
    test(`${spec.seed}/${spec.marbles.length}: fractional transitions retain route and continuous physical position`, () => {
      for (const event of timeline.summary.events.filter(e => e.kind === 'route-enter' || e.kind === 'merge')) {
        const epsilon = 1e-6, before = timeline.sample(event.t - epsilon, 16 / 9).marbles.find(m => m.id === event.marbleId)!;
        const after = timeline.sample(event.t + epsilon, 16 / 9).marbles.find(m => m.id === event.marbleId)!;
        assert.equal(before.edgeId, event.kind === 'merge' ? event.routeId : graph.approach.spec.id);
        assert.equal(after.edgeId, event.kind === 'merge' ? graph.exit.spec.id : event.routeId);
        assert.equal(after.routeId, event.routeId);
        assert.ok(before.position.distanceTo(after.position) < .005, `${event.kind} teleport`);
        assert.ok(Math.abs(before.progress - after.progress) < .005);
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: reverse seeks and 30/60/120 Hz queries share poses and cameras`, () => {
      const times = [0, 2.5, 17.123, timeline.splitShot!.start, timeline.splitShot!.end, timeline.summary.endTime];
      for (const aspect of [16 / 9, 4 / 3, 9 / 16, 390 / 844]) {
        const expected = times.map(t => JSON.stringify(timeline.sample(t, aspect)));
        for (const fps of [30, 60, 120]) {
          for (let t = 0; t < 4; t += 1 / fps) timeline.sample(t, aspect);
          times.slice().reverse().forEach((t, index) => assert.equal(JSON.stringify(timeline.sample(t, aspect)), expected[times.length - 1 - index]));
        }
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: locked split view frames both branches and selected battle at all aspects`, () => {
      const shot = timeline.splitShot!; assert.ok(shot.end > shot.start);
      for (const aspect of [16 / 9, 4 / 3, 9 / 16, 390 / 844]) {
        let fixed = '';
        for (let time = shot.start; time < shot.end; time += .17) {
          const sample = timeline.sample(time, aspect), camera = new PerspectiveCamera(sample.fov, aspect, .1, 1000);
          camera.position.copy(sample.camera.position); camera.quaternion.copy(sample.camera.quaternion); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
          const pose = JSON.stringify(sample.camera); if (!fixed) fixed = pose; assert.equal(pose, fixed);
          const points = [...sample.marbles.filter(m => shot.subjectIds.includes(m.id)).map(m => m.position), ...graph.branches.flatMap(edge => edge.table.pos.filter((_, i) => i % 50 === 0).map(p => new Vector3(p.x, p.y, p.z)))];
          for (const p of points) { const ndc = p.clone().project(camera); assert.ok(Math.abs(ndc.x) < .94 && Math.abs(ndc.y) < .94 && ndc.z > -1 && ndc.z < 1);
            if (aspect < 1) assert.ok(ndc.y < .45, 'portrait HUD covers split subject/geography'); }
        }
        assert.equal(timeline.sample(shot.end, aspect).shotId, 'chase');
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: displayed spheres clear independent rendered triangles at subframes`, () => {
      const triangle = new Triangle(), closest = new Vector3();
      for (let t = timeline.splitShot!.start; t < timeline.splitShot!.end + 1; t += .137) {
        for (const marble of timeline.sample(t, 16 / 9).marbles) {
          const surface = graphRoadSurface(graph, marble.edgeId), edge = graph.edges.get(marble.edgeId)!;
          const segment = Math.floor(marble.localS / edge.length * surface.steps);
          let nearest = Infinity;
          for (let face = Math.max(0, segment * 2 - 4); face < Math.min(surface.steps * 2, segment * 2 + 6); face++) {
            [triangle.a, triangle.b, triangle.c].forEach((v, i) => v.fromArray(surface.positions, surface.indices[face * 3 + i] * 3));
            triangle.closestPointToPoint(marble.position, closest); nearest = Math.min(nearest, marble.position.distanceTo(closest));
          }
          assert.ok(nearest >= PHYSICS.marbleRadius + .004, `sphere penetrates ${marble.edgeId}: ${nearest}`);
          assert.ok(nearest < PHYSICS.marbleRadius + .006);
        }
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: forward shutter samples stay on one side of split camera cuts`, () => {
      for (const cut of [timeline.splitShot!.start, timeline.splitShot!.end]) {
        for (const time of [cut - .0001, cut, cut + .0001]) {
          const shot = timeline.sample(time, 16 / 9).shotId;
          for (const subframe of timeline.shutterTimes(time, 1 / 30, 8)) assert.equal(timeline.sample(subframe, 16 / 9).shotId, shot);
        }
      }
    });
    test(`${spec.seed}/${spec.marbles.length}: road has four physical edges, welded endpoints and owned disposal`, () => {
      const road = buildGraphRoad(graph), meshes = road.group.children.slice() as Mesh[];
      const physicalRoads = meshes.filter(mesh => mesh.name.startsWith('road-edge:'));
      assert.equal(physicalRoads.length, 4);
      assert.equal(new Set(physicalRoads.map(mesh => mesh.name)).size, 4);
      const ends = (id: string, last: boolean) => { const s = graphRoadSurface(graph, id); return Array.from(s.positions.slice(last ? -6 : 0, last ? undefined : 6)); };
      for (const branch of graph.branches) {
        assert.deepEqual(ends(graph.approach.spec.id, true), ends(branch.spec.id, false));
        assert.deepEqual(ends(branch.spec.id, true), ends(graph.exit.spec.id, false));
      }
      let geometryDisposals = 0, materialDisposals = 0;
      meshes.forEach(mesh => { mesh.geometry.addEventListener('dispose', () => geometryDisposals++);
        const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]; materials.forEach(m => m.addEventListener('dispose', () => materialDisposals++)); });
      road.dispose(); road.dispose(); assert.equal(geometryDisposals, meshes.length); assert.equal(materialDisposals, meshes.length);
      assert.equal(road.group.children.length, 0);
    });
  }
}
