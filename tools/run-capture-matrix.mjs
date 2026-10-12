/** Six real races in both aspects, reusing the shipped canvas capture path. */
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const args = new Map(process.argv.slice(2).map(a => {
  const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=')];
}));
const output = resolve(args.get('output') || args.get('output-dir') || 'artifacts/acceptance/camera-matrix');
const url = args.get('url') || 'http://127.0.0.1:5001/';
const allWorlds = args.has('all-worlds');
const fixtures = allWorlds ? ['neon','citrico','hielo','magma','bruma','arcade','jungla','desierto','glaciar','grandprix']
  .map(world => ['CAMERAALL01', world, world==='grandprix'||world==='desierto'?'circuito':'serpiente']) : [
  ['APEXGP04', 'grandprix', 'circuito'], ['APEXGP09', 'grandprix', 'circuito'],
  ['APEXGP12', 'grandprix', 'circuito'], ['JUNGLESHOW', 'jungla', 'descenso'],
  ['JUNGLE02', 'jungla', 'helice'], ['RAILWAY01', 'desierto', 'circuito'],
];
await mkdir(output, { recursive: true });
const results = [];
for (const [seed, world, track] of fixtures) for (const [aspect, width, height] of [['desktop',1280,720],['portrait',390,844]]) {
  const directory = join(output, `${allWorlds?world:seed}-${aspect}`);
  console.log(`Capturing ${seed} / ${world} / ${aspect}`);
  const parameters = ['tools/capture-apex.mjs', `--url=${url}`, `--seed=${seed}`, `--world=${world}`, `--track=${track}`,
    '--generator=4', `--width=${width}`, `--height=${height}`, '--times=cuts', '--overview=false',
    '--presentation-checks', `--output=${directory}`];
  const processResult = await new Promise((resolveResult, reject) => {
    const child = spawn(process.execPath, parameters, { windowsHide: true, stdio: ['ignore','pipe','pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', data => { stdout += data; }); child.stderr.on('data', data => { stderr += data; });
    child.on('error', reject); child.on('close', code => resolveResult({ code, stdout, stderr }));
  });
  await writeFile(join(output, `${allWorlds?world:seed}-${aspect}.log`), processResult.stdout + processResult.stderr);
  assert.equal(processResult.code, 0, `Capture failed: ${seed}/${aspect}; inspect its log.`);
  const manifest = JSON.parse(await readFile(join(directory,'manifest.json'),'utf8'));
  const parity = JSON.parse(await readFile(join(directory,'presentation-checks.json'),'utf8'));
  assert.equal(manifest.spec.seed, seed); assert.equal(manifest.spec.palette, world); assert.equal(manifest.spec.archetype, track);
  assert.equal(manifest.browserErrors.length, 0); assert.ok(manifest.traceBytes <= 8*1024*1024);
  const shots = manifest.cameraPlan.shots;
  for (let i=1;i<shots.length;i++) assert.equal(shots[i-1].endTime, shots[i].startTime, 'Camera timeline has a gap or overlap.');
  const inserts = shots.filter(s=>s.kind!=='chase');
  if (seed==='JUNGLESHOW') assert.ok(inserts.some(s=>s.waterFocus), 'Showcase waterfall reveal was lost.');
  if (seed==='APEXGP04') assert.ok(inserts.some(s=>s.kind==='trackside'), 'Showcase fixed pass-by was lost.');
  if (allWorlds) assert.ok(inserts.some(s=>s.kind==='trackside'), `${world}: no accepted fixed pass-by on the all-world showcase.`);
  const otherAspect = results.find(r=>r.seed===seed&&r.world===world);
  if (otherAspect) assert.deepEqual(manifest.cameraPlan, otherAspect.cameraPlan, 'Aspect changed deterministic shot selection.');
  results.push({ seed, world, track, aspect, width, height, directory, cameraPlan: manifest.cameraPlan,
    frames: manifest.captures.length, inserts: inserts.length, waterfall: inserts.some(s=>s.waterFocus),
    parity: parity.checks, cutChecks: parity.cutChecks, traceBytes: manifest.traceBytes,
    humanFullMotionReview: false, physicalDeviceCheck: false });
  await writeFile(join(output,'matrix.json'), JSON.stringify({ complete: results.length===fixtures.length*2, allWorlds, results },null,2));
}
console.log(JSON.stringify({ output, races: fixtures.length, cases: results.length,
  frames: results.reduce((sum,r)=>sum+r.frames,0), cutChecks: results.reduce((sum,r)=>sum+r.cutChecks.length,0) }));
