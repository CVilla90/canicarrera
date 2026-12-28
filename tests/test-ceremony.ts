/** What surrounds a race: the podium, the optional introduction, and their music. */
import assert from 'node:assert/strict';
import { PerspectiveCamera, Vector3 } from 'three';
import { generateRaceSpec, isGraphRace, simulateRace, buildRaceScore, type PublicRaceSpec } from '../shared/publicRace.ts';
import { MUSIC_GENRES, SFX_MAX_SECONDS, musicGrid, sfxSeconds } from '../shared/audio/score.ts';
import { INTRO, PODIUM, hasPodium } from '../shared/ceremony.ts';
import { OUTRO } from '../shared/raceSim.ts';
import { COUNTDOWN } from '../shared/sim.ts';
import { PHYSICS, type RaceSpec } from '../shared/spec.ts';
import { buildTrack } from '../shared/track.ts';
import { PresentationTimeline, type PresentationSample } from '../client/scene/PresentationTimeline.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';
import { buildCameraPlan } from '../client/scene/CameraDirector.ts';
import { choosePodiumSite, podiumCamera, stagePoint } from '../client/scene/Podium.ts';
import { loadIntro, writeIntroSearchParam } from '../client/intro.ts';

type Timeline = PresentationTimeline | GraphPresentationTimeline;
const make = (generator: number, archetype: string): PublicRaceSpec => generateRaceSpec('CEREMONY1', { generator, archetype, palette: 'jungla' } as never);
const open = (): boolean => false;
const played = (spec: PublicRaceSpec): Timeline => {
  if (isGraphRace(spec)) { const t = new GraphPresentationTimeline(spec); t.podium = choosePodiumSite(t.graph.exit.table.frameAt(t.graph.finishLocalS), open); return t; }
  const track = buildTrack((spec as RaceSpec).track), t = new PresentationTimeline(spec as RaceSpec, track);
  t.podium = choosePodiumSite(track.table.frameAt(track.finishS), open); return t;
};
const lens = (sample: PresentationSample | ReturnType<GraphPresentationTimeline['sample']>, aspect: number): PerspectiveCamera => {
  const camera = new PerspectiveCamera(sample.fov, aspect, .05, 900); camera.position.copy(sample.camera.position); camera.quaternion.copy(sample.camera.quaternion); camera.updateMatrixWorld(); camera.updateProjectionMatrix(); return camera;
};

