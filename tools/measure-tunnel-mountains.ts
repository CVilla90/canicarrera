/** Coverage report; an omitted optional passage is a valid outcome, not a failure. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { generateSpec } from '../shared/generator.ts';
import { buildTrack } from '../shared/track.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildTerrainHeightfield } from '../client/scene/TerrainLayout.ts';
import { buildDesertMineTunnelLayout, buildGlacierIceCaveLayout } from '../client/scene/SetPieceLayout.ts';
import { buildTunnelMountainLayout } from '../client/scene/TunnelMountainLayout.ts';

const output = resolve(process.argv.find(arg => arg.startsWith('--output='))?.slice(9) ?? 'artifacts/acceptance/tunnel-mountain-coverage.json');
const count = Number(process.argv.find(arg => arg.startsWith('--seeds='))?.slice(8) ?? 20);
const generator=Number(process.argv.find(arg=>arg.startsWith('--generator='))?.slice(12)??4);
if(generator!==4&&generator!==6)throw Error('--generator must be 4 or 6');
if (!Number.isSafeInteger(count) || count < 1 || count > 200) throw Error('--seeds must be 1–200');
const rows: { palette: string; archetype: string; seed: string; status: string; startS: number | null; endS: number | null;shoulderScale:number|null }[] = [];
for (const palette of ['desierto', 'glaciar'] as const) {
  const select = palette === 'desierto' ? buildDesertMineTunnelLayout : buildGlacierIceCaveLayout;
  for (const archetype of ['descenso', 'helice', 'guantelete', 'acantilado', 'serpiente', 'circuito'] as const) {
    for (let i = 1; i <= count; i++) {
      // Canonical link-safe seeds: browser/API normalization preserves these.
      const seed = `MOUNTAIN${String(i).padStart(3, '0')}`;
      const spec = generateSpec(seed, { palette, archetype, generator });
      const track = buildTrack(spec.track), terrain = buildTerrainHeightfield(track, PALETTES[palette].groundRelief);
      const shellOnly = select(track, seed), passage = select(track, seed, terrain.meshHeightAt);
      const mountain = passage && buildTunnelMountainLayout(track, passage, terrain.meshHeightAt);
      if (passage && (!mountain || mountain.foundations.some(p => p.y >= terrain.meshHeightAt(p.x, p.z) - 1))) {
        throw Error(`Unfounded passage ${palette}/${archetype}/${seed}`);
      }
      rows.push({ palette, archetype, seed, status: passage ? 'placed' : shellOnly ? 'mountain-does-not-fit' : 'no-safe-bore',
        startS: passage?.startS ?? null, endS: passage?.endS ?? null,shoulderScale:mountain?.shoulderScale??null });
    }
  }
}
const groups = [...new Set(rows.map(row => `${row.palette}/${row.archetype}`))].map(group => {
  const cases = rows.filter(row => `${row.palette}/${row.archetype}` === group);
  return { group, cases: cases.length, placed: cases.filter(row => row.status === 'placed').length,
    mountainDoesNotFit: cases.filter(row => row.status === 'mountain-does-not-fit').length,
    noSafeBore: cases.filter(row => row.status === 'no-safe-bore').length };
});
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, JSON.stringify({ generator, seedsPerGrammar: count, cases: rows.length,
  note: 'Omission is intentional. Shell-only placement is a diagnostic baseline, not a valid exposed tunnel.', groups, rows }, null, 2));
console.table(groups);
console.log(`Report: ${output}`);
