/** Same-page production lifecycle gate. No alternate renderer or simulated export. */
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function checkApexLifecycle(page,browser,directory,helpers) {
  const {evaluate,waitFor,delay,runUiExport,quality,audio,genreControl,serverUrl,rounds=8}=helpers;
  const report={checks:[],rounds:[],performance:[],exports:[],errors:[]};
  const save=()=>writeFile(join(directory,'lifecycle.json'),JSON.stringify(report,null,2));
  const pass=async name=>{report.checks.push(name);console.log(`  Lifecycle ok: ${name}`);await save();};
  const click=async pattern=>{
    assert.ok(await evaluate(page,`(() => {const b=[...document.querySelectorAll('button')].find(b=>!b.disabled&&b.getClientRects().length&&(new RegExp(${JSON.stringify(pattern)},'i').test((b.textContent||'').trim())||new RegExp(${JSON.stringify(pattern)},'i').test(b.title)));if(!b)return false;b.click();return true;})()`),`Missing ${pattern}`);
    await delay(150);
  };
  const snapshot=()=>evaluate(page,`(() => {const r=window.__canicarrera;r.stop();r.draw();return {
    memory:{...r.renderer.info.memory},programs:r.renderer.info.programs.length,
    cameraChildren:r.camera.children.length,cameraObjects:r.camera.children.map(o=>o.name).sort(),sceneChildren:r.scene.children.length,
    spec:JSON.stringify(r.spec),billboard:r.billboard,preset:r.renderPreset.id,
    width:r.renderer.domElement.width,height:r.renderer.domElement.height,ratio:r.renderer.getPixelRatio(),
    exporting:r.exporting,time:r.sim.time,contextLost:r.isContextLost,resources:window.__lifecycleResources};})()`);
  // The rounds before switch tiers, which leaves the uploads of each tier behind.
  // A rebuilt context holds only the tier in use, so it may own less, never more.
  const noMore=(now,limit,message)=>{for(const key of Object.keys(now))assert.ok(now[key]<=limit[key],`${message}: ${key} ${now[key]} > ${limit[key]}`);};
  const gc=async()=>{await page.call('HeapProfiler.collectGarbage');await delay(100);};
  const errors=event=>{const m=JSON.parse(String(event.data));if(m.method==='Runtime.exceptionThrown')report.errors.push(m.params.exceptionDetails);};
  page.socket.addEventListener('message',errors);
  try {
    await click('^cerrar$|^close$');
    // Reopen the actual chooser to obtain the application's own preset objects.
    await evaluate(page,`(() => {const r=window.__canicarrera;r.stop();r.sim.advanceTo(r.timeline.summary.videoDuration);r.lastSnapshotAt=0;r.updateVisuals(0);})()`);
    await waitFor(page,`[...document.querySelectorAll('button')].some(b=>/^(exportar mp4|export mp4)$/i.test(b.textContent.trim()))`,10000,'results');
    await click('^exportar mp4$|^export mp4$');
    if(await evaluate(page,`[...document.querySelectorAll('button')].some(b=>/opciones avanzadas|advanced options/i.test(b.textContent)&&b.getAttribute('aria-expanded')==='false')`))await click('opciones avanzadas|advanced options');
    const presets={};
    for(const [id,label] of [['ligero','^(bajo|low)'],['alto','^(alto|high)'],['estandar','^(medio|mid)']]) {
      await click(label);presets[id]=await evaluate(page,'window.__canicarrera.renderPreset');assert.equal(presets[id].id,id);
    }
    await click('^cerrar$|^close$');
    const original=await evaluate(page,`(() => {const r=window.__canicarrera;r.stop();window.__lifecycleSnapshot=r.onSnapshot;r.onSnapshot=null;return {spec:r.spec,billboard:r.billboard};})()`);
    const specs=[original.spec];
    const fixtures=[
      {seed:'ANALYSISF1',palette:'jungla',archetype:'serpiente',generator:3},
      {seed:'ANALYSISF1',palette:'neon',archetype:'serpiente',generator:3},
      {seed:'MOUNTAINCIRCUITO',palette:'desierto',archetype:'circuito',generator:4},
      {seed:'MOUNTAINDESCENSO',palette:'glaciar',archetype:'descenso',generator:4},
      {seed:'SPACESHOW',palette:'space',archetype:'descenso',generator:6},
      {seed:'MAGMASHOW',palette:'magma',archetype:'descenso',generator:6},
      {seed:'FORK007',palette:'space',archetype:'bifurcacion',generator:5},
      {seed:'FORK007',palette:'jungla',archetype:'bifurcacion',generator:5},
      {seed:'FORK007',palette:'magma',archetype:'bifurcacion',generator:5},
      {seed:'FORK007',palette:'desierto',archetype:'bifurcacion',generator:5},
      {seed:'FORK007',palette:'glaciar',archetype:'bifurcacion',generator:5},
      {seed:'FORK007',palette:'grandprix',archetype:'bifurcacion',generator:5},
    ];
    for(const fixture of fixtures) {
      const response=await fetch(new URL('/api/race',serverUrl),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(fixture)});
      assert.ok(response.ok,`${fixture.palette}: ${await response.clone().text()}`);specs.push((await response.json()).spec);
    }
    report.specs=specs;
    await evaluate(page,`window.__lifecycleConfig=${JSON.stringify({presets,original})}`);
    const load=async spec=>evaluate(page,`(() => {const r=window.__canicarrera;r.stop();r.load(${JSON.stringify(spec)},{billboard:window.__lifecycleConfig.original.billboard});r.setPixelRatio(1);r.setSize(1280,720);r.restart();for(let i=0;i<120;i++) {r.sim.advanceTo(i/60);r.updateVisuals(1/60);}r.draw();
      if(!r.graph&&r.spec.palette==='desierto'&&!r.world?.group.getObjectByName('desert-ridge-with-passage'))throw Error('Desert lifecycle fixture lost its actual mountain passage');
      if(!r.graph&&r.spec.palette==='glaciar'&&!r.world?.group.getObjectByName('glacier-mountain-with-passage'))throw Error('Glacier lifecycle fixture lost its actual mountain passage');
    })()`);
    const presetCycle=async()=>evaluate(page,`(() => {const r=window.__canicarrera,before={time:r.sim.time,spec:JSON.stringify(r.spec),billboard:JSON.stringify(r.billboard),camera:r.camera.position.toArray()};
      for(const p of Object.values(window.__lifecycleConfig.presets)){r.setRenderPreset(p);r.draw();}
      if(r.sim.time!==before.time||JSON.stringify(r.spec)!==before.spec||JSON.stringify(r.billboard)!==before.billboard||JSON.stringify(r.camera.position.toArray())!==JSON.stringify(before.camera))throw Error('Preset switch changed race/presentation');
      r.restart();if(r.sim.time!==0)throw Error('Restart did not rewind');r.draw();})()`);
    for(let round=0;round<rounds;round++) {
      for(const spec of specs){await load(spec);await presetCycle();}
      await load(original.spec);await gc();
      const state=await snapshot();state.dom=await page.call('Memory.getDOMCounters');report.rounds.push({round,...state});
      assert.deepEqual(state.cameraObjects,['broadcast-overlay','video-attribution-outro'],'Camera must own exactly one of each pixel overlay');
      if(round>1){assert.deepEqual(state.memory,report.rounds[1].memory,'GPU resource count grew after warm-up');assert.equal(state.programs,report.rounds[1].programs);assert.equal(state.cameraChildren,2);assert.deepEqual(state.cameraObjects,report.rounds[1].cameraObjects);assert.equal(state.sceneChildren,report.rounds[1].sceneChildren);}
      if(round>1&&state.resources)assert.deepEqual(state.resources,report.rounds[1].resources,'Native GPU/encoder/port/RAF resources grew');
      if(round>1)assert.equal(state.dom.jsEventListeners,report.rounds[1].dom.jsEventListeners,'DOM listener count grew');
      await save();console.log(`  Lifecycle round ${round}: ${JSON.stringify(state.memory)}`);
    }
    await pass(`${specs.length*rounds} alternating world/variant loads plus baseline returns and ${specs.length*rounds*4} real preset switches plateau after warm-up`);

    // CPU visual update + synchronized complete GPU frame; no PNG readback in timing.
    for(const id of ['ligero','estandar','alto']) {
      await evaluate(page,`(() => {const r=window.__canicarrera;r.setRenderPreset(window.__lifecycleConfig.presets.${id});r.restart();window.__timing=[];})()`);
      for(let batch=0;batch<6;batch++)await evaluate(page,`(() => {const r=window.__canicarrera,gl=r.renderer.getContext();r.renderer.info.autoReset=false;
        for(let i=0;i<60;i++){r.sim.advanceTo(r.sim.time+1/60);const t=performance.now();r.updateVisuals(1/60);const cpu=performance.now()-t;r.renderer.info.reset();const d=performance.now();r.draw();gl.finish();window.__timing.push({cpu,draw:performance.now()-d,calls:r.renderer.info.render.calls,triangles:r.renderer.info.render.triangles});}r.renderer.info.autoReset=true;})()`);
      const samples=await evaluate(page,'window.__timing.slice(60)');
      const percentile=(key,p)=>samples.map(s=>s[key]).sort((a,b)=>a-b)[Math.floor((samples.length-1)*p)];
      report.performance.push({preset:id,width:1280,height:720,samples:samples.length,cpuMedian:percentile('cpu',.5),cpuP95:percentile('cpu',.95),drawMedian:percentile('draw',.5),drawP95:percentile('draw',.95),maxCalls:Math.max(...samples.map(s=>s.calls)),maxTriangles:Math.max(...samples.map(s=>s.triangles))});await save();
    }
    await pass('Light/Standard/High synchronized GPU and visual CPU timings recorded at 1280x720');
    await evaluate(page,`window.__canicarrera.setRenderPreset(window.__lifecycleConfig.presets.estandar)`);
    report.shadowCost=[];
    for(const enabled of [true,false,true]) {
      const measurement=await evaluate(page,`(async () => {const r=window.__canicarrera;r.restart();
        const light=r.scene.getObjectByName('world-key-light');light.castShadow=${enabled};r.renderer.shadowMap.enabled=${enabled};r.renderer.shadowMap.needsUpdate=${enabled};
        const gl=r.renderer.getContext(),ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'),samples=[];
        for(let i=0;i<90;i++) {r.sim.advanceTo(i/60);r.updateVisuals(1/60);
          const q=ext?gl.createQuery():null;if(q)gl.beginQuery(ext.TIME_ELAPSED_EXT,q);
          const start=performance.now();r.draw();const cpu=performance.now()-start;if(q)gl.endQuery(ext.TIME_ELAPSED_EXT);
          let gpu=null;
          if(q){const deadline=performance.now()+5000;while(!gl.getQueryParameter(q,gl.QUERY_RESULT_AVAILABLE)){if(performance.now()>deadline)throw Error('GPU query timeout');await new Promise(resolve=>setTimeout(resolve,1));}
            if(!gl.getParameter(ext.GPU_DISJOINT_EXT))gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);}
          if(i>=15)samples.push({cpu,gpu});
        }r.syncSunShadows();return {enabled:${enabled},timerQuery:!!ext,samples};})()`);
      report.shadowCost.push(measurement);await save();
    }
    report.allocation=await evaluate(page,`(() => {const r=window.__canicarrera,geometries=new Set(),textures=new Set(),buffers=new Set();let bytes=0,textureBytes=0;
      r.scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const a of [o.instanceMatrix,o.instanceColor])if(a&&!buffers.has(a.array)){buffers.add(a.array);bytes+=a.array.byteLength;}
        for(const m of o.material?(Array.isArray(o.material)?o.material:[o.material]):[])for(const v of Object.values(m))if(v?.isTexture)textures.add(v);});
      for(const g of geometries)for(const a of [...Object.values(g.attributes),g.index].filter(Boolean)) {const array=a.array??a.data?.array;if(array&&!buffers.has(array)){buffers.add(array);bytes+=array.byteLength;}}
      for(const t of textures){const i=t.image;if(i?.width&&i?.height)textureBytes+=i.width*i.height*4*(t.generateMipmaps?4/3:1);}
      return {sceneGeometryAndInstanceBytes:bytes,materialTextureBytesRGBA8WithMips:textureBytes,excludes:'environment, shadow depth map and PostFX render targets'};})()`);
    await pass('static-shadow on/off/on GPU timer queries and scene allocation estimates recorded');
    await load(original.spec);await gc();const beforeContext=await snapshot();
    await evaluate(page,`(() => {const r=window.__canicarrera;window.__loseContext=r.renderer.getContext().getExtension('WEBGL_lose_context');if(!window.__loseContext)throw Error('No context loss extension');window.__loseContext.loseContext();})()`);
    await waitFor(page,'window.__canicarrera.isContextLost',10000,'context loss');
    await delay(250);await evaluate(page,'window.__loseContext.restoreContext()');
    await waitFor(page,'!window.__canicarrera.isContextLost && window.__canicarrera.isRunning',20000,'context restoration');
    // WebGL uploads are lazy. Compare the same warm-up poses as load(), not a
    // cold countdown frame to the already uploaded baseline's entire sweep.
    await evaluate(page,`(() => {const r=window.__canicarrera;r.stop();r.restart();for(let i=0;i<120;i++){r.sim.advanceTo(i/60);r.updateVisuals(1/60);r.draw();}})()`);
    await gc();const restored=await snapshot();
    assert.equal(restored.spec,beforeContext.spec);assert.deepEqual(restored.billboard,beforeContext.billboard);assert.equal(restored.preset,'estandar');assert.equal(restored.cameraChildren,2);assert.deepEqual(restored.cameraObjects,beforeContext.cameraObjects);noMore(restored.memory,beforeContext.memory,'Context rebuild');
    report.context={before:beforeContext,after:restored};await pass('real WEBGL_lose_context rebuild preserves spec, preset, billboards and resource counts');
    await evaluate(page,'window.__canicarrera.onSnapshot=window.__lifecycleSnapshot;window.__canicarrera.start()');
    const secondDir=join(directory,'second-export');await mkdir(secondDir,{recursive:true});
    await browser.call('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:secondDir,eventsEnabled:true});
    report.exports.push(await runUiExport(page,{quality,audio,genreControl,downloadDir:secondDir,seed:original.spec.seed,timeoutMs:900000}));
    await writeFile(join(secondDir,'export-recovery.json'),JSON.stringify({spec:original.spec,quality,file:report.exports[0].file},null,2));
    await gc();report.afterSecondExport=await snapshot();
    assert.equal(report.afterSecondExport.exporting,false);assert.equal(report.afterSecondExport.width,1280);assert.equal(report.afterSecondExport.height,720);assert.equal(report.afterSecondExport.cameraChildren,2);assert.deepEqual(report.afterSecondExport.cameraObjects,report.rounds[1].cameraObjects);
    assert.equal(report.afterSecondExport.resources.encoders.video,0);assert.equal(report.afterSecondExport.resources.encoders.audio,0);
    assert.equal(report.afterSecondExport.resources.ports,report.rounds[1].resources.ports);
    await pass('second real UI MP4 export on the same page restores preview dimensions and offline state');
    await load(original.spec);await gc();report.afterExportReload=await snapshot();
    noMore(report.afterExportReload.memory,report.rounds[1].memory,'Reload after exports');
    noMore(report.afterExportReload.resources.gpu,report.rounds[1].resources.gpu,'Full-course/export resources were not released on replacement');
    await pass('returning to the baseline race after two exports restores the native GPU plateau');
    const exportOptions={quality,audio:false,genreControl,downloadDir:secondDir,seed:original.spec.seed,timeoutMs:60000};
    report.recovery=[];
    for(const kind of ['cancel','draw-error','setup-error','context-loss']) {
      await click('^cerrar$|^close$');
      await evaluate(page,'window.__canicarrera.start()');
      const result=await runUiExport(page,{...exportOptions,expectedOutcome:kind.endsWith('error')?'error':'cancel',
        beforeStart:async()=>{
          if(!kind.endsWith('error'))return;
          await evaluate(page,`(() => {const r=window.__canicarrera,key=${JSON.stringify(kind==='draw-error'?'renderFrameAt':'beginExportRender')},original=r[key];r[key]=function(...args){r[key]=original;${kind==='setup-error'?'original.apply(this,args);':''}throw Error('lifecycle injected ${kind}');};})()`);
        },
        afterStart:async()=>{
          if(kind==='cancel') {await waitFor(page,'window.__canicarrera.exporting',10000,'export began');await click('^cancelar$|^cancel$');}
          if(kind==='context-loss') {await waitFor(page,'window.__canicarrera.exporting',10000,'export began');await evaluate(page,`window.__loseContext=window.__canicarrera.renderer.getContext().getExtension('WEBGL_lose_context');window.__loseContext.loseContext()`);}
        },
      });
      if(kind==='context-loss') {
        await waitFor(page,'window.__canicarrera.isContextLost',10000,'export context loss');await delay(250);
        await evaluate(page,'window.__loseContext.restoreContext()');await waitFor(page,'!window.__canicarrera.isContextLost && window.__canicarrera.isRunning',20000,'export context recovery');
      }
      await gc();const state=await snapshot();report.recovery.push({kind,result,state});
      assert.equal(state.exporting,false,`${kind} left offline mode active`);assert.equal(state.width,1280);assert.equal(state.height,720);
      assert.equal(state.resources.encoders.video,0);assert.equal(state.resources.encoders.audio,0);
      assert.equal(state.resources.ports,report.rounds[1].resources.ports);
      await pass(`${kind}: real export UI restores preview and closes encoders/ports`);
    }
    await click('^cerrar$|^close$');
    // A whole race at natural browser RAF cadence, not accelerated frame samples.
    await page.call('Page.bringToFront');
    await evaluate(page,`(() => {const r=window.__canicarrera;r.restart();window.__realtime={frames:[],hidden:document.hidden,started:performance.now(),done:false};
      const draw=r.draw.bind(r),advance=r.advanceRealtime.bind(r);let dt=0;
      r.advanceRealtime=t=>{dt=t;advance(t);};r.draw=()=>{const t=performance.now();draw();window.__realtime.frames.push({dt,draw:performance.now()-t,hidden:document.hidden});
        if(r.sim.phase==='finished'&&r.sim.time>=r.sim.endTime+4.5){window.__realtime.done=true;window.__realtime.elapsed=performance.now()-window.__realtime.started;r.draw=draw;r.advanceRealtime=advance;r.stop();}};r.start();})()`);
    await waitFor(page,'window.__realtime.done',180000,'complete natural-cadence race');
    const realtime=await evaluate(page,'window.__realtime');
    const times=realtime.frames.slice(60).map(f=>f.dt*1000).sort((a,b)=>a-b);
    report.realtime={frames:realtime.frames.length,wallMs:realtime.elapsed,hiddenFrames:realtime.frames.filter(f=>f.hidden).length,medianFrameMs:times[Math.floor(times.length*.5)],p95FrameMs:times[Math.floor(times.length*.95)],over33ms:times.filter(t=>t>33.34).length,humanFullMotionReview:false};
    assert.equal(report.realtime.hiddenFrames,0,'Natural-cadence run was hidden');await pass('complete foreground-state Standard race measured at natural RAF cadence');

    // Real automatic transition, then prove Replay suppresses the next countdown.
    const autoToggle=async enabled=>{
      await evaluate(page,`(() => {const b=[...document.querySelectorAll('button')].find(b=>/carrera automática|auto next race/i.test(b.title));if(!b)throw Error('Missing auto-next control');if((b.getAttribute('aria-pressed')==='true')!==${enabled})b.click();})()`);await delay(100);
    };
    await evaluate(page,`(() => {const r=window.__canicarrera,load=r.load.bind(r);window.__autoLoads=[];r.load=(...args)=>{window.__autoLoads.push({running:r.isRunning,exporting:r.exporting});return load(...args);};})()`);
    await autoToggle(true);const oldSeed=await evaluate(page,'window.__canicarrera.spec.seed');
    await evaluate(page,'window.__canicarrera.start()');
    await waitFor(page,`window.__canicarrera.spec.seed!==${JSON.stringify(oldSeed)} && window.__canicarrera.isRunning && new URL(location.href).searchParams.get('c')===window.__canicarrera.spec.seed && !/midiendo tu equipo|measuring your/i.test(document.body.innerText)`,60000,'Auto Next transition and capability probe');
    report.autoLoads=await evaluate(page,'window.__autoLoads');assert.ok(report.autoLoads.length>0&&report.autoLoads.every(l=>!l.running&&!l.exporting),'New race loaded while a render loop was active');
    report.autoNextSpec=await evaluate(page,'window.__canicarrera.spec');
    await evaluate(page,'window.__canicarrera.sim.advanceTo(window.__canicarrera.timeline.summary.videoDuration);window.__canicarrera.lastSnapshotAt=0;window.__canicarrera.updateVisuals(0)');
    await waitFor(page,`[...document.querySelectorAll('button')].some(b=>/^(repetir|replay)$/i.test(b.textContent.trim()))`,10000,'Replay after automatic race');
    await click('^repetir$|^replay$');
    const replaySeed=await evaluate(page,'window.__canicarrera.spec.seed');
    await evaluate(page,'window.__canicarrera.sim.advanceTo(window.__canicarrera.timeline.summary.videoDuration);window.__canicarrera.lastSnapshotAt=0;window.__canicarrera.updateVisuals(0)');
    await delay(7000);assert.equal(await evaluate(page,'window.__canicarrera.spec.seed'),replaySeed);
    await autoToggle(false);await pass('real Auto Next transition works and Replay suppresses subsequent automatic advance');
    assert.deepEqual(report.errors,[],'Unhandled browser exceptions');return report;
  } finally {page.socket.removeEventListener('message',errors);await save();}
}
