import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { simulate } from '../shared/sim.ts';
import { PALETTES } from '../shared/palette.ts';
import { LEGACY_ARCHETYPE_NAMES, PHYSICS } from '../shared/spec.ts';
import { buildRailwayLayout, RAILWAY } from '../client/scene/RailwayLayout.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { buildDesertMineTunnelLayout } from '../client/scene/SetPieceLayout.ts';
import { supportClearsCourse, type GPSample } from '../client/scene/GrandPrixLayout.ts';
import { surfaceFrame, ROAD_SAMPLE_SPACING, roadContactPosition } from '../client/scene/TrackPresentation.ts';

export function testRailway(check: (name: string, condition: boolean, detail?: string) => void) {
  console.log('\nDesert railway');
  check('desert uses flat-road contact without asphalt kerbs', PALETTES.desierto.trackStyle === 'road' && !PALETTES.desierto.kerbs);
  let safe = true, finite = true, mineSafe = true, railSafe = true, unchanged = true, total = 0;
  for (const archetype of [...LEGACY_ARCHETYPE_NAMES, 'circuito'] as const) {
    const spec = generateSpec('RAILWAY01', { palette: 'desierto', archetype, generator: 4 });
    const frozen = JSON.stringify(spec), before = simulate(spec), track = buildTrack(spec.track);
    const terrain = buildTerrainHeightfield(track, PALETTES.desierto.groundRelief);
    const mine = buildDesertMineTunnelLayout(track, spec.seed);
    const layout = buildRailwayLayout(track, terrain.heightAt, mine ? [mine.spectatorExclusion] : []);
    if (archetype === 'circuito') check('railway supports reconstruct deterministically',
      JSON.stringify(layout) === JSON.stringify(buildRailwayLayout(track, terrain.heightAt, mine ? [mine.spectatorExclusion] : [])));
    const count = Math.ceil(track.total / ROAD_SAMPLE_SPACING);
    const samples: GPSample[] = Array.from({ length: count + 1 }, (_, i) => {
      const s = i * track.total / count, f = surfaceFrame(track, s);
      return { s, centre: f.centre, right: f.right, up: f.up, forward: f.forward, kind: '', turn: 0, bridge: false };
    });
    safe &&= layout.supports.every(s => supportClearsCourse(s, samples));
    total += layout.supports.length;
    finite &&= layout.supports.every(s => [s.top, s.bottom, s.deck].every(p => [p.x, p.y, p.z].every(Number.isFinite)) &&
      s.bottom.y <= terrain.heightAt(s.bottom.x, s.bottom.z));
    if (mine) mineSafe &&= layout.supports.every(s =>
      Math.hypot(s.top.x - mine.centre.x, s.top.z - mine.centre.z) > mine.outerRadius);
    // The full rendered sphere, including extreme lane positions, clears steel.
    for (let s = 0; s <= track.total; s += 1) for (const theta of [-.95, 0, .95]) {
      const lateral = theta * (track.tubeRadius - PHYSICS.marbleRadius - .05);
      const p = roadContactPosition(track, s, lateral, PHYSICS.marbleRadius + .005);
      finite &&= [p.x, p.y, p.z].every(Number.isFinite);
      railSafe &&= Math.abs(lateral) + PHYSICS.marbleRadius < RAILWAY.railOffset - RAILWAY.railHalfWidth;
    }
    unchanged &&= JSON.stringify(spec) === frozen && JSON.stringify(simulate(spec)) === JSON.stringify(before);
  }
  check('railway columns and full beams clear every road and camera envelope', safe && total > 0, `${total} supports`);
  check('railway foundations and marble contacts are finite and grounded', finite);
  check('railway supports reserve the existing mine passage', mineSafe);
  check('full marble spheres clear both rails in all six track grammars', railSafe);
  check('railway decoration preserves expanded specs and race outcomes', unchanged);
}
