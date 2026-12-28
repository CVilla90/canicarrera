/** Rivals with their own look and manner, patches and pit stops: simulation versions 5 and 6. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { Color } from 'three';
import { CAST, castFor, RIVAL_NAMES } from '../shared/cast.ts';
import { ARCHETYPE_NAMES, generateSpec } from '../shared/generator.ts';
import { HAZARDS, isOpen, PIT_STOPS, placeHazards, type HazardKind } from '../shared/hazards.ts';
import { PackSim, simulate } from '../shared/sim.ts';
import { generateRaceSpec, isGraphRace, simulateRace } from '../shared/publicRace.ts';
import { buildTrack } from '../shared/track.ts';
import { PHYSICS, type PaletteName, type RaceSpec } from '../shared/spec.ts';
import { skinOf, texel } from '../client/scene/MarbleSkins.ts';
import { rivalFor, RIVALS } from '../client/scene/RivalRoster.ts';
import type { Check } from './test-suites.ts';

/** Results of the first links made with these versions. A change here breaks every link shared since. */
const FROZEN: readonly (readonly [seed: string, generator: 10 | 11, palette: PaletteName, archetype: string, spec: string, finish: string])[] = [
  ['RL1', 10, 'jungla', 'circuito', '654c712e70bff04d', '006a2605a9cf99e0'],
  ['RL2', 10, 'desierto', 'descenso', '6e202c9095061af6', '2785c252c935d027'],
  ['RL3', 10, 'glaciar', 'helice', '3d9caeb31f76091d', '97fd4accb7bac9c2'],
  ['RL4', 10, 'magma', 'guantelete', '50a5f5a4ae1678ed', '80383d73fa060449'],
  ['RL5', 10, 'grandprix', 'circuito', '162a0f1cb13fb706', '9aa00199d1b3c96d'],
  ['RL6', 10, 'grandprix', 'serpiente', '3ed7a37b4a7667eb', 'aae73dff81ece4b0'],
  ['RL7', 10, 'space', 'acantilado', '903701fba20b6c71', '5314fcef15d36e75'],
  ['RF1', 11, 'jungla', 'bifurcacion', '3de69c20eeee3fd5', '03aa9f729d5e62fd'],
  ['RF2', 11, 'magma', 'bifurcacion', 'f7f75fc3e39ac713', 'f6aefc2ea5b767c2'],
  ['RF3', 11, 'grandprix', 'bifurcacion', 'bd1b2406c034a839', 'bf907264fcdf2955'],
];
const digest = (value: unknown): string => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
const WORLDS: PaletteName[] = ['jungla', 'desierto', 'glaciar', 'magma', 'grandprix', 'selvaoscura', 'space'];
const race = (i: number, palette = WORLDS[i % WORLDS.length]): RaceSpec => generateSpec(`RIVAL${i}`, { generator: 10, archetype: ARCHETYPE_NAMES[i % ARCHETYPE_NAMES.length], palette });

