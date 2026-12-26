/** Simulation versions 3 and 4: real overtaking, and the promises around it. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generateSpec, ARCHETYPE_NAMES } from '../shared/generator.ts';
import { generateRaceSpec, isGraphRace, simulateRace } from '../shared/publicRace.ts';
import { readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { PackSim, RaceSim, createRaceSim, simulate } from '../shared/sim.ts';
import { PACK, cosine, sine } from '../shared/packSim.ts';
import { GraphPackSim, createGraphSim } from '../shared/graphPackSim.ts';
import { simulateGraphRace } from '../shared/graphObservation.ts';
import { buildTrack } from '../shared/track.ts';
import { PHYSICS, type RaceSpec } from '../shared/spec.ts';

/** What these links showed when overtaking was released. A change here breaks every link shared since. */
const FROZEN: readonly (readonly [seed: string, generator: 8 | 9, archetype: string, spec: string, finish: string])[] = [
  ['LINK1', 8, 'circuito', 'e86a0cd998712f46', 'f4ddfd6739fdcf68'],
  ['LINK2', 8, 'descenso', '981f754f6f039a7b', '5ad6295390034f9f'],
  ['LINK3', 8, 'helice', '7d90e3daf31d0bcb', 'ea3ff9ec82c491e4'],
  ['LINK4', 8, 'guantelete', 'cc98ad26fd30e0f0', '5d3c4465a5cf18e7'],
  ['LINK5', 8, 'acantilado', 'a60b4ad6ea6c8e44', 'c8c0f65a8b2a8348'],
  ['LINK6', 8, 'serpiente', '16dd011ec6c11d89', '38dfc0f9a51af850'],
  ['FORKLINK0', 9, 'bifurcacion', '78e565754745cba7', 'e22c1d02473ea40f'],
  ['FORKLINK1', 9, 'bifurcacion', '4a4dd6875d049318', '61ae698c18f240e3'],
  ['FORKLINK2', 9, 'bifurcacion', '9a1b6fe24744d91d', 'b95529f34bfe0cc4'],
];
const digest = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);

const DIAMETER = PHYSICS.marbleRadius * 2;
const race = (i: number): RaceSpec => generateSpec(`PASS${i}`, { generator: 8, archetype: ARCHETYPE_NAMES[i % ARCHETYPE_NAMES.length] });
const outcome = (spec: RaceSpec): string => JSON.stringify(simulate(spec).finishOrder.map((m) => [m.id, m.finishTime]));

