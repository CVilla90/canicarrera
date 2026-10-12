/** Pure display geometry. Never consumed by race physics or generation. */
import type { TrackFrame } from '@shared/curve.ts';
import type { Track } from '@shared/track.ts';
import type { TrackStyle } from '@shared/palette.ts';
import { PHYSICS } from '@shared/spec.ts';
import { Vec3, clamp } from '@shared/vec3.ts';

export const ROAD_HALF_WIDTH = 1.3;
export const ROAD_THICKNESS = 0.12;
export const ROAD_CONTACT_GAP = 0.005;
export const ROAD_SAMPLE_SPACING = 0.25;

/** Orthonormal right/up/forward basis and the visible running surface. */
export function surfaceFrame(track: Track, s: number) {
  const frame = track.table.frameAt(s);
  return {centre:roadPoint(frame,track.tubeRadius,0),right:frame.side,
    up:frame.d.clone().scale(-1),forward:frame.t};
}

/** Point relative to road centre; lift follows track-local up. */
export function roadPoint(
  frame: TrackFrame, radius: number, lateral: number, lift = 0, out = new Vec3(),
): Vec3 {
  return out.set(
    frame.p.x + frame.d.x * (radius - lift) + frame.side.x * lateral,
    frame.p.y + frame.d.y * (radius - lift) + frame.side.y * lateral,
    frame.p.z + frame.d.z * (radius - lift) + frame.side.z * lateral,
  );
}

export function marblePresentationPosition(
  style: TrackStyle, frame: TrackFrame, radius: number, theta: number, out = new Vec3(),
): Vec3 {
  const offset = radius - PHYSICS.marbleRadius - 0.05;
  if (style === 'road') {
    // Linear spacing matches the sim's angular-arc collision approximation.
    return roadPoint(frame, radius, theta * offset, PHYSICS.marbleRadius + ROAD_CONTACT_GAP, out);
  }
  return out.set(
    frame.p.x + frame.d.x * Math.cos(theta) * offset + frame.side.x * Math.sin(theta) * offset,
    frame.p.y + frame.d.y * Math.cos(theta) * offset + frame.side.y * Math.sin(theta) * offset,
    frame.p.z + frame.d.z * Math.cos(theta) * offset + frame.side.z * Math.sin(theta) * offset,
  );
}

/** Tests inspect these exact rendered vertices, including their float precision. */
export function roadRibbonData(
  track: Track, left: number, right: number, leftLift = 0, rightLift = leftLift,
) {
  const steps = Math.max(1, Math.ceil(track.total / ROAD_SAMPLE_SPACING));
  const positions = new Float32Array((steps + 1) * 6);
  const uvs = new Float32Array((steps + 1) * 4);
  const indices = new Uint32Array(steps * 6);
  const point = new Vec3();
  for (let i = 0; i <= steps; i++) {
    const s = i * track.total / steps;
    const frame = track.table.frameAt(s);
    for (let edge = 0; edge < 2; edge++) {
      roadPoint(frame, track.tubeRadius, edge ? right : left, edge ? rightLift : leftLift, point);
      positions.set([point.x, point.y, point.z], i * 6 + edge * 3);
      uvs.set([edge ? right : left, s], i * 4 + edge * 2);
    }
    if (i < steps) {
      const a = i * 2;
      indices.set([a, a + 2, a + 1, a + 1, a + 2, a + 3], i * 6);
    }
  }
  return { positions, uvs, indices, steps };
}

// Track ownership is weak: replacing a race releases this CPU surface too.
const contactSurfaces=new WeakMap<Track,ReturnType<typeof roadRibbonData>>();

function contactSurface(track:Track) {
  let road=contactSurfaces.get(track);
  if(!road) {road=roadRibbonData(track,-ROAD_HALF_WIDTH,ROAD_HALF_WIDTH);contactSurfaces.set(track,road);}
  return road;
}

export const ROAD_SHADOW_SEGMENTS=8;
export const ROAD_SHADOW_VERTICES=ROAD_SHADOW_SEGMENTS*6;
export const ROAD_SHADOW_SIZE=.93;

/**
 * Project a soft footprint onto the exact road faces, rather than a tangent
 * plane that can slice through sharp legacy bends. Fixed-size caller-owned
 * arrays are reused every frame. Depth bias belongs to the shadow material;
 * every geometric point remains coplanar with its source asphalt triangle.
 */
