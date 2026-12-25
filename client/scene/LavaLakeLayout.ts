/** Contained low basins, never a world-wide lava flood plane. */
import { stream } from '@shared/rng.ts';
import { clearsTrackPlan, sampleTrackPlan, type SceneryCourse, type PropExclusionZone } from './WorldLayout.ts';
import { withTerrainHeight, type TerrainHeightfield } from './TerrainLayout.ts';

export interface LavaLake {
  x: number; z: number; radius: number; level: number; depth: number; phase: number;
  /** Raised rock banks contain the higher main lake; local ponds use natural rims. */
  raisedBanks?: boolean;
  propExclusion: PropExclusionZone;
}

const SURFACE_LIFT = .02;
/** Main lake only. Local ponds follow their surrounding terrain at any altitude. */
export function lavaLevelCeiling(course: SceneryCourse): number {
  return course.table.frameAt(course.finishS).p.y - 3 - SURFACE_LIFT;
}

export function buildLavaLake(course: SceneryCourse, seed: string, terrain: TerrainHeightfield): LavaLake | null {
  const plan=sampleTrackPlan(course),rng=stream(seed,'cosmetic:magma:bottom-lake:v1');
  let lowest=Infinity;
  for(let i=0;i<=160;i++)lowest=Math.min(lowest,course.table.frameAt(course.total*i/160).p.y);
  const radius=Math.max(28,Math.min(52,terrain.reach*.24));
  let best:LavaLake|null=null,bestScore=Infinity;
  for(const fraction of [.8,.92,.67,.55]) for(const side of [-1,1]) for(let attempt=0;attempt<4;attempt++) {
    const f=course.table.frameAt(course.finishS*fraction);
    const offset=radius+16+attempt*8,along=rng.range(-12,12);
    const x=f.p.x+f.side.x*side*offset+f.t.x*along,z=f.p.z+f.side.z*side*offset+f.t.z*along;
    if(!clearsTrackPlan(x,z,radius+2,plan))continue;
    let rim=Infinity;
    for(let i=0;i<48;i++)rim=Math.min(rim,terrain.meshHeightAt(x+Math.cos(i*Math.PI/24)*radius,z+Math.sin(i*Math.PI/24)*radius));
    // Another three metres of visible lava, held inside a local rock bank.
    const level=Math.min(rim+2.75,lowest-5.45,lavaLevelCeiling(course)),cut=Math.max(0,terrain.meshHeightAt(x,z)-(level-4));
    const score=cut+Math.abs(f.p.y-lowest)*.15+attempt*2;
    if(score<bestScore){bestScore=score;best={x,z,radius,level,depth:4,raisedBanks:true,phase:rng.range(0,Math.PI*2),propExclusion:{points:[{x,z}],radius:radius+2}};}
  }
  return best;
}

/** Separated ponds at local ground heights, with independent cosmetic randomness. */
export function buildLavaPonds(course: SceneryCourse, seed: string, terrain: TerrainHeightfield, lake: LavaLake | null): LavaLake[] {
  const rng=stream(seed,'cosmetic:magma:scattered-ponds:v1'),plan=sampleTrackPlan(course);
  const ponds:LavaLake[]=[],count=3+rng.int(3);
  for(let attempt=0;attempt<320&&ponds.length<count;attempt++) {
    const radius=Math.max(terrain.cellSize*1.7,rng.range(12,21));
    if(radius>28)continue;
    const f=course.table.frameAt(course.finishS*rng.range(.12,1));
    const offset=radius+rng.range(14,100),angle=rng.range(0,Math.PI*2);
    const x=f.p.x+Math.cos(angle)*offset,z=f.p.z+Math.sin(angle)*offset;
    if(!clearsTrackPlan(x,z,radius+2,plan))continue;
    if([...(lake?[lake]:[]),...ponds].some(p=>Math.hypot(x-p.x,z-p.z)<radius+p.radius+10))continue;
    const centre=terrain.meshHeightAt(x,z);
    let rim=Infinity;
    for(let i=0;i<24;i++)rim=Math.min(rim,terrain.meshHeightAt(x+Math.cos(i*Math.PI/12)*radius,z+Math.sin(i*Math.PI/12)*radius));
    const level=rim-.3;
    if(centre-level>6)continue;
    const pond:LavaLake={x,z,radius,level,depth:2.4,phase:rng.range(0,Math.PI*2),propExclusion:{points:[{x,z}],radius:radius+2}};
    // Small basins must still occupy actual terrain triangles at this resolution.
    const positions=lavaLakePositions(pond,lakeTerrain(terrain,pond));
    let area=0;
    for(let i=0;i<positions.length;i+=9)area+=Math.abs(
      (positions[i+3]-positions[i])*(positions[i+8]-positions[i+2])-
      (positions[i+6]-positions[i])*(positions[i+5]-positions[i+2]))*.5;
    if(area<Math.PI*radius**2*.15)continue;
    ponds.push(pond);
  }
  return ponds;
}

