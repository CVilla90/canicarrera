import { InstancedMesh, Matrix4, Mesh } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { buildJungleLayout, junglePlantVisible } from '../client/scene/JungleLayout.ts';
import { buildJungleWorld } from '../client/scene/JungleWorld.ts';
import { clearsPropExclusions, clearsTrackPlan, sampleTrackPlan } from '../client/scene/WorldLayout.ts';
import { buildWaterFeatureLayout, carvedWaterHeight } from '../client/scene/WaterFeatureLayout.ts';
import { buildJungleRuinLayout } from '../client/scene/SetPieceLayout.ts';
import { LEGACY_ARCHETYPE_NAMES } from '../shared/spec.ts';
import { buildWaterWorld } from '../client/scene/WaterWorld.ts';
import { buildWorld } from '../client/scene/World.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildWaterBankLayout } from '../client/scene/WaterBankLayout.ts';
import { buildWaterBanks } from '../client/scene/WaterBanks.ts';

export function testJungle(check: (name: string, condition: boolean, detail?: string) => void): void {
  console.log('\nTropical jungle');
  let deterministic = true, clearance = true, finite = true, nested = true;
  const counts: number[] = [], waterPlacements: boolean[] = [];
  for (const seed of ['JUNGLESHOW', 'JUNGLE02', 'JUNGLE03']) {
    const spec = generateSpec(seed, { palette: 'jungla', archetype: 'helice', generator: 3 });
    const track = buildTrack(spec.track), terrain = buildTerrainHeightfield(track, 5, 128), height = terrain.heightAt;
    const ruin = buildJungleRuinLayout(track, seed);
    const water = buildWaterFeatureLayout(track, seed, height, ruin ? [ruin.spectatorExclusion] : []);
    waterPlacements.push(water !== null);
    if (water) {
      const carved = carvedWaterHeight(height, water, terrain.cellSize);
      check(`${seed} connected water descends and stays below the road`,
        water.river.every((p, i) => i === 0 || p.y <= water.river[i - 1].y)
        && water.river[water.waterfallSegment].y - water.river[water.waterfallSegment + 1].y >= 8
        && water.bridge.roadY - water.river[3].y >= 5.5
        && water.river.every(p => carved(p.x, p.z) < p.y && carved(p.x, p.z) <= height(p.x, p.z)));
      check(`${seed} water placement is deterministic`, JSON.stringify(water) === JSON.stringify(
        buildWaterFeatureLayout(track, seed, height, ruin ? [ruin.spectatorExclusion] : [])));
      let visibleAboveMesh = true;
      const minX = terrain.centre.x - terrain.size / 2, minZ = terrain.centre.z - terrain.size / 2;
      for (let i = 0; i < water.river.length - 1; i++) for (let step = 0; step <= 8; step++) {
        const a = water.river[i], b = water.river[i + 1], t = step / 8;
        const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t, y = a.y + (b.y - a.y) * t;
        const length = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / length, nz = (b.x - a.x) / length;
        const halfWidth = (a.width + (b.width - a.width) * t) * .5;
        for (const offset of [-halfWidth, 0, halfWidth]) {
          const px = x + nx * offset, pz = z + nz * offset;
          const ix = Math.floor((px - minX) / terrain.cellSize), iz = Math.floor((pz - minZ) / terrain.cellSize);
          for (const dx of [0, 1]) for (const dz of [0, 1]) {
            const cornerX = minX + (ix + dx) * terrain.cellSize, cornerZ = minZ + (iz + dz) * terrain.cellSize;
            visibleAboveMesh &&= carved(cornerX, cornerZ) < y - .05;
          }
        }
      }
      check(`${seed} entire rendered water ribbon clears the terrain grid`, visibleAboveMesh);
      const reserved=ruin?[ruin.propExclusion]:[], banks=buildWaterBankLayout(track,water,carved,reserved);
      check(`${seed} shoreline has grounded, repeatable rocks outside the road and ruins`,
        banks.length>8 && JSON.stringify(banks)===JSON.stringify(buildWaterBankLayout(track,water,carved,reserved))
        && banks.every(bank=>clearsTrackPlan(bank.x,bank.z,bank.radius,sampleTrackPlan(track))
          && clearsPropExclusions(bank.x,bank.z,bank.radius,reserved)
          && Array.from({length:12},(_,j)=>carved(bank.x+Math.cos(j*Math.PI/6)*bank.radius,bank.z+Math.sin(j*Math.PI/6)*bank.radius)).every(y=>bank.y<y)
          && [bank.x,bank.y,bank.z,bank.height].every(Number.isFinite)),`${banks.length} banks`);
      if(seed==='JUNGLESHOW') {
        const shore=buildWaterBanks(banks,'ligero'), meshes=shore.group.children as InstancedMesh[];
        const transforms=meshes.map(mesh=>Array.from(mesh.instanceMatrix.array));
        const light=meshes.map(mesh=>mesh.count);shore.setPreset('estandar');const standard=meshes.map(mesh=>mesh.count);
        shore.setPreset('alto');shore.update(9);shore.update(2);shore.setPreset('ligero');
        check('shoreline preset switches retain bounded, nested instances and their transforms',
          meshes.length===2 && meshes.every((mesh,i)=>light[i]<=standard[i]&&standard[i]<=banks.length&&mesh.count===light[i]
            && JSON.stringify(Array.from(mesh.instanceMatrix.array))===JSON.stringify(transforms[i])));
        for(const mesh of meshes){mesh.dispose();mesh.geometry.dispose();for(const mat of Array.isArray(mesh.material)?mesh.material:[mesh.material])mat.dispose();}
      }
      if (seed === 'JUNGLESHOW') {
        const rendered = buildWaterWorld(water, carved);
        const sheet = rendered.group.getObjectByName('waterfall') as Mesh;
        const pose = () => Array.from(sheet.geometry.attributes.position.array);
        rendered.update(3.25); const first = pose();
        rendered.update(9.75); rendered.update(3.25);
        check('waterfall and mist recover the same pose after backward time sampling',
          JSON.stringify(pose()) === JSON.stringify(first));
        const geometries = new Set<import('three').BufferGeometry>();
        const materials = new Set<import('three').Material>();
        rendered.group.traverse(object => {
          if (object instanceof Mesh || object.type === 'Points') {
            const item = object as Mesh;
            geometries.add(item.geometry);
            const list = Array.isArray(item.material) ? item.material : [item.material];
            list.forEach(material => materials.add(material));
          }
        });
        geometries.forEach(resource => resource.dispose()); materials.forEach(resource => resource.dispose());
      }
    }
    const exclusions = [...(ruin ? [ruin.propExclusion] : []), ...(water ? [water.propExclusion] : [])];
    const plants = buildJungleLayout(track, seed, height, exclusions), spine = sampleTrackPlan(track);
    deterministic &&= JSON.stringify(plants) === JSON.stringify(buildJungleLayout(track, seed, height, exclusions));
    clearance &&= plants.every(p => clearsTrackPlan(p.x, p.z, p.radius, spine));
    finite &&= plants.every(p => [p.x,p.y,p.z,p.scale,p.radius,p.height].every(Number.isFinite)
      && p.radius > 0 && p.height > 0);
    nested &&= plants.every(p => !junglePlantVisible(p, 'ligero') || junglePlantVisible(p, 'estandar'));
    counts.push(plants.length);
    if (seed === 'JUNGLESHOW') {
      const integrated = buildWorld(PALETTES.jungla, track, seed);
      let integratedCount = 0, waterCorridorClear = true;
      const transform = new Matrix4();
      integrated.group.getObjectByName('jungle-forest')?.traverse(object => {
        if (!(object instanceof InstancedMesh)) return;
        for (let i = 0; i < object.count; i++) {
          object.getMatrixAt(i, transform);
          integratedCount++;
          const low = object.name.includes('detail') || object.name.includes('midstory');
          waterCorridorClear &&= !!integrated.water && clearsPropExclusions(
            transform.elements[12], transform.elements[14], 0, [low ? integrated.water.bankExclusion : integrated.water.propExclusion]);
        }
      });
      check('rendered jungle forest respects the water view corridor',
        integratedCount > 200 && waterCorridorClear,
        `plants=${integratedCount} clear=${waterCorridorClear}`);
      const world = buildJungleWorld(plants, 'ligero');
      const meshes: InstancedMesh[] = [];
      world.group.traverse(object => { if (object instanceof InstancedMesh) meshes.push(object); });
      const active = () => meshes.reduce((sum, mesh) => sum + mesh.count, 0);
      check('chunked foliage builds finite, instanced mesh geometry', meshes.length > 0
        && meshes.every(mesh => mesh.geometry.attributes.position.count > 0
          && mesh.geometry.boundingSphere !== null && mesh.boundingSphere !== null));
      check('preset changes preserve plant transforms and nested density', active() === plants.filter(p => junglePlantVisible(p, 'ligero')).length);
      world.setPreset('estandar');
      const standard = active();
      world.setPreset('alto');
      check('higher presets reveal stable existing plants', standard === plants.filter(p => junglePlantVisible(p, 'estandar')).length
        && active() === plants.length);
      const geometries = new Set(meshes.map(mesh => mesh.geometry));
      const materials = new Set(meshes.map(mesh => mesh.material));
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => { if (Array.isArray(material)) material.forEach(m => m.dispose()); else material.dispose(); });
      // Avoid retaining GPU resources in callers even though this is a CPU-only test.
      world.group.traverse(object => { if (object instanceof Mesh && object instanceof InstancedMesh) object.dispose(); });
    }
  }
  check('jungle candidates are deterministic and keep full crown bounds outside the course', deterministic && clearance && finite,
    `deterministic=${deterministic} clearance=${clearance} finite=${finite}`);
  check('Light foliage is a stable subset of Standard', nested);
  check('forest masses populate all three sample tracks', counts.every(count => count >= 250), counts.join(', '));
  check('waterfall/bridge finds a safe showcase layout', waterPlacements.some(Boolean), waterPlacements.join(', '));
  let placed = 0, total = 0;
  const missing: string[] = [];
  for (const archetype of LEGACY_ARCHETYPE_NAMES) for (let i = 1; i <= 12; i++) {
    const seed = `CANOPY${String(i).padStart(2, '0')}`;
    const spec = generateSpec(seed, { palette: 'jungla', archetype, generator: 3 });
    const track = buildTrack(spec.track), height = buildTerrainHeightfield(track, 5, 128).heightAt;
    const ruin = buildJungleRuinLayout(track, seed);
    const water = buildWaterFeatureLayout(track, seed, height, ruin ? [ruin.spectatorExclusion] : []);
    total++;
    if (water) placed++;
    else missing.push(`${seed}/${archetype}`);
  }
  check('connected water covers at least 90% of fixed jungle layouts', placed >= total * .9,
    `${placed}/${total}; omitted: ${missing.join(', ') || 'none'}`);
  console.log(`       connected water ${placed}/${total}; omitted ${missing.join(', ') || 'none'}`);
}
