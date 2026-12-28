import { Group, Mesh, Vector3 } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildWorld } from '../client/scene/World.ts';
import { buildLogTrack } from '../client/scene/LogTrackWorld.ts';
import { buildTrackFurniture } from '../client/scene/TrackFurniture.ts';
import { buildCharacters } from '../client/scene/Characters.ts';
import { PresentationTimeline } from '../client/scene/PresentationTimeline.ts';
import { buildCameraPlan, shutterTimes, shotAt } from '../client/scene/CameraDirector.ts';
import { sceneShotValidator } from '../client/scene/VisibilityLayout.ts';

export function testWaterfallCamera(check: (name: string, condition: boolean, detail?: string) => void) {
  console.log('\nWaterfall camera integration');
  const spec = generateSpec('JUNGLESHOW', { palette: 'jungla', archetype: 'descenso', generator: 4 });
  const track = buildTrack(spec.track), palette = PALETTES.jungla;
  const world = buildWorld(palette, track, spec.seed, { preset: 'estandar' });
  const surface = new Group(); surface.name = 'track';
  surface.add(buildLogTrack(track));
  surface.add(buildTrackFurniture(track,palette));
  const cast = buildCharacters(palette, track, spec.seed, {
    exclusions: [...(world.setPiece ? [world.setPiece.spectatorExclusion] : []),...(world.water?[world.water.arcExclusion]:[])],
  });
  const timeline = new PresentationTimeline(spec, track);
  const validate = sceneShotValidator(timeline, [world.group, surface, cast.group], world.setPiece ? [world.setPiece.spectatorExclusion] : []);
  const plan = buildCameraPlan(timeline, validate, world.water);
  const reveal = plan.shots.find(s => s.waterFocus);
  check('real jungle geometry admits a waterfall reveal without bypassing visibility', Boolean(reveal), JSON.stringify(plan.rejected));
  if (reveal && world.water) {
    check('waterfall shot passes all four aspect and swept-path gates', validate(reveal));
    const lip = world.water.river[world.water.waterfallSegment], pool = world.water.river[world.water.waterfallSegment + 1];
    check('waterfall descends steeply into a connected pool', lip.y - pool.y >= 8 && Math.hypot(lip.x - pool.x, lip.z - pool.z) < 2);
    timeline.plan = plan;
    let finite = true, stable = true, cutSafe = true;
    for (const aspect of [16 / 9, 4 / 3, 9 / 16, 320 / 844]) {
      const time = (reveal.startTime + reveal.endTime) / 2;
      const expected = JSON.stringify(timeline.sample(time, aspect));
      for (const t of [reveal.endTime, 0, reveal.startTime, time]) {
        const sample = timeline.sample(t, aspect);
        finite &&= sample.camera.position.toArray().every(Number.isFinite) &&
          Math.abs(sample.camera.quaternion.length() - 1) < 1e-10;
      }
      stable &&= JSON.stringify(timeline.sample(time, aspect)) === expected;
      const position = timeline.sample(time, aspect).marbles[reveal.subjectIds[0]].position;
      finite &&= position.distanceTo(new Vector3(lip.x, lip.y, lip.z)) > 0;
    }
    for (const cut of [reveal.startTime, reveal.endTime]) for (const fps of [30, 60]) {
      const time = Math.floor(cut * fps - .1) / fps;
      cutSafe &&= shutterTimes(plan, time, 1 / fps, 8).every(t => shotAt(plan, t).id === shotAt(plan, time).id);
    }
    check('waterfall framing survives backward seeks in desktop and portrait', finite && stable);
    check('waterfall entry and exit never blend across an encoded shutter', cutSafe);
  }
  const geometries = new Set(), materials = new Set();
  for (const root of [world.group, surface, cast.group]) root.traverse(object => {
    if (object instanceof Mesh) {
      geometries.add(object.geometry);
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
      if ('isInstancedMesh' in object) (object as import('three').InstancedMesh).dispose();
    }
  });
  for (const g of geometries) (g as import('three').BufferGeometry).dispose();
  for (const m of materials) (m as import('three').Material).dispose();
}
