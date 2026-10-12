/** Internal analytical coverage and curation report, not browser/device acceptance. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PerspectiveCamera } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { generateSplitTrack } from '../shared/splitGenerator.ts';
import { scoreGraphRace } from '../shared/graphObservation.ts';
import { GraphPresentationTimeline } from '../client/scene/GraphPresentationTimeline.ts';

const output = resolve(process.argv.find(a => a.startsWith('--output='))?.slice(9) ?? 'artifacts/acceptance/internal-fork-coverage.json');
const count = Number(process.argv.find(a => a.startsWith('--seeds='))?.slice(8) ?? 200);
if (!Number.isSafeInteger(count) || count < 1 || count > 200) throw Error('--seeds must be 1–200');
const rows = [];
for (let i = 1; i <= count; i++) {
  const seed = `FORK${String(i).padStart(3, '0')}`, base = generateSpec(seed);
  const timeline = new GraphPresentationTimeline({ version: 2, generator: 5, seed, simSeed: seed, track: generateSplitTrack(seed), marbles: base.marbles });
  const shot = timeline.splitShot!;
  let portraitMinPixels = Infinity, landscapeMinPixels = Infinity;
  for (const [width, height] of [[1280, 720], [390, 844]]) {
    const camera = new PerspectiveCamera(60, width / height, .1, 1000);
    for (let t = shot.start; t < shot.end; t += .2) {
      const sample = timeline.sample(t, width / height); camera.position.copy(sample.camera.position); camera.quaternion.copy(sample.camera.quaternion);
      camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      for (const marble of sample.marbles.filter(m => shot.subjectIds.includes(m.id))) {
        const ndc = marble.position.clone().project(camera);
        if (Math.abs(ndc.x) >= .94 || Math.abs(ndc.y) >= .94 || ndc.z <= -1 || ndc.z >= 1) throw Error(`${seed}: split subject outside view`);
        const depth = -marble.position.clone().applyMatrix4(camera.matrixWorldInverse).z;
        const pixels = .68 / depth * height / (2 * Math.tan(Math.PI / 6));
        if (width > height) landscapeMinPixels = Math.min(landscapeMinPixels, pixels); else portraitMinPixels = Math.min(portraitMinPixels, pixels);
      }
    }
  }
  rows.push({ seed, metrics: timeline.summary.metrics, scored: scoreGraphRace(timeline.summary.metrics),
    readable: portraitMinPixels >= 7 && landscapeMinPixels >= 7,
    splitDuration: shot.end - shot.start, subjectIds: shot.subjectIds, portraitMinPixels, landscapeMinPixels,
    traceBytes: timeline.byteLength, finishOrder: timeline.summary.finishOrder });
  if (i % 25 === 0) console.log(`${i}/${count} analytical fork traces`);
}
const ranked = rows.filter(row => row.readable).sort((a, b) => b.scored.score - a.scored.score || a.seed.localeCompare(b.seed));
const result = { internalOnly: true, cases: count, allFinished: rows.every(row => row.metrics.allFinished),
  mixedRoutes: rows.filter(row => Object.values(row.metrics.routeUse).every(n => n > 0)).length,
  racesWithMergeInversions: rows.filter(row => row.metrics.mergeInversions > 0).length,
  readableCases: ranked.length,
  readabilityGate: 'Both 390x844 and 1280x720 selected contenders >=7 px; portrait HUD reserved. Internal analysis, not public curation.',
  portraitMinPixels: Math.min(...rows.map(row => row.portraitMinPixels)),
  landscapeMinPixels: Math.min(...rows.map(row => row.landscapeMinPixels)),
  smallPortraitCases: rows.filter(row => row.portraitMinPixels < 7).map(row => row.seed),
  topTen: ranked.slice(0, 10).map(row => row.seed), rows };
mkdirSync(dirname(output), { recursive: true }); writeFileSync(output, JSON.stringify(result, null, 2));
const { rows: _rows, ...summary } = result; console.log(JSON.stringify(summary, null, 2)); console.log(`Report: ${output}`);
