/** Public race variants. A graph is never treated as a single spline. */
import { THEMES, themeOf } from './audio/themes.ts';
import { caveEntry, wildCalls } from './audio/wildScore.ts';
import { isSplitGenerator, simVersionOf, type ArchetypeName, type GeneratorVersion, type PaletteName, type RaceSpec, type SplitGenerator } from './spec.ts';
import { evenField, generateSpec, withCast } from './generator.ts';
import { placeHazards } from './hazards.ts';
import type { GraphRaceSpec } from './graphSim.ts';
import { createGraphSim } from './graphPackSim.ts';
import { generateSplitTrack } from './splitGenerator.ts';
import { evaluateGraphRace } from './graphCuration.ts';
import { createRaceSim, simulate, type SimSummary } from './sim.ts';
import { simulateGraphRace, type GraphRaceSummary } from './graphObservation.ts';
import { buildScore, type ScoreOptions } from './audio/score.ts';
import { buildGraphScore } from './audio/graphScore.ts';
import { PUBLIC_WORLD_NAMES } from './palette.ts';
import { stream } from './rng.ts';
import { buildTrackGraph, type Cubic3, type Point3, type SplitTrackSpec } from './trackGraph.ts';
import { curate } from './curate.ts';

export type PublicArchetypeName = ArchetypeName | 'bifurcacion';
export type PublicGeneratorVersion = GeneratorVersion | SplitGenerator;
export interface PublicGraphRaceSpec extends GraphRaceSpec { archetype:'bifurcacion'; palette:PaletteName }
export type PublicRaceSpec = RaceSpec | PublicGraphRaceSpec;
export type PublicRaceSummary = SimSummary | GraphRaceSummary;
export interface PublicGenerateOptions { generator?:PublicGeneratorVersion; archetype?:PublicArchetypeName; palette?:PaletteName; simSeed?:string }
export class RaceGenerationError extends Error {
  constructor(message='No readable complete branch layout for this seed'){super(message);this.name='RaceGenerationError';}
}
export function isGraphRace(spec:PublicRaceSpec): spec is PublicGraphRaceSpec {
  return isSplitGenerator(spec.generator) && spec.version===simVersionOf(spec.generator) && 'kind' in spec.track && spec.track.kind==='split';
}

/** Public g5 keeps the split itself compact; only its final common edge grows.
 * Existing internal fixtures continue using generateSplitTrack unmodified.
 */
