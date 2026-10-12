/** Reproducible tuning evidence; use npm run measure:apex. Does not change the scorer. */
import { generateSpec } from '../shared/generator.ts';
import { makeCircuitTrack, CIRCUIT_TEMPLATES, circuitMeasurements } from '../shared/circuitGenerator.ts';
import { buildTrack } from '../shared/track.ts';
import { simulate } from '../shared/sim.ts';
import { scoreRace } from '../shared/curate.ts';
if (process.argv.includes('--contact')) {
  const { measureRoadContact } = await import('./measure-road-contact.ts');
  console.log(JSON.stringify(measureRoadContact(), null, 2));
  process.exit(0);
}
if(process.argv.includes('--showcase')) {
  for(let i=1;i<=12;i++) {
    const seed=`APEXGP${String(i).padStart(2,'0')}`;
    const spec=generateSpec(seed,{generator:4,archetype:'circuito',palette:'grandprix'});
    const summary=simulate(spec),m=summary.metrics;
    console.log(JSON.stringify({seed,template:spec.track.segments.map(s=>s.k).join('/'),...m,score:scoreRace(m).score,videoDuration:summary.videoDuration}));
  }
  process.exit(0);
}
const rows = CIRCUIT_TEMPLATES.flatMap(template => Array.from({length:40},(_,i)=> {
  const seed=`APEX-MATRIX-${template}-${i.toString().padStart(3,'0')}`;
  const spec=generateSpec(seed,{palette:'grandprix',archetype:'serpiente'});
  const legacy=simulate(spec).metrics;
  spec.track=makeCircuitTrack(seed,template);
  const track=buildTrack(spec.track), metrics=simulate(spec,track).metrics;
  return {seed,template,...circuitMeasurements(track),...metrics,score:scoreRace(metrics).score,legacy};
}));
const stats = (r:typeof rows) => ({
  candidates:r.length,allFinished:r.filter(x=>x.allFinished).length,
  duration:[Math.min(...r.map(x=>x.duration)),Math.max(...r.map(x=>x.duration))],
  window:r.filter(x=>x.duration>=38&&x.duration<=82).length,
  ideal:r.filter(x=>x.duration>=46&&x.duration<=72).length,
  length:[Math.min(...r.map(x=>x.length)),Math.max(...r.map(x=>x.length))],
  maxDrop:Math.max(...r.map(x=>x.drop)),maxGrade:Math.max(...r.map(x=>x.maxGrade)),
  minClearance:Math.min(...r.map(x=>x.clearance)),
  meanLeadChanges:r.reduce((s,x)=>s+x.leadChanges,0)/r.length,
  meanScore:r.reduce((s,x)=>s+x.score,0)/r.length,
  runaways:r.filter(x=>x.frontRunning>=0.8).length,
  legacyMeanScore:r.reduce((s,x)=>s+scoreRace(x.legacy).score,0)/r.length,
  legacyMeanLeadChanges:r.reduce((s,x)=>s+x.legacy.leadChanges,0)/r.length,
  legacyRunaways:r.filter(x=>x.legacy.frontRunning>=0.8).length,
});
const batches = Array.from({length:12},(_,i)=>rows.slice(i*10,i*10+10).sort((a,b)=>b.score-a.score)[0]);
// Selecting Circuit winners and then reading those same rows' legacy scores
// is a matched-seed comparison, not an independently curated legacy baseline.
const legacyBatches=Array.from({length:12},(_,i)=>rows.slice(i*10,i*10+10)
  .sort((a,b)=>scoreRace(b.legacy).score-scoreRace(a.legacy).score)[0].legacy);
console.log(JSON.stringify({raw:stats(rows),curatedBatchesOf10:stats(batches),
  independentlyCuratedLegacyBatchesOf10:{candidates:legacyBatches.length,
    meanScore:legacyBatches.reduce((sum,m)=>sum+scoreRace(m).score,0)/legacyBatches.length,
    meanLeadChanges:legacyBatches.reduce((sum,m)=>sum+m.leadChanges,0)/legacyBatches.length,
    runaways:legacyBatches.filter(m=>m.frontRunning>=.8).length,
    duration:[Math.min(...legacyBatches.map(m=>m.duration)),Math.max(...legacyBatches.map(m=>m.duration))]},
  comparisonNote:'legacy fields inside Circuit stats describe matched seeds; independent legacy winners are reported separately',
  templates:CIRCUIT_TEMPLATES.map(t=>({template:t,...stats(rows.filter(r=>r.template===t))}))},null,2));
