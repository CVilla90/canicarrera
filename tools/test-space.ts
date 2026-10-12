import assert from 'node:assert/strict';
import { BufferGeometry, Line, Material, Mesh, PerspectiveCamera, Points, Vector3 } from 'three';
import { generateSpec, ARCHETYPE_NAMES } from '../shared/generator.ts';
import { generateRaceSpec } from '../shared/publicRace.ts';
import { simulate } from '../shared/sim.ts';
import { buildTrack } from '../shared/track.ts';
import { PUBLIC_WORLD_NAMES, PALETTE_NAMES } from '../shared/palette.ts';
import { readRaceLink, writeRaceLink } from '../shared/raceLink.ts';
import { buildSpaceLayout } from '../client/scene/SpaceLayout.ts';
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
  test('Space bodies and their accretion/ring envelopes clear the full physical course',()=>{
    const layout=buildSpaceLayout(track,spec.seed);assert.deepEqual(layout,buildSpaceLayout(track,spec.seed));
    assert.ok(layout.bodies.some(b=>b.kind==='black-hole'));assert.ok(layout.bodies.some(b=>b.kind==='neutron'));
    for(const b of layout.bodies)for(let s=0;s<=track.total;s+=2) {const p=track.table.frameAt(s).p;
      assert.ok(Math.hypot(p.x-b.x,p.y-b.y,p.z-b.z)>(b.kind==='black-hole'?60:b.radius*2.2)+22);}
  });
  test('Space animation and phone subsets survive backward seeks without new GPU resources',()=>{
    const world=buildSpaceWorld(track,spec.seed),camera=new Vector3(0,20,0);
    world.group.traverse(o=>assert.ok(!/warp|galactic-launcher/i.test(o.name)));
    const state=()=>{const rows:unknown[]=[];world.group.traverse(o=>{if(o instanceof Mesh||o instanceof Points||o instanceof Line) rows.push([o.name,Array.from(o.geometry.attributes.position.array),o.quaternion.toArray()]);});return rows;};
    const resources=new Set();world.group.traverse(o=>{if(o instanceof Mesh||o instanceof Points||o instanceof Line)resources.add(o.geometry);});
    world.update(22.25,camera);const a=state();
    world.setPreset('ligero');world.update(80,camera);world.update(0,camera);world.setPreset('estandar');world.update(22.25,camera);
    assert.deepEqual(state(),a);
    const geometries=new Set<BufferGeometry>(),materials=new Set<Material>();world.group.traverse(o=>{
      if(o instanceof Mesh||o instanceof Points||o instanceof Line) {assert.ok(o.geometry.attributes.position.array.every(Number.isFinite));assert.ok(resources.has(o.geometry));geometries.add(o.geometry);
        (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>materials.add(m));}
    });geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());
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