export function testCeremony(check: (name: string, condition: boolean, detail?: string) => void): void {
  console.log('\nPodium and introduction');
  const test = (name: string, run: () => string | void): void => {
    try { const note = run(); check(name, true); if (note) console.log(`       ${note}`); } catch (error) { check(name, false, String(error).slice(0, 300)); }
  };
  const straight = make(8, 'descenso'), split = make(9, 'bifurcacion'), timelines = [played(straight), played(split)] as const;

  test('new races end on a quick podium and old links keep their short ending', () => {
    for (const spec of [straight, split]) { const s = simulateRace(spec); assert.ok(hasPodium(spec.version)); assert.ok(Math.abs(s.videoDuration - s.endTime - PODIUM.end) < 1e-9); }
    for (const spec of [make(6, 'descenso'), make(3, 'helice')]) {
      const s = simulateRace(spec); assert.ok(!hasPodium(spec.version)); assert.ok(Math.abs(s.videoDuration - s.endTime - OUTRO) < 1e-9);
      const track = buildTrack((spec as RaceSpec).track); assert.equal(new PresentationTimeline(spec as RaceSpec, track).podiumAt, Infinity);
    }
    assert.ok(PODIUM.end >= 10 && PODIUM.end <= 20); assert.ok(PODIUM.landings[0] > PODIUM.landings[1] && PODIUM.landings[1] > PODIUM.landings[2]);
    return `${PODIUM.end} s after the last marble, ${(PODIUM.end - OUTRO).toFixed(1)} s more than before`;
  });

  test('the winner stands highest, nobody overlaps and everybody is in the picture', () => {
    for (const timeline of timelines) for (const aspect of [16 / 9, 9 / 16]) {
      const order = timeline.summary.finishOrder.map((m) => m.id), ids = timeline.spec.marbles.map((m) => m.id);
      const sample = timeline.sample(timeline.podiumAt + 6, aspect), camera = lens(sample, aspect); assert.equal(sample.stage, 'podium');
      const at = (place: number): Vector3 => sample.marbles[timeline instanceof GraphPresentationTimeline ? ids.indexOf(order[place - 1]) : order[place - 1]].position;
      assert.ok(at(1).y > at(2).y + .2 && at(2).y > at(3).y + .2 && at(3).y > at(4).y + .3);
      for (let i = 1; i <= 8; i++) { const p = at(i).clone().project(camera); assert.ok(Math.abs(p.x) < .96 && Math.abs(p.y) < .96 && p.z < 1, `place ${i} at ${p.x.toFixed(2)},${p.y.toFixed(2)} aspect ${aspect.toFixed(2)}`); for (let k = i + 1; k <= 8; k++) assert.ok(at(i).distanceTo(at(k)) > PHYSICS.marbleRadius * 2); }
    }
  });

  test('a podium never lands inside scenery when there is somewhere clear', () => {
    const finish = { p: { x: 0, y: 10, z: 0 }, t: { x: 0, z: 1 } }, wall = (from: Vector3, to: Vector3): boolean => { for (let i = 0; i <= 40; i++) { const p = from.clone().lerp(to, i / 40); if (p.z > 14 && p.z < 60 && p.y < 26 && Math.abs(p.x) < 30) return true; } return false; };
    const free = choosePodiumSite(finish, open), dodged = choosePodiumSite(finish, wall), camera = new PerspectiveCamera(); assert.notDeepEqual(free, dodged);
    for (const aspect of [16 / 9, 9 / 16]) { podiumCamera(5, aspect, camera); assert.ok(!wall(stagePoint(dodged, camera.position.clone()), stagePoint(dodged, new Vector3(0, 1.6, 0)))); }
  });

  test('the podium is one more shot of the camera plan, up to the last frame', () => {
    const timeline = timelines[0] as PresentationTimeline; timeline.plan = buildCameraPlan(timeline, () => true); const shots = timeline.plan.shots, last = shots[shots.length - 1];
    assert.equal(last.kind, 'podium'); assert.equal(last.startTime, timeline.podiumAt); assert.equal(last.endTime, timeline.summary.videoDuration);
    for (let i = 1; i < shots.length; i++) assert.equal(shots[i].startTime, shots[i - 1].endTime);
  });

  test('the introduction joins the grid without a jump and shows every marble on any screen', () => {
    for (const timeline of timelines) for (const aspect of [16 / 9, 4 / 3, 9 / 16, 9 / 21]) {
      timeline.lead = 0; const grid = timeline.sample(0, aspect); assert.deepEqual(timeline.sample(-3, aspect), grid);
      timeline.lead = INTRO.seconds; const joined = timeline.sample(-1e-7, aspect); assert.equal(joined.stage, 'intro');
      assert.ok(joined.camera.position.distanceTo(grid.camera.position) < 1e-3); joined.marbles.forEach((m, i) => { assert.ok(m.position.distanceTo(grid.marbles[i].position) < 1e-3); assert.ok(m.quaternion.angleTo(grid.marbles[i].quaternion) < 1e-2); });
      const chosen = timeline.sample(3 - INTRO.seconds, aspect), camera = lens(chosen, aspect);
      chosen.marbles.forEach((m, i) => { const p = m.position.clone().project(camera); assert.ok(Math.abs(p.x) < .93 && p.y < .75 && p.y > -.93, `${i}: ${p.x.toFixed(2)},${p.y.toFixed(2)} aspect ${aspect.toFixed(2)}`); });
      assert.deepEqual(timeline.sample(5, aspect), (timeline.lead = 0, timeline.sample(5, aspect)));
    }
  });

  test('an introduction only moves the music: the race sounds the same', () => {
    for (const spec of [straight, split, make(6, 'descenso')]) { const summary = simulateRace(spec); for (const genre of MUSIC_GENRES) {
      const plain = buildRaceScore(spec, summary, { genre }), led = buildRaceScore(spec, summary, { genre, lead: INTRO.seconds }), grid = musicGrid(genre), key = (t: number, rest: unknown): string => `${t.toFixed(5)} ${JSON.stringify(rest)}`;
      assert.ok(Math.abs(led.duration - summary.videoDuration - INTRO.seconds) < 1e-9); assert.equal(led.dropAt, COUNTDOWN + INTRO.seconds);
      const shifted = new Set(led.music.map(({ t, ...rest }) => key(t - INTRO.seconds, rest))); assert.ok(plain.music.every(({ t, ...rest }) => shifted.has(key(t, rest))), genre);
      for (const score of [plain, led]) { const lead = score === led ? INTRO.seconds : 0;
        assert.ok(score.music.every((n) => n.t >= 0 && n.dur > 0 && n.t + n.dur <= score.duration && Math.abs((n.t - lead - grid.barZero) / grid.step - Math.round((n.t - lead - grid.barZero) / grid.step)) < 1e-6), genre);
        assert.ok(score.sfx.every((h, i) => h.t >= 0 && h.t + sfxSeconds(h.kind) <= score.duration && sfxSeconds(h.kind) <= SFX_MAX_SECONDS && (!i || h.t >= score.sfx[i - 1].t)));
        assert.ok(score.crowd.every((c, i) => c.t + c.dur <= score.duration && (!i || c.t - score.crowd[i - 1].t - score.crowd[i - 1].dur >= .79))); }
      assert.ok(led.music.some((n) => n.t < INTRO.seconds - 1));
    } }
  });

  test('the podium has its own music and a sound for each landing', () => {
    const summary = simulateRace(straight), end = summary.endTime + PODIUM.start; for (const genre of MUSIC_GENRES) { const score = buildRaceScore(straight, summary, { genre });
      for (const landing of PODIUM.landings) assert.ok(score.sfx.some((h) => h.kind === 'clack' && Math.abs(h.t - end - landing) < 1e-9));
      assert.ok(score.music.filter((n) => n.t > end + PODIUM.landings[0] && n.t < summary.endTime + PODIUM.card).length > 15, genre); assert.ok(score.music.every((n) => n.t < summary.endTime + PODIUM.card + 2.1)); }
  });

  test('the introduction is off unless the link or this device asks for it', () => {
    assert.equal(loadIntro(new URLSearchParams('')), false); assert.equal(loadIntro(new URLSearchParams('intro=1')), true); assert.equal(loadIntro(new URLSearchParams('intro=0')), false);
    const params = new URLSearchParams('c=A'); writeIntroSearchParam(params, true); assert.equal(params.toString(), 'c=A&intro=1'); writeIntroSearchParam(params, false); assert.equal(params.toString(), 'c=A');
  });
}
