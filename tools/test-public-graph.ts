import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { PublicGenerateOptions,PublicRaceSpec,PublicRaceSummary } from '../shared/publicRace.ts';
import { generateRaceSpec, isGraphRace, createSimulation, simulateRace, buildRaceScore, curateRaces } from '../shared/publicRace.ts';
import { GraphRaceSim } from '../shared/graphSim.ts';
import { evaluateGraphRace } from '../shared/graphCuration.ts';
import { PUBLIC_WORLD_NAMES, PALETTES } from '../shared/palette.ts';
import { raceRequestFields, readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';
import { buildGraphRoad } from '../client/scene/GraphTrackPresentation.ts';
import { buildGraphWorldLayout } from '../client/scene/GraphWorldLayout.ts';
import { MUSIC_GENRES } from '../shared/audio/score.ts';
import { InstancedMesh,Matrix4,Vector3 } from 'three';

export function testPublicGraph(check:(name:string,ok:boolean,detail?:string)=>void) {
  console.log('\nPublic branch contracts');
  const test=(name:string,run:()=>void)=>{try{run();check(name,true);}catch(e){check(name,false,String(e));}};
  test('nine frozen public g5/g6 links preserve specs, outcomes, metrics and durations',()=>{
    const fixtures=JSON.parse(readFileSync(new URL('./fixtures/public-race-matrix.json',import.meta.url),'utf8')) as {
      seed:string;options:PublicGenerateOptions;spec:PublicRaceSpec;metrics:PublicRaceSummary['metrics'];finishOrder:PublicRaceSummary['finishOrder'];videoDuration:number
    }[];
    assert.equal(fixtures.length,9);
    for(const fixture of fixtures) {
      const spec=generateRaceSpec(fixture.seed,fixture.options),summary=simulateRace(spec);
      assert.deepEqual(JSON.parse(JSON.stringify(spec)),fixture.spec);
      assert.deepEqual(summary.metrics,fixture.metrics);assert.deepEqual(summary.finishOrder,fixture.finishOrder);assert.equal(summary.videoDuration,fixture.videoDuration);
    }
  });
  test('public branch generation, curation and camera agree across all six worlds',()=>{
    for(const palette of PUBLIC_WORLD_NAMES) {
      const options={generator:5 as const,archetype:'bifurcacion' as const,palette};
      const spec=generateRaceSpec('FORK007',options);assert.ok(isGraphRace(spec));
      assert.deepEqual(spec,generateRaceSpec(spec.seed,options));assert.ok(createSimulation(spec) instanceof GraphRaceSim);
      const candidate=evaluateGraphRace(spec);assert.ok(candidate.eligible,JSON.stringify(candidate.readability));
      assert.ok(candidate.summary.metrics.duration>=58&&candidate.summary.metrics.duration<=102);
      const timeline=new GraphPresentationTimeline(spec);assert.deepEqual(candidate.summary,timeline.summary);assert.deepEqual(candidate.composition,timeline.splitShot);
      assert.ok(candidate.readability.portraitMinPixels>=7);
      const params=new URLSearchParams('music=rock&bb=TEST');writeRaceLink(params,spec);const fields=readRaceLink(params);
      assert.equal(fields.generator,5);assert.deepEqual(generateRaceSpec(fields.seed!,fields),spec);assert.equal(params.get('music'),'rock');assert.equal(params.get('bb'),'TEST');
      const roads=buildGraphRoad(timeline.graph,PALETTES[palette]);
      if(palette==='space')assert.equal(roads.group.children.filter(m=>m.name.startsWith('graph-closed-glass')).length,4);
      if(palette==='jungla'||palette==='magma')assert.equal(roads.group.children.filter(m=>m.name.includes(palette==='jungla'?'log-bark':'rock-shell')).length,4);
      if(palette==='desierto')for(const [id,edge] of timeline.graph.edges) {
        const sleepers=roads.group.getObjectByName(`fork-timber-sleepers:${id}`) as InstancedMesh,matrix=new Matrix4();assert.ok(sleepers);
        for(let i=0;i<sleepers.count;i++) {
          sleepers.getMatrixAt(i,matrix);const f=edge.table.frameAt((i+.5)/sleepers.count*edge.length);
          for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1]) {
            const p=new Vector3(x*(timeline.graph.spec.halfWidth+.45),y*.06,z*.12).applyMatrix4(matrix);
            assert.ok((p.x-f.p.x)*f.d.x+(p.y-f.p.y)*f.d.y+(p.z-f.p.z)*f.d.z>.065,'Sleeper protrudes above its physical road');
          }
        }
      }
      roads.dispose();
      const layout=buildGraphWorldLayout(timeline.graph,PALETTES[palette],spec.seed,true);assert.ok(layout.attribution.billboards.length>=2);
      assert.ok(layout.attribution.billboards.every(b=>b.nonLocalTrackClearance>=.5));
      if(palette==='jungla') {
        assert.ok(layout.water,'Public jungle fixture must contain its common-exit crossing');
        for(const p of layout.water.river)assert.ok(layout.terrain.meshHeightAt(p.x,p.z)<p.y-.05);
        assert.ok(layout.water.crossingS>layout.course.finishS-timeline.graph.finishLocalS+24);
      }
      if(palette==='space') {
        for(let t=3;t<timeline.firstFinishTime;t+=.1) {
          const sample=timeline.sample(t,390/844);
          if(sample.shotId==='chase')assert.equal(sample.fov,55);
        }
        assert.equal(timeline.sample(timeline.firstFinishTime,390/844).fov,55);
      }
      const summary=simulateRace(spec);for(const genre of MUSIC_GENRES){const score=buildRaceScore(spec,summary,{genre});assert.equal(score.duration,summary.videoDuration);assert.ok(score.music.every(n=>Number.isFinite(n.t)&&n.t+n.dur<=score.duration));}
    }
  });
  test('branch request version is explicit and incompatible legacy versions stay rejected',()=>{
    assert.equal(raceRequestFields({archetype:'bifurcacion'}).generator,11);
    assert.equal(raceRequestFields({seed:'OLDLINK',archetype:'bifurcacion'}).generator,5);
    for(const generator of [3,4,6,8,10])assert.throws(()=>raceRequestFields({generator,archetype:'bifurcacion'}));
    assert.throws(()=>raceRequestFields({generator:5,archetype:'descenso'}));
    assert.throws(()=>raceRequestFields({generator:5}));
    assert.equal(raceRequestFields({seed:'OLDLINK'}).generator,3);
  });
  test('public exploration obeys the same complete readable branch gate',()=>{
    const result=curateRaces({generator:5,archetype:'bifurcacion',palette:'jungla',seeds:['FORK002','FORK007'],exploration:true});
    assert.ok(isGraphRace(result.best.spec));assert.ok(evaluateGraphRace(result.best.spec).eligible);assert.equal(result.exploration,true);
  });
  test('a spread-out public seed moves the split earlier and remains complete at phone widths',()=>{
    const spec=generateRaceSpec('FORK008',{generator:5,archetype:'bifurcacion',palette:'jungla'});assert.ok(isGraphRace(spec));
    const candidate=evaluateGraphRace(spec);assert.ok(candidate.eligible);assert.ok(candidate.readability.portraitMinPixels>=7);
    assert.ok(candidate.summary.metrics.duration>=58&&candidate.summary.metrics.duration<=102);
    assert.deepEqual(spec,generateRaceSpec('FORK008',{generator:5,archetype:'bifurcacion',palette:'jungla'}));
  });
}
