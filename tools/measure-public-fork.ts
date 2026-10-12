/** Public generator coverage; no rendering or device acceptance implied. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname,resolve } from 'node:path';
import { generateRaceSpec,isGraphRace } from '../shared/publicRace.ts';
import { evaluateGraphRace } from '../shared/graphCuration.ts';
import { PUBLIC_WORLD_NAMES } from '../shared/palette.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { simulateGraphRace } from '../shared/graphObservation.ts';
import type { SplitTrackSpec } from '../shared/trackGraph.ts';

const output=resolve(process.argv.find(a=>a.startsWith('--output='))?.slice(9)??'artifacts/acceptance/public-fork-coverage.json');
const count=Number(process.argv.find(a=>a.startsWith('--seeds='))?.slice(8)??200);
if(!Number.isInteger(count)||count<1||count>500)throw Error('--seeds must be 1–500');
const rows=[];
const branchSignature=(track:SplitTrackSpec)=>track.edges.slice(1,3).map(e=>{
  const origin=e.cubics[0][0];return e.cubics.map(c=>c.map(p=>p.map((v,i)=>Number((v-origin[i]).toFixed(8)))));
});
for(let i=1;i<=count;i++) {
  const seed=`FORK${String(i).padStart(3,'0')}`,palette=PUBLIC_WORLD_NAMES[(i-1)%PUBLIC_WORLD_NAMES.length],started=performance.now();
  try {
    const spec=generateRaceSpec(seed,{generator:5,archetype:'bifurcacion',palette});if(!isGraphRace(spec))throw Error('Wrong dispatch');
    const candidate=evaluateGraphRace(spec);
    let attempt=-1,baseline=0;
    for(let j=0;j<12;j++) {
      const track=generateSplitTrack(j===0?seed:`${seed}/layout/${j}`);
      if(JSON.stringify(branchSignature(track))===JSON.stringify(branchSignature(spec.track))) {
        attempt=j;baseline=simulateGraphRace({...spec,track}).metrics.duration;break;
      }
    }
    if(attempt<0)throw Error('Could not identify deterministic source layout');
    rows.push({seed,palette,accepted:true,eligible:candidate.eligible,allFinished:candidate.summary.metrics.allFinished,
      mixedRoutes:Object.values(candidate.summary.metrics.routeUse).every(n=>n>0),portraitMinPixels:candidate.readability.portraitMinPixels,
      duration:candidate.summary.metrics.duration,extraSeconds:candidate.summary.metrics.duration-baseline,layoutAttempt:attempt,ms:performance.now()-started});
  }catch(error){rows.push({seed,palette,accepted:false,error:String(error),ms:performance.now()-started});}
  if(i%25===0)console.log(`${i}/${count} public generation cases`);
}
const accepted=rows.filter(r=>r.accepted);
const result={cases:count,accepted:accepted.length,rejected:rows.filter(r=>!r.accepted).map(r=>({seed:r.seed,palette:r.palette,error:r.error})),
  allFinished:accepted.every(r=>r.allFinished),allEligible:accepted.every(r=>r.eligible),mixedRoutes:accepted.filter(r=>r.mixedRoutes).length,
  portraitMinPixels:Math.min(...accepted.map(r=>r.portraitMinPixels!)),meanExtraSeconds:accepted.reduce((s,r)=>s+r.extraSeconds!,0)/accepted.length,
  maxGenerationMs:Math.max(...rows.map(r=>r.ms)),rows};
mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2));
const {rows:omit,...summary}=result;console.log(JSON.stringify(summary,null,2));console.log(`Report: ${output}`);
