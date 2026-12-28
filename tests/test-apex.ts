import { readFileSync } from 'node:fs';
import { testApexPresentation } from './test-apex-presentation.ts';
import { generateSpec, type GenerateOptions } from '../shared/generator.ts';
import { generateRaceSpec } from '../shared/publicRace.ts';
import { CIRCUIT_TEMPLATES, makeCircuitTrack, circuitMeasurements, validCircuit } from '../shared/circuitGenerator.ts';
import { RaceInputError, raceRequestFields, readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { simulate, createRaceSim, RaceSim, UnsupportedSimulationVersion } from '../shared/sim.ts';
import { buildTrack } from '../shared/track.ts';
import type { RaceSpec, RaceMetrics } from '../shared/spec.ts';
import { buildGrandPrixLayout, padClearsCourse, grandPrixGroundHeight, supportClearsCourse, LEGACY_GROUND_MAX_SLOPE, type GPSample } from '../client/scene/GrandPrixLayout.ts';

export function testApex(check:(name:string,condition:boolean,detail?:string)=>void) {
  console.log('\nAPEX Circuit and replay contracts');
  const fixtures=JSON.parse(readFileSync(new URL('./fixtures/apex-v3-matrix.json',import.meta.url),'utf8')) as {
    seed:string;options:GenerateOptions;spec:RaceSpec;finishOrder:unknown;metrics:RaceMetrics;videoDuration:number;
  }[];
  check('all 11 expanded v3 specs retain generation and v1 outcomes',fixtures.every(f=>{
    const summary=simulate(f.spec);
    return JSON.stringify(generateSpec(f.seed,f.options))===JSON.stringify(f.spec)&&
      JSON.stringify(summary.finishOrder)===JSON.stringify(f.finishOrder)&&
      JSON.stringify(summary.metrics)===JSON.stringify(f.metrics)&&summary.videoDuration===f.videoDuration;
  }));
  check('all frozen v1 specs dispatch to the original simulator and retain traced outcomes',fixtures.every(f=>{
    const dispatched=createRaceSim(f.spec,undefined,{trace:true});
    const original=new RaceSim(f.spec,undefined,{trace:true});
    for(let i=0;i<20000&&original.phase!=='finished';i++){original.step();dispatched.step();}
    return dispatched instanceof RaceSim&&JSON.stringify(dispatched.finishOrder)===JSON.stringify(original.finishOrder)&&
      JSON.stringify(dispatched.events)===JSON.stringify(original.events)&&JSON.stringify(dispatched.tension)===JSON.stringify(original.tension)&&
      dispatched.time===original.time&&JSON.stringify(dispatched.metrics())===JSON.stringify(original.metrics());
  }));
  let unsupported=0;
  for(const version of [0,2,99,NaN,-1]) for(const run of [createRaceSim,simulate]) {
    try {run({...fixtures[0].spec,version});}catch(error){if(error instanceof UnsupportedSimulationVersion)unsupported++;}
  }
  check('playback and batch simulation reject unsupported versions before stepping',unsupported===10);
  check('seeded unversioned requests use v3; new unseeded requests use v10',
    raceRequestFields({seed:'ANALYSISF1'}).generator===3&&raceRequestFields({}).generator===10);
  let invalid=0;
  for(const input of [{generator:1},{generator:5},{generator:'4'},{generator:null},{generator:3,archetype:'circuito'},{palette:'missing'},{archetype:'oval'},{seed:99}]) {
    try {raceRequestFields(input);} catch(e) {if(e instanceof RaceInputError) invalid++;}
  }
  check('invalid request fields and incompatible Circuit versions are rejected',invalid===8);
  const spec=generateSpec('APEXGP01',{palette:'grandprix',archetype:'circuito',generator:4});
  const params=new URLSearchParams('music=rock&bb=HELLO');writeRaceLink(params,spec);
  const link=readRaceLink(params);
  check('versioned link reproduces the expanded Circuit spec and retains presentation parameters',
    JSON.stringify(generateRaceSpec(link.seed!,link))===JSON.stringify(spec)&&params.get('music')==='rock'&&params.get('bb')==='HELLO');
  let geometry=true,finished=true,inWindow=0,ideal=0,minLength=Infinity,maxLength=0,maxDrop=0,maxGrade=0;
  for(const template of CIRCUIT_TEMPLATES) for(let i=0;i<40;i++) {
    const seed=`APEX-MATRIX-${template}-${i.toString().padStart(3,'0')}`;
    const candidate=generateSpec(seed,{generator:4,archetype:'circuito',palette:'grandprix'});
    candidate.track=makeCircuitTrack(seed,template);
    const track=buildTrack(candidate.track),m=circuitMeasurements(track),summary=simulate(candidate,track);
    geometry&&=validCircuit(track);
    finished&&=summary.metrics.allFinished;
    inWindow+=Number(summary.metrics.duration>=38&&summary.metrics.duration<=82);
    ideal+=Number(summary.metrics.duration>=46&&summary.metrics.duration<=72);
    minLength=Math.min(minLength,m.length);maxLength=Math.max(maxLength,m.length);maxDrop=Math.max(maxDrop,m.drop);maxGrade=Math.max(maxGrade,m.maxGrade);
  }
  check('three Circuit templates meet length, grade, drop and wider-road clearance bounds',geometry);
  check('all 120 Circuit races finish all eight marbles',finished);
  check('at least 90% of raw Circuit races meet the duration window',inWindow>=108,`${inWindow}/120; ${ideal}/120 in ideal band`);
  check('Circuit fallback is a validated Circuit with no forbidden segments',
    validCircuit(buildTrack(makeCircuitTrack('APEX-FALLBACK','apex',-1)))&&
    spec.track.segments.every(s=>['ramp','sweep','chicane','hairpin','runout'].includes(s.k)));
  let layoutSafe=true,padsSupported=true,groundSafe=true;
  for(let i=1;i<=12;i++) {
    const seed=`APEXGP${i.toString().padStart(2,'0')}`;
    const s=generateSpec(seed,{generator:4,archetype:'circuito',palette:'grandprix'}),t=buildTrack(s.track);
    const l=buildGrandPrixLayout(t,s);
    layoutSafe&&=l.pads.every(p=>padClearsCourse(p,l.samples))&&l.pads.filter(p=>p.kind==='garage').length===5;
    padsSupported&&=l.pads.every(p=>p.corners.every(c=>c.y-p.foundation<=grandPrixGroundHeight(l.ground,c.x,c.z)+.001));
    groundSafe&&=l.samples.every(p=>grandPrixGroundHeight(l.ground,p.centre.x,p.centre.z)<p.centre.y-.15);
    if(i===1) check('GP earthworks and facilities are serializable and deterministic',JSON.stringify(l)===JSON.stringify(buildGrandPrixLayout(t,s)));
  }
  check('all showcase circuits fit essential pits and clear fixture footprints',layoutSafe);
  check('building foundations support every pad corner',padsSupported);
  check('rendered terrain triangles stay below every dense road sample',groundSafe);
  const sample:GPSample={s:0,centre:{x:0,y:0,z:0},right:{x:1,y:0,z:0},up:{x:0,y:1,z:0},forward:{x:0,y:0,z:1},kind:'ramp',turn:0,bridge:false};
  check('a clear pier cannot hide a cantilever crossing the lower chase corridor',
    !supportClearsCourse({top:{x:6,y:3,z:0},bottom:{x:6,y:-2,z:0},deck:{x:-6,y:3,z:0}},[sample]));
  check('support clearance includes cylinder radius and sample spacing',
    !supportClearsCourse({top:{x:4.4,y:3,z:0},bottom:{x:4.4,y:-2,z:0},deck:{x:7,y:3,z:0}},[sample]));
  check('a beam beneath its own shoulder remains valid',
    supportClearsCourse({top:{x:6,y:-.2,z:0},bottom:{x:6,y:-3,z:0},deck:{x:2.05,y:-.2,z:0}},[sample]));
  let supportCount=0,supportsSafe=true,supportsDeterministic=true,legacyGroundSafe=true,maxGroundSlope=0;
  for(const archetype of ['helice','acantilado','serpiente'] as const) for(const seed of ['ANALYSISF1','APEX-SUPPORT-02']) {
    const s=generateSpec(seed,{palette:'grandprix',archetype,generator:3}),t=buildTrack(s.track),l=buildGrandPrixLayout(t,s);
    supportCount+=l.supports.length;
    supportsSafe&&=l.supports.every(p=>supportClearsCourse(p,l.samples));
    supportsDeterministic&&=JSON.stringify(l.supports)===JSON.stringify(buildGrandPrixLayout(t,s).supports);
    const g=l.ground;
    for(let row=0;row<g.rows-1;row++)for(let column=0;column<g.columns-1;column++) {
      const k=row*g.columns+column,a=g.heights[k],b=g.heights[k+1],c=g.heights[k+g.columns],d=g.heights[k+g.columns+1];
      maxGroundSlope=Math.max(maxGroundSlope,Math.hypot(b-a,c-a)/g.step,Math.hypot(d-c,d-b)/g.step);
    }
    legacyGroundSafe&&=l.samples.every(p=>[-1.3,0,1.3].every(side=>grandPrixGroundHeight(g,p.centre.x+p.right.x*side,p.centre.z+p.right.z*side)<p.centre.y+p.right.y*side-.1));
  }
  check('legacy elevated-road supports retain safe, deterministic columns and beams',
    supportCount>0&&supportsSafe&&supportsDeterministic,`${supportCount} supports across six legacy layouts`);
  check('legacy terrain forms bounded embankments without raising ground into the road',
    legacyGroundSafe&&maxGroundSlope<=LEGACY_GROUND_MAX_SLOPE+1e-10,`maximum triangle gradient ${maxGroundSlope.toFixed(4)}`);
  console.log(`       ${supportCount} accepted supports across six legacy layouts`);
  console.log(`       ${minLength.toFixed(1)}–${maxLength.toFixed(1)} m; drop ≤${maxDrop.toFixed(2)} m; grade ≤${maxGrade.toFixed(3)}`);
  testApexPresentation(check);
}