export function writeRoadShadow(track:Track,s:number,lateral:number,positions:Float32Array,uvs:Float32Array,vertexOffset=0):void {
  const road=contactSurface(track),frame=track.table.frameAt(s);
  const centre=roadPoint(frame,track.tubeRadius,lateral);
  const segment=clamp(Math.floor(s/track.total*road.steps),0,road.steps-1);
  const start=clamp(segment-ROAD_SHADOW_SEGMENTS/2,0,Math.max(0,road.steps-ROAD_SHADOW_SEGMENTS));
  for(let i=0;i<ROAD_SHADOW_VERTICES;i++) {
    const triangleVertex=Math.min(start*6+i,road.indices.length-1);
    const index=road.indices[triangleVertex]*3,output=vertexOffset+i;
    const x=road.positions[index],y=road.positions[index+1],z=road.positions[index+2];
    positions[output*3]=x;positions[output*3+1]=y;positions[output*3+2]=z;
    const dx=x-centre.x,dy=y-centre.y,dz=z-centre.z;
    uvs[output*2]=.5+(dx*frame.side.x+dy*frame.side.y+dz*frame.side.z)/ROAD_SHADOW_SIZE;
    uvs[output*2+1]=.5+(dx*frame.t.x+dy*frame.t.y+dz*frame.t.z)/ROAD_SHADOW_SIZE;
  }
}

/** Closest point on a triangle: plane interior, otherwise its three edges. */
function closestOnTriangle(p:Vec3,a:Vec3,b:Vec3,c:Vec3,normal:Vec3):Vec3 {
  const ab=b.clone().sub(a),ac=c.clone().sub(a),ap=p.clone().sub(a);
  normal.copy(ab).cross(ac).normalize();
  const projected=p.clone().addScaled(normal,-ap.dot(normal)),v=projected.clone().sub(a);
  const aa=ab.dot(ab),bb=ac.dot(ac),cross=ab.dot(ac),denominator=aa*bb-cross*cross;
  const u=(bb*v.dot(ab)-cross*v.dot(ac))/denominator;
  const w=(aa*v.dot(ac)-cross*v.dot(ab))/denominator;
  if(u>=0&&w>=0&&u+w<=1) return projected;
  let best=a.clone(),distance=Infinity;
  for(const [start,end] of [[a,b],[b,c],[c,a]]) {
    const edge=end.clone().sub(start),t=clamp(p.clone().sub(start).dot(edge)/edge.lengthSq(),0,1);
    const q=start.clone().addScaled(edge,t),d=q.clone().sub(p).lengthSq();
    if(d<distance) {distance=d;best=q;}
  }
  return best;
}

/**
 * Seat a sphere/point against the actual Float32 asphalt triangles. Corrections
 * move only along local up, preserving the simulation's lateral spacing.
 * clearance is sphere radius + air gap, or the shadow's small surface bias.
 */
export function roadContactPosition(track:Track,s:number,lateral:number,clearance:number,out=new Vec3(),surfaceNormal?:Vec3):Vec3 {
  const road=contactSurface(track);
  const frame=track.table.frameAt(s),up=frame.d.clone().scale(-1);
  roadPoint(frame,track.tubeRadius,lateral,clearance,out);
  const segment=clamp(Math.floor(s/track.total*road.steps),0,road.steps-1);
  const normal=new Vec3();
  for(let iteration=0;iteration<4;iteration++) {
    let distance=Infinity,nearest=new Vec3(),nearestNormal=new Vec3();
    for(let t=Math.max(0,segment*2-2);t<Math.min(road.steps*2,segment*2+4);t++) {
      const vertex=(n:number)=>{const k=road!.indices[t*3+n]*3;return new Vec3(road!.positions[k],road!.positions[k+1],road!.positions[k+2]);};
      const q=closestOnTriangle(out,vertex(0),vertex(1),vertex(2),normal),d=out.distanceTo(q);
      if(d<distance) {distance=d;nearest=q;nearestNormal.copy(normal);}
    }
    surfaceNormal?.copy(nearestNormal);
    const delta=out.clone().sub(nearest),sign=delta.dot(nearestNormal)>=0?1:-1;
    const error=clearance-sign*distance;
    if(Math.abs(error)<1e-7) break;
    const derivative=distance>1e-9?sign*delta.dot(up)/distance:nearestNormal.dot(up);
    out.addScaled(up,error/Math.max(.25,derivative));
  }
  return out;
}
