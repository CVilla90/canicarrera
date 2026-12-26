/** Serializable GP earthworks, facilities and full placement bounds. No Three.js. */
import { PIT_STOPS } from '@shared/hazards.ts';
import type { Track } from '@shared/track.ts';
import type { RaceSpec } from '@shared/spec.ts';
import { Vec3, clamp } from '@shared/vec3.ts';
import { roadPoint, surfaceFrame, ROAD_SAMPLE_SPACING, ROAD_HALF_WIDTH, ROAD_THICKNESS } from './TrackPresentation.ts';
import type { PropExclusionZone } from './WorldLayout.ts';

export interface GPPoint {x:number;y:number;z:number}
export interface GPSample {
  s:number; centre:GPPoint; right:GPPoint; up:GPPoint; forward:GPPoint;
  kind:string; turn:number; bridge:boolean;
}
export interface GPPad {
  id:string; kind:'garage'|'stand'|'marshal'|'finish'|'board'; s:number; side:-1|1;
  centre:GPPoint; right:GPPoint; forward:GPPoint;
  width:number; length:number; height:number; foundation:number;
  corners:GPPoint[]; radius:number;
}
export interface GPGround {
  minX:number;minZ:number;step:number;columns:number;rows:number;heights:number[];
}
export interface GPSupport {top:GPPoint;bottom:GPPoint;deck:GPPoint}
// Shared with the renderer: clearance covers the cylinder and the entire beam.
export const GP_SUPPORT = {pierRadius:.16, beamHeight:.26, beamWidth:.3} as const;
export interface GrandPrixLayout {
  circuit:boolean; samples:GPSample[]; pads:GPPad[]; ground:GPGround;
  pitSide:-1|1; pitStart:number;pitEnd:number; startS:number;finishS:number;
  propExclusions:PropExclusionZone[]; arcExclusions:{startS:number;endS:number}[];
  runoff:{startS:number;endS:number;side:-1|1;width:number}[];
  supports:GPSupport[];
}
const point=(v:GPPoint):GPPoint=>({x:v.x,y:v.y,z:v.z});
const horizontal=(v:GPPoint)=>new Vec3(v.x,0,v.z).normalize();

/** Conservative road and above-road chase envelopes, including sampling error. */
export function supportClearsCourse(support:GPSupport,samples:readonly GPSample[]):boolean {
  const {top,bottom,deck}=support;
  const dx=deck.x-top.x,dz=deck.z-top.z,length=Math.hypot(dx,dz);
  if(!Number.isFinite(length)||length<.01||top.y-bottom.y<.3) return false;
  const margin=ROAD_SAMPLE_SPACING;
  return samples.every(p=>{
    const x=p.centre.x-top.x,z=p.centre.z-top.z;
    const along=(x*dx+z*dz)/length,across=(x*-dz+z*dx)/length;
    const beamDistance=Math.hypot(Math.max(0,-along,along-length),Math.max(0,Math.abs(across)-GP_SUPPORT.beamWidth/2));
    const pierDistance=Math.max(0,Math.hypot(x,z)-GP_SUPPORT.pierRadius);
    // Preserve the earlier broad column exclusion, now with its actual radius.
    if(pierDistance<4.1+margin&&top.y>=p.centre.y-1-margin&&bottom.y<=p.centre.y+5+margin) return false;
    // The beam attaches beneath its own shoulder. Keep that valid while also
    // protecting a lower road or its camera beneath an elevated crossing.
    const envelopes=[
      {radius:ROAD_HALF_WIDTH,low:p.centre.y-ROAD_THICKNESS,high:p.centre.y+.7},
      // Active GP chase sits 4.3–6 m along local up. Include steep legacy
      // grades and portrait height without treating all air beside a shoulder
      // as camera space (which would reject every under-deck cantilever).
      {radius:4.1,low:p.centre.y+3,high:p.centre.y+6.5},
    ];
    return envelopes.every(e=>{
      const overlap=(low:number,high:number)=>high>=e.low-margin&&low<=e.high+margin;
      return !(pierDistance<e.radius+margin&&overlap(bottom.y,top.y))&&
        !(beamDistance<e.radius+margin&&overlap(top.y-GP_SUPPORT.beamHeight,top.y));
    });
  });
}

