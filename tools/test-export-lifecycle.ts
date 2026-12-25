/** Failure-path ownership tests; real encode/decode remains a browser gate. */
import assert from 'node:assert/strict';
import { WebCodecsEncoder } from '../client/export/encoder.ts';
import { exportRace, ExportAborted } from '../client/export/exportRace.ts';
import { qualityById } from '../client/export/quality.ts';
import { presetById } from '../client/render/presets.ts';
import { generateSpec } from '../shared/generator.ts';
import { makeYield } from '../client/lib/yield.ts';
import type { RaceScene } from '../client/scene/RaceScene.ts';
import type { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export async function testExportLifecycle(check:(name:string,ok:boolean,detail?:string)=>void) {
  const saved=new Map<string,PropertyDescriptor|undefined>();
  const install=(key:string,value:unknown)=>{saved.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});};
  const instances:FakeEncoder[]=[];
  let failConfigure=false,failAudioConfigure=false,failFlush=false;
  class FakeEncoder {
    state='unconfigured';encodeQueueSize=0;
    static async isConfigSupported(){return {supported:true};}
    constructor(readonly callbacks:{error:(error:Error)=>void}){instances.push(this);}
    configure(){if(failConfigure)throw Error('configure failure');this.state='configured';}
    async flush(){if(failFlush)throw Error('flush failure');}
    close(){this.state='closed';}
  }
  class FakeAudioEncoder extends FakeEncoder {
    override configure(){if(failAudioConfigure)throw Error('audio configure failure');super.configure();}
  }
  install('VideoEncoder',FakeEncoder);install('AudioEncoder',FakeAudioEncoder);install('VideoFrame',class {});
  install('window',{innerWidth:640,innerHeight:360});
  const test=async(name:string,fn:()=>Promise<void>)=>{try{await fn();check(name,true);}catch(e){check(name,false,String(e));}};
  const quality=qualityById('720p30');
  try {
    await test('successful encoder finish closes video and audio codecs',async()=>{
      const encoder=await WebCodecsEncoder.create(quality,{codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,bitrate:128000});
      // Minimal container samples, not a codec emulation. Browser tests decode
      // actual H.264/AAC; this test observes ownership after a successful mux.
      const muxer=(encoder as unknown as {muxer:Muxer<ArrayBufferTarget>}).muxer;
      muxer.addVideoChunkRaw(new Uint8Array([0,0,0,1,0x65]),'key',0,33333,{decoderConfig:{codec:'avc1.640028',codedWidth:1280,codedHeight:720,description:new Uint8Array([1,100,0,40,255,224,0]),colorSpace:{primaries:'bt709',transfer:'bt709',matrix:'bt709',fullRange:false}}});
      muxer.addAudioChunkRaw(new Uint8Array([0]),'key',0,21333,{decoderConfig:{codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,description:new Uint8Array([0x11,0x90])}});
      const blob=await encoder.finish();assert.ok(blob.size>0);assert.ok(instances.every(e=>e.state==='closed'));
      encoder.abort();
    });
    await test('encoder configuration failure closes partial construction',async()=>{
      failConfigure=true;try{await assert.rejects(WebCodecsEncoder.create(quality),/configure failure/);}finally{failConfigure=false;}
      assert.ok(instances.every(e=>e.state==='closed'));
    });
    await test('failed encoder flush closes resources without caller cleanup',async()=>{
      const encoder=await WebCodecsEncoder.create(quality);failFlush=true;
      try{await assert.rejects(encoder.finish(),/flush failure/);}finally{failFlush=false;}
      assert.ok(instances.every(e=>e.state==='closed'));
    });
    await test('audio configuration failure also closes the configured video encoder',async()=>{
      failAudioConfigure=true;
      try{await assert.rejects(WebCodecsEncoder.create(quality,{codec:'mp4a.40.2',numberOfChannels:2,sampleRate:48000,bitrate:128000}),/audio configure failure/);}finally{failAudioConfigure=false;}
      assert.ok(instances.every(e=>e.state==='closed'));
    });
    await test('asynchronous codec failure escapes a backpressure wait',async()=>{
      const encoder=await WebCodecsEncoder.create(quality);
      const native=instances[instances.length-1];native.encodeQueueSize=99;native.callbacks.error(Error('asynchronous failure'));
      assert.throws(()=>encoder.queueSize,/asynchronous failure/);encoder.abort();
      assert.ok(instances.every(e=>e.state==='closed'));
    });
    for(const failure of ['begin','resize','restart','abort']) await test(`export ${failure} failure restores preview state`,async()=>{
      const state={running:true,exporting:false,width:640,height:360,ratio:2};let injected=false,ready=false;
      const inject=(phase:string)=>{if(!injected&&phase===failure){injected=true;throw Error(`injected ${failure}`);}};
      const scene={
        renderer:{domElement:{clientWidth:640,clientHeight:360},getPixelRatio:()=>state.ratio},
        get isRunning(){return state.running;},stop(){state.running=false;},start(){state.running=true;},
        setRenderPreset(){},async assetsReady(){await Promise.resolve();ready=true;},beginExportRender(){assert.ok(ready,'export starts only after its surfaces have loaded');state.exporting=true;inject('begin');},endExportRender(){state.exporting=false;},
        setPixelRatio(ratio:number){state.ratio=ratio;},setSize(width:number,height:number){state.width=width;state.height=height;inject('resize');},
        restart(){inject('restart');},
      } as unknown as RaceScene;
      const controller=new AbortController();if(failure==='abort')controller.abort();
      await assert.rejects(exportRace({scene,spec:generateSpec('EXPORTCLEANUP'),quality,preset:presetById('estandar'),audio:null,signal:controller.signal}),failure==='abort'?ExportAborted:new RegExp(`injected ${failure}`));
      assert.deepEqual(state,{running:true,exporting:false,width:640,height:360,ratio:2});
    });
    await test('event-loop yield releases both ports and settles a pending yield on disposal',async()=>{
      const yieldToLoop=makeYield();await yieldToLoop();const pending=yieldToLoop();yieldToLoop.dispose();await pending;yieldToLoop.dispose();await yieldToLoop();
    });
  } finally {
    for(const [key,descriptor] of saved){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else Reflect.deleteProperty(globalThis,key);}
  }
}
