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

export function testLogMagma(check: (label: string, ok: boolean, detail?: string) => void) {
  console.log('\nJungle half-log and volcanic Magma');
  let bowl = true, wider = true, geometry = true, clearance = true, deterministic = true, coverage = true, bounded = true;
  for (const archetype of ARCHETYPE_NAMES) {
    const spec = generateSpec('MAGMASHOW', { palette: 'magma', archetype, generator: 4 });
    const track = buildTrack(spec.track), terrain = buildTerrainHeightfield(track, PALETTES.magma.groundRelief);
    const before = JSON.stringify(simulate(spec).finishOrder);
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
    const world = buildMagmaWorld(layout, 'estandar');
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
  check('log and crater/flow geometry stays finite, indexed and within bounded budgets', geometry);
  check('volcanoes reconstruct deterministically with at least four safely placed mountains in all six grammars', deterministic && coverage);
  check('complete volcano geometry and eruption envelopes clear the track/camera corridor', clearance && bounded);
  check('Magma has lava terrain, ash and basalt; Jungle uses wood without racing kerbs',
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
