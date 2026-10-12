/** Decode a real browser export and compare its pixels with encoder-input captures. */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { simulateRace } from '../shared/publicRace.ts';
import type { PublicRaceSpec } from '../shared/publicRace.ts';
import { simulateGraphRace } from '../shared/graphObservation.ts';
import type { GraphRaceSpec } from '../shared/graphSim.ts';

const directory=resolve(process.argv[2]||'');
assert.ok(process.argv[2],'Pass the completed benchmark run directory.');
const source=existsSync(join(directory,'benchmark-result.json'))?'benchmark-result.json':existsSync(join(directory,'internal-fork-export.json'))?'internal-fork-export.json':'export-recovery.json';
const metadata=JSON.parse(readFileSync(join(directory,source),'utf8'));
const publicSpec:PublicRaceSpec|null=source==='internal-fork-export.json'?null:source==='benchmark-result.json'?metadata.before.spec:metadata.spec;
if(source==='internal-fork-export.json') assert.ok(metadata.internalOnly===true && metadata.spec.version===2 && metadata.spec.generator===5,'Invalid internal fork export manifest.');
const video:string=source==='benchmark-result.json'?metadata.export.file.path:metadata.file.path;
// Recovered runs must explicitly declare quality; never infer it from the stream
// being checked or silently manufacture missing benchmark measurements.
const quality=source==='benchmark-result.json'?metadata.run.quality:(metadata.quality??process.argv[3]);
assert.ok(quality==='1080p30'||quality==='1080p60','Supply recovered export quality: 1080p30 or 1080p60.');
const fps=quality==='1080p60'?60:30;
const run=(program:string,args:string[])=>{
  const result=spawnSync(program,args,{encoding:'utf8',maxBuffer:64*1024*1024,windowsHide:true});
  if(result.error)throw result.error;
  assert.equal(result.status,0,`${program}: ${result.stderr}`);return result;
};
const probe=JSON.parse(run('ffprobe',['-v','error','-count_frames','-show_streams','-show_format','-of','json',video]).stdout);
writeFileSync(join(directory,'ffprobe.json'),JSON.stringify(probe,null,2));
const streams=probe.streams as {index:number;codec_type:string;codec_name:string;width?:number;height?:number;r_frame_rate?:string;nb_read_frames?:string;duration:string}[];
const picture=streams.find(s=>s.codec_type==='video')!,sound=streams.find(s=>s.codec_type==='audio')!;
assert.ok(picture&&sound,'Both video and audio streams must exist.');
assert.equal(picture.codec_name,'h264');assert.equal(sound.codec_name,'aac');
assert.equal(picture.width,1920);assert.equal(picture.height,1080);assert.equal(picture.r_frame_rate,`${fps}/1`);
const summary=source==='internal-fork-export.json'?simulateGraphRace(metadata.spec as GraphRaceSpec):simulateRace(publicSpec!),expectedFrames=Math.round(summary.videoDuration*fps);
assert.equal(Number(picture.nb_read_frames),expectedFrames);
assert.ok(Math.abs(Number(picture.duration)-expectedFrames/fps)<.002);
assert.ok(Math.abs(Number(sound.duration)-summary.videoDuration)<.06,'AAC duration must agree within padding tolerance.');
run('ffmpeg',['-v','error','-xerror','-i',video,'-map','0:v:0','-map','0:a:0','-f','null','-']);
const packets=JSON.parse(run('ffprobe',['-v','error','-show_packets','-show_entries','packet=stream_index,pts_time,dts_time','-of','json',video]).stdout).packets as {stream_index:number;pts_time:string;dts_time:string}[];
const last=new Map<number,{pts:number;dts:number}>();
for(const packet of packets) {
  const pts=Number(packet.pts_time),dts=Number(packet.dts_time),previous=last.get(packet.stream_index);
  assert.ok(Number.isFinite(pts)&&Number.isFinite(dts));
  if(previous) assert.ok(pts>previous.pts&&dts>previous.dts,'Non-monotonic stream timestamp.');
  last.set(packet.stream_index,{pts,dts});
}
const decodeOnly=process.argv.includes('--decode-only');
const refs: {frame:number;time:number;file:string}[]=decodeOnly?[]:JSON.parse(readFileSync(join(directory,'encoded-references.json'),'utf8'));
const coveragePath=join(directory,'encoded-coverage.json');
const coverage=existsSync(coveragePath)?JSON.parse(readFileSync(coveragePath,'utf8')):null;
if(!decodeOnly) {
  assert.equal(refs.length,coverage?.expected??6,'Missing encoder-input reference frames.');
  assert.ok(refs.length>=6,'Expected start, launch, two corners, finish and outro.');
  if(coverage?.cuts) for(const frame of coverage.cutFrames)
    assert.ok(refs.some(ref=>ref.frame===frame),`Missing camera-cut frame ${frame}`);
  if(coverage?.passageFrames?.length) {
    assert.equal(coverage.passageFrames.length,5,'Expected approach, entrance, interior, exit and departure.');
    for(const frame of coverage.passageFrames)
      assert.ok(refs.some(ref=>ref.frame===frame),`Missing mountain traversal frame ${frame}`);
  }
  if(coverage?.warpFrames?.length) {
    assert.equal(coverage.warpFrames.length,5,'Expected warp approach, acceleration, cruise, deceleration and departure.');
    for(const frame of coverage.warpFrames)assert.ok(refs.some(ref=>ref.frame===frame),`Missing warp frame ${frame}`);
  }
}
let cameraCutKeyframes:number[]=[];
if(coverage?.cuts) {
  const decodedFrames=JSON.parse(run('ffprobe',['-v','error','-select_streams','v:0','-show_frames','-show_entries','frame=key_frame','-of','json',video]).stdout).frames as {key_frame:number}[];
  cameraCutKeyframes=coverage.cameraPlan.shots.slice(1).flatMap((shot:{startTime:number})=>{
    const frame=Math.ceil(shot.startTime*fps-1e-7);return [frame-1,frame];
  });
  for(const frame of cameraCutKeyframes) assert.equal(decodedFrames[frame]?.key_frame,1,`Camera-cut frame ${frame} must be a keyframe.`);
}
const comparisons=refs.map(ref=>{
  assert.ok(Number.isInteger(ref.frame)&&ref.frame>=0&&ref.frame<expectedFrames,'Reference frame outside video.');
  assert.ok(Math.abs(ref.time-ref.frame/fps)<1e-6,'Reference cadence does not match export.');
  const decoded=join(directory,`decoded-${ref.frame}.png`);
  run('ffmpeg',['-v','error','-i',video,'-vf',`select=eq(n\\,${ref.frame})`,'-fps_mode','vfr','-frames:v','1','-y',decoded]);
  const measure=(filter:string)=>{
    const comparison=run('ffmpeg',['-hide_banner','-i',join(directory,ref.file),'-i',decoded,'-filter_complex',filter,'-f','null','-']);
    const match=comparison.stderr.match(/All:([\d.]+)/);assert.ok(match,'Missing SSIM measurement.');return Number(match[1]);
  };
  // H.264 is 8-bit 4:2:0 video. Compare in the same declared BT.709 video
  // domain instead of letting FFmpeg pick equal-weight planar RGB: one code
  // value in a nearly black blue channel could otherwise dominate that score.
  // Retain the historical RGB score as a diagnostic, never hide the difference.
  const rgbSsim=measure('[0:v][1:v]ssim');
  const ssim=measure('[0:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[a];[1:v]scale=in_range=full:out_range=tv:out_color_matrix=bt709,format=yuv420p[b];[a][b]ssim');
  assert.ok(ssim>.95,`Encoded frame ${ref.frame} differs from encoder input: BT.709 SSIM ${ssim}`);
  return {...ref,decoded,ssim,rgbSsim};
});
const audio=run('ffmpeg',['-hide_banner','-i',video,'-map','0:a:0','-af','volumedetect','-f','null','-']).stderr;
writeFileSync(join(directory,'audio-levels.txt'),audio);
const result={source,quality,video,decodeOnly,comparisonDomain:'BT.709 limited-range YUV420P; historical equal-weight RGB SSIM also recorded',summaryDuration:summary.videoDuration,expectedFrames,fps,videoDuration:Number(picture.duration),audioDuration:Number(sound.duration),
  completeVideoAndAudioDecode:true,monotonicPackets:packets.length,cameraCutKeyframes,passageFrames:coverage?.passageFrames??[],warpFrames:coverage?.warpFrames??[],comparisons,
  meanVolume:audio.match(/mean_volume: ([^\r\n]+)/)?.[1],maxVolume:audio.match(/max_volume: ([^\r\n]+)/)?.[1]};
writeFileSync(join(directory,'video-validation.json'),JSON.stringify(result,null,2));
console.log(JSON.stringify(result,null,2));
