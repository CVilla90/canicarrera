import assert from 'node:assert/strict';
import { InstancedMesh, Mesh, PerspectiveCamera, Points, Vector3, type BufferGeometry, type Material, type Object3D, type ShaderMaterial } from 'three';
import { generateSpec, ARCHETYPE_NAMES } from '../shared/generator.ts';
import { generateRaceSpec } from '../shared/publicRace.ts';
import { simulate } from '../shared/sim.ts';
import { buildTrack } from '../shared/track.ts';
import { PUBLIC_WORLD_NAMES, PALETTE_NAMES } from '../shared/palette.ts';
import { readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { isGraphRace } from '../shared/publicRace.ts';
import { buildSpaceLayout, courseViews, seen } from '../client/scene/SpaceLayout.ts';
import { lightPaths } from '../client/scene/SpaceSights.ts';
import type { SceneryCourse } from '../client/scene/WorldLayout.ts';
import { graphSceneryCourse } from '../client/scene/GraphWorldLayout.ts';
import { buildTrackGraph } from '../shared/trackGraph.ts';
import { buildSpaceWorld } from '../client/scene/SpaceWorld.ts';
import { PresentationTimeline } from '../client/scene/PresentationTimeline.ts';

export function testSpace(check:(name:string,ok:boolean,detail?:string)=>void) {
  console.log('\nSpace and longer generation');
  const test=(name:string,run:()=>void)=>{try{run();check(name,true);}catch(e){check(name,false,String(e));}};
  test('g6 adds about twenty seconds across every grammar with complete deterministic finishes',()=>{
    const increases:number[]=[];
    for(const archetype of ARCHETYPE_NAMES)for(const seed of ['LONGRACE01','LONGRACE02']) {
      const old=generateSpec(seed,{generator:4,archetype,palette:'jungla'}),next=generateSpec(seed,{generator:6,archetype,palette:'jungla'});
      const a=simulate(old),b=simulate(next);increases.push(b.metrics.duration-a.metrics.duration);
      assert.ok(b.metrics.allFinished,`${archetype}/${seed} incomplete`);
      assert.ok(Math.abs(b.metrics.duration-a.metrics.duration-20)<1.5,`${archetype}: increase ${increases.at(-1)}`);
      assert.deepEqual(next,generateSpec(seed,{generator:6,archetype,palette:'jungla'}));
    }
    console.log(`       ${increases.length} paired races: +${(increases.reduce((a,b)=>a+b,0)/increases.length).toFixed(2)} s mean; ${Math.min(...increases).toFixed(2)}–${Math.max(...increases).toFixed(2)} s`);
  });
  test('new world roll contains only the six public worlds; legacy list stays frozen',()=>{
    assert.deepEqual(PUBLIC_WORLD_NAMES,['space','jungla','desierto','glaciar','magma','grandprix']);
    assert.deepEqual(PALETTE_NAMES,['neon','citrico','hielo','magma','bruma','arcade','jungla','desierto','glaciar','grandprix']);
    for(let i=0;i<12;i++)assert.ok(PUBLIC_WORLD_NAMES.includes(generateSpec(`NEWSPACE${i}`,{generator:6}).palette));
    const spec=generateSpec('SPACESHOW',{generator:6,palette:'space'}),params=new URLSearchParams();writeRaceLink(params,spec);
    const fields=readRaceLink(params);assert.equal(fields.generator,6);assert.deepEqual(generateRaceSpec(fields.seed!,fields),spec);
  });
  const spec=generateSpec('SPACESHOW',{generator:6,palette:'space',archetype:'descenso'}),track=buildTrack(spec.track);
  const courses:[string,SceneryCourse,string][]=ARCHETYPE_NAMES.flatMap(archetype=>['STARS1','STARS2'].map((seed):[string,SceneryCourse,string]=>[archetype,buildTrack(generateSpec(seed,{generator:6,palette:'space',archetype}).track),seed]));
  for(const seed of ['FORK3','FORK5']) {const race=generateRaceSpec(seed,{generator:5,palette:'space',archetype:'bifurcacion'});if(isGraphRace(race))courses.push(['bifurcacion',graphSceneryCourse(buildTrackGraph(race.track)),seed]);}
  test('every sight, asteroid and visitor stays clear of the whole course',()=>{
    assert.equal(courses.length,14);
    for(const [name,course,seed] of courses) {
      const layout=buildSpaceLayout(course,seed);assert.deepEqual(layout,buildSpaceLayout(course,seed));
      const line=Array.from({length:Math.ceil(course.total/1.5)+1},(_,i)=>course.table.frameAt(Math.min(course.total,i*1.5)).p);
      const near=(p:{x:number;y:number;z:number})=>Math.min(...line.map(q=>Math.hypot(q.x-p.x,q.y-p.y,q.z-p.z)));
      for(const o of layout.sights)assert.ok(near(o)>o.envelope+18,`${name}/${seed}: ${o.kind} only ${(near(o)-o.envelope).toFixed(1)} m clear`);
      for(const o of layout.rocks)assert.ok(near(o)>o.size*1.35+5,`${name}/${seed}: a rock is too close`);
      for(const o of layout.berths)assert.ok(near(o)>4.8,`${name}/${seed}: a visitor is too close`);
      assert.ok(layout.rocks.length>250&&layout.berths.length>=7,`${name}/${seed}: ${layout.rocks.length} rocks, ${layout.berths.length} visitors`);
    }
  });
  test('every race gets to see the great sights, in front of its own camera',()=>{
    let least=1,worst='';
    for(const [name,course,seed] of courses) {
      const {sights}=buildSpaceLayout(course,seed),views=courseViews(course);assert.equal(sights.filter(o=>o.role==='host').length,1,`${name}/${seed}: no great planet`);
      for(const kind of ['sun','black-hole','ringed','galaxy','supernova','station'] as const) {
        const sight=sights.find(o=>o.kind===kind);assert.ok(sight,`${name}/${seed}: no ${kind}`);
        const share=views.filter(v=>{const q=seen(v,sight);return q&&Math.abs(q.x)<16/9+.1&&Math.abs(q.y)<1.1;}).length/views.length;if(share<least){least=share;worst=`${kind} in ${name}/${seed}`;}
        assert.ok(share>=.06,`${name}/${seed}: ${kind} is hardly ever in the picture (${(share*100).toFixed(0)}%)`);
      }
    }
    console.log(`       seen least: ${worst}, ${(least*100).toFixed(0)}% of the race`);
  });
  test('light bends around the black hole as physics says',()=>{
    const paths=lightPaths(),n=256,bend=(i:number)=>paths[i*2+1];
    assert.ok(paths.every(Number.isFinite));for(let i=0;i<127;i++)assert.equal(bend(i),-1,'light aimed inside the shadow must not come out');
    for(let i=129;i<n;i++)assert.ok(bend(i)>0&&bend(i)<=bend(i-1)+1e-4,'light passing further out must bend less');
    // Far out there is an exact series, here in radii of the hole.
    const aim=9.4,wide=2/aim+15*Math.PI/16/aim**2+16/3/aim**3+3465*Math.PI/1024/aim**4;assert.ok(Math.abs(bend(n-1)-wide)<.002,`${bend(n-1)} against ${wide}`);
  });
  test('Space animation and every tier survive backward seeks',()=>{
    const world=buildSpaceWorld(track,spec.seed),camera=new Vector3(0,20,0);
    const state=()=>{const rows:unknown[]=[];world.group.updateMatrixWorld(true);world.group.traverse(o=>{if(!(o instanceof Mesh||o instanceof Points))return;let shown=true;for(let p:Object3D|null=o;p;p=p.parent)shown&&=p.visible;
      rows.push([o.name,shown,o.geometry.attributes.position.count,o instanceof InstancedMesh?o.count:1,o.matrixWorld.toArray().map(n=>+n.toFixed(5))]);
      const uniforms=(o.material as ShaderMaterial).uniforms;if(uniforms)rows.push(Object.entries(uniforms).filter(([,u])=>typeof u.value==='number'||u.value instanceof Vector3).map(([k,u])=>[k,typeof u.value==='number'?u.value:u.value.toArray()]));});return rows;};
    const names=new Set<string>();world.group.traverse(o=>{names.add(o.name);if(o instanceof Mesh||o instanceof Points)assert.ok(o.geometry.attributes.position.array.every(Number.isFinite),`${o.name} has a broken point`);});
    for(const name of ['space-sky','space-stars','space-sun','space-black-hole','space-galaxy','space-supernova','space-pulsar','space-station','space-asteroids','space-visitors','space-comet','space-rocket','space-saucer','space-gate'])assert.ok(names.has(name),`${name} is missing`);
    for(const name of names)assert.ok(!/warp|portal|galactic-launcher/i.test(name),`${name}: warp effects were removed on request`);
    world.setPreset('estandar');world.update(22.25,camera);const mid=state();
    world.setPreset('ligero');world.update(80,camera);const low=state();world.update(0,camera);world.setPreset('alto');world.update(5,camera);world.setPreset('estandar');world.update(22.25,camera);
    assert.deepEqual(state(),mid);world.setPreset('ligero');world.update(80,camera);assert.deepEqual(state(),low);
    world.dispose();const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();world.group.traverse(o=>{if(o instanceof Mesh||o instanceof Points){geometries.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));}});
    geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
  });
  test('portrait countdown keeps the full grid visible; Space chase uses a steady FOV',()=>{
    const timeline=new PresentationTimeline(spec,track),camera=new PerspectiveCamera(58,390/844,.1,6000);
    for(const time of [0,1.5,2.9]) {const sample=timeline.sample(time,camera.aspect);camera.position.copy(sample.camera.position);camera.quaternion.copy(sample.camera.quaternion);camera.updateMatrixWorld(true);camera.updateProjectionMatrix();
      for(const pose of sample.marbles){const p=pose.position.clone().project(camera);assert.ok(Math.abs(p.x)<.9&&Math.abs(p.y)<.9&&p.z<1,`grid outside at ${time}: ${p.toArray()}`);}}
    assert.equal(timeline.sample(timeline.firstFinishTime,camera.aspect).fov,58);
    const original=JSON.stringify(timeline.sample(30,camera.aspect));timeline.sample(0,camera.aspect);assert.equal(JSON.stringify(timeline.sample(30,camera.aspect)),original);
    for(let t=3;t<timeline.firstFinishTime;t+=.1) {
      const sample=timeline.sample(t,camera.aspect);if(sample.shotId==='chase')assert.equal(sample.fov,58);
    }
  });
}