export function testOvertaking(check: (name: string, condition: boolean, detail?: string) => void): void {
  console.log('\nOvertaking');
  const test = (name: string, run: () => string | void): void => {
    try { const note = run(); check(name, true); if (note) console.log(`       ${note}`); } catch (error) { check(name, false, String(error).slice(0, 300)); }
  };

  test('any starting row can win, the lead keeps changing and everyone arrives', () => {
    const rows = [0, 0, 0, 0], count = 72; let leads = 0, close = 0, led = 0;
    for (let i = 0; i < count; i++) {
      const spec = race(i), { finishOrder, metrics } = simulate(spec);
      assert.equal(spec.version, 3); assert.ok(metrics.allFinished, spec.seed);
      rows[Math.floor(spec.marbles[finishOrder[0].id].slot / 2)]++;
      leads += metrics.leadChanges / count; close += Number(metrics.finishMargin < .5); led += metrics.frontRunning / count;
    }
    // Version 1 gave 60 of 60 to the front row, with one lead change a race.
    assert.ok(rows[0] < count * .5, `front row won ${rows[0]}`); assert.ok(rows.every((n) => n >= 4), rows.join('/'));
    assert.ok(leads >= 5 && leads <= 14, `${leads} lead changes`); assert.ok(led < .5); assert.ok(close > count * .6, `${close} close finishes`);
    return `winners by starting row ${rows.join(' / ')}; ${leads.toFixed(1)} lead changes; ${close}/${count} decided by under half a second`;
  });

  test('marbles are solid, stay on the track and really roll side by side', () => {
    let pairs = 0, deep = 0, worst = 0, abreast = 0;
    for (let i = 0; i < 12; i++) {
      const spec = race(i), sim = new PackSim(spec); let step = 0;
      while (sim.phase !== 'finished') {
        sim.step(); if (++step % 6) continue;
        for (let a = 0; a < 8; a++) {
          assert.ok(Math.abs(sim.theta(a)) <= PACK.maxAngle + 1e-9);
          for (let b = a + 1; b < 8; b++) {
            const gap = Math.abs(sim.marbles[a].s - sim.marbles[b].s); if (gap > 1) continue;
            const distance = sim.position(a).distanceTo(sim.position(b)); pairs++;
            deep += Number(distance < DIAMETER * .95); worst = Math.max(worst, 1 - distance / DIAMETER);
            if (gap < .2) abreast++;
          }
        }
      }
    }
    assert.ok(deep / pairs < .002, `${deep} of ${pairs} pairs overlap`); assert.ok(worst < .16, `worst overlap ${worst}`); assert.ok(abreast > 200);
    return `worst overlap ${(worst * 100).toFixed(1)}% of a marble, over 5% in ${(deep / pairs * 100).toFixed(3)}% of close pairs`;
  });

  test('the result depends on the race only: not on frame pace, tracing or the world', () => {
    for (let i = 0; i < 4; i++) {
      const spec = race(i), expected = outcome(spec), ragged = createRaceSim(spec, undefined, { trace: true });
      while (ragged.phase !== 'finished') ragged.advanceTo(ragged.time + .37);
      assert.equal(JSON.stringify(ragged.finishOrder.map((m) => [m.id, m.finishTime])), expected);
      assert.ok(ragged.events.some((e) => e.kind === 'collide')); assert.ok(ragged.events.length < 3000 && ragged.events.at(-1)!.kind === 'end');
      const other = generateSpec(spec.seed, { generator: 8, archetype: spec.archetype, palette: spec.palette === 'jungla' ? 'glaciar' : 'jungla' });
      assert.equal(outcome(other), expected);
    }
  });

  test('a last-digit difference between browsers cannot change a race', () => {
    for (let i = 0; i < 6; i++) {
      const spec = race(i), track = buildTrack(spec.track), nudged = buildTrack(spec.track), table = nudged.table;
      table.tan.forEach((t, k) => { t.x *= 1 + (k % 3 - 1) * 3e-16; t.y *= 1 + (k % 5 - 2) * 3e-16; t.z *= 1 - (k % 2) * 3e-16; });
      for (let k = 1; k < table.cum.length; k++) table.cum[k] *= 1 + (k % 3 - 1) * 2e-16;
      const a = simulate(spec, track), b = simulate(spec, nudged);
      assert.deepEqual(b.finishOrder, a.finishOrder);
    }
    // The widest angle asked for is the track's own limit.
    for (let x = -PACK.maxAngle; x <= PACK.maxAngle; x += .01) { assert.ok(Math.abs(sine(x) - Math.sin(x)) < 1e-9); assert.ok(Math.abs(cosine(x) - Math.cos(x)) < 1e-9); }
  });

  test('old numbers keep the old engine, new links carry the new one', () => {
    for (const generator of [3, 4, 6, 7] as const) { const spec = generateSpec('OLDLINK', { generator }); assert.equal(spec.version, 1); const sim = createRaceSim(spec); assert.ok(sim instanceof RaceSim && !(sim instanceof PackSim)); }
    const spec = race(3), params = new URLSearchParams(); writeRaceLink(params, spec);
    const fields = readRaceLink(params); assert.equal(fields.generator, 8); assert.deepEqual(generateRaceSpec(fields.seed!, fields), spec);
  });

  test('the split course has it too, with solid marbles where the routes meet', () => {
    const rows = [0, 0, 0, 0]; let leads = 0, worst = 0; const count = 9;
    for (let i = 0; i < count; i++) {
      const spec = generateRaceSpec(`FK${i}`, { generator: 9, archetype: 'bifurcacion', palette: 'space' }); assert.ok(isGraphRace(spec)); assert.equal(spec.version, 4);
      const { finishOrder, metrics } = simulateGraphRace(spec);
      assert.ok(metrics.allFinished); leads += metrics.leadChanges / count; rows[Math.floor(spec.marbles.find((m) => m.id === finishOrder[0].id)!.slot / 2)]++;
      if (i % 4) continue;
      const sim = createGraphSim(spec); assert.ok(sim instanceof GraphPackSim); let step = 0;
      while (sim.phase !== 'finished') {
        sim.step(); if (++step % 6) continue;
        for (let a = 0; a < 8; a++) for (let b = a + 1; b < 8; b++) worst = Math.max(worst, 1 - sim.position(sim.marbles[a]).distanceTo(sim.position(sim.marbles[b])) / DIAMETER);
      }
      const params = new URLSearchParams(); writeRaceLink(params, spec); const fields = readRaceLink(params);
      assert.equal(fields.generator, 9); assert.deepEqual(generateRaceSpec(fields.seed!, fields), spec);
    }
    assert.ok(rows[0] <= count * .6, rows.join('/')); assert.ok(leads >= 5); assert.ok(worst < .16, `worst overlap ${worst}`);
    return `winners by starting row ${rows.join(' / ')}; ${leads.toFixed(1)} lead changes; worst overlap ${(worst * 100).toFixed(1)}%`;
  });

  test('released links keep their race, marble for marble', () => {
    for (const [seed, generator, archetype, spec, finish] of FROZEN) {
      const race = generateRaceSpec(seed, { generator, archetype } as never), order = simulateRace(race).finishOrder.map((m) => [m.id, m.finishTime.toFixed(6)]);
      assert.deepEqual([digest(race), digest(order)], [spec, finish], seed);
    }
    return `${FROZEN.length} links`;
  });
}
