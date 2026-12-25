/** Tiers, live quality and the detailed scenery that Mid and High add. */
import { Vector3 } from 'three';
import { generateSpec } from '@shared/generator.ts';
import { buildTrack } from '@shared/track.ts';
import { PALETTES } from '@shared/palette.ts';
import type { PaletteName } from '@shared/spec.ts';
import { PRESETS } from '../client/render/presets.ts';
import { autoLivePlan, FrameWatch, livePlan, oneTierDown, SOFTER } from '../client/render/liveQuality.ts';
import { subPixel } from '../client/render/subPixel.ts';
import { SURFACE_MEAN } from '../client/render/surfaceTextures.ts';
import { JUNGLE_BOUNDS, type JungleLayer } from '../client/scene/JungleLayout.ts';
import { coverGeometry, plantGeometry, propModel, type CoverModel, type Detail } from '../client/scene/SceneryModels.ts';
import { blocks, buildCoverLayer, coverLayers, COVER_RADIUS, type CoverSite } from '../client/scene/GroundCoverLayout.ts';
import { grandPrixCoverSite } from '../client/scene/GrandPrixCover.ts';
import { buildGrandPrixLayout } from '../client/scene/GrandPrixLayout.ts';
import { distanceToTrackPlan, ORDINARY_PROP_TRACK_CLEARANCE, sampleTrackPlan } from '../client/scene/WorldLayout.ts';
import { CHANNEL_SHADOW_VERTICES, writeChannelShadow } from '../client/scene/TrackPresentation.ts';
import { buildWorld } from '../client/scene/World.ts';
import { existsSync } from 'node:fs';

type Check = (name: string, ok: boolean, detail?: string) => void;
const DETAILS: Detail[] = [0, 1, 2];

