/** Small grounded bank rocks/reeds, outside every course and reserved sign. */
import { stream } from '@shared/rng.ts';
import type { WaterFeatureLayout } from './WaterFeatureLayout.ts';
import { sampleTrackPlan, clearsTrackPlan, clearsPropExclusions, type GroundHeightAt, type SceneryCourse, type PropExclusionZone } from './WorldLayout.ts';
export interface WaterBank {id:number;x:number;y:number;z:number;radius:number;height:number;rotation:number;plantScale:number}
export function buildWaterBankLayout(course:SceneryCourse,water:WaterFeatureLayout,ground:GroundHeightAt,reserved:readonly PropExclusionZone[]=[]):WaterBank[] {
  const rng=stream(water.seed,'cosmetic/jungle-water-banks-v1'),plan=sampleTrackPlan(course),result:WaterBank[]=[];
  for(let segment=0;segment<water.river.length-1;segment++) {
    if(segment===water.waterfallSegment)continue;
    const a=water.river[segment],b=water.river[segment+1],dx=b.x-a.x,dz=b.z-a.z,length=Math.hypot(dx,dz),steps=Math.ceil(length/3);
    if(length<1e-6)continue;
    for(let step=0;step<steps;step++)for(const side of [-1,1]) {
      const t=(step+.25+rng.next()*.5)/steps,offset=(a.width+(b.width-a.width)*t)/2+rng.range(.75,1.45);
      const x=a.x+dx*t-dz/length*side*offset,z=a.z+dz*t+dx/length*side*offset;
      const radius=rng.range(.65,1.25),plantScale=rng.range(.48,.7),bound=Math.max(radius,plantScale*1.7);
      if(!clearsTrackPlan(x,z,bound,plan)||!clearsPropExclusions(x,z,bound,reserved)||result.some(p=>Math.hypot(p.x-x,p.z-z)<p.radius+radius*.6))continue;
      let foundation=ground(x,z)-.1;
      for(let j=0;j<12;j++)foundation=Math.min(foundation,ground(x+Math.cos(j*Math.PI/6)*bound,z+Math.sin(j*Math.PI/6)*bound)-.1);
      const waterY=a.y+(b.y-a.y)*t;if(waterY-foundation>2.4)continue;
      result.push({id:result.length,x,y:foundation,z,radius:bound,height:Math.max(.8,waterY-foundation+.45),rotation:rng.range(0,Math.PI*2),plantScale});
    }
  }
  return result;
}
