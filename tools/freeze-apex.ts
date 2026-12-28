/** One-shot baseline capture; deliberately refuses to overwrite historical evidence. */
import { writeFileSync } from 'node:fs';
import { generateSpec, type GenerateOptions } from '../shared/generator.ts';
import { simulate } from '../shared/sim.ts';
const cases: [string, GenerateOptions][] = [
  ['ANALYSISF1', {}], ['ANALYSISF1', {palette:'grandprix'}],
  ['ANALYSISF1', {archetype:'serpiente'}],
  ['ANALYSISF1', {archetype:'serpiente',palette:'grandprix'}],
  ['ANALYSISF1', {archetype:'helice',palette:'grandprix'}],
  ['ANALYSISF1', {archetype:'acantilado',palette:'grandprix'}],
  ['ANALYSISF1', {archetype:'serpiente',palette:'jungla'}],
  ['MINEVIEW16', {palette:'desierto'}], ['ICEVIEW5', {palette:'glaciar'}],
  ['RUINQA105', {palette:'jungla'}], ['APEXORBIT01', {palette:'neon'}],
];
const fixtures = cases.map(([seed, options]) => {
  const spec = generateSpec(seed, options), summary = simulate(spec);
  return {seed, options, spec, finishOrder:summary.finishOrder, metrics:summary.metrics, videoDuration:summary.videoDuration};
});
writeFileSync('tests/fixtures/apex-v3-matrix.json', JSON.stringify(fixtures,null,2)+'\n',{flag:'wx'});
console.log(`Saved ${fixtures.length} expanded legacy fixtures.`);
