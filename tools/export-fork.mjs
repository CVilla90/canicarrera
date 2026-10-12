/** Actual internal MP4 proof. Public race/export UI remains unchanged. */
import { mkdir, mkdtemp, writeFile, rm, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Cdp, evaluate, waitFor, freePort, waitForJson, waitForTarget, launchBrowser, resolveBrowser } from './run-browser-benchmark.mjs';
const args = new Map(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=')]; }));
const output = resolve(args.get('output') || 'artifacts/acceptance/internal-fork-export'), seed = args.get('seed') || 'FORK007';
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(tmpdir(), 'canicarrera-fork-export-')), port = await freePort();
let child, browser, page;
try {
  child = launchBrowser(resolveBrowser(), port, profile, 'native');
  browser = await Cdp.connect((await waitForJson(`http://127.0.0.1:${port}/json/version`, 30000)).webSocketDebuggerUrl);
  await browser.call('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: output });
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
  page = await Cdp.connect((await waitForTarget(port, targetId)).webSocketDebuggerUrl);
  await page.call('Page.enable'); await page.call('Runtime.enable');
  const url = new URL(args.get('url') || 'http://127.0.0.1:5174/internal/fork-preview.html'); url.searchParams.set('seed', seed);
  await page.call('Page.navigate', { url: url.href });
  await waitFor(page, 'Boolean(window.__forkPreview?.timeline)', 60000, 'internal fixture boot');
  const spec = await evaluate(page, 'window.__forkPreview.spec');
  await evaluate(page, `(() => {window.__forkPreview.exportVideo().then(result=>window.__forkExport=result).catch(error=>window.__forkExportError=String(error));return true;})()`);
  await waitFor(page, 'Boolean(window.__forkExport || window.__forkExportError)', 240000, 'internal encoded video');
  const error = await evaluate(page, 'window.__forkExportError'); if (error) throw Error(error);
  const result = await evaluate(page, '(({references,...result})=>result)(window.__forkExport)');
  const refs = await evaluate(page, 'window.__forkExport.references.map(({frame,time})=>({frame,time}))');
  for (const [index, ref] of refs.entries()) {
    const data = await evaluate(page, `window.__forkExport.references[${index}].data`); ref.file = `reference-${ref.frame}.png`;
    await writeFile(join(output, ref.file), Buffer.from(data.split(',')[1], 'base64'));
  }
  const file = join(output, `internal-${seed}-1080p30.mp4`);
  let size = 0; for (let attempts = 0; attempts < 50; attempts++) {
    size = await stat(file).then(s => s.size).catch(() => 0); if (size === result.bytes) break;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  if (size !== result.bytes) throw Error('Incomplete internal MP4 download');
  await writeFile(join(output, 'internal-fork-export.json'), JSON.stringify({ internalOnly: true, spec, quality: '1080p30', file: { path: file, bytes: size }, ...result }, null, 2));
  await writeFile(join(output, 'encoded-references.json'), JSON.stringify(refs, null, 2));
  await writeFile(join(output, 'encoded-coverage.json'), JSON.stringify(result.coverage, null, 2));
  console.log(`PASS: internal ${seed}, ${result.frames} frames, ${refs.length} encoder-input references, ${size} bytes, ${(result.elapsedMs/1000).toFixed(1)} s export. ${output}`);
} finally {
  await page?.close(); await browser?.call('Browser.close').catch(() => {}); await browser?.close(); child?.kill();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
