import { InstancedMesh, Mesh, Points, Vector3, type BufferAttribute } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildCharacters, updateCharacters } from '../client/scene/Characters.ts';
import { MAGMA_MASCOT_RADIUS } from '../client/scene/MagmaCharacters.ts';
import { buildWorld } from '../client/scene/World.ts';
import { buildLavaLife } from '../client/scene/LavaLife.ts';
import { buildLavaLake, buildLavaPonds, lavaTerrain } from '../client/scene/LavaLakeLayout.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { clearsPropExclusions, clearsTrackPlan, sampleTrackPlan } from '../client/scene/WorldLayout.ts';

export function testMagmaMascots(check:(label:string,ok:boolean,detail?:string)=>void) {
  console.log('\nMagma mascots and quiet lava life');
  let species=true,bounds=true,clearance=true,repeats=true;
  const pose=(cast:ReturnType<typeof buildCharacters>)=>JSON.stringify(cast.instances.map(i=>({
    position:i.group.position.toArray(),rotation:i.group.rotation.toArray(),head:i.head?.rotation.toArray(),arms:[i.armL?.rotation.toArray(),i.armR?.rotation.toArray()]})));
  for(const seed of ['MAGMASHOW','MAGMA02','MAGMA03']) {
    const spec=generateSpec(seed,{palette:'magma',archetype:'descenso',generator:6}),track=buildTrack(spec.track),world=buildWorld(PALETTES.magma,track,seed);
    const cast=buildCharacters(PALETTES.magma,track,seed,{groundAt:world.characterGroundAt,propExclusions:world.characterReservations});
    const kinds=new Set(cast.instances.map(i=>i.group.userData.kind));
    species&&=['dragon','salamandra','golem'].every(kind=>kinds.has(kind))&&!kinds.has('robot');
    console.log(`       ${seed}: ${cast.instances.map(i=>i.group.userData.kind).join(', ')}`);
    const plan=sampleTrackPlan(track),point=new Vector3(),centre=new Vector3();
    for(const stand of cast.group.children) {
      clearance&&=clearsTrackPlan(stand.position.x,stand.position.z,MAGMA_MASCOT_RADIUS,plan)&&
        clearsPropExclusions(stand.position.x,stand.position.z,MAGMA_MASCOT_RADIUS,world.characterReservations??[]);
    }
    for(const time of [0,1.25,6.7,18.125,37.5,80]) {
      for(const instance of cast.instances) {
        updateCharacters(cast,time,instance.s);cast.group.updateMatrixWorld(true);
        centre.copy(instance.group.parent!.position);
        instance.group.traverse(o=>{if(o instanceof Mesh){const positions=o.geometry.getAttribute('position');
          for(let i=0;i<positions.count;i++){
            point.fromBufferAttribute(positions,i).applyMatrix4(o.matrixWorld);
            bounds&&=Number.isFinite(point.y)&&Math.hypot(point.x-centre.x,point.z-centre.z)<=MAGMA_MASCOT_RADIUS;
          }
        }});
      }
    }
    updateCharacters(cast,12.345,track.finishS*.5);const expected=pose(cast);
    for(const time of [30,0,12.345])updateCharacters(cast,time,track.finishS*.5);
    repeats&&=pose(cast)===expected;cast.dispose();
    const geometries=new Set(),materials=new Set();world.group.traverse(o=>{
      if(o instanceof InstancedMesh)o.dispose();if(o instanceof Mesh||o instanceof Points){geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);}
    });
    for(const g of geometries) (g as Mesh['geometry']).dispose();for(const m of materials)(m as Mesh['material']&{dispose():void}).dispose();
  }
  check('Magma replaces placeholders with dragons, salamanders and basalt golems',species);
  check('complete animated mascot geometry fits its reserved footprint',bounds);
  check('Magma platforms and mascots reserve track, lava, volcanoes and props',clearance);
  check('mascot cheering restores the same pose after backward seeks',repeats);

  const spec=generateSpec('MAGMASHOW',{palette:'magma',generator:6}),track=buildTrack(spec.track),base=buildTerrainHeightfield(track,3,128);
  const lake=buildLavaLake(track,spec.seed,base)!,basins=[lake,...buildLavaPonds(track,spec.seed,base,lake)],terrain=lavaTerrain(base,basins);
  const life=buildLavaLife(spec.seed,basins,terrain,'estandar');
  const bubbles=life.group.getObjectByName('lava-tiny-bubbles') as InstancedMesh,sparks=life.group.getObjectByName('lava-sparse-burst-embers') as Points;
  const state=()=>JSON.stringify({b:Array.from(bubbles.instanceMatrix.array),p:Array.from((sparks.geometry.getAttribute('position') as BufferAttribute).array),a:Array.from((sparks.geometry.getAttribute('aAlpha') as BufferAttribute).array)});
  life.update(12.345);const expected=state();life.update(60);life.update(0);life.update(12.345);
  const deterministic=expected===state(),resources=life.group.children.map(o=>(o as Mesh).geometry);
  life.setPreset('ligero');life.update(12.345);life.setPreset('estandar');life.update(12.345);
  check('tiny bubbles and sparse sparks survive seeks/preset changes without allocations',deterministic&&expected===state()&&life.group.children.every((o,i)=>(o as Mesh).geometry===resources[i]));
  let active=0,total=0;
  for(let t=0;t<90;t+=.15){life.update(t);for(const value of (sparks.geometry.getAttribute('aAlpha') as BufferAttribute).array){total++;if(value>0)active++;}}
  check('lava sparks have long silent gaps and occupy less than 8% of sampled lifetime',active>0&&active/total<.08);
  bubbles.dispose();bubbles.geometry.dispose();(bubbles.material as Mesh['material']&{dispose():void}).dispose();sparks.geometry.dispose();(sparks.material as Mesh['material']&{dispose():void}).dispose();
}