function extendExit(track:SplitTrackSpec, length:number): SplitTrackSpec {
  const exit=track.edges.find(e=>e.id===track.exit)!,curve=exit.cubics[0],a=curve[0],b=curve[3];
  const old=Math.hypot(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
  const point=(fraction:number):Point3=>[a[0]+(b[0]-a[0])*fraction*(old+length)/old,a[1]+(b[1]-a[1])*fraction*(old+length)/old,a[2]+(b[2]-a[2])*fraction*(old+length)/old];
  return {...track,nodes:track.nodes.map(n=>n.id===exit.to?{...n,position:point(1)}:n),
    edges:track.edges.map(e=>e===exit?{...e,cubics:[[a,point(1/3),point(2/3),point(1)]]}:e)};
}

/** If a long approach spreads contenders beyond a portrait overview, move the
 * split earlier and put its removed distance into the final common straight.
 * Junction shapes and stored route choices are unchanged; no speed boost.
 */
function earlierSplit(track:SplitTrackSpec,factor:number):SplitTrackSpec {
  const approach=track.edges.find(e=>e.id===track.approach)!,a=approach.cubics[0][0],b=approach.cubics[0][3];
  const shift=b.map((v,i)=>(v-a[i])*(1-factor));
  const translate=(p:Point3):Point3=>[p[0]-shift[0],p[1]-shift[1],p[2]-shift[2]];
  const scale=(p:Point3):Point3=>[a[0]+(p[0]-a[0])*factor,a[1]+(p[1]-a[1])*factor,a[2]+(p[2]-a[2])*factor];
  return {...track,nodes:track.nodes.map(n=>n.id===approach.from?n:{...n,position:translate(n.position)}),
    edges:track.edges.map(e=>({...e,cubics:e.cubics.map(c=>c.map(e===approach?scale:translate) as Cubic3)}))};
}

export function generateRaceSpec(seed:string, options:PublicGenerateOptions={}):PublicRaceSpec {
  if(!isSplitGenerator(options.generator) && options.archetype!=='bifurcacion') return generateSpec(seed,{...options,generator:options.generator,archetype:options.archetype});
  if(!isSplitGenerator(options.generator) || options.archetype!=='bifurcacion') throw Error('Branches require generator 5, 9 or 11 and bifurcacion');
  const generator=options.generator,version=simVersionOf(generator);
  const palette=options.palette??stream(seed,'meta/public-graph-world').pick(PUBLIC_WORLD_NAMES);
  const drawn=generateSpec(seed,{generator:4,palette,archetype:'descenso'}).marbles,even=generator>=9?evenField(drawn):drawn,marbles=generator===11?withCast(even,seed,palette):even;
  for(let attempt=0;attempt<12;attempt++) {
    let track=generateSplitTrack(attempt===0?seed:`${seed}/layout/${attempt}`);
    const raw:PublicGraphRaceSpec={version,generator,seed,simSeed:options.simSeed??seed,track,marbles,palette,archetype:'bifurcacion'};
    const target=simulateGraphRace(raw).metrics.duration+20;
    if(attempt>=3)track=earlierSplit(track,Math.max(.35,.65-(attempt-3)*.05));
    const initial={...raw,track},baseline=simulateGraphRace(initial).metrics.duration;
    let extra=180,spec=initial;
    for(let calibration=0;calibration<3;calibration++) {
      spec={...initial,track:extendExit(track,extra)};
      const duration=simulateGraphRace(spec).metrics.duration;
      if(Math.abs(duration-target)<.35)break;
      extra=Math.max(40,extra*(target-baseline)/Math.max(.1,duration-baseline));
    }
    if(generator===11)spec=withHazards(spec);
    const candidate=evaluateGraphRace(spec);
    if(candidate.eligible)return spec;
  }
  throw new RaceGenerationError();
}

/** Patches go on the roads everyone shares, never where the route is chosen. */
function withHazards(spec:PublicGraphRaceSpec):PublicGraphRaceSpec {
  const graph=buildTrackGraph(spec.track),approach=graph.approach.length,exit=graph.finishLocalS;
  return {...spec,hazards:placeHazards(spec.seed,spec.palette,[{from:approach*.2,to:approach-24,edge:graph.approach.spec.id},{from:22,to:exit*.9,edge:graph.exit.spec.id}])};
}

export function simulateRace(spec:PublicRaceSpec, trace=true):PublicRaceSummary {
  return isGraphRace(spec)?simulateGraphRace(spec):simulate(spec,undefined,{trace});
}
/** Both public variants cross this explicit playback boundary. */
export function createSimulation(spec:PublicRaceSpec) {
  return isGraphRace(spec)?createGraphSim(spec):createRaceSim(spec);
}
export function buildRaceScore(spec:PublicRaceSpec, summary:PublicRaceSummary, options:ScoreOptions={}) {
  const score=raceNotes(spec,summary,options);
  // The ground is the world's, whatever music was chosen.
  if(options.pace)score.rolling={ground:THEMES[themeOf(spec.palette)].ground,step:options.pace.step,pace:options.pace.samples,from:options.lead??0};
  return score;
}
function raceNotes(spec:PublicRaceSpec, summary:PublicRaceSummary, options:ScoreOptions) {
  if(isGraphRace(spec)) {
    if(!('overtakes' in summary))throw Error('Graph score needs graph observation');
    const score=buildGraphScore(spec,summary,options);
    // On a split course the cave always starts a little after the routes meet again.
    if(spec.palette==='selvaoscura')score.wild=wildCalls(spec.seed,score.duration,(summary.events.find(e=>e.kind==='merge')?.t??Infinity)+1.5+(options.lead??0));
    return score;
  }
  if('overtakes' in summary)throw Error('Legacy score needs legacy observation');
  const score=buildScore(spec,summary,options);
  if(spec.palette==='selvaoscura'){const cave=caveEntry(spec);score.wild=wildCalls(spec.seed,score.duration,cave===null?null:cave+(options.lead??0));}
  return score;
}

export function curateRaces(options:PublicGenerateOptions & { seeds:string[];budgetMs?:number;exploration?:boolean;now?:()=>number }) {
  if(!isSplitGenerator(options.generator)&&options.archetype!=='bifurcacion') return curate({...options,generator:options.generator,archetype:options.archetype});
  const now=options.now??Date.now,started=now();
  let best: {seed:string;spec:PublicRaceSpec;summary:PublicRaceSummary;scored:{score:number;parts:Record<string,number>}}|null=null;
  const considered:{seed:string;score:number;duration:number;leadChanges:number}[]=[];
  for(const seed of options.seeds) {
    let spec:PublicRaceSpec;
    try {spec=generateRaceSpec(seed,options);}catch(error){if(error instanceof RaceGenerationError){if(now()-started>=(options.budgetMs??4000))break;continue;}throw error;}
    if(!isGraphRace(spec))throw Error('Invalid branch curation dispatch');
    const candidate=evaluateGraphRace(spec);
    considered.push({seed,score:candidate.scored.score,duration:candidate.summary.metrics.duration,leadChanges:candidate.summary.metrics.leadChanges});
    if(candidate.eligible&&Object.values(candidate.summary.metrics.routeUse).every(n=>n>0)&&(!best||candidate.scored.score>best.scored.score))best={seed,spec,summary:candidate.summary,scored:candidate.scored};
    if(best&&options.exploration||now()-started>=(options.budgetMs??4000))break;
  }
  if(!best)throw new RaceGenerationError('No readable complete branch race in candidate budget');
  return {best,considered,elapsedMs:now()-started,exploration:options.exploration??false};
}