export async function testGraphicsTiers(check: Check): Promise<void> {
  const measured = { liveMs: { ligero: 3, estandar: 9, alto: 21 } }, full = 1920 * 1080;
  const auto = (...args: Parameters<typeof autoLivePlan>): string => { const plan = autoLivePlan(...args); return `${plan.presetId}@${plan.sharpness}`; };
  check('live auto picks the richest tier that keeps up', auto(measured, full) === 'estandar@1', auto(measured, full));
  check('a smaller canvas can afford a richer tier', auto(measured, full / 4) === 'alto@1', auto(measured, full / 4));
  check('a machine just short of Mid gets Mid slightly softer, not Low', auto({ liveMs: { ligero: 6, estandar: 18, alto: 60 } }, full) === `estandar@${SOFTER}`);
  check('a slow machine gets Low, an unmeasured one gets Mid',
    auto({ liveMs: { ligero: 15, estandar: 40, alto: 90 } }, full) === 'ligero@1' && auto(null, full) === 'estandar@1');
  check('a phone, where High is never measured, is never given High', auto({ liveMs: { ligero: 2, estandar: 3 } }, full / 3) === 'estandar@1');
  check('a live slowdown caps auto but not a deliberate choice',
    auto(measured, full / 4, 'estandar') === 'estandar@1' && livePlan('alto', { presetId: 'ligero', sharpness: 1 }).presetId === 'alto');
  const spots = Array.from({ length: 8 }, (_, i) => subPixel(i));
  check('blended draws spread evenly inside one pixel', spots.every(([x, y]) => Math.abs(x) <= .5 && Math.abs(y) <= .5)
    && [0, 1].every((axis) => Math.abs(spots.slice(0, 4).reduce((sum, spot) => sum + spot[axis], 0)) < 1e-9
      && new Set(spots.slice(0, 4).map((spot) => Math.floor((spot[axis] + .5) * 4))).size === 4));
  check('stepping down stops at Low', oneTierDown('alto') === 'estandar' && oneTierDown('ligero') === 'ligero');
  const watch = new FrameWatch(); let fired = 0;
  for (let i = 0; i < 400; i++) if (watch.push(i % 9 === 0 ? 90 : 16)) fired++;
  check('occasional hiccups never lower the quality', fired === 0);
  for (let i = 0; i < 90; i++) if (watch.push(31)) fired++;
  check('a race that stays slow does', fired >= 1);

  check('every surface photo High can ask for is in the app, with its credits',
    Object.keys(SURFACE_MEAN).every((name) => existsSync(`client/public/textures/${name}-color.webp`) && existsSync(`client/public/textures/${name}-relief.jpg`))
      && existsSync('client/public/textures/CREDITS.md'));

  // Replacement models must fit the space their layout reserved.
  const v = new Vector3(); let worst = '';
  for (const layer of Object.keys(JUNGLE_BOUNDS) as JungleLayer[]) for (const detail of DETAILS) for (let variant = 0; variant < 3; variant++) {
    const g = plantGeometry(layer, variant, detail), p = g.getAttribute('position'), bounds = JUNGLE_BOUNDS[layer];
    for (let i = 0; i < p.count; i++) if (Math.hypot(p.getX(i), p.getZ(i)) > bounds.radius || p.getY(i) > bounds.height || !Number.isFinite(p.getX(i)))
      worst = `${layer}/${variant}/${detail}: ${Math.hypot(p.getX(i), p.getZ(i)).toFixed(2)} wide, ${p.getY(i).toFixed(2)} high`;
    g.dispose();
  }
  check('detailed plants stay inside the space the jungle reserves', worst === '', worst);
  worst = '';
  for (const kind of ['dunes', 'shards', 'basalt'] as const) for (const detail of [1, 2] as Detail[]) {
    const g = propModel(kind, detail)!, p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i); const out = kind === 'shards' ? Math.abs(v.x) + Math.abs(v.y) + Math.abs(v.z) : v.length();
      if (out > 1.0001) worst = `${kind}/${detail} reaches ${out.toFixed(3)}`;
    }
    g.dispose();
  }
  check('detailed dunes, crystals and basalt stay inside the original shape', worst === '', worst);
  worst = '';
  for (const model of ['oak', 'shrub', 'fern', 'tuft', 'rock', 'crystals', 'scrub'] as CoverModel[]) for (const detail of [1, 2] as Detail[]) {
    const g = coverGeometry(model, 1, detail), p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) { const reach = Math.hypot(p.getX(i), p.getZ(i)); if (reach > COVER_RADIUS[model] * 1.45) worst = `${model}: ${reach.toFixed(2)}`; }
    g.dispose();
  }
  check('ground cover models match the size used to place them', worst === '', worst);

  for (const [world, archetype] of [['jungla', 'descenso'], ['desierto', 'circuito'], ['glaciar', 'descenso'], ['magma', 'descenso'], ['grandprix', 'circuito']] as [PaletteName, 'descenso' | 'circuito'][]) {
    const spec = generateSpec(`COVER-${world}`, { palette: world, archetype, generator: 6 }), track = buildTrack(spec.track);
    const gp = world === 'grandprix' ? buildGrandPrixLayout(track, spec) : undefined;
    const site: CoverSite = gp ? grandPrixCoverSite(track, gp) : buildWorld(PALETTES[world], track, spec.seed).coverSite!;
    const spine = sampleTrackPlan(track), middle = track.table.frameAt(track.total / 2).p, line = { ax: middle.x + 40, ay: middle.y + 1, az: middle.z, bx: middle.x, by: middle.y, bz: middle.z };
    let count = 0, bad = '', stable = true;
    for (const layer of coverLayers(world)) {
      const plants = buildCoverLayer({ ...site, sightlines: [line] }, layer, spec.seed); count += plants.length;
      const again = buildCoverLayer({ ...site, sightlines: [line] }, layer, spec.seed);
      stable &&= JSON.stringify(plants) === JSON.stringify(again) && plants.every((plant, i) => !i || plants[i - 1].rank <= plant.rank);
      for (const plant of plants) {
        const radius = COVER_RADIUS[layer.kind] * plant.scale, distance = distanceToTrackPlan(plant.x, plant.z, spine), tree = layer.kind === 'tree' || layer.kind === 'oak';
        if (Math.abs(distance - plant.distance) > 1e-6) bad = `${layer.kind} measured ${plant.distance.toFixed(2)} m from the course, really ${distance.toFixed(2)} m`;
        if (tree && distance < ORDINARY_PROP_TRACK_CLEARANCE + radius) bad = `${layer.kind} ${distance.toFixed(1)} m from the course`;
        if (tree && blocks(line, plant.x, plant.y, plant.z, radius, 12 * plant.scale)) bad = `${layer.kind} stands in a camera's view`;
        if (gp && distance < 2.6) bad = `${layer.kind} on the road`;
        // Raised courses: whatever grows underneath must end well below them.
        if (!gp && !tree && distance < 3) {
          const low = Math.min(...spine.map((p, i) => Math.hypot(p.x - plant.x, p.z - plant.z) < 4 ? track.table.frameAt(i * track.total / (spine.length - 1)).p.y : Infinity));
          if (plant.y + 1.9 * plant.scale > low - 1.3) bad = `${layer.kind} reaches the course from below`;
        }
      }
    }
    check(`${world}: ground cover is repeatable and clears course, cameras and facilities`, count > 60 && stable && bad === '', `${count} plants. ${bad}`);
  }
  {
    const track = buildTrack(generateSpec('SHADOW1', { palette: 'jungla', archetype: 'serpiente', generator: 6 }).track);
    const positions = new Float32Array(CHANNEL_SHADOW_VERTICES * 3), uvs = new Float32Array(CHANNEL_SHADOW_VERTICES * 2); let off = 0;
    for (const at of [0, .1, .37, .5, .82, 1]) for (const theta of [-1, -.3, 0, .6, 1.1]) {
      const s = track.total * at; writeChannelShadow(track, s, theta, positions, uvs);
      for (let i = 0; i < CHANNEL_SHADOW_VERTICES; i++) {
        // Distance from the course line at that vertex's own point along the course.
        const f = track.table.frameAt(Math.min(track.total, Math.max(0, s + (uvs[i * 2 + 1] * 2 - 1) * .465)));
        off = Math.max(off, Math.abs(Math.hypot(positions[i * 3] - f.p.x, positions[i * 3 + 1] - f.p.y, positions[i * 3 + 2] - f.p.z) - track.tubeRadius));
      }
    }
    check('a marble shadow lies on the bowl, just inside its surface', off < .03 && off > .01, `${off.toFixed(4)} m`);
  }
  check('Low adds no scenery of its own', PRESETS[0].detail === 0 && PRESETS.slice(1).every((preset) => preset.detail > 0));
}
