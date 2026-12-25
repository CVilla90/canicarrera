/** Actual scene integration, including particles and restart, in the built app. */
export async function checkPresentationBrowser(page, evaluate) {
  return evaluate(page, `(() => {
    const r=window.__canicarrera;r.stop();
    const state=()=>({camera:[...r.camera.position.toArray(),...r.camera.quaternion.toArray()],
      marbles:r.marbleMeshes.map(m=>[...m.position.toArray(),...m.quaternion.toArray()]),
      motes:r.world?.motes?Array.from(r.world.motes.points.geometry.attributes.position.array):null,
      confetti:r.confetti?Array.from(r.confetti.points.geometry.attributes.position.array):null,
      characters:r.cast?.instances.map(i=>[...i.group.position.toArray(),...i.group.quaternion.toArray(),...(i.head?.quaternion.toArray()??[]),...(i.armL?.quaternion.toArray()??[]),...(i.armR?.quaternion.toArray()??[])])??null,
      lavaBubbles:r.world?.group.getObjectByName('lava-tiny-bubbles')?Array.from(r.world.group.getObjectByName('lava-tiny-bubbles').instanceMatrix.array):null,
      lavaEmbers:r.world?.group.getObjectByName('lava-sparse-burst-embers')?['position','aAlpha'].map(name=>Array.from(r.world.group.getObjectByName('lava-sparse-burst-embers').geometry.attributes[name].array)):null});
    const close=(a,b,label)=>{
      const compare=(x,y)=>{if(typeof x==='number'){if(Math.abs(x-y)>1e-5)throw Error(label+': '+x+' vs '+y);}
        else if(Array.isArray(x)){if(!Array.isArray(y)||x.length!==y.length)throw Error(label+': array shape');x.forEach((v,i)=>compare(v,y[i]));}
        else if(x===null){if(y!==null)throw Error(label+': particle lifetime');}
        else for(const k of Object.keys(x))compare(x[k],y[k]);};compare(a,b);
    };
    const target=18;
    r.restart();r.renderFrameAt(target,1/30);const expected=state();
    for(const fps of [30,60,120]) {
      r.restart();for(let i=0;i<=target*fps;i++){r.sim.advanceTo(i/fps);r.updateVisuals(1/fps);}
      close(state(),expected,'cadence '+fps);
    }
    for(const time of [42,1,18,0,18])r.renderFrameAt(time,1/60);
    close(state(),expected,'backward seek');
    const finish=r.timeline.firstFinishTime+1.125;
    r.renderFrameAt(finish,1/30);const particles=state();
    for(const time of [finish+4,0,finish])r.renderFrameAt(time,1/120);
    close(state(),particles,'confetti seek');
    r.restart();r.renderFrameAt(target,1/60);close(state(),expected,'restart');
    const cutChecks=[];
    if(r.timeline.plan) {
      r.beginExportRender(8);
      try {
        const update=r.updateVisuals.bind(r);let observed=[];
        r.updateVisuals=(dt,time)=>{update(dt,time);observed.push((r.graphSample??r.visualSample).shotId);};
        try {
          for(const shot of r.timeline.plan.shots.slice(1))for(const fps of [30,60]) {
            const time=shot.startTime-.005;observed=[];r.renderFrameAt(time,1/fps);
            if(new Set(observed).size!==1)throw Error('Shutter mixed camera shots');
            cutChecks.push({cut:shot.startTime,fps,samples:observed.length,shot:observed[0]});
          }
        } finally {r.updateVisuals=update;}
      } finally {r.endExportRender();}
    }
    const bytes=r.timeline.byteLength;r.restart();
    return {checks:['30/60/120 actual scene parity','backward export seek','confetti lifetime/seek','restart'],
      traceBytes:bytes,tolerance:1e-5,aspect:r.camera.aspect,cutChecks};
  })()`);
}
