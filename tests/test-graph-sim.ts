import { generateSpec } from '../shared/generator.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { GraphRaceSim, type GraphRaceSpec } from '../shared/graphSim.ts';
import { PHYSICS } from '../shared/spec.ts';
import { COUNTDOWN } from '../shared/sim.ts';

function fixture(seed: string, count = 8): GraphRaceSpec {
  const base = generateSpec(seed);
  return { version: 2, generator: 5, seed, simSeed: seed, track: generateSplitTrack(seed), marbles: base.marbles.slice(0, count) };
}

function run(spec: GraphRaceSpec, ragged = false, trace = true): GraphRaceSim {
  const sim = new GraphRaceSim(spec, trace);
  while (sim.phase !== 'finished') {
    if (ragged) sim.advanceTo(Math.min(sim.time + .37, PHYSICS.maxRaceSeconds + COUNTDOWN + 1));
    else sim.step();
  }
  return sim;
}

const result = (sim: GraphRaceSim) => JSON.stringify({
  finish: sim.finishOrder.map(m => ({ id: m.id, place: m.place, finishTime: m.finishTime, route: m.routeId })),
  mergeOrder: sim.mergeOrder, endTime: sim.endTime,
  // A ragged call may advance the finished clock to its requested time; the
  // physical final states and recorded end time must remain identical.
  marbles: sim.marbles.map(({ rng: _rng, ...m }) => m),
});

function rolling(spec: GraphRaceSpec): GraphRaceSim {
  const sim = new GraphRaceSim(spec, true);
  sim.steps = Math.round(COUNTDOWN / PHYSICS.dt); sim.time = COUNTDOWN; sim.phase = 'racing';
  return sim;
}

