import { Mesh, Points, Vector3, type BufferAttribute } from 'three';
import { generateSpec, ARCHETYPE_NAMES } from '../shared/generator.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildTrack } from '../shared/track.ts';
import { simulate } from '../shared/sim.ts';
import { logSection, logSurfaceData, LOG_ARC, LOG_MOUTH_WIDTH } from '../client/scene/LogTrackLayout.ts';
import { buildLogTrack } from '../client/scene/LogTrackWorld.ts';
import { buildMagmaLayout, eruptionParticle } from '../client/scene/MagmaLayout.ts';
import { buildMagmaWorld } from '../client/scene/MagmaWorld.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { distanceToTrackPlan, sampleTrackPlan } from '../client/scene/WorldLayout.ts';
import { buildLavaLake, buildLavaPonds, lakeTerrain, lavaTerrain, lavaLakePositions } from '../client/scene/LavaLakeLayout.ts';

export function testLogMagma(check: (label: string, ok: boolean, detail?: string) => void) {
  console.log('\nJungle half-log and volcanic Magma');
  let bowl = true, wider = true, geometry = true, clearance = true, deterministic = true, coverage = true, bounded = true;
  let lakes=true,lakeClearance=true,lakeShore=true,lakeArea=true,terrainOnlyLowered=true;
  let pondsRepeat=true,pondsClear=true,pondsClipped=true,pondsSparse=true,belowFinish=true,lakeRise=true,highPonds=0;
  for (const archetype of ARCHETYPE_NAMES) {
    const spec = generateSpec('MAGMASHOW', { palette: 'magma', archetype, generator: 4 });
    const track = buildTrack(spec.track), terrain = buildTerrainHeightfield(track, PALETTES.magma.groundRelief);
    const before = JSON.stringify(simulate(spec).finishOrder);
    const lakeBase=buildTerrainHeightfield(track,PALETTES.magma.groundRelief,128),lake=buildLavaLake(track,spec.seed,lakeBase);
    lakes&&=Boolean(lake)&&JSON.stringify(lake)===JSON.stringify(buildLavaLake(track,spec.seed,lakeBase));
    if(lake) {
      let rim=Infinity,lowest=Infinity;
      for(let i=0;i<48;i++)rim=Math.min(rim,lakeBase.meshHeightAt(lake.x+Math.cos(i*Math.PI/24)*lake.radius,lake.z+Math.sin(i*Math.PI/24)*lake.radius));
      for(let i=0;i<=160;i++)lowest=Math.min(lowest,track.table.frameAt(track.total*i/160).p.y);
      lakeRise&&=Math.abs(lake.level-Math.min(rim-.25,lowest-8.45)-3)<1e-8;
      const ponds=buildLavaPonds(track,spec.seed,lakeBase,lake),all=[lake,...ponds],ground=lavaTerrain(lakeBase,all),plan=sampleTrackPlan(track);
      pondsRepeat&&=JSON.stringify(ponds)===JSON.stringify(buildLavaPonds(track,spec.seed,lakeBase,lake));
      pondsSparse&&=ponds.length>=3&&ponds.length<=5&&ponds.every(p=>p.radius<lake.radius*.8);
      console.log(`       ${archetype}: ${ponds.length} scattered ponds`);
      for(const [index,basin] of all.entries()) {
        if(index===0)belowFinish&&=basin.level+.032<track.table.frameAt(track.finishS).p.y-2.9;
        else highPonds+=Number(basin.level>track.table.frameAt(track.finishS).p.y);
        pondsClear&&=distanceToTrackPlan(basin.x,basin.z,plan)>basin.radius+7.5;
        for(const other of all.slice(index+1))pondsClear&&=Math.hypot(basin.x-other.x,basin.z-other.z)>basin.radius+other.radius+9.9;
        const vertices=lavaLakePositions(basin,ground);pondsClipped&&=vertices.length>=9;
        for(let i=0;i<vertices.length;i+=3) {
          const x=vertices[i],y=vertices[i+1],z=vertices[i+2];
          pondsClipped&&=ground.meshHeightAt(x,z)<=basin.level+.004&&Math.hypot(x-basin.x,z-basin.z)<basin.radius;
          if(index===0)belowFinish&&=y+.012<track.table.frameAt(track.finishS).p.y-2.9;
        }
      }
      const carved=lakeTerrain(lakeBase,lake),positions=lavaLakePositions(lake,carved);
      let area=0;
      for(let i=0;i<positions.length;i+=9) {
        const a=new Vector3().fromArray(positions,i),b=new Vector3().fromArray(positions,i+3),c=new Vector3().fromArray(positions,i+6);
        area+=b.clone().sub(a).cross(c.clone().sub(a)).length()/2;
        for(const p of [a,b,c,a.clone().add(b).add(c).multiplyScalar(1/3)]) {
          lakeShore&&=carved.meshHeightAt(p.x,p.z)<=lake.level+.004&&Math.hypot(p.x-lake.x,p.z-lake.z)<=lake.radius;
          lakeShore&&=Math.abs(p.y-(lake.level+.02))<.0001;
        }
      }
      lakeArea&&=area>Math.PI*lake.radius**2*.2&&area<Math.PI*lake.radius**2*.95;
      lakeClearance&&=distanceToTrackPlan(lake.x,lake.z,sampleTrackPlan(track))>lake.radius+7.5;
      for(let s=0;s<=track.total;s+=1)lakeClearance&&=track.table.frameAt(s).p.y-lake.level>5.4;
      for(let i=0;i<64;i++) {
        const angle=i*Math.PI/32,x=lake.x+Math.cos(angle)*lake.radius*1.02,z=lake.z+Math.sin(angle)*lake.radius*1.02;
        terrainOnlyLowered&&=carved.heightAt(x,z)===lakeBase.heightAt(x,z);
        const innerX=lake.x+Math.cos(angle)*lake.radius*.35,innerZ=lake.z+Math.sin(angle)*lake.radius*.35;
        terrainOnlyLowered&&=carved.heightAt(innerX,innerZ)<=lakeBase.heightAt(innerX,innerZ);
      }
    }
    for (const radius of [track.tubeRadius, 1.05, 1.4]) {
      for (let theta = -.95; theta <= .95; theta += .025) {
        const p = logSection(radius, theta);
        bowl &&= Math.abs(p.side - Math.sin(theta) * radius) < 1e-12 && Math.abs(p.down - Math.cos(theta) * radius) < 1e-12;
      }
      wider &&= Math.abs(logSection(radius, LOG_ARC).side / (Math.sin(LOG_ARC) * radius) - LOG_MOUTH_WIDTH) < 1e-12;
    }
    const inner = logSurfaceData(track), outer = logSurfaceData(track, true);
    geometry &&= inner.positions.every(Number.isFinite) && outer.positions.every(Number.isFinite) &&
      inner.indices.every(i => i < inner.positions.length / 3) && inner.positions.length <= 2401 * 25 * 3;
    const layout = buildMagmaLayout(track, spec.seed, terrain.meshHeightAt), plan = sampleTrackPlan(track);
    deterministic &&= JSON.stringify(layout) === JSON.stringify(buildMagmaLayout(track, spec.seed, terrain.meshHeightAt));
    coverage &&= layout.volcanoes.length >= 4;
    for (const v of layout.volcanoes) {
      clearance &&= distanceToTrackPlan(v.x, v.z, plan) >= v.radius + 7.65;
      for (let t = 0; t < v.period; t += .09) for (let i = 0; i < 96; i++) {
        const p = eruptionParticle(v, i, t);
        bounded &&= [p.x, p.y, p.z].every(Number.isFinite) && Math.hypot(p.x - v.x, p.z - v.z) < v.radius;
      }
    }
    const world = buildMagmaWorld(layout, 'estandar', terrain.meshHeightAt);
    world.group.updateWorldMatrix(true, true);
    world.group.traverse(o => { if (o instanceof Mesh) {
      const a = o.geometry.getAttribute('position');
      for (let i = 0; i < a.count; i++) {
        const owner = layout.volcanoes.find(v => o.name.endsWith(`-${v.id}`))!;
        const p = new Vector3().fromBufferAttribute(a, i).applyMatrix4(o.matrixWorld);
        geometry &&= Number.isFinite(a.getY(i));
        bounded &&= Math.hypot(p.x - owner.x, p.z - owner.z) <= owner.radius;
      }
    } });
    check(`${archetype}: volcanic scenery preserves race outcomes`, before === JSON.stringify(simulate(spec).finishOrder));
    world.group.traverse(o => { if (o instanceof Mesh || o instanceof Points) { o.geometry.dispose();
      const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(m => m.dispose()); } });
  }
  check('log opening is 16% wider while every v1 marble retains circular bowl contact', bowl && wider);
  check('all six Magma grammars reconstruct a visible contained lava lake',lakes&&lakeArea);
  check('main lava lake rises another three metres inside contained rock banks',lakeRise);
  check('all six Magma grammars add three to five repeatable scattered ponds',pondsRepeat&&pondsSparse);
  check('lake and ponds remain separated outside the complete track/camera corridor',pondsClear);
  check('main lake surface including motion remains below finish; local ponds can sit higher',belowFinish&&highPonds>0);
  check('scattered ponds clip to actual basin terrain without flooding surrounding rock',pondsClipped);
  check('raised lake surface stays below every road and outside the complete course corridor',lakeClearance);
  check('lava shoreline clips to real terrain triangles without flooding higher ground',lakeShore);
  check('lake basin centre is carved while rock outside its reserved bank remains unchanged',terrainOnlyLowered);
  check('log and crater/flow geometry stays finite, indexed and within bounded budgets', geometry);
  check('volcanoes reconstruct deterministically with at least four safely placed mountains in all six grammars', deterministic && coverage);
  check('complete volcano geometry and eruption envelopes clear the track/camera corridor', clearance && bounded);
  check('Magma has rocky terrain, localized lava, ash and basalt; Jungle uses wood without racing kerbs',
    PALETTES.magma.kind === 'surface' && PALETTES.magma.props === 'basalt' && PALETTES.magma.motes === 'ash' && !PALETTES.jungla.kerbs);
  const spec = generateSpec('MAGMASHOW', { palette: 'magma' }), track = buildTrack(spec.track);
  const world = buildMagmaWorld(buildMagmaLayout(track, spec.seed, () => -30), 'alto');
  const buffers = () => {
    const result: number[] = []; world.group.traverse(o => { if (o instanceof Points)
      for (const name of ['position', 'aSize', 'aAlpha']) result.push(...Array.from((o.geometry.getAttribute(name) as BufferAttribute).array)); });
    return JSON.stringify(result);
  };
  world.update(12.345); const expected = buffers(); world.update(42); world.update(0); world.update(12.345);
  check('eruption/smoke buffers are identical after backward seeks and repeated frames', expected === buffers());
  world.setPreset('ligero'); world.update(12.345); const light = buffers(); world.setPreset('alto'); world.update(12.345);
  check('quality changes restore the same particle trajectories and alpha budgets', light !== expected && buffers() === expected);
  const log = buildLogTrack(track);
  check('half-log has separate heartwood, bark and sealed cut edges', log.children.length === 3 &&
    log.children.every(o => o instanceof Mesh && (o.geometry.getAttribute('position') as BufferAttribute).array.every(Number.isFinite)));
  for (const group of [world.group, log]) group.traverse(o => { if (o instanceof Mesh || o instanceof Points) {
    o.geometry.dispose(); const mats = Array.isArray(o.material) ? o.material : [o.material]; mats.forEach(m => m.dispose()); } });
}