/** Same triangle interpolation as the indexed terrain consumed by the renderer. */
export function grandPrixGroundHeight(g:GPGround,x:number,z:number):number {
  const u=clamp((x-g.minX)/g.step,0,g.columns-1.000001),v=clamp((z-g.minZ)/g.step,0,g.rows-1.000001);
  const i=Math.floor(u),j=Math.floor(v),a=u-i,b=v-j,k=j*g.columns+i;
  const h00=g.heights[k],h10=g.heights[k+1],h01=g.heights[k+g.columns],h11=g.heights[k+g.columns+1];
  return a+b<=1 ? h00+(h10-h00)*a+(h01-h00)*b : h11+(h01-h11)*(1-a)+(h10-h11)*(1-b);
}

/** Maximum gradient of a legacy earthwork triangle (about 51 degrees). */
export const LEGACY_GROUND_MAX_SLOPE=1.25;

function groundFor(samples:GPSample[],circuit:boolean):GPGround {
  const step=2,margin=100;
  const minX=Math.floor((Math.min(...samples.map(p=>p.centre.x))-margin)/step)*step;
  const minZ=Math.floor((Math.min(...samples.map(p=>p.centre.z))-margin)/step)*step;
  const columns=Math.ceil((Math.max(...samples.map(p=>p.centre.x))+margin-minX)/step)+1;
  const rows=Math.ceil((Math.max(...samples.map(p=>p.centre.z))+margin-minZ)/step)+1;
  const heights:number[]=[];
  const spine=samples.filter((_,i)=>i%4===0);
  const lowest=Math.min(...samples.map(p=>p.centre.y));
  // Every corner of a triangle under road+shoulder sees the same lower-branch cap.
  const capRadius=2.65+step*Math.SQRT2+1;
  for(let j=0;j<rows;j++) for(let i=0;i<columns;i++) {
    const x=minX+i*step,z=minZ+j*step;
    let sum=0,weight=0,nearest=Infinity,cap=Infinity;
    for(const p of spine) {
      const d2=(x-p.centre.x)**2+(z-p.centre.z)**2;
      const w=1/(d2+12)**2;
      sum+=p.centre.y*w;weight+=w; nearest=Math.min(nearest,d2);
      if(d2<capRadius**2) cap=Math.min(cap,p.centre.y-0.3-Math.abs(p.forward.y));
    }
    const distance=Math.sqrt(nearest),blend=clamp((distance-12)/100,0,1);
    const h=(sum/weight-0.36)*(1-blend)+(lowest-6)*blend;
    heights.push(Math.min(h,cap));
  }
  if(!circuit) {
    // The lower-branch cap is a hard safety bound, but used to leave vertical
    // grass walls at its edge. A separable lower envelope spreads each cut into
    // an embankment. Only lowering is allowed, so no protected road can be buried.
    // Each triangle's x/z slopes are <= limit/sqrt(2), hence |gradient| <= limit.
    const rise=step*LEGACY_GROUND_MAX_SLOPE/Math.SQRT2;
    for(let j=0;j<rows;j++) {
      for(let i=1;i<columns;i++){const k=j*columns+i;heights[k]=Math.min(heights[k],heights[k-1]+rise);}
      for(let i=columns-2;i>=0;i--){const k=j*columns+i;heights[k]=Math.min(heights[k],heights[k+1]+rise);}
    }
    for(let i=0;i<columns;i++) {
      for(let j=1;j<rows;j++){const k=j*columns+i;heights[k]=Math.min(heights[k],heights[k-columns]+rise);}
      for(let j=rows-2;j>=0;j--){const k=j*columns+i;heights[k]=Math.min(heights[k],heights[k+columns]+rise);}
    }
  }
  return {minX,minZ,step,columns,rows,heights};
}

/** Complete transformed pad footprint, including roof/flag/arm overhangs. */
export function padClearsCourse(pad:GPPad,samples:readonly GPSample[]):boolean {
  for(const p of samples) {
    const dx=p.centre.x-pad.centre.x,dz=p.centre.z-pad.centre.z;
    const x=dx*pad.right.x+dz*pad.right.z,z=dx*pad.forward.x+dz*pad.forward.z;
    const distance=Math.hypot(Math.max(0,Math.abs(x)-pad.width/2),Math.max(0,Math.abs(z)-pad.length/2));
    // Near fixtures are beside the road. Nonlocal sections reserve the chase as well.
    const corridor=Math.abs(p.s-pad.s)>pad.length/2+9 ? 4.5 : 1.9;
    if(distance<corridor) return false;
  }
  return true;
}

