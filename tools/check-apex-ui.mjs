/** Bounded production HTTP/setup/replay/share gate, used by benchmark:browser. */
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkApexUi(page,browser,url,outputDir,{evaluate,waitFor,delay}) {
  const checks=[];
  const passed=name=>{checks.push(name);process.stdout.write(`  UI ok: ${name}\n`);};
  const origin=new URL(url).origin;
  const post=async body=>{
    const response=await fetch(`${origin}/api/race`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    return {status:response.status,body:await response.json()};
  };
  const boot=async address=>{
    await page.call('Page.navigate',{url:address});
    await waitFor(page,'Boolean(window.__canicarrera?.sim && window.__canicarrera?.isRunning)',120000,'APEX production boot');
  };
  const state=()=>evaluate(page,`({spec:window.__canicarrera.spec,billboard:window.__canicarrera.billboard,theme:JSON.parse(localStorage.getItem('canicarrera.audio.v1')).theme})`);
  const click=async pattern=>{
    await waitFor(page,`Array.from(document.querySelectorAll('button')).some(b=>!b.disabled && (new RegExp(${JSON.stringify(pattern)},'i').test(b.textContent.trim()) || new RegExp(${JSON.stringify(pattern)},'i').test(b.title)))`,10000,`enabled ${pattern} button`);
    const found=await evaluate(page,`(() => {
      const re=new RegExp(${JSON.stringify(pattern)},'i');
      const button=Array.from(document.querySelectorAll('button')).find(b=>re.test(b.textContent.trim())||re.test(b.title)||re.test(b.getAttribute('aria-label')||''));
      if(!button||button.disabled)return false;button.click();return true;
    })()`);
    assert.ok(found,`Missing enabled button: ${pattern}`);await delay(100);
  };
  const world=()=>evaluate(page,`document.querySelector('input[name="race-world"]:checked').value`);
  const select=async (id,value)=>{
    // The worlds are pictures over radio buttons; the rest are native lists.
    if(id==='race-world') {
      await evaluate(page,`(() => {const e=document.querySelector('input[name="race-world"][value="'+${JSON.stringify(value)}+'"]');if(!e)throw Error('Missing world');e.click();})()`);
      await delay(80);assert.equal(await world(),value);return;
    }
    await evaluate(page,`(() => {const e=document.getElementById(${JSON.stringify(id)});if(!e)throw Error('Missing select');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await delay(80);
  };
  try {
    const index=await fetch(origin),html=await index.text();
    assert.equal(index.headers.get('cache-control'),'no-store');
    assert.match(html,/\/assets\/index-[^" ]+\.js/);
    const asset=await fetch(new URL(html.match(/src="([^"]+\.js)"/)[1],origin));
    assert.match(asset.headers.get('cache-control'),/immutable/);
    passed('built HTML and immutable hashed assets are served by production');

    const fixtures=[...JSON.parse(await readFile(new URL('../tests/fixtures/apex-v3-matrix.json',import.meta.url),'utf8')),
      ...JSON.parse(await readFile(new URL('../tests/fixtures/public-race-matrix.json',import.meta.url),'utf8'))];
    for(const fixture of fixtures) {
      const result=await post({seed:fixture.seed,...fixture.options});assert.equal(result.status,200);
      assert.deepEqual(result.body.spec,fixture.spec);assert.deepEqual(result.body.metrics,fixture.metrics);
    }
    passed('all 20 frozen legacy/public specs and metrics reproduce over HTTP');
    for(const body of [{generator:5},{generator:'4'},{generator:3,archetype:'circuito'},{palette:'missing'},{archetype:'missing'}])
      assert.equal((await post(body)).status,400);
    passed('HTTP rejects invalid versions, worlds, tracks and incompatible Circuit');

    await browser.call('Browser.grantPermissions',{origin,permissions:['clipboardReadWrite','clipboardSanitizedWrite']});
    // Exercise a known Circuit independently of the requested export fixture.
    const decorated=new URL(url);
    for(const [key,value] of [['c','APEXGP04'],['world','grandprix'],['track','circuito'],['g','4']])decorated.searchParams.set(key,value);
    decorated.searchParams.set('music','magma');decorated.searchParams.set('billboard','APEX QA');
    for(const [key,value] of [['billboardFrame','#123456'],['billboardBoard','#223344'],['billboardFont','#fefefe']])decorated.searchParams.set(key,value);
    await boot(decorated.href);const initial=await state();
    const server=await post({seed:initial.spec.seed,palette:'grandprix',archetype:'circuito',generator:4});
    assert.deepEqual(initial.spec,server.body.spec);assert.equal(initial.theme,'magma');assert.equal(initial.billboard.text,'APEX QA');
    passed('production seeded Circuit matches HTTP with billboard and music');
    await click('^copiar enlace$|^copy link$');
    const copied=await evaluate(page,'navigator.clipboard.readText()');
    assert.equal(new URL(copied).searchParams.get('g'),'4');
    await boot(copied);assert.deepEqual(await state(),initial);
    passed('real clipboard link reload preserves spec, music and all billboard colors');

    await evaluate(page,`window.__canicarrera.sim.advanceTo(window.__canicarrera.timeline.summary.videoDuration)`);
    await waitFor(page,`Array.from(document.querySelectorAll('button')).some(b=>/^(repetir|replay)$/i.test(b.textContent.trim()))`,10000,'replay button');
    await click('^repetir$|^replay$');
    assert.ok(await evaluate(page,`window.__canicarrera.sim.time<3`));assert.deepEqual(await state(),initial);
    passed('results Replay restarts time and preserves race/presentation');

    await page.call('Network.enable');
    await page.call('Network.setBlockedURLs',{urls:[`${origin}/api/race`]});
    await boot(copied);assert.deepEqual(await state(),initial);
    await page.call('Network.setBlockedURLs',{urls:[]});
    passed('blocked API falls back locally to the exact same Circuit spec and presentation');
    for(const query of ['?c=APEXGP04&world=grandprix&track=circuito&g=3','?c=APEXGP04&g=99']) {
      await page.call('Page.navigate',{url:origin+query});
      await waitFor(page,`/opciones de carrera no compatibles|unsupported race options/i.test(document.body.innerText)`,15000,'invalid link error');
      assert.equal(await evaluate(page,'Boolean(window.__canicarrera?.sim)'),false);
    }
    passed('invalid browser links show an error rather than a replacement race');

    for(const width of [1280,320]) {
      await page.call('Emulation.setDeviceMetricsOverride',{width,height:width===320?740:720,deviceScaleFactor:1,mobile:false});
      await boot(url);
      await click('nueva carrera|new race');
      await waitFor(page,`Boolean(document.getElementById('race-world'))`,10000,'manual setup');
      assert.equal(await evaluate(page,`document.querySelector('[role="dialog"] [role="switch"]').getAttribute('aria-checked')`),'false');
      await select('race-world','grandprix');assert.equal(await evaluate(page,`document.getElementById('race-track').value`),'circuito');
      await select('race-world','desierto');assert.equal(await evaluate(page,`document.getElementById('race-track').value`),'circuito');
      await select('race-track','');await select('race-world','jungla');await select('race-world','grandprix');
      assert.equal(await evaluate(page,`document.getElementById('race-track').value`),'');
      await select('race-track','helice');await select('race-world','desierto');await select('race-world','jungla');await select('race-world','grandprix');
      assert.equal(await evaluate(page,`document.getElementById('race-track').value`),'helice');
      await select('race-track','circuito');await select('race-music','desierto');
      const bounds=await evaluate(page,`(() => {const e=document.querySelector('[role="dialog"]'),b=e.getBoundingClientRect();return {left:b.left,right:b.right,width:innerWidth};})()`);
      assert.ok(bounds.left>=0&&bounds.right<=bounds.width+1);
      await writeFile(join(outputDir,`setup-${width}.png`),Buffer.from((await page.call('Page.captureScreenshot',{format:'png'})).data,'base64'));
      await click('^cancelar$|^cancel$');assert.equal(await evaluate(page,`Boolean(document.getElementById('race-world'))`),false);
      await click('nueva carrera|new race');
      await select('race-world','grandprix');await select('race-music','desierto');
      const oldSeed=(await state()).spec.seed;
      await click('^iniciar carrera$|^start race$');
      await waitFor(page,`window.__canicarrera?.spec?.seed!==${JSON.stringify(oldSeed)} && window.__canicarrera?.isRunning`,120000,'configured race');
      const configured=await state();assert.equal(configured.spec.palette,'grandprix');assert.equal(configured.spec.archetype,'circuito');
      assert.equal(configured.spec.generator,10);assert.equal(configured.theme,'desierto');assert.equal(configured.billboard,null);
      passed(`${width}px setup: GP default, explicit Random/legacy choices, Cancel, and configured start`);
      await click('nueva carrera|new race');
      assert.deepEqual(await evaluate(page,`[...document.querySelectorAll('input[name="race-world"]')].map(o=>o.value)`),['','space','selvaoscura','jungla','desierto','glaciar','magma','grandprix']);
      await select('race-world','space');await select('race-track','bifurcacion');await select('race-music','magma');
      const beforeBranch=(await state()).spec.seed;await click('^iniciar carrera$|^start race$');
      await waitFor(page,`window.__canicarrera?.spec?.seed!==${JSON.stringify(beforeBranch)} && window.__canicarrera?.isRunning`,120000,'configured public branch');
      const branch=await state();assert.equal(branch.spec.version,6);assert.equal(branch.spec.generator,11);assert.equal(branch.spec.archetype,'bifurcacion');assert.equal(branch.spec.palette,'space');
      await click('^copiar enlace$|^copy link$');const branchLink=await evaluate(page,'navigator.clipboard.readText()');
      assert.equal(new URL(branchLink).searchParams.get('g'),'11');
      await boot(branchLink);assert.deepEqual(await state(),branch);
      await page.call('Network.setBlockedURLs',{urls:[`${origin}/api/race`]});await boot(branchLink);assert.deepEqual(await state(),branch);
      await page.call('Network.setBlockedURLs',{urls:[]});
      passed(`${width}px public Space branch: setup, versioned clipboard replay and exact offline fallback`);
    }
    await page.call('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
    await boot(url);
    await click('carrera automática desactivada|auto next race off');
    const oldSeed=(await state()).spec.seed;await click('nueva carrera|new race');
    await waitFor(page,`window.__canicarrera?.spec?.seed!==${JSON.stringify(oldSeed)} && window.__canicarrera?.isRunning`,120000,'one-click random race');
    assert.equal(await evaluate(page,`Boolean(document.getElementById('race-world'))`),false);
    passed('Auto Next on keeps New Race as one-click random generation');
    await click('^elegir mapa$|^choose map$');
    await waitFor(page,`Boolean(document.getElementById('race-world'))`,10000,'map menu with Auto Next on');
    assert.ok(await evaluate(page,`[...document.querySelectorAll('input[name="race-world"] ~ img')].every(i=>i.complete&&i.naturalWidth>0)`));
    await evaluate(page,`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}))`);await delay(150);
    assert.equal(await evaluate(page,`Boolean(document.getElementById('race-world'))`),false);
    passed('Choose Map opens the setup with Auto Next on, with its pictures, and Escape closes it');
    const beforeFailure=await state();
    await evaluate(page,`(() => {const original=window.fetch;window.fetch=async(...args)=>{
      if(String(args[0])==='/api/race'){window.fetch=original;return new Response(JSON.stringify({error:'race_unavailable'}),{status:422,headers:{'content-type':'application/json'}});}return original(...args);};})()`);
    await click('nueva carrera|new race');
    await waitFor(page,`Boolean(document.querySelector('[role="alert"]'))`,10000,'readability failure notice');
    assert.deepEqual(await state(),beforeFailure);
    assert.ok(await evaluate(page,`Boolean(window.__canicarrera.snapshot()) && !/creando|creating/i.test(document.querySelector('[role="alert"]').textContent)`));
    await click('^cerrar$|^close$');
    passed('unavailable branch generation shows a recoverable notice and preserves the previous race');
    const introLink=new URL(url);introLink.searchParams.set('intro','1');await boot(introLink.href);
    assert.equal(await evaluate(page,'window.__canicarrera.lead'),5);assert.equal(new URL(await evaluate(page,'location.href')).searchParams.get('intro'),'1');
    await boot(url);assert.equal(await evaluate(page,'window.__canicarrera.lead'),0);
    passed('the marbles introduction shows only when the link asks for it');
    // Return to the requested export fixture, with auto-next disabled on reload.
    await boot(url);
    return {checks,copiedLink:copied,exportSpec:(await state()).spec};
  } finally {
    await page.call('Network.setBlockedURLs',{urls:[]}).catch(()=>{});
    await writeFile(join(outputDir,'apex-ui-checks.json'),JSON.stringify({checks},null,2));
  }
}