export function testRivals(check: Check): void {
  console.log('\nRivals, patches and pit stops');
  const test = (name: string, run: () => string | void): void => {
    try { const note = run(); check(name, true); if (note) console.log(`       ${note}`); } catch (error) { check(name, false, String(error).slice(0, 400)); }
  };
  test('links made with these versions keep their race and their result', () => {
    for (const [seed, generator, palette, archetype, spec, finish] of FROZEN) {
      const made = generateRaceSpec(seed, { generator, palette, archetype: archetype as never }), { finishOrder } = simulateRace(made), got = [digest(made), digest(finishOrder.map((m) => [m.id, Math.round((m.finishTime ?? 0) * 1e6)]))];
      if (process.env.FREEZE) console.log(`  ['${seed}', ${generator}, '${palette}', '${archetype}', '${got.join("', '")}'],`); else assert.deepEqual(got, [spec, finish], `${seed} ${generator}`);
    }
  });
  test('every rival can win, none wins too often, and races stay close', () => {
    const wins = new Map<string, number>(), runs = new Map<string, number>(), count = 168; let close = 0, leads = 0;
    for (let i = 0; i < count; i++) {
      const spec = race(i), { finishOrder, metrics } = simulate(spec); assert.equal(spec.version, 5); assert.ok(metrics.allFinished, spec.seed); close += Number(metrics.finishMargin < .5); leads += metrics.leadChanges / count;
      for (const m of spec.marbles) runs.set(m.rival!, (runs.get(m.rival!) ?? 0) + 1); const first = spec.marbles[finishOrder[0].id].rival!; wins.set(first, (wins.get(first) ?? 0) + 1);
    }
    const share = RIVAL_NAMES.map((name) => (wins.get(name) ?? 0) / runs.get(name)!); assert.ok(Math.min(...share) > .02 && Math.max(...share) < .27, share.map((v) => v.toFixed(2)).join(' ')); assert.ok(close > count * .6 && leads > 5);
    return `win shares ${(Math.min(...share) * 100).toFixed(0)}% to ${(Math.max(...share) * 100).toFixed(0)}% (fair is 12.5%); ${leads.toFixed(1)} lead changes`;
  });
  test('each world has its own rival at home, and the cast never repeats anyone', () => {
    for (const world of WORLDS) for (let i = 0; i < 12; i++) { const cast = castFor(`HOME${i}`, world, 8); assert.equal(new Set(cast).size, 8); assert.ok(cast.some((name) => CAST[name].home === world), world); }
    const spec = race(3), old = generateSpec('OLD', { generator: 8 }); assert.ok(spec.marbles.every((m) => rivalFor(spec, m.id).name === m.rival)); assert.ok(old.marbles.every((m) => !m.rival && !m.drive) && !old.hazards && !old.pits);
  });
  test('patches are few, apart, inside the road and gentle', () => {
    let gap = 0, races = 0, moved = 0;
    for (let i = 0; i < 28; i++) {
      const spec = race(i), list = spec.hazards!; if (['space', 'selvaoscura'].includes(spec.palette)) { assert.equal(list.length, 0); continue; }
      assert.ok(list.length <= 4 && list.every((h) => HAZARDS[h.kind].world === spec.palette && h.to > h.from && Math.abs(h.at) + Math.min(h.half, .5) <= 1)); for (let k = 1; k < list.length; k++) assert.ok(list[k].from - list[k - 1].to >= 13.9);
      const plain = simulate({ ...spec, hazards: [] }), real = simulate(spec); races++; gap += Math.abs(real.metrics.duration - plain.metrics.duration); moved += Number(real.finishOrder[0].id !== plain.finishOrder[0].id);
    }
    assert.ok(gap / races < 1.2, `${gap / races} s`); return `they change the winner's time by ${(gap / races).toFixed(2)} s on average, and the winner in ${moved} of ${races} races`;
  });
  test('switching a kind off removes it from new races', () => {
    const kinds = (Object.keys(HAZARDS) as HazardKind[]).filter((k) => HAZARDS[k].world === 'magma'); for (const k of kinds) HAZARDS[k].on = false;
    try { assert.equal(placeHazards('OFF', 'magma', [{ from: 0, to: 300 }]).length, 0); } finally { for (const k of kinds) HAZARDS[k].on = true; }
    const vent = { every: 2, open: .5, phase: 0 }; assert.ok(isOpen(vent, .5) && !isOpen(vent, 1.5) && isOpen(vent, 2.5) && isOpen({}, 9));
  });
  test('in the Grand Prix every marble stops once, in its own bay, for about a second', () => {
    let seen = 0, shortest = 9, longest = 0;
    for (let i = 0; i < 9; i++) {
      const spec = race(i, 'grandprix'); if (!spec.pits) continue; seen++; const sim = new PackSim(spec, undefined, { trace: true }), still = new Map<number, number>();
      while (sim.phase !== 'finished') {
        sim.step(); for (const m of sim.marbles) { const aside = Math.abs(sim.besideRoad(m.id)); assert.ok(aside <= PIT_STOPS.out + 1e-9); if (m.v === 0 && aside > 2.9 && !m.finished) { still.set(m.id, (still.get(m.id) ?? 0) + PHYSICS.dt); assert.ok(Math.abs(m.s - spec.pits.first - spec.pits.step * m.id) < .05); } if (m.finished) assert.equal(aside, 0); }
      }
      assert.equal(sim.events.filter((e) => e.kind === 'pit').length, 8); assert.equal(still.size, 8); for (const t of still.values()) { shortest = Math.min(shortest, t); longest = Math.max(longest, t); }
    }
    assert.ok(seen >= 7, `${seen}`); assert.ok(shortest > .8 && longest < 1.35, `${shortest} ${longest}`); return `${seen} of 9 races with pits, standing ${shortest.toFixed(2)} to ${longest.toFixed(2)} s`;
  });
  test('a last-digit difference between browsers cannot change these races either', () => {
    for (let i = 0; i < 7; i++) {
      const spec = race(i), track = buildTrack(spec.track), nudged = buildTrack(spec.track), table = nudged.table;
      table.tan.forEach((t, k) => { t.x *= 1 + (k % 3 - 1) * 3e-16; t.y *= 1 + (k % 5 - 2) * 3e-16; t.z *= 1 - (k % 2) * 3e-16; }); for (let k = 1; k < table.cum.length; k++) table.cum[k] *= 1 + (k % 3 - 1) * 2e-16;
      assert.deepEqual(simulate(spec, nudged).finishOrder, simulate(spec, track).finishOrder);
    }
  });
  test('the split course has rivals and patches too, away from the fork', () => {
    let patches = 0; for (let i = 0; i < 6; i++) { const spec = generateRaceSpec(`FORK${i}`, { generator: 11, archetype: 'bifurcacion', palette: WORLDS[i % 5] }); assert.ok(isGraphRace(spec)); assert.equal(spec.version, 6); assert.ok(spec.marbles.every((m) => m.rival && m.drive)); patches += spec.hazards!.length; assert.ok(spec.hazards!.every((h) => h.edge === 'approach' || h.edge === 'exit')); assert.ok(simulateRace(spec).metrics.allFinished); }
    assert.ok(patches >= 6);
  });
  test('the twelve looks are seamless, complete and far apart from each other', () => {
    const t = texel(), mean = RIVAL_NAMES.map((name) => {
      const skin = skinOf(name), sum = new Color(0, 0, 0), n = 900; let light = 0, contrast = 0;
      for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + .5) / n, r = Math.sqrt(1 - y * y), a = i * 2.39996; skin.paint(Math.cos(a) * r, y, Math.sin(a) * r, 0, t); for (const v of [t.color.r, t.color.g, t.color.b, t.light.r, t.light.g, t.light.b]) assert.ok(Number.isFinite(v) && v >= 0 && v <= 1.05, `${name} ${v}`); assert.ok(t.rough > 0 && t.rough <= 1 && t.relief > -.1 && t.relief < 1.1, `${name} ${t.rough} ${t.relief}`); const l = t.color.r * .3 + t.color.g * .6 + t.color.b * .1; light += l / n; contrast += l * l / n; sum.add(t.color.convertLinearToSRGB()); }
      for (const y of [-.7, .07, .6]) { const r = Math.sqrt(1 - y * y); skin.paint(-r, y, 1e-7, 0, t); const a = t.color.clone(); skin.paint(-r, y, -1e-7, 0, t); assert.ok(Math.abs(a.r - t.color.r) + Math.abs(a.g - t.color.g) + Math.abs(a.b - t.color.b) < .02, `${name} seam`); }
      return { name, c: sum.multiplyScalar(1 / n), spread: Math.sqrt(Math.max(0, contrast - light * light)) };
    });
    let nearest = 9, pair = ''; for (const a of mean) for (const b of mean) if (a.name < b.name) { const d = Math.hypot(a.c.r - b.c.r, a.c.g - b.c.g, a.c.b - b.c.b) + 1.2 * Math.abs(a.spread - b.spread); if (d < nearest) { nearest = d; pair = `${a.name} and ${b.name}`; } }
    assert.equal(new Set(RIVALS.map((r) => r.emblem)).size, 12); assert.ok(nearest > .1, `${pair} ${nearest}`); return `closest pair: ${pair}, ${nearest.toFixed(2)} apart`;
  });
}