/** Carved basins and local raised banks stay inside each reserved footprint. */
export function lakeTerrain(base: TerrainHeightfield, lake: LavaLake): TerrainHeightfield {
  return lavaTerrain(base,[lake]);
}

export function lavaTerrain(base: TerrainHeightfield, basins: readonly LavaLake[]): TerrainHeightfield {
  return withTerrainHeight(base,(x,z)=>{
    let height=base.heightAt(x,z);
    for(const lake of basins) {
      if(Math.abs(x-lake.x)>lake.radius||Math.abs(z-lake.z)>lake.radius)continue;
      const angle=Math.atan2(z-lake.z,x-lake.x);
      const shoreline=.84+.08*Math.sin(angle*3+lake.phase)+.05*Math.sin(angle*5-lake.phase);
      const r=Math.hypot(x-lake.x,z-lake.z)/(lake.radius*shoreline);
      if(r>=1)continue;
      const t=Math.max(0,Math.min(1,(r-.8)/.2)),weight=1-t*t*(3-2*t);
      const bowl=lake.level-lake.depth+lake.depth*2*r**4;
      height=Math.min(height,height+(bowl-height)*weight);
      if(lake.raisedBanks) {
        const smooth=(a:number,b:number)=>{const t=Math.max(0,Math.min(1,(r-a)/(b-a)));return t*t*(3-2*t);};
        const bank=smooth(.58,.76)*(1-smooth(.88,1));
        height+=Math.max(0,lake.level+1.4-height)*bank;
      }
    }
    return height;
  });
}

interface Vertex {x:number;y:number;z:number;r:number}
function clip(vertices:Vertex[],value:(p:Vertex)=>number):Vertex[] {
  const result:Vertex[]=[];
  for(let i=0;i<vertices.length;i++) {
    const a=vertices[i],b=vertices[(i+1)%vertices.length],av=value(a),bv=value(b);
    if(av<=0)result.push(a);
    if((av<=0)!==(bv<=0)) {
      const t=av/(av-bv);result.push({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t,z:a.z+(b.z-a.z)*t,r:a.r+(b.r-a.r)*t});
    }
  }
  return result;
}

/** Clip against the actual terrain triangles, so the shoreline cannot cover dry rock. */
export function lavaLakePositions(lake:LavaLake,terrain:TerrainHeightfield):Float32Array {
  const positions:number[]=[],step=terrain.cellSize,minX=terrain.centre.x-terrain.size/2,minZ=terrain.centre.z-terrain.size/2;
  const startX=Math.max(0,Math.floor((lake.x-lake.radius-minX)/step)),endX=Math.min(terrain.segments,Math.ceil((lake.x+lake.radius-minX)/step));
  const startZ=Math.max(0,Math.floor((lake.z-lake.radius-minZ)/step)),endZ=Math.min(terrain.segments,Math.ceil((lake.z+lake.radius-minZ)/step));
  const vertex=(i:number,j:number):Vertex=>{
    const x=minX+i*step,z=minZ+j*step,angle=Math.atan2(z-lake.z,x-lake.x);
    const shoreline=lake.raisedBanks ? .84+.08*Math.sin(angle*3+lake.phase)+.05*Math.sin(angle*5-lake.phase) : 1;
    return {x,z,y:terrain.meshHeightAt(x,z),r:Math.hypot(x-lake.x,z-lake.z)/shoreline};
  };
  for(let j=startZ;j<endZ;j++)for(let i=startX;i<endX;i++) {
    const a=vertex(i,j),b=vertex(i+1,j),c=vertex(i,j+1),d=vertex(i+1,j+1);
    for(const triangle of [[a,c,b],[b,c,d]]) {
      const polygon=clip(clip(triangle,p=>p.y-lake.level),p=>p.r-lake.radius*(lake.raisedBanks?.82:.98));
      for(let k=1;k<polygon.length-1;k++)for(const p of [polygon[0],polygon[k],polygon[k+1]])positions.push(p.x,lake.level+SURFACE_LIFT,p.z);
    }
  }
  return new Float32Array(positions);
}
