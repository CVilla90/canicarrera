/** Vite-only fork acceptance harness. Never enables g5 in the production app. */
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Cdp, evaluate, waitFor, freePort, waitForJson, waitForTarget, launchBrowser, resolveBrowser } from './run-browser-benchmark.mjs';

const args = new Map(process.argv.slice(2).map(a => { const [k, ...v] = a.replace(/^--/, '').split('='); return [k, v.join('=')]; }));
const output = resolve(args.get('output') || 'artifacts/acceptance/internal-fork');
const base = args.get('url') || 'http://127.0.0.1:5174/internal/fork-preview.html';
const profile = await mkdtemp(join(tmpdir(), 'canicarrera-fork-')), port = await freePort();
await mkdir(output, { recursive: true });
let child, browser, page;
try {
  child = launchBrowser(resolveBrowser(), port, profile, 'native');
  browser = await Cdp.connect((await waitForJson(`http://127.0.0.1:${port}/json/version`, 30000)).webSocketDebuggerUrl);
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
  page = await Cdp.connect((await waitForTarget(port, targetId)).webSocketDebuggerUrl);
  await page.call('Page.enable'); await page.call('Runtime.enable');
  const errors = [];
  page.socket.addEventListener('message', event => {
    const message = JSON.parse(String(event.data));
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') errors.push(message.params.args.map(a => a.value ?? a.description).join(' '));
  });
  const cases = [];
  for (const seed of (args.get('seeds') || 'FORK001,FORK002,FORK003,FORK004').split(',')) {
    const url = new URL(base); url.searchParams.set('seed', seed);
    await page.call('Page.navigate', { url: url.href });
    await waitFor(page, 'Boolean(window.__forkPreview?.timeline)', 60000, 'internal fork fixture');
    for (const [width, height] of [[1280, 720], [390, 844]]) {
      await page.call('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
      const result = await evaluate(page, `(() => {
        const p=window.__forkPreview,t=p.timeline;p.resize(${width},${height});
        const entries=t.summary.events.filter(e=>e.kind==='route-enter'),merges=t.summary.events.filter(e=>e.kind==='merge');
        const shot=t.splitShot;
        const times=[shot.start-.01,shot.start,(entries[0].t+entries.at(-1).t)/2,(entries.at(-1).t+merges[0].t)/2,
          merges[0].t,merges.at(-1).t,shot.end+.01];
        const expected=times.map(time=>JSON.stringify(t.sample(time,${width}/${height})));
        for(const fps of [30,60,120]) {
          for(let time=shot.start;time<Math.min(shot.start+1,shot.end);time+=1/fps)p.draw(time);
          times.slice().reverse().forEach((time,index)=>{if(JSON.stringify(t.sample(time,${width}/${height}))!==expected[times.length-index-1])throw Error('Cadence/reverse mismatch');});
        }
        const projection=[];let overlayOccludedSamples=0;
        for(let time=shot.start;time<shot.end;time+=.1) {
          const s=p.draw(time);p.camera.updateMatrixWorld();
          for(const m of s.marbles.filter(m=>shot.subjectIds.includes(m.id))) {
            const ndc=m.position.clone().project(p.camera);
            if(Math.abs(ndc.x)>=.94||Math.abs(ndc.y)>=.94||ndc.z<=-1||ndc.z>=1)throw Error('Clipped split racer');
            const depth=m.position.clone().applyMatrix4(p.camera.matrixWorldInverse).z;
            projection.push(.68/(-depth)*${height}/(2*Math.tan(p.camera.fov*Math.PI/360)));
            const panel=p.camera.getObjectByName('broadcast-panel');
            const bounds=Array.from({length:panel.geometry.attributes.position.count},(_,i)=>m.position.clone().fromBufferAttribute(panel.geometry.attributes.position,i).applyMatrix4(panel.matrixWorld).project(p.camera));
            if(ndc.x>Math.min(...bounds.map(v=>v.x))&&ndc.x<Math.max(...bounds.map(v=>v.x))&&ndc.y>Math.min(...bounds.map(v=>v.y))&&ndc.y<Math.max(...bounds.map(v=>v.y)))overlayOccludedSamples++;
          }
        }
        const before=performance.now();for(let i=0;i<120;i++)p.draw(shot.start+i/120);
        return {seed:p.spec.seed,width:${width},height:${height},times,buildMs:p.buildMs,traceBytes:t.byteLength,
          drawMeanMs:(performance.now()-before)/120,splitShot:shot,
          minMarblePixels:Math.min(...projection),maxMarblePixels:Math.max(...projection),
          overlayOccludedSamples,
          finishOrder:t.summary.finishOrder,routeEvents:[...entries,...merges],gpu:p.renderer.info.memory};
      })()`);
      if(result.overlayOccludedSamples) throw Error(`${seed}: ${result.overlayOccludedSamples} selected racer samples hidden by broadcast overlay`);
      const folder = join(output, `${seed}-${width}x${height}`); await mkdir(folder, { recursive: true });
      for (const [index, time] of result.times.entries()) {
        await evaluate(page, `window.__forkPreview.draw(${time})`);
        const { data } = await page.call('Page.captureScreenshot', { format: 'png' });
        await writeFile(join(folder, `frame-${index}.png`), Buffer.from(data, 'base64'));
      }
      await writeFile(join(folder, 'manifest.json'), JSON.stringify(result, null, 2)); cases.push(result);
      console.log(`${seed} ${width}x${height}: split ${(result.splitShot.end-result.splitShot.start).toFixed(2)} s, smallest racer ${result.minMarblePixels.toFixed(1)} px, overlay occlusions ${result.overlayOccludedSamples}, draw ${result.drawMeanMs.toFixed(2)} ms`);
    }
    await evaluate(page, 'window.__forkPreview.dispose()');
  }
  await writeFile(join(output, 'matrix.json'), JSON.stringify({ internalOnly: true, cases, errors }, null, 2));
  if (errors.length) throw Error(`${errors.length} browser errors`);
  console.log(`PASS: ${cases.length} internal fork cases, ${cases.length * 7} captures, no browser exceptions. ${output}`);
} finally {
  await page?.close(); await browser?.call('Browser.close').catch(() => {}); await browser?.close(); child?.kill();
  await rm(profile, { recursive: true, force: true }).catch(() => {});
}
