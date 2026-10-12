/** Capture once; future generator edits must not overwrite shared-link history. */
import { writeFileSync } from 'node:fs';
import { generateRaceSpec,simulateRace,type PublicGenerateOptions } from '../shared/publicRace.ts';
import { PUBLIC_WORLD_NAMES } from '../shared/palette.ts';
const cases:[string,PublicGenerateOptions][]=[
  ...PUBLIC_WORLD_NAMES.map(palette=>['FORK007',{generator:5,archetype:'bifurcacion',palette}] as [string,PublicGenerateOptions]),
  ['FORK008',{generator:5,archetype:'bifurcacion',palette:'jungla'}],
  ['SPACESHOW',{generator:6,archetype:'descenso',palette:'space'}],
  ['LONGRACE01',{generator:6,archetype:'circuito',palette:'grandprix'}],
];
const fixtures=cases.map(([seed,options])=>{
  const spec=generateRaceSpec(seed,options),summary=simulateRace(spec);
  return {seed,options,spec,metrics:summary.metrics,finishOrder:summary.finishOrder,videoDuration:summary.videoDuration};
});
writeFileSync('tools/fixtures/public-race-matrix.json',JSON.stringify(fixtures,null,2)+'\n',{flag:'wx'});
console.log(`Saved ${fixtures.length} public g5/g6 link fixtures without overwriting history.`);
