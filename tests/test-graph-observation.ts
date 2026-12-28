import assert from 'node:assert/strict';
import { generateSpec } from '../shared/generator.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { GraphRaceSim, type GraphRaceSpec } from '../shared/graphSim.ts';
import { GraphRaceObserver, observeGraphRace, scoreGraphRace, simulateGraphRace } from '../shared/graphObservation.ts';
import { buildGraphScore } from '../shared/audio/graphScore.ts';
import { MUSIC_GENRES, sfxSeconds } from '../shared/audio/score.ts';
import { COUNTDOWN } from '../shared/sim.ts';
import { PHYSICS } from '../shared/spec.ts';

export function testGraphObservation(check: (name: string, ok: boolean, detail?: string) => void) {
  console.log('\nInternal fork observation, curation and audio');
  const test = (name: string, run: () => void) => { try { run(); check(name, true); } catch (e) { check(name, false, String(e)); } };
  const seed = 'FORK003', spec: GraphRaceSpec = { version: 2, generator: 5, seed, simSeed: seed, track: generateSplitTrack(seed), marbles: generateSpec(seed).marbles };
  test('split HUD distinguishes physical metres, separated routes and finished time gaps', () => {
    const sim = new GraphRaceSim({ ...spec, marbles: spec.marbles.slice(0, 2) });
    assert.equal(observeGraphRace(sim).battleGap.kind, 'metres');
    sim.marbles.forEach((m, i) => Object.assign(m, { edgeId: sim.graph.branches[i].spec.id, routeId: sim.graph.branches[i].spec.id, localS: 6 }));
    assert.deepEqual(observeGraphRace(sim).battleGap, { kind: 'split' });
    assert.equal(observeGraphRace(sim).section, 'split');
    sim.marbles.forEach((m, i) => Object.assign(m, { edgeId: sim.graph.exit.spec.id, localS: 3 + i, finished: true, place: i + 1, finishTime: 55 + i * .25 }));
    assert.deepEqual(observeGraphRace(sim).battleGap, { kind: 'time', seconds: .25 });
  });
  test('observer never changes physics, and regular/ragged presentation schedules yield identical observations', () => {
    const observed = simulateGraphRace(spec), sim = new GraphRaceSim(spec, true), observer = new GraphRaceObserver(); observer.update(sim);
    while (sim.phase !== 'finished') { sim.step(); observer.update(sim); observer.update(sim); }
    assert.deepEqual(observer.summary(sim), observed);
    const ragged = new GraphRaceSim(spec, true), raggedObserver = new GraphRaceObserver(); raggedObserver.update(ragged);
    const finished = () => ragged.phase === 'finished';
    let batch = 0;
    while (!finished()) {
      for (let i = 0; i < [1, 7, 31, 2][batch % 4] && !finished(); i++) { ragged.step(); raggedObserver.update(ragged); }
      batch++;
    }
    assert.deepEqual(raggedObserver.summary(ragged), observed);
    const raw = new GraphRaceSim(spec, true); while (raw.phase !== 'finished') raw.step();
    assert.deepEqual(observed.events, raw.events);
    assert.deepEqual(observed.finishOrder, raw.finishOrder.map(({ id, place, finishTime, routeId }) => ({ id, place, finishTime, routeId })));
    assert.throws(() => new GraphRaceObserver().update(sim), /canonical tick/);
    assert.ok(observed.tension.every(s => Number.isFinite(s.level) && s.level >= 0 && s.level <= 1));
  });
  test('provisional cross-route leadership cannot emit a physical overtake cue', () => {
    const sim = new GraphRaceSim({ ...spec, marbles: spec.marbles.slice(0, 2) }), observer = new GraphRaceObserver(); observer.update(sim);
    sim.phase = 'racing';
    for (let step = 1; step <= 120; step++) {
      sim.steps = step; sim.time = COUNTDOWN + step * PHYSICS.dt;
      sim.marbles.forEach((m, i) => Object.assign(m, { edgeId: sim.graph.branches[i].spec.id, routeId: sim.graph.branches[i].spec.id,
        localS: i === 0 ? step < 20 ? 9 : 3 : 6 }));
      observer.update(sim);
    }
    assert.deepEqual(observer.overtakes, []);
  });
  test('v2 taste rejects DNFs/out-of-window races and measures actual route use and merge order', () => {
    const summary = simulateGraphRace(spec), scored = scoreGraphRace(summary.metrics);
    assert.ok(scored.score > 0 && scored.score <= 1);
    assert.equal(Object.values(summary.metrics.routeUse).reduce((a, b) => a + b), 8);
    assert.ok(Number.isSafeInteger(summary.metrics.mergeInversions) && summary.metrics.mergeInversions >= 0);
    assert.equal(scoreGraphRace({ ...summary.metrics, allFinished: false }).score, 0);
    assert.equal(scoreGraphRace({ ...summary.metrics, duration: 100 }).score, 0);
    assert.deepEqual(scoreGraphRace(summary.metrics), scored);
  });
  test('all seven v2 soundtracks are deterministic, finite, end-bounded and use real route/contact events', () => {
    const summary = simulateGraphRace(spec), entry = summary.events.find(e => e.kind === 'route-enter')!;
    for (const genre of MUSIC_GENRES) {
      const score = buildGraphScore(spec, summary, { genre });
      assert.deepEqual(buildGraphScore(spec, summary, { genre }), score);
      assert.equal(score.duration, summary.videoDuration);
      assert.equal(score.sfx.filter(hit => hit.t === entry.t && hit.kind === 'whoosh' && hit.gain === .22).length, 1);
      assert.equal(score.sfx.filter(hit => hit.kind === 'clack').length, summary.events.filter(e => e.kind === 'collide').length);
      assert.ok(score.sfx.every(hit => [hit.t, hit.gain, hit.pan].every(Number.isFinite) && hit.t + sfxSeconds(hit.kind) <= score.duration && Math.abs(hit.pan) <= 1));
      assert.ok(score.music.every(note => note.t >= 0 && note.t + note.dur <= score.duration + 1e-8));
    }
  });
  test('sparse stable racer IDs occupy distinct audio seats without changing race routes', () => {
    const sparse = { ...spec, marbles: spec.marbles.map(m => ({ ...m, id: m.id + 500 })) }, summary = simulateGraphRace(sparse);
    const score = buildGraphScore(sparse, summary);
    assert.ok(score.sfx.filter(hit => hit.kind === 'clack').every(hit => Math.abs(hit.pan) <= .55));
    assert.ok(summary.finishOrder.every(m => m.id >= 500 && m.routeId !== null));
  });
}
