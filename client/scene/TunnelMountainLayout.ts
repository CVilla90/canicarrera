/** Ground-founded terrain with an actual hole through it, never a floating sleeve. */
import type { Track } from '@shared/track.ts';
import type { LayoutVec3 } from './SetPieceLayout.ts';
import type { GroundHeightAt, PropExclusionZone } from './WorldLayout.ts';

interface Passage {
  startS: number; endS: number; interiorRadius: number;
  entrance: { p: LayoutVec3 }; exit: { p: LayoutVec3 }; axis: LayoutVec3;
}
export interface TunnelMountainLayout {
  shoulderScale: number;
  positions: number[];
  indices: number[];
  /** Bottom of each cross-section, embedded below the surrounding terrain. */
  foundations: LayoutVec3[];
  propExclusion: PropExclusionZone;
}
/** How much wider the foot is than the middle, as a share. */
const FOOT = .16;
const dot = (a: LayoutVec3, b: LayoutVec3) => a.x*b.x+a.y*b.y+a.z*b.z;
const sub = (a: LayoutVec3, b: LayoutVec3): LayoutVec3 => ({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const normal = (v: LayoutVec3): LayoutVec3 => {
  const d=Math.hypot(v.x,v.y,v.z); return {x:v.x/d,y:v.y/d,z:v.z/d};
};

/**
 * Loft a broad rocky ridge between two cut faces, each with an open portal.
 * The lower half is buried in the existing heightfield. A shifted ellipse
 * keeps every radial segment outside the hole even on steeply sloping tracks;
 * connecting an arbitrary ground point to a portal could otherwise seal it.
 * Non-local track and chase-camera envelopes reject the entire passage when
 * there is no space for its mountain. Call this during candidate selection.
 */
export function buildTunnelMountainLayout(track: Track, passage: Passage, heightAt: GroundHeightAt): TunnelMountainLayout | null {
  for(const shoulderScale of [1,.82,.65,.5]) {
    const mountain=buildMountainAtScale(track,passage,heightAt,shoulderScale);
    if(mountain)return mountain;
  }
  return null;
}

/** A compact grounded ridge can fit where broad shoulders cannot. Every
 * variant repeats the full bore, non-local camera and foundation checks. */
function buildMountainAtScale(track:Track,passage:Passage,heightAt:GroundHeightAt,shoulderScale:number):TunnelMountainLayout|null {
  const axis=normal(passage.axis), origin=passage.entrance.p;
  const side=normal({x:axis.z,y:0,z:-axis.x});
  const up=normal({x:-axis.y*side.z,y:axis.z*side.x-axis.x*side.z,z:axis.y*side.x});
  const chord=sub(passage.exit.p,origin), length=Math.hypot(chord.x,chord.y,chord.z);
  const sections=8, radial=32, radius=passage.interiorRadius;
  const point=(along:number,x:number,y:number):LayoutVec3 => ({
    x:origin.x+axis.x*along+side.x*x+up.x*y,
    y:origin.y+axis.y*along+side.y*x+up.y*y,
    z:origin.z+axis.z*along+side.z*x+up.z*y,
  });
  const profiles=Array.from({length:sections+1},(_,i)=>{
    const u=i/sections, crest=Math.sin(Math.PI*u);
    const width=radius*(1+1.7*shoulderScale)+crest*9*shoulderScale, roof=radius+3+crest*8*shoulderScale;
    const centre=point(u*length,0,0);
    let depth=radius+3;
    // Account for slopes across the full footprint; bury the foundation rather
    // than assuming the terrain directly under the track is representative.
    for(let j=0;j<16;j++) {
      const p=point(u*length,Math.sin(j*Math.PI/8)*width,0);
      depth=Math.max(depth,(centre.y-heightAt(p.x,p.z)+3)/up.y);
    }
    // The local-up direction has an X/Z component on a grade. Account for
    // that displacement too, not only the ground directly below the axis.
    for(let j=0;j<3;j++) {
      const foundation=point(u*length,0,-depth);
      depth+=Math.max(0,(foundation.y-heightAt(foundation.x,foundation.z)+3)/up.y);
    }
    return {width,roof,depth};
  });
  const profileAt=(along:number)=>{
    const f=Math.max(0,Math.min(sections,along/length*sections)), i=Math.min(sections-1,Math.floor(f)), t=f-i;
    return {width:profiles[i].width*(1-t)+profiles[i+1].width*t,
      roof:profiles[i].roof*(1-t)+profiles[i+1].roof*t,
      depth:profiles[i].depth*(1-t)+profiles[i+1].depth*t};
  };
  // The same course approaches each open portal through the continuing bore.
  // Protect those bends explicitly rather than misclassifying the approach as
  // another track inside a solid (filled-hole) bounding ellipse.
  for(let s=Math.max(0,passage.startS-24);s<=Math.min(track.total,passage.endS+24);s+=.75) {
    const frame=track.table.frameAt(s);
    for(const height of [0,4.4]) {
      const p={x:frame.p.x-frame.d.x*height-frame.t.x*(height?1.6:0),
        y:frame.p.y-frame.d.y*height-frame.t.y*(height?1.6:0),
        z:frame.p.z-frame.d.z*height-frame.t.z*(height?1.6:0)};
      const delta=sub(p,origin), along=dot(delta,axis);
      if(along < -10 || along > length+10) continue;
      const radial=Math.hypot(dot(delta,side),dot(delta,up));
      const margin=height>0 ? .55 : track.tubeRadius+.45;
      if(radial+margin>radius) return null;
    }
  }
  // The expanded ellipse is conservative for a sphere enclosing the track or
  // chase camera. Also reserve the portal faces beyond the nominal interval.
  for(let s=0;s<=track.total;s+=1.5) {
    if(s>=passage.startS-24&&s<=passage.endS+24) continue;
    const delta=sub(track.table.frameAt(s).p,origin), along=dot(delta,axis), margin=5.8+track.tubeRadius;
    if(along < -10-margin || along > length+10+margin) continue;
    const p=profileAt(along), half=(p.roof+p.depth)/2, bias=(p.roof-p.depth)/2;
    const across=dot(delta,side)/(p.width*1.1+margin), above=dot(delta,up)-bias;
    if(across**2+(above/(half*1.1+margin))**2<=1) return null;
    // Below its middle the hill does not close in again: it stands on a wide foot.
    if(above<0&&above>-half*1.1-margin&&Math.abs(across)<=1+FOOT) return null;
  }
  const positions:number[]=[], indices:number[]=[], foundations:LayoutVec3[]=[];
  const push=(p:LayoutVec3)=>{positions.push(p.x,p.y,p.z);};
  for(let i=0;i<=sections;i++) {
    const {width,roof,depth}=profiles[i], h=(roof+depth)/2, bias=(roof-depth)/2;
    for(let j=0;j<radial;j++) {
      const theta=j*2*Math.PI/radial, x=Math.sin(theta), y=Math.cos(theta);
      const a=x*x/(width*width)+y*y/(h*h), b=-2*y*bias/(h*h), c=bias*bias/(h*h)-1;
      const r=(-b+Math.sqrt(b*b-4*a*c))/(2*a);
      // Irregular strata and an asymmetric crest keep the silhouette from
      // reading as an enlarged tube. These are fixed functions of geometry.
      const rough=1+.045*Math.sin(theta*5+i*.8)+.025*Math.sin(theta*9-i*1.1);
      const outer=Math.max(radius+1,r*rough);
      // Foot slopes extend in front of the portal while the crown retreats
      // behind it, so the hole is cut into a hillside rather than a flat cap.
      const shoulder=(-9+Math.min(13,9+length*.15)*Math.max(0,y))*Math.cos(i/sections*Math.PI);
      // An ellipse narrows towards the ground, and a hill on a narrow foot reads as
      // a boulder set down on the grass. Below the middle the flanks fall straight
      // and then spread.
      const drop=bias-y*outer, low=Math.max(0,Math.min(1,drop/h));
      const foot=drop>0&&Math.abs(x)>.12 ? Math.sign(x)*Math.max(Math.abs(x*outer),width*(1+FOOT*low)*Math.min(1,Math.abs(x)*2.2)*(1+.03*Math.sin(theta*7+i))) : x*outer;
      push(point(i/sections*length+shoulder,foot,y*outer));
    }
    foundations.push(point(i/sections*length,0,-depth));
  }
  for(let i=0;i<sections;i++) for(let j=0;j<radial;j++) {
    const a=i*radial+j, b=i*radial+(j+1)%radial, c=a+radial, d=b+radial;
    indices.push(a,c,b,b,c,d);
  }
  // Annular cliff faces explicitly leave both entrances empty. The original
  // lining supplies the interior wall; there is no opaque cap across the bore.
  for(const end of [0,sections]) {
    const inner=positions.length/3;
    for(let j=0;j<radial;j++) {
      const theta=j*2*Math.PI/radial;
      push(point(end/sections*length,Math.sin(theta)*radius,Math.cos(theta)*radius));
    }
    for(let j=0;j<radial;j++) {
      const a=end*radial+j, b=end*radial+(j+1)%radial, c=inner+j, d=inner+(j+1)%radial;
      if(end===0) indices.push(a,b,c,b,d,c); else indices.push(a,c,b,b,c,d);
    }
  }
  const points=positions.reduce<{x:number;z:number}[]>((out,_,i)=>{
    if(i%3===0) out.push({x:positions[i],z:positions[i+2]}); return out;
  },[]);
  // A capsule around the axis encloses the sloping ridge's entire X/Z extent.
  const reservation=Math.max(...points.map(p=>{
    const d={x:p.x-origin.x,y:0,z:p.z-origin.z};
    const a=passage.exit.p.x-origin.x,b=passage.exit.p.z-origin.z;
    const t=Math.max(0,Math.min(1,(d.x*a+d.z*b)/(a*a+b*b)));
    return Math.hypot(d.x-a*t,d.z-b*t);
  }))+1;
  return {shoulderScale,positions,indices,foundations,propExclusion:{points:[origin,passage.exit.p],radius:reservation}};
}