export function buildGrandPrixLayout(track:Track,spec:RaceSpec):GrandPrixLayout {
  const count=Math.ceil(track.total/ROAD_SAMPLE_SPACING);
  const samples:GPSample[]=Array.from({length:count+1},(_,i)=>{
    const s=i*track.total/count,f=surfaceFrame(track,s);
    const a=track.table.frameAt(Math.max(0,s-.6)),b=track.table.frameAt(Math.min(track.total,s+.6));
    const turn=a.t.x*b.t.z-a.t.z*b.t.x;
    let index=0;
    for(let j=1;j<track.landmarks.length;j++) if(track.landmarks[j].s<=s) index=j;
    return {s,centre:point(f.centre),right:point(f.right),up:point(f.up),forward:point(f.forward),
      kind:track.landmarks[index]?.kind||'ramp',turn,bridge:false};
  });
  const circuit=spec.archetype==='circuito';
  if(!circuit) for(const p of samples) {
    p.bridge=samples.some(q=>Math.abs(p.s-q.s)>14&&Math.hypot(p.centre.x-q.centre.x,p.centre.z-q.centre.z)<8&&p.centre.y-q.centre.y>2);
  }
  const ground=groundFor(samples,circuit);
  const supports:GrandPrixLayout['supports']=[];
  if(!circuit) for(let i=16;i<samples.length;i+=48) {
    const p=samples[i];if(!p.bridge)continue;
    for(const side of [Math.sign(p.turn)||1,-(Math.sign(p.turn)||1)]) {
      for(const offset of [4.8,6.2,7.6]) {
        const deck={x:p.centre.x+p.right.x*side*2.05,y:p.centre.y-.2,z:p.centre.z+p.right.z*side*2.05};
        const top={x:p.centre.x+p.right.x*side*offset,y:deck.y,z:p.centre.z+p.right.z*side*offset};
        const bottom={...top,y:grandPrixGroundHeight(ground,top.x,top.z)};
        if(top.y-bottom.y<.3)continue;
        const clear=supportClearsCourse({top,bottom,deck},samples);
        if(clear) {supports.push({top,bottom,deck});break;}
      }
      if(supports.length&&supports[supports.length-1].deck.y===p.centre.y-.2)break;
    }
  }
  const pads:GPPad[]=[];
  const makePad=(id:string,kind:GPPad['kind'],s:number,side:-1|1,offset:number,width:number,length:number,height:number):GPPad=>{
    const f=surfaceFrame(track,s),right=horizontal(f.right),forward=horizontal(f.forward);
    const centre=roadPoint(track.table.frameAt(s),track.tubeRadius,side*offset,-.04);
    centre.y=Math.max(centre.y,roadPoint(track.table.frameAt(Math.max(0,s-length/2)),track.tubeRadius,side*offset,-.04).y);
    const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,z])=>({
      x:centre.x+right.x*x*width/2+forward.x*z*length/2,y:centre.y,
      z:centre.z+right.z*x*width/2+forward.z*z*length/2,
    }));
    const foundation=Math.max(.14,...corners.map(p=>centre.y-grandPrixGroundHeight(ground,p.x,p.z)+.08));
    return {id,kind,s,side,centre:point(centre),right:point(right),forward:point(forward),width,length,height,foundation,corners,radius:Math.hypot(width,length)/2};
  };
  let pitSide: -1|1=1;
  for(const side of [1,-1] as const) {
    const bays=Array.from({length:5},(_,i)=>makePad(`garage-${i+1}`,'garage',6.5+i*3.2,side,5.35,3.8,3.18,2.9));
    if(bays.every(p=>padClearsCourse(p,samples))) {pads.push(...bays);pitSide=side;break;}
  }
  for(const [id,kind,s,side,offset,width,length,height] of [
    ['main-stand','stand',13,-pitSide,5.4,3.8,10.8,3.5],
    ['finish-stand','finish',track.finishS-5,pitSide,5.1,3.6,6.8,3.1],
    ['finish-official','marshal',track.finishS+1,-pitSide,3.55,2.2,2.2,2.8],
  ] as const) {
    const pad=makePad(id,kind,s,side as -1|1,offset,width,length,height);
    if(padClearsCourse(pad,samples)) pads.push(pad);
  }
  const bends=track.landmarks.filter(l=>['sweep','hairpin','chicane'].includes(l.kind));
  for(let i=0;i<Math.min(3,bends.length);i++) {
    const s=bends[i].s+7;
    for(const side of [1,-1] as const) {
      const pad=makePad(`marshal-${i+1}`,'marshal',s,side,5.8,2.4,2.4,2.8);
      if(padClearsCourse(pad,samples)) {pads.push(pad);break;}
    }
  }
  for(let i=0;i<Math.min(3,bends.length);i++) {
    for(const side of [-1,1] as const) {
      const s=bends[i].s-3;
      const pad=makePad(`corner-board-${i+1}`,'board',s,side,3.4,1.4,1.4,1.65);
      const clearPads=pads.every(p=>Math.hypot(p.centre.x-pad.centre.x,p.centre.z-pad.centre.z)>p.radius+pad.radius+.15);
      if(padClearsCourse(pad,samples)&&clearPads) {pads.push(pad);break;}
    }
  }
  const runoff:GrandPrixLayout['runoff']=[];
  track.landmarks.forEach((landmark,i)=>{
    const end=track.landmarks[i+1]?.s??track.total;
    if(!['sweep','hairpin','chicane'].includes(landmark.kind))return;
    const intervals=landmark.kind==='chicane'?[[.06,.46],[.54,.94]]:[[.025,.975]];
    for(const [a,b] of intervals) {
      const startS=landmark.s+(end-landmark.s)*a,endS=landmark.s+(end-landmark.s)*b;
      const points=samples.filter(p=>p.s>=startS&&p.s<=endS);
      const turn=points.reduce((sum,p)=>sum+p.turn,0);
      if(points.some(p=>p.bridge)||Math.abs(turn)<.01)continue;
      runoff.push({startS,endS,side:turn>0?1:-1,width:landmark.kind==='chicane'?1.6:2.4});
    }
  });
  const essential=pads.filter(p=>p.kind==='garage').length===5&&pads.some(p=>p.id==='main-stand')&&pads.some(p=>p.id==='finish-official');
  if(circuit&&!essential) throw new Error(`Circuit venue reservations did not fit ${spec.seed}.`);
  // The lane where every marble stops mid-race keeps its own ground.
  const stops=spec.pits,lane=stops?{startS:stops.first-PIT_STOPS.lead-1,endS:stops.first+stops.step*spec.marbles.length+PIT_STOPS.lead+1}:null;
  const inLane=(s:number,room=0)=>Boolean(lane&&s>lane.startS-room&&s<lane.endS+room);
  const laneZones=stops?spec.marbles.map(m=>{const p=roadPoint(track.table.frameAt(stops.first+stops.step*m.id),track.tubeRadius,stops.side*4.6);return {points:[{x:p.x,z:p.z}],radius:3.4};}):[];
  if(lane) {
    for(let i=pads.length-1;i>=0;i--)if((pads[i].kind==='board'||pads[i].kind==='marshal'&&pads[i].id!=='finish-official')&&inLane(pads[i].s,3))pads.splice(i,1);
    for(let i=runoff.length-1;i>=0;i--)if(runoff[i].side===stops!.side&&runoff[i].startS<lane.endS&&runoff[i].endS>lane.startS)runoff.splice(i,1);
  }
  return {circuit,samples,pads,ground,runoff,supports,pitSide,pitStart:3.8,pitEnd:23.6,startS:5.2,finishS:track.finishS,
    propExclusions:[...pads.map(p=>({points:[{x:p.centre.x,z:p.centre.z}],radius:p.radius+.4})),...laneZones],
    arcExclusions:[...(lane?[lane]:[]),{startS:0,endS:30},{startS:track.finishS-16,endS:track.total},
      ...pads.filter(p=>p.kind==='marshal').map(p=>({startS:p.s-8,endS:p.s+8}))],
  };
}
