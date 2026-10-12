import assert from 'node:assert/strict';
import { BoxGeometry, BufferAttribute, BufferGeometry, DoubleSide, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, OctahedronGeometry, Points, Quaternion, Raycaster, Vector3, PerspectiveCamera } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { simulate } from '../shared/sim.ts';
import { PresentationTimeline, presentationSample } from '../client/scene/PresentationTimeline.ts';
import { updateMotes } from '../client/scene/World.ts';
import { buildCameraPlan, insertCamera, shotAt, shutterTimes, type CameraPlan } from '../client/scene/CameraDirector.ts';
import { StaticVisibility } from '../client/scene/StaticVisibility.ts';
import { buildPropLayout, sampleTrackPlan, distanceToTrackPlan, ORDINARY_PROP_TRACK_CLEARANCE } from '../client/scene/WorldLayout.ts';
import { PALETTES } from '../shared/palette.ts';

export function testPresentation(check: (name: string, ok: boolean, detail?: string) => void) {
  console.log('\nCanonical presentation');
  const test = (name: string, fn: () => void) => {
    try { fn(); check(name, true); } catch (error) { check(name, false, String(error)); }
  };
  const specs = [
    generateSpec('APEXGP04', { palette: 'grandprix', archetype: 'circuito', generator: 4 }),
    generateSpec('ANALYSISF1', { palette: 'grandprix', archetype: 'helice', generator: 3 }),
    ...(['jungla', 'glaciar', 'desierto', 'neon'] as const).map(palette => generateSpec('TIMELINE', { palette, archetype: 'helice', generator: 3 })),
  ];
  test('actual tilted glacier vertices clear the full chase corridor', () => {
    const geometry = new OctahedronGeometry(1, 0), vertex = new Vector3(), axis = new Vector3(), rotation = new Quaternion();
    try {
      for (let i = 0; i < 12; i++) {
        const spec = generateSpec(`SHARD-VERTICES-${i}`, { palette: 'glaciar' });
        const track = buildTrack(spec.track), spine = sampleTrackPlan(track);
        for (const prop of buildPropLayout(PALETTES.glaciar, track, spec.seed, () => -20)) {
          rotation.setFromAxisAngle(axis.set(prop.axisX, prop.axisY, prop.axisZ), prop.angle);
          for (let j = 0; j < geometry.attributes.position.count; j++) {
            vertex.fromBufferAttribute(geometry.attributes.position, j).multiply(new Vector3(prop.scaleX, prop.scaleY, prop.scaleZ)).applyQuaternion(rotation);
            assert.ok(Math.hypot(vertex.x, vertex.z) <= prop.radius + 1e-6);
            assert.ok(distanceToTrackPlan(prop.x + vertex.x, prop.z + vertex.z, spine) >= ORDINARY_PROP_TRACK_CLEARANCE - 1e-6);
          }
        }
      }
    } finally { geometry.dispose(); }
  });
  test('visibility acceleration agrees with actual transformed and instanced triangles', () => {
    const geometry = new BoxGeometry(2, 3, 4), material = new MeshBasicMaterial({ side: DoubleSide });
    const mesh = new Mesh(geometry, material); mesh.position.set(5, 2, -3); mesh.rotation.y = .7; mesh.updateMatrixWorld(true);
    const instances = new InstancedMesh(geometry, material, 3);
    for (let i = 0; i < 3; i++) instances.setMatrixAt(i, new Matrix4().makeTranslation(-5, i * 5, i * 3));
    instances.updateMatrixWorld(true);
    const scene = [mesh, instances], visibility = new StaticVisibility(scene), ray = new Raycaster();
    for (let x = -9; x <= 9; x += 1.3) for (let y = -3; y <= 13; y += 1.7) {
      const from = new Vector3(x, y, -12), to = new Vector3(x + .4, y + .3, 14), length = from.distanceTo(to);
      ray.set(from, to.clone().sub(from).normalize()); ray.near = .001; ray.far = length - .01;
      assert.equal(visibility.blocked(from, to), ray.intersectObjects(scene, false).length > 0);
    }
    assert.equal(visibility.blocked(new Vector3(100, 100, 100), new Vector3(100, 100, 100)), false);
    geometry.dispose(); material.dispose(); instances.dispose();
  });
  for (const spec of specs) {
    const timeline = new PresentationTimeline(spec, buildTrack(spec.track));
    test(`${spec.palette}/${spec.archetype}: shared trace preserves race/audio summary and memory budget`, () => {
      assert.deepEqual(timeline.summary, simulate(spec, undefined, { trace: true }));
      assert.ok(timeline.byteLength <= 8 * 1024 * 1024);
      assert.ok(timeline.ticks > 1);
    });
    test(`${spec.palette}/${spec.archetype}: poses survive cadence changes, subframes and backward seeks`, () => {
      for (const aspect of [16 / 9, 4 / 3, 9 / 16]) {
        const times = [0, 1.5, 3, 3.017, 18.125, timeline.firstFinishTime, timeline.summary.endTime, timeline.summary.videoDuration];
        const expected = times.map(t => JSON.stringify(timeline.sample(t, aspect)));
        const scratch = presentationSample(spec.marbles.length);
        for (const fps of [30, 60, 120]) {
          for (let frame = 0; frame < 240; frame++) {
            timeline.sample(frame / fps, aspect, scratch);
            timeline.sample((frame + .75) / fps, aspect, scratch);
          }
          for (let i = times.length - 1; i >= 0; i--) {
            const actual = timeline.sample(times[i], aspect, scratch);
            assert.equal(JSON.stringify(actual), expected[i]);
            assert.ok(Math.abs(actual.camera.quaternion.length() - 1) < 1e-12);
            for (const marble of actual.marbles) assert.ok(Math.abs(marble.quaternion.length() - 1) < 1e-12);
          }
        }
        assert.deepEqual(timeline.sample(-5, aspect), timeline.sample(0, aspect));
        assert.deepEqual(timeline.sample(1000, aspect), timeline.sample(timeline.summary.videoDuration, aspect));
      }
    });
    if (spec.palette === 'grandprix' && spec.archetype === 'circuito') {
      test('camera plan protects start/finish, separates inserts and safely rejects candidates', () => {
        const plan = buildCameraPlan(timeline, () => true);
        assert.deepEqual(plan, buildCameraPlan(timeline, () => true));
        const inserts = plan.shots.filter(s => s.kind !== 'chase');
        assert.ok(inserts.length > 0 && inserts.length <= 3);
        let previousEnd = -Infinity;
        for (const shot of inserts) {
          assert.ok(shot.startTime >= 8 && shot.endTime <= timeline.firstFinishTime - 5);
          assert.ok(shot.startTime - previousEnd >= 6);
          assert.ok(shot.extraSeconds! >= 2 && shot.extraSeconds! <= 3);
          const baseLength = shot.endTime - shot.startTime - shot.extraSeconds!;
          assert.ok(baseLength >= (shot.kind === 'trackside' ? .65 : 2.5) - 1e-8 && baseLength <= 4 + 1e-8);
          previousEnd = shot.endTime;
        }
        assert.deepEqual(buildCameraPlan(timeline, () => false).shots.map(s => s.kind), ['chase']);
      });
      test('shutter samples never cross cuts on or between 30/60 fps boundaries', () => {
        for (const cut of [10, 10.007, 10 + 1/60]) {
          const base = { subjectIds: [0, 1], anchorS: 50, side: 1 as const, scale: 1, reason: 'battle' as const };
          const plan: CameraPlan = { rejected: [], shots: [
            { ...base, id: 'a', kind: 'chase', startTime: 0, endTime: cut },
            { ...base, id: 'b', kind: 'side', startTime: cut, endTime: 20 },
          ] };
          assert.equal(shotAt(plan, cut).id, 'b');
          for (const fps of [30, 60]) for (const samples of [1, 4, 8]) {
            const time = Math.floor(cut * fps - .1) / fps;
            assert.ok(shutterTimes(plan, time, 1/fps, samples).every(t => shotAt(plan, t).id === 'a'));
            assert.ok(shutterTimes(plan, cut, 1/fps, samples).every(t => shotAt(plan, t).id === 'b'));
          }
        }
      });
      test('pass-by camera holds position and orientation as the racer crosses its fixed station', () => {
        const shot = buildCameraPlan(timeline, () => true).shots.find(s => s.kind === 'trackside');
        assert.ok(shot);
        const first = timeline.sample(shot.startTime, 16 / 9).marbles[shot.subjectIds[0]].s;
        const last = timeline.sample(shot.endTime, 16 / 9).marbles[shot.subjectIds[0]].s;
        assert.ok(first < shot.anchorS && last > shot.anchorS);
        assert.ok((last - first) / (shot.endTime - shot.startTime) >= 4);
        const camera = new PerspectiveCamera();
        for (const aspect of [16 / 9, 4 / 3, 9 / 16, 320 / 844]) {
          let fixed: string | null = null;
          for (const fraction of [0, .5, .99, .2, .8, 0]) {
            const sample = timeline.sample(shot.startTime + (shot.endTime - shot.startTime) * fraction, aspect);
            insertCamera(shot, sample, timeline.track, true, aspect, camera);
            const pose = JSON.stringify([camera.position.toArray(), camera.quaternion.toArray(), camera.fov]);
            fixed ??= pose;
            assert.equal(pose, fixed, 'Camera moved or panned during the fixed pass');
          }
        }
      });
      test('rebuilding the selected timeline reproduces camera and marble poses', () => {
        const rebuilt = new PresentationTimeline(spec, buildTrack(spec.track));
        for (const time of [0, 3.04, 18.3, 50, 65]) assert.deepEqual(rebuilt.sample(time, .56), timeline.sample(time, .56));
      });
      test('presentation rejects non-finite time and invalid aspect', () => {
        assert.throws(() => timeline.sample(NaN, 1));
        assert.throws(() => timeline.sample(1, 0));
      });
    }
  }
  test('weather positions are identical after ragged playback and backward sampling', () => {
    const initial = new Float32Array([1, 2, 3, -40, 50, 60]);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(initial.slice(), 3));
    const motes = { points: new Points(geometry), drift: new Vector3(2, -3, .5), span: 90, initial };
    const camera = new Vector3(50, -20, 180);
    updateMotes(motes, 18.2, camera);
    const expected = Array.from(geometry.attributes.position.array);
    for (const time of [1, 18, 23, 100, 0, 18.2]) updateMotes(motes, time, camera);
    assert.deepEqual(Array.from(geometry.attributes.position.array), expected);
    geometry.dispose();
  });
}