export function testGraphSim(check: (name: string, condition: boolean, detail?: string) => void) {
  console.log('\nInternal v2 physical integration and merge');
  let finished = true, finite = true, once = true, chronological = true;
  const routeWins = new Map<string, number>();
  let minTime = Infinity, maxTime = 0, mixed = 0;
  let firstFailure = '';
  for (let i = 1; i <= 200; i++) {
    const sim = run(fixture(`FORK${String(i).padStart(3, '0')}`));
    if (!firstFailure && sim.marbles.some(m => !m.finished)) firstFailure = JSON.stringify({ seed: sim.spec.seed,
      end: sim.endTime, marbles: sim.marbles.map(m => [m.id,m.edgeId,m.localS,m.v,m.finishTime]) });
    finished &&= sim.finishOrder.length === 8 && sim.marbles.every(m => m.finished && m.finishTime > 0);
    finite &&= sim.marbles.every(m => [m.localS, m.v, m.spin, m.wander, m.finishTime].every(Number.isFinite) &&
      m.v >= 0 && m.localS >= 0 && m.localS <= sim.graph.edges.get(m.edgeId)!.length);
    once &&= sim.marbles.every(m => sim.events.filter(e => e.kind === 'route-enter' && e.marbleId === m.id).length === 1 &&
      sim.events.filter(e => e.kind === 'merge' && e.marbleId === m.id).length === 1 &&
      sim.events.filter(e => e.kind === 'finish' && e.marbleId === m.id).length === 1);
    chronological &&= sim.events.every((e, j) => !j || e.t >= sim.events[j - 1].t) &&
      sim.finishOrder.every((m, j) => !j || m.finishTime >= sim.finishOrder[j - 1].finishTime);
    const winner = sim.finishOrder[0]; routeWins.set(winner.routeId!, (routeWins.get(winner.routeId!) ?? 0) + 1);
    mixed += new Set(sim.marbles.map(m => m.routeId)).size === 2 ? 1 : 0;
    minTime = Math.min(minTime, winner.finishTime); maxTime = Math.max(maxTime, winner.finishTime);
  }
  check('200 internal v2 races finish all eight marbles within the bounded race clock', finished,
    `winner ${minTime.toFixed(2)}–${maxTime.toFixed(2)} s; ${firstFailure}`);
  check('200 internal races keep physical edge distances, speeds and roll finite and bounded', finite);
  check('200 races record each stored route, merge and finish exactly once per marble', once);
  check('fractional merge/finish events and official places remain chronological across 200 races', chronological);
  check('both branches supply winners and are used together without enforcing a per-race split', routeWins.size === 2 && mixed > 180,
    `${JSON.stringify(Object.fromEntries(routeWins))}; ${mixed}/200 mixed`);
  console.log(`       winner ${minTime.toFixed(2)}–${maxTime.toFixed(2)} s; route wins ${JSON.stringify(Object.fromEntries(routeWins))}; ${mixed}/200 mixed`);

  let deterministic = true, traces = true, reordered = true;
  for (const seed of ['FORK001', 'FORK037', 'FORK108', 'FORK200']) {
    const spec = fixture(seed), normal = run(spec), ragged = run(spec, true);
    deterministic &&= result(normal) === result(ragged) && JSON.stringify(normal.events) === JSON.stringify(ragged.events);
    const untraced = run(spec, false, false);
    // Cooldown is trace bookkeeping, so exclude it in the trace-off comparison.
    traces &&= JSON.stringify(normal.finishOrder.map(m => [m.id, m.finishTime, m.routeId])) ===
      JSON.stringify(untraced.finishOrder.map(m => [m.id, m.finishTime, m.routeId])) && normal.endTime === untraced.endTime;
    const reverse = run({ ...spec, marbles: spec.marbles.slice().reverse() });
    reordered &&= result(normal) === result(reverse) && JSON.stringify(normal.events) === JSON.stringify(reverse.events);
  }
  check('regular fixed steps, ragged advanceTo and fresh restarts reproduce exact v2 states/events', deterministic);
  check('v2 contact tracing cannot change routes, winner or timing', traces);
  check('source marble-array order cannot change v2 merge, collision or finish results', reordered);

  const spec = fixture('CONTACTFIXTURE', 2);
  spec.marbles = spec.marbles.map(m => ({ ...m, lane: 1, swayAmp: 0 }));
  const separated = rolling(spec), control = rolling(spec), a = separated.graph.branches[0], b = separated.graph.branches[1];
  for (const sim of [separated, control]) {
    Object.assign(sim.marbles[0], { edgeId: a.spec.id, routeId: a.spec.id, localS: a.length * .5, v: 8 });
    Object.assign(sim.marbles[1], { edgeId: b.spec.id, routeId: b.spec.id, localS: b.length * .5, v: 6 });
  }
  Object.assign(control.marbles[1], { edgeId: control.graph.approach.spec.id, routeId: null, localS: 10 });
  separated.step(); control.step();
  check('opposite branches at equal progress do not collide through the route separation',
    separated.events.every(e => e.kind !== 'collide') && separated.marbles[0].v === control.marbles[0].v &&
    separated.marbles[0].localS === control.marbles[0].localS);

  const contact = rolling(spec);
  Object.assign(contact.marbles[0], { edgeId: a.spec.id, routeId: a.spec.id, localS: 8, v: 10 });
  Object.assign(contact.marbles[1], { edgeId: a.spec.id, routeId: a.spec.id, localS: 8.3, v: 6 });
  contact.step();
  check('same-branch physical overlap exchanges speed and resolves along the active edge',
    contact.events.some(e => e.kind === 'collide') && contact.marbles[0].v < 9 && contact.marbles[1].v > 7 &&
    contact.position(contact.marbles[0]).distanceTo(contact.position(contact.marbles[1])) >= PHYSICS.marbleRadius * 2 * .96 - 1e-5);

  const mergeSpec = fixture('MERGEFIXTURE', 3);
  mergeSpec.marbles = mergeSpec.marbles.map(m => ({ ...m, lane: 1, swayAmp: 0 }));
  const merge = rolling(mergeSpec);
  for (const [i, m] of merge.marbles.entries()) {
    const edge = merge.graph.branches[i % 2];
    Object.assign(m, { edgeId: edge.spec.id, routeId: edge.spec.id, localS: edge.length - .02, v: 6 + i * 2 });
  }
  merge.step();
  let mergeClear = true;
  for (let i = 0; i < merge.marbles.length; i++) for (let j = i + 1; j < merge.marbles.length; j++)
    mergeClear &&= merge.position(merge.marbles[i]).distanceTo(merge.position(merge.marbles[j])) >= PHYSICS.marbleRadius * 2 * .96 - .005;
  check('nearly simultaneous three-racer merge uses crossing time and retains committed edges',
    merge.mergeOrder.join(',') === '2,1,0' && merge.marbles.every(m => m.edgeId === merge.graph.exit.spec.id &&
      m.localS >= 0 && Number.isFinite(m.v) && m.v >= 0) &&
    merge.events.filter(e => e.kind === 'merge').length === 3 && mergeClear,
    JSON.stringify({ order: merge.mergeOrder, clear: mergeClear, states: merge.marbles.map(m => [m.id,m.localS,m.v]) }));

  // Clear lanes isolate unequal-route travel from the separate contact fixture.
  const faster = rolling({ ...spec, marbles: spec.marbles.map((m, i) => ({ ...m, lane: i ? 1 : -1 })) });
  const [long, short] = faster.graph.branches.slice().sort((x, y) => y.length - x.length);
  Object.assign(faster.marbles[0], { edgeId: long.spec.id, routeId: long.spec.id, localS: long.length * .8, v: 10 });
  Object.assign(faster.marbles[1], { edgeId: short.spec.id, routeId: short.spec.id, localS: short.length * .9, v: 2 });
  const initialLeader = faster.standings()[0].id;
  while (faster.mergeOrder.length < 2 && faster.time < COUNTDOWN + 10) faster.step();
  check('faster longer-route entrant can overturn provisional progress and lead on the common exit',
    initialLeader === 1 && faster.mergeOrder[0] === 0 && faster.standings()[0].id === 0 &&
    faster.marbles.every(m => m.edgeId === faster.graph.exit.spec.id),
    JSON.stringify({ initialLeader, merge: faster.mergeOrder, standings: faster.standings().map(m => [m.id,m.edgeId,m.localS,m.v]) }));

  const finish = rolling(spec);
  for (const [i, m] of finish.marbles.entries()) Object.assign(m, {
    edgeId: finish.graph.exit.spec.id, routeId: finish.graph.branches[i].spec.id,
    localS: finish.graph.finishLocalS - .02, v: i ? 10 : 6,
  });
  finish.step();
  check('fractional finish time beats source-ID ordering in the same fixed tick',
    finish.finishOrder.map(m => m.id).join(',') === '1,0' &&
    finish.finishOrder[0].finishTime < finish.finishOrder[1].finishTime && finish.phase === 'finished');

  const entry = rolling(spec);
  Object.assign(entry.marbles[0], { localS: entry.graph.approach.length - .001, v: 8 });
  Object.assign(entry.marbles[1], { localS: 1, v: 0 });
  entry.step();
  const entered = entry.marbles[0], stored = entered.routeId;
  const carried = entered.localS > .06 && entered.localS < .07;
  entry.advanceTo(entry.time + 4);
  check('split crossing carries the remaining tick into the branch and stores one route choice',
    carried && entered.routeId === stored && entry.events.filter(e => e.kind === 'route-enter' && e.marbleId === entered.id).length === 1);
}
