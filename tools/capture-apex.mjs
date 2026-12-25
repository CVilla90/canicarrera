/** Real canvas evidence via an isolated Chromium profile. No extra browser dependency.
 * --times=keyframes captures start, corner, first/last finish and outro.
 * --patterns=true checks actual texture seam/pole pixels and saves a texture atlas.
 */
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { Cdp, evaluate, waitFor, delay, freePort, waitForJson, waitForTarget,
  launchBrowser, resolveBrowser, compactGpuInfo } from './run-browser-benchmark.mjs';

const args = new Map(process.argv.slice(2).map(a => { const [k,...v] = a.replace(/^--/, '').split('='); return [k,v.join('=')]; }));
const out = resolve(args.get('output') || 'artifacts/apex/baseline');
const profile = await mkdtemp(join(tmpdir(), 'canicarrera-apex-'));
const port = await freePort();
await mkdir(out, { recursive: true });
let processHandle, browser, page;
try {
  processHandle = launchBrowser(resolveBrowser(), port, profile, 'native');
  const version = await waitForJson(`http://127.0.0.1:${port}/json/version`, 30000);
  browser = await Cdp.connect(version.webSocketDebuggerUrl);
  const gpu = compactGpuInfo(await browser.call('SystemInfo.getInfo'));
  const { targetId } = await browser.call('Target.createTarget', { url: 'about:blank' });
  page = await Cdp.connect((await waitForTarget(port, targetId)).webSocketDebuggerUrl);
  await page.call('Page.enable');
  await page.call('Runtime.enable');
  const browserErrors=[];
  page.socket.addEventListener('message',event=>{
    const message=JSON.parse(String(event.data));
    if(message.method==='Runtime.exceptionThrown') browserErrors.push(message.params.exceptionDetails);
    if(message.method==='Runtime.consoleAPICalled'&&message.params.type==='error')
      browserErrors.push(message.params.args.map(arg=>arg.value??arg.description).join(' '));
  });
  await page.call('Page.addScriptToEvaluateOnNewDocument', { source: `localStorage.setItem('canicarrera.autoNext','false');` });
  const width = Number(args.get('width') || 1280), height = Number(args.get('height') || 720);
  await page.call('Emulation.setDeviceMetricsOverride', {width,height,deviceScaleFactor:1,mobile:false});
  const address = new URL(args.get('url') || 'http://localhost:5173/');
  address.searchParams.set('c',args.get('seed') || 'ANALYSISF1');
  address.searchParams.set('world',args.get('world') || 'grandprix');
  address.searchParams.set('track',args.get('track') || 'serpiente');
  if(args.has('generator')) address.searchParams.set('g',args.get('generator'));
  const url=address.href;
  await page.call('Page.navigate', { url });
  await waitFor(page, 'Boolean(window.__canicarrera?.sim && window.__canicarrera?.isRunning)', 120000, 'app boot').catch(async error => {
    console.error(await evaluate(page, '({text:document.body.innerText, scene:!!window.__canicarrera, sim:!!window.__canicarrera?.sim})'));
    throw error;
  });
  const preset = args.get('preset') || 'estandar';
  if(await evaluate(page,`window.__canicarrera.renderPreset.id!==${JSON.stringify(preset)}`)) {
    // Use the shipped controls so this works against both Vite and a production
    // bundle, without depending on development-only module URLs.
    await evaluate(page,`(() => {const r=window.__canicarrera;r.sim.advanceTo(r.timeline.summary.videoDuration);r.lastSnapshotAt=0;r.updateVisuals(0);})()`);
    await waitFor(page,`[...document.querySelectorAll('button')].some(b=>/^(exportar mp4|export mp4)$/i.test(b.textContent.trim()))`,10000,'preset chooser results');
    await evaluate(page,`[...document.querySelectorAll('button')].find(b=>/^(exportar mp4|export mp4)$/i.test(b.textContent.trim())).click()`);await delay(150);
    await evaluate(page,`(() => {const b=[...document.querySelectorAll('button')].find(b=>/opciones avanzadas|advanced options/i.test(b.textContent));if(b?.getAttribute('aria-expanded')==='false')b.click();})()`);await delay(150);
    const label={ligero:'^(ligero|light)',estandar:'^(estándar|standard)',alto:'^(alto|high)',ultra:'^ultra'}[preset];
    if(!label)throw Error(`Unknown preset ${preset}`);
    await evaluate(page,`(() => {const b=[...document.querySelectorAll('button')].find(b=>new RegExp(${JSON.stringify(label)},'i').test(b.textContent.trim()));if(!b||b.disabled)throw Error('Preset unavailable');b.click();})()`);
    await waitFor(page,`window.__canicarrera.renderPreset.id===${JSON.stringify(preset)}`,10000,'selected preset');
    await evaluate(page,`[...document.querySelectorAll('button')].find(b=>/^(cerrar|close)$/i.test(b.textContent.trim())).click()`);
  }
  const state = await evaluate(page, `(async () => {
    const r = window.__canicarrera; r.stop();
    r.renderer.setPixelRatio(1); r.setSize(${width},${height}); r.restart();
    const sim=new r.sim.constructor(r.spec,r.graph?false:r.track);sim.advanceTo(r.timeline.summary.videoDuration);
    let waterTime=null, passageTimes=[];
    if(r.world?.setPiece && r.world.setPiece.kind!=='jungle-ruin') {
      const p=r.world.setPiece;
      for(const s of [p.startS-8,p.startS+1,(p.startS+p.endS)/2,p.endS-1,p.endS+8]) {
        for(let t=3;t<r.timeline.firstFinishTime;t+=.1) {
          const sample=r.timeline.sample(t,${width}/${height});
          if(sample.marbles[sample.standings[0]].s>=s){passageTimes.push(t);break;}
        }
      }
    }
    if(r.world?.water) for(let t=3;t<r.timeline.firstFinishTime;t+=.1){
      const sample=r.timeline.sample(t,${width}/${height});
      const leader=r.graph?sample.marbles.find(m=>m.id===sample.standings[0]):sample.marbles[sample.standings[0]];
      let s=leader.s;
      if(r.graph){s=leader.localS;for(const [id,edge]of r.graph.edges){if(id===leader.edgeId)break;s+=edge.length;}}
      if(s>=r.world.water.crossingS){waterTime=t;break;}
    }
    return {spec:r.spec, total:r.track?.total??[...r.graph.edges.values()].reduce((sum,e)=>sum+e.length,0), finishS:r.track?.finishS??r.graph.finishProgress, preset:r.renderPreset.id,
      splitShot:r.timeline.splitShot??null,
      water:r.world?.water??null,waterTime,lavaLake:r.world?.lavaLake??null,lavaPonds:r.world?.lavaPonds??[],
      finishHeight:r.graph?r.graph.exit.table.frameAt(r.graph.finishLocalS).p.y:r.track.table.frameAt(r.track.finishS).p.y,
      mascots:r.cast?.instances.map(i=>i.group.userData.kind)??[],setPiece:r.world?.setPiece??null,passageTimes,
      cameraPlan:r.timeline?.plan,traceBytes:r.timeline?.byteLength,
      presentationBuildMs:r.presentationBuildMs,cameraPlanBuildMs:r.cameraPlanBuildMs,
      firstFinish:sim.finishOrder[0].finishTime+3,lastFinish:sim.endTime};
  })()`);
  if(state.preset!==preset) throw new Error(`Requested ${preset}, loaded ${state.preset}`);
  if(state.lavaLake && state.lavaLake.level+.032>=state.finishHeight)
    throw new Error('Main lava lake surface is above the finish line');
  if(args.get('times')==='passage' && state.passageTimes.length!==5)
    throw new Error('Requested mountain traversal but this course has no complete safe passage.');
  if(args.get('force-water-camera')==='true' && state.water && state.waterTime !== null) {
    await evaluate(page, `(() => {
      const r=window.__canicarrera, start=${state.waterTime}-2.5, end=${state.waterTime}+1.5;
      const sample=r.timeline.sample(start, r.camera.aspect);
      const shot={id:'diagnostic-waterfall',kind:'aerial',startTime:start,endTime:end,
        subjectIds:[sample.standings[0]],anchorS:r.world.water.crossingS,
        side:-1,scale:1,waterView:true,
        waterFocus:{lip:r.world.water.river[r.world.water.waterfallSegment],pool:r.world.water.river[r.world.water.waterfallSegment+1]},reason:'landmark'};
      r.timeline.plan={shots:[{id:'chase-before',kind:'chase',startTime:0,endTime:start,subjectIds:[],anchorS:0,side:1,scale:1,reason:'default'},
        shot,{id:'chase-after',kind:'chase',startTime:end,endTime:r.timeline.summary.videoDuration,subjectIds:[],anchorS:0,side:1,scale:1,reason:'default'}],rejected:[]};
    })()`);
  }
  if(args.get('broadcast')==='true') await evaluate(page,'window.__canicarrera.setBroadcastPreview(true)');
  if(args.has('presentation-checks')) {
    const { checkPresentationBrowser } = await import('./check-presentation-browser.mjs');
    const report = await checkPresentationBrowser(page,evaluate);
    await writeFile(join(out,'presentation-checks.json'),JSON.stringify(report,null,2));
  }
  const times = args.get('times')==='broadcast'
    ? [1.5,18,state.firstFinish+.1]
    : args.get('times')==='split'
    ? [1.5,state.splitShot.start-.04,state.splitShot.start+.04,(state.splitShot.start+state.splitShot.end)/2,state.splitShot.end-.04,state.splitShot.end+.04,state.firstFinish+.1,state.lastFinish+3.5]
    : args.get('times')==='passage'
    ? state.passageTimes
    : args.get('times')==='water'
    ? (state.waterTime===null?[]:[state.waterTime-2,state.waterTime-.5,state.waterTime,state.waterTime+1.5])
    : args.get('times')==='cuts'
    ? [...new Set([1.5,18,state.lastFinish+3.5,...(state.cameraPlan?.shots??[]).slice(1).flatMap(s=>[Math.max(0,s.startTime-.04),s.startTime+.04,(s.startTime+s.endTime)/2])])].sort((a,b)=>a-b)
    : args.get('times')==='keyframes'
    ? [1.5,3,18,34,Number((state.firstFinish+.05).toFixed(3)),Number((state.lastFinish+.05).toFixed(3)),Number((state.lastFinish+3.5).toFixed(3))].sort((a,b)=>a-b)
    : (args.get('times') || '1.5,3,18,34,60').split(',').map(Number).sort((a,b)=>a-b);
  const captures = [];
  for (const time of times) {
    const frame = await evaluate(page, `(() => {
      const r = window.__canicarrera;
      while(r.sim.time + 1/60 < ${time}) {r.sim.advanceTo(r.sim.time+1/60); r.updateVisuals(1/60);}
      r.sim.advanceTo(${time}); r.updateVisuals(1/60);
      ${args.get('water-closeup')==='true' ? `if(r.world?.water){
        const river=r.world.water.river, lip=river[r.world.water.waterfallSegment],pool=river[r.world.water.waterfallSegment+1];
        const dx=pool.x-lip.x,dz=pool.z-lip.z,len=Math.hypot(dx,dz)||1;
        r.camera.position.set(pool.x+dx/len*10,lip.y+3,pool.z+dz/len*10);
        r.camera.up.set(0,1,0);r.camera.lookAt((lip.x+pool.x)/2,(lip.y+pool.y)/2,(lip.z+pool.z)/2);
      }` : ''}
      r.renderer.info.autoReset = false; r.renderer.info.reset();
      const started = performance.now(); r.draw();
      const data = r.renderer.domElement.toDataURL('image/png');
      const contenders=r.sim.standings().slice(0,2).map(m=>{
        const p=r.marbleMeshes[m.id].position.clone().project(r.camera);
        return {id:m.id,ndc:{x:p.x,y:p.y,z:p.z},centreInFrame:Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z>=-1&&p.z<=1};
      });
      const result = {data,time:r.sim.time,leader:r.graph?r.sim.progress(r.sim.leader()):r.sim.leader().s,phase:r.sim.phase,contenders,
        render:{...r.renderer.info.render},memory:{...r.renderer.info.memory},drawMs:performance.now()-started};
      r.renderer.info.autoReset = true; return result;
    })()`);
    const name = `t-${time}.png`;
    await writeFile(join(out,name), Buffer.from(frame.data.split(',')[1], 'base64'));
    delete frame.data; captures.push({file:name,...frame});
    if(args.get('macro')==='true') {
      const data=await evaluate(page,`(() => {const r=window.__canicarrera,p=r.camera.position.clone(),q=r.camera.quaternion.clone(),up=r.camera.up.clone();
        const m=r.marbleMeshes[0];r.camera.position.copy(m.position);r.camera.position.x+=1.2;r.camera.position.y+=.65;r.camera.position.z+=1.2;
        r.camera.up.set(0,1,0);r.camera.lookAt(m.position);r.draw();const data=r.renderer.domElement.toDataURL('image/png');
        r.camera.position.copy(p);r.camera.quaternion.copy(q);r.camera.up.copy(up);return data;})()`);
      await writeFile(join(out,`macro-${time}.png`),Buffer.from(data.split(',')[1],'base64'));
    }
  }
  let patterns;
  if(args.get('mascots')==='true') {
    const data=await evaluate(page,`(() => {
      const r=window.__canicarrera,scene=new r.scene.constructor();scene.background=r.scene.background.clone().set('#211b25');scene.environment=r.scene.environment;
      const lights=r.lightGroup.clone();lights.traverse(o=>{if(o.isDirectionalLight){o.castShadow=false;o.position.set(o.name==='world-key-light'?4:-4,6,5);o.target.position.set(0,1,0);}});scene.add(lights);
      const camera=r.camera.clone();camera.fov=35;camera.position.set(0,1.8,11);camera.up.set(0,1,0);camera.lookAt(0,1.6,0);camera.updateProjectionMatrix();
      const kinds=['dragon','salamandra','golem'],labels=['FIRE DRAGON','EMBER SALAMANDER','BASALT GOLEM'];
      kinds.forEach((kind,i)=>{
        const instance=r.cast?.instances.find(i=>i.group.userData.kind===kind);if(!instance)throw Error('Missing mascot '+kind);
        const model=instance.group.clone(true);model.position.set((i-1)*3.1,0,0);model.rotation.set(0,kind==='salamandra'?.6:.25,0);model.scale.setScalar(1);scene.add(model);
      });
      r.renderer.render(scene,camera);
      const canvas=document.createElement('canvas');canvas.width=r.renderer.domElement.width;canvas.height=r.renderer.domElement.height;
      const ctx=canvas.getContext('2d');ctx.drawImage(r.renderer.domElement,0,0);ctx.textAlign='center';ctx.fillStyle='#f2c795';ctx.font='bold 27px Arial';ctx.fillText('THE MAGMA CAST',canvas.width/2,54);
      labels.forEach((label,i)=>{const p=camera.position.clone().set((i-1)*3.1,-.4,0).project(camera);ctx.font='bold 17px Arial';ctx.fillText(label,(p.x*.5+.5)*canvas.width,(-p.y*.5+.5)*canvas.height);});
      scene.clear();return canvas.toDataURL('image/png');
    })()`);
    await writeFile(join(out,'mascots.png'),Buffer.from(data.split(',')[1],'base64'));
  }
  if(args.get('lake')==='true') {
    const data=await evaluate(page,`(() => {const r=window.__canicarrera,l=r.world.lavaLake;if(!l)throw Error('No lava lake');
      const p=r.camera.position.clone(),q=r.camera.quaternion.clone(),up=r.camera.up.clone();
      r.camera.position.set(l.x+l.radius*.9,l.level+l.radius*.95,l.z+l.radius*1.15);r.camera.up.set(0,1,0);r.camera.lookAt(l.x,l.level,l.z);
      r.draw();const data=r.renderer.domElement.toDataURL('image/png');r.camera.position.copy(p);r.camera.quaternion.copy(q);r.camera.up.copy(up);return data;})()`);
    await writeFile(join(out,'lava-lake.png'),Buffer.from(data.split(',')[1],'base64'));
  }
  if(args.get('lava-life')==='true') {
    const frames=await evaluate(page,`(() => {
      const r=window.__canicarrera,life=r.world.group.getObjectByName('magma-lava-life'),bubbles=life?.getObjectByName('lava-tiny-bubbles');
      if(!life?.userData.bubbleTimes.length)throw Error('No bubble sites');
      const base=life.userData.bubbleTimes[0],result=[];
      for(const [phase,time] of [['formation',base],['burst',base+.7],['settled',base+1.5]]) {
        r.renderFrameAt(time,1/60);const matrix=r.marbleMeshes[0].matrix.clone();bubbles.getMatrixAt(0,matrix);
        const target=r.camera.position.clone().setFromMatrixPosition(matrix);
        r.camera.position.copy(target);r.camera.position.y+=1.05;r.camera.position.z+=1.55;r.camera.position.x+=.35;
        r.camera.up.set(0,1,0);r.camera.lookAt(target);r.draw();
        const sparks=life.getObjectByName('lava-sparse-burst-embers');
        result.push({phase,time,visibleSparkAlphas:Array.from(sparks.geometry.attributes.aAlpha.array).filter(x=>x>0),bubbleRadius:Math.hypot(matrix.elements[0],matrix.elements[1],matrix.elements[2]),data:r.renderer.domElement.toDataURL('image/png')});
      }
      return result;
    })()`);
    for(const frame of frames){await writeFile(join(out,'lava-'+frame.phase+'.png'),Buffer.from(frame.data.split(',')[1],'base64'));delete frame.data;}
    await writeFile(join(out,'lava-life.json'),JSON.stringify(frames,null,2));
  }
  if(args.get('patterns')==='true') {
    patterns=await evaluate(page, `(() => {
      const meshes=window.__canicarrera.marbleMeshes;
      const atlas=document.createElement('canvas');atlas.width=1024;atlas.height=512;
      const context=atlas.getContext('2d');
      const textures=meshes.map((mesh,id)=>{
        const canvas=mesh.material.map.image,w=canvas.width,h=canvas.height;
        const pixels=canvas.getContext('2d').getImageData(0,0,w,h).data;
        let seamMax=0,poleMax=0;
        for(let y=0;y<h;y++)for(let c=0;c<4;c++)seamMax=Math.max(seamMax,Math.abs(pixels[(y*w)*4+c]-pixels[(y*w+w-1)*4+c]));
        for(const y of [0,h-1])for(let x=1;x<w;x++)for(let c=0;c<4;c++)poleMax=Math.max(poleMax,Math.abs(pixels[(y*w)*4+c]-pixels[(y*w+x)*4+c]));
        context.drawImage(canvas,(id%4)*256,Math.floor(id/4)*256,256,128);
        context.fillStyle='#ffffff';context.font='18px sans-serif';context.fillText(mesh.name,(id%4)*256+4,Math.floor(id/4)*256+152);
        return {id,width:w,height:h,seamMax,poleMax};
      });
      return {textures,data:atlas.toDataURL('image/png')};
    })()`);
    await writeFile(join(out,'patterns.png'),Buffer.from(patterns.data.split(',')[1],'base64'));
    delete patterns.data;
  }
  if(args.get('rivals')==='true') {
    const result=await evaluate(page,`(() => {
      const r=window.__canicarrera;
      const cast=new r.marbles.constructor({seed:r.spec.seed,marbles:Array.from({length:12},(_,id)=>({...r.spec.marbles[0],id}))},r.renderPreset,'channel');
      const scene=new r.scene.constructor();scene.background=r.scene.background.clone().set('#08111f');scene.environment=r.scene.environment;
      const lights=r.lightGroup.clone();lights.traverse(o=>{if(o.isDirectionalLight){o.castShadow=false;o.position.set(o.name==='world-key-light'?4:-4,6,5);o.target.position.set(0,0,0);}});scene.add(lights);
      const camera=r.camera.clone();camera.fov=35;camera.position.set(0,0,8.2);camera.up.set(0,1,0);camera.lookAt(0,0,0);camera.updateProjectionMatrix();
      const order=['Blaze','Frost','Clover','Shadow','Bolt','Violet','Ember','Surge','Pinkie','Pearl','Aurum','Nova'];
      const meshes=cast.meshes.slice().sort((a,b)=>order.indexOf(a.userData.rival.name)-order.indexOf(b.userData.rival.name));
      meshes.forEach((mesh,i)=>{mesh.position.set((i%6-2.5)*1.17,.88-Math.floor(i/6)*1.65,0);mesh.scale.setScalar(1.3);scene.add(mesh);});
      try {
        r.renderer.render(scene,camera);
        const canvas=document.createElement('canvas');canvas.width=r.renderer.domElement.width;canvas.height=r.renderer.domElement.height;
        const ctx=canvas.getContext('2d');ctx.drawImage(r.renderer.domElement,0,0);ctx.textAlign='center';
        ctx.fillStyle='#f5d28b';ctx.font='600 14px Arial';ctx.fillText('ROLLING RIVALS  /  MATERIAL STUDY',canvas.width/2,48);
        ctx.fillStyle='#edf2fb';ctx.font='bold 32px Arial';ctx.fillText('THE 12 RIVALS',canvas.width/2,91);
        meshes.forEach(mesh=>{const p=mesh.position.clone();p.y-=.6;p.project(camera);
          ctx.fillStyle=mesh.userData.rival.color;ctx.font='bold 19px Arial';ctx.fillText(mesh.userData.rival.name.toUpperCase(),(p.x*.5+.5)*canvas.width,(-p.y*.5+.5)*canvas.height);});
        return {data:canvas.toDataURL('image/png'),cast:meshes.map(m=>m.userData.rival.name),preset:r.renderPreset.id};
      } finally {cast.dispose();scene.clear();}
    })()`);
    await writeFile(join(out,'rivals.png'),Buffer.from(result.data.split(',')[1],'base64'));
    delete result.data;await writeFile(join(out,'rivals.json'),JSON.stringify(result,null,2));
  }
  if(args.get('overview') !== 'false') {
    const data = await evaluate(page, `(() => {
      const r=window.__canicarrera; r.restart(); const points=r.track?.controlPoints??[...r.graph.edges.values()].flatMap(e=>e.spec.cubics.flat().map(p=>({x:p[0],y:p[1],z:p[2]})));
      const min=(k)=>Math.min(...points.map(p=>p[k])), max=(k)=>Math.max(...points.map(p=>p[k]));
      const x=(min('x')+max('x'))/2, z=(min('z')+max('z'))/2;
      const size=Math.max(max('x')-min('x'),max('z')-min('z'));
      r.scene.fog=null; r.camera.position.set(x,max('y')+size*.95,z+size*.35);
      r.camera.lookAt(x,(min('y')+max('y'))/2,z); r.draw();
      return r.renderer.domElement.toDataURL('image/png');
    })()`);
    await writeFile(join(out,'overview.png'), Buffer.from(data.split(',')[1],'base64'));
  }
  if(args.get('times')==='passage' && state.setPiece) {
    const data=await evaluate(page,`(() => {
      const r=window.__canicarrera,p=r.world.setPiece;
      r.scene.fog=null;r.camera.up.set(0,1,0);
      r.camera.position.set(p.entrance.p.x-p.axis.x*30+p.entrance.side.x*28,
        p.entrance.p.y+18,p.entrance.p.z-p.axis.z*30+p.entrance.side.z*28);
      r.camera.lookAt(p.centre.x,p.centre.y,p.centre.z);r.draw();
      return r.renderer.domElement.toDataURL('image/png');
    })()`);
    await writeFile(join(out,'passage-overview.png'),Buffer.from(data.split(',')[1],'base64'));
  }
  await writeFile(join(out,'manifest.json'),JSON.stringify({url,width,height,browser:version.Browser,gpu,...state,timeConvention:'simulation seconds including countdown; advanced at 60 Hz',method:'headless Edge real canvas',humanFullMotionReview:false,captures,patterns,browserErrors},null,2));
  if(browserErrors.length||patterns?.textures.some(t=>t.seamMax!==0||t.poleMax!==0))
    throw new Error('Browser errors or texture seam/pole mismatch; inspect manifest.json');
  console.log(JSON.stringify({output:out,captures}));
} finally {
  await page?.close().catch(()=>{});
  await browser?.call('Browser.close').catch(()=>{});
  await browser?.close().catch(()=>{});
  if(processHandle && processHandle.exitCode === null) processHandle.kill();
  await delay(500);
  // mkdtemp returns this newly owned profile, never the user's normal browser.
  await rm(profile,{recursive:true,force:true}).catch(()=>{});
}
