import { Mesh, Vector3, type Material, type BufferGeometry } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { buildTunnelMountainLayout } from '../client/scene/TunnelMountainLayout.ts';
import { buildDesertMineTunnelLayout, buildGlacierIceCaveLayout } from '../client/scene/SetPieceLayout.ts';
import { buildWorld } from '../client/scene/World.ts';
import { StaticVisibility } from '../client/scene/StaticVisibility.ts';

export function testTunnelMountain(check:(name:string,condition:boolean,detail?:string)=>void) {
  console.log('\nTerrain-justified tunnel integration');
  for(const palette of ['desierto','glaciar'] as const) {
    let accepted=0, grounded=true, clear=true, enclosing=true, repeat=true, rejectsCrossing=true,compact=false;
    const cases=[...(['descenso','helice','guantelete','acantilado','serpiente','circuito'] as const).map(archetype=>({archetype,seed:`MOUNTAIN-${archetype}`,generator:4 as 4|6})),
      palette==='desierto'?{archetype:'circuito' as const,seed:'MOUNTAIN002',generator:4 as const}:{archetype:'descenso' as const,seed:'MOUNTAIN018',generator:6 as const}];
    for(const {archetype,seed,generator} of cases) {
      const spec=generateSpec(seed,{palette,archetype,generator}),track=buildTrack(spec.track);
      const terrain=buildTerrainHeightfield(track,PALETTES[palette].groundRelief);
      const build=palette==='desierto'?buildDesertMineTunnelLayout:buildGlacierIceCaveLayout;
      const passage=build(track,spec.seed,terrain.meshHeightAt);
      if(!passage) continue; // Crowded courses legitimately have no mountain passage.
      accepted++;
      const mountain=buildTunnelMountainLayout(track,passage,terrain.meshHeightAt)!;
      compact ||= mountain.shoulderScale<1;
      grounded &&= mountain.foundations.every(p=>p.y<terrain.meshHeightAt(p.x,p.z)-1);
      repeat &&= JSON.stringify(mountain)===JSON.stringify(buildTunnelMountainLayout(track,passage,terrain.meshHeightAt));
      const crossing=Object.create(track.table) as typeof track.table;
      crossing.frameAt=(s:number)=>s===0?track.table.frameAt((passage.startS+passage.endS)/2):track.table.frameAt(s);
      rejectsCrossing &&= buildTunnelMountainLayout({...track,table:crossing},passage,terrain.meshHeightAt)===null;
      const world=buildWorld(PALETTES[palette],track,spec.seed), meshes:Mesh[]=[], geometries=new Set<BufferGeometry>(),materials=new Set<Material>();
      world.group.updateWorldMatrix(true,true);
      world.group.traverse(o=>{if(o instanceof Mesh){
        geometries.add(o.geometry); for(const m of Array.isArray(o.material)?o.material:[o.material]) materials.add(m);
        if(o.name.endsWith('-with-passage')) meshes.push(o);
      }});
      enclosing &&= meshes.length===1 && !world.group.getObjectByName('mine-rock-shell') && !world.group.getObjectByName('ice-cave-outer-shell');
      const ground=world.group.getObjectByName('terrain-ground') as Mesh;
      const actualGround=new StaticVisibility([ground]);
      grounded &&= mountain.foundations.every(p=>actualGround.blocked(
        new Vector3(p.x,p.y,p.z),new Vector3(p.x,p.y+100,p.z)));
      const visibility=new StaticVisibility(meshes), axis=new Vector3(passage.axis.x,passage.axis.y,passage.axis.z);
      const start=new Vector3(passage.entrance.p.x,passage.entrance.p.y,passage.entrance.p.z),end=new Vector3(passage.exit.p.x,passage.exit.p.y,passage.exit.p.z);
      // Probe the bore independently of the layout maths: both cut faces must
      // have a real hole, and the roof must form an opaque surrounding mountain.
      for(const height of [-track.tubeRadius,0,4.4]) {
        const offset=new Vector3(passage.entrance.up.x,passage.entrance.up.y,passage.entrance.up.z).multiplyScalar(height);
        clear &&= !visibility.blocked(start.clone().add(offset).addScaledVector(axis,-3),end.clone().add(offset).addScaledVector(axis,3));
      }
      const centre=new Vector3(passage.centre.x,passage.centre.y,passage.centre.z);
      enclosing &&= visibility.blocked(centre.clone().add(new Vector3(0,60,0)),centre);
      // Track/camera travel remains inside the explicitly selected bore.
      for(let s=passage.startS-9;s<passage.endS+9;s+=.75) {
        const a=track.table.frameAt(s),b=track.table.frameAt(Math.min(s+.75,passage.endS+9));
        for(const height of [0,4.4]) {
          const p=new Vector3(a.p.x-a.d.x*height,a.p.y-a.d.y*height,a.p.z-a.d.z*height);
          const q=new Vector3(b.p.x-b.d.x*height,b.p.y-b.d.y*height,b.p.z-b.d.z*height);
          clear &&= !visibility.blocked(p,q);
        }
      }
      for(const g of geometries) g.dispose(); for(const m of materials) m.dispose();
      world.group.traverse(o=>{if(o instanceof Mesh && 'isInstancedMesh' in o)(o as import('three').InstancedMesh).dispose();});
    }
    check(`${palette}: multiple grammars find space for a grounded mountain`,accepted>=2,`${accepted}/${cases.length} passages`);
    check(`${palette}: compact shoulders pass the same actual triangle and foundation checks`,compact&&grounded&&clear&&enclosing);
    check(`${palette}: mountain foundations sit below the real terrain`,grounded);
    check(`${palette}: actual portal triangles leave track and camera bore open`,clear);
    check(`${palette}: opaque mountain replaces exposed decorative shell`,enclosing);
    check(`${palette}: terrain and mountain placement repeat exactly`,repeat);
    check(`${palette}: mountain rejects a non-local course crossing`,rejectsCrossing);
  }
}
