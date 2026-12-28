/** Each world's recorded music: the plan that follows the race, and the files it plays. */
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { generateRaceSpec, isGraphRace, simulateRace, buildRaceScore } from '../shared/publicRace.ts';
import { isThemeChoice, planTheme, THEMES, THEME_BARS, THEME_NAMES, themeFor, themeForSeed, themeOf } from '../shared/audio/themes.ts';
import { COUNTDOWN } from '../shared/sim.ts';
import { INTRO, PODIUM } from '../shared/ceremony.ts';
import { buildTrack } from '../shared/track.ts';
import type { RaceSpec } from '../shared/spec.ts';
import { PresentationTimeline } from '../client/scene/PresentationTimeline.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';

export function testThemes(check: (name: string, condition: boolean, detail?: string) => void): void {
  console.log('\nThe music of each world');
  const test = (name: string, run: () => string | void): void => {
    try { const note = run(); check(name, true); if (note) console.log(`       ${note}`); } catch (error) { check(name, false, String(error).slice(0, 300)); }
  };
  const races = [generateRaceSpec('MUSIC1', { palette: 'magma', archetype: 'descenso' }), generateRaceSpec('MUSIC2', { generator: 9, palette: 'jungla', archetype: 'bifurcacion' })];

  test('every world has all its recordings, small enough for a phone', () => {
    let largest = 0;
    for (const name of THEME_NAMES) { let sum = 0; for (const part of ['start', 'base', 'full', 'fire', 'win']) sum += statSync(`client/public/music/${name}.${part}.mp3`).size; largest = Math.max(largest, sum); }
    for (const { ground } of Object.values(THEMES)) assert.ok(statSync(`client/public/music/rodar.${ground}.mp3`).size > 1e4);
    assert.ok(largest < 2.2e6); return `largest theme ${(largest / 1e6).toFixed(2)} MB`;
  });
  test('the loop starts at lights-out, changes on the beat and gives way to the podium', () => {
    for (const spec of races) for (const lead of [0, INTRO.seconds]) for (const name of THEME_NAMES) {
      const summary = simulateRace(spec), plan = planTheme(name, summary, true, lead), bar = plan.loop / THEME_BARS;
      assert.equal(plan.loopAt, COUNTDOWN + lead); assert.equal(plan.startAt, lead); assert.equal(plan.winAt, plan.loopEnd); assert.ok(Math.abs(plan.winAt! - summary.endTime - PODIUM.start - lead) < 1e-9);
      assert.equal(plan.sections[0].t, plan.loopAt); assert.ok(plan.sections.at(-1)!.t < plan.loopEnd);
      for (const { t, base, full, fire } of plan.sections) { const bars = (t - plan.loopAt) / bar; assert.ok(Math.abs(bars - Math.round(bars)) < 1e-6); assert.ok([base, full, fire].every((v) => v >= 0 && v <= 1) && base + full + fire > .9); }
      const loud = plan.sections.map((s) => s.full + s.fire + s.base); assert.ok(Math.max(...loud) - Math.min(...loud) >= 1, 'the piece never changes'); assert.equal(plan.sections.at(-1)!.fire, 1);
    }
  });
  test('races from before the podium end with a fade and no fanfare', () => {
    const spec = generateRaceSpec('MUSIC1', { generator: 6, archetype: 'descenso' }), plan = buildRaceScore(spec, simulateRace(spec), { theme: 'jungla' }).theme!;
    assert.equal(plan.winAt, null); assert.ok(plan.loopEnd <= simulateRace(spec).videoDuration);
  });
  test('a choice is a world or the world of the race, and old links fall back to it', () => {
    assert.ok(!isThemeChoice('rock') && !isThemeChoice(null) && isThemeChoice('mapa') && isThemeChoice('magma'));
    assert.equal(themeFor('mapa', 'desierto'), 'desierto'); assert.equal(themeFor('space', 'desierto'), 'space'); assert.equal(themeFor('mapa', 'neon'), 'space');
    assert.equal(new Set(Array.from({ length: 80 }, (_, i) => themeForSeed(`R${i}`))).size, THEME_NAMES.length); assert.equal(themeForSeed('A'), themeForSeed('A'));
  });
  test('the marbles are heard rolling as fast as they go, on the ground of their world', () => {
    for (const spec of races) {
      const timeline = isGraphRace(spec) ? new GraphPresentationTimeline(spec) : new PresentationTimeline(spec as RaceSpec, buildTrack((spec as RaceSpec).track)), pace = timeline.pace();
      const score = buildRaceScore(spec, timeline.summary, { theme: 'space', pace, lead: 5 }); assert.equal(score.rolling!.ground, THEMES[themeOf(spec.palette)].ground); assert.equal(score.rolling!.from, 5);
      assert.ok(pace.samples.every((v) => v >= 0 && v <= 1) && Math.max(...pace.samples) === 1); assert.ok(pace.samples.slice(0, Math.floor(COUNTDOWN / pace.step) - 1).every((v) => v < .01), 'rolls on the grid');
      assert.deepEqual(timeline.pace(), pace);
    }
  });
}
