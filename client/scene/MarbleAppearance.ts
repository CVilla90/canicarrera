/** Seamless direction-based enamel patterns. Stable across texture sizes/presets. */
import { stream } from '@shared/rng.ts';
export interface MarblePattern {family:'ribbon'|'bands'|'eye';phase:number;tilt:number}
export function marblePattern(seed:string,id:number):MarblePattern {
  const rng=stream(seed,`cosmetic:marble-pattern:${id}`);
  return {family:(['ribbon','bands','eye'] as const)[id%3],phase:rng.range(0,Math.PI*2),tilt:rng.range(-.45,.45)};
}
const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t);};
/** 0 is the dominant race hue; 1 is warm pearl. No longitude seam or pole singularity. */
export function patternValue(p:MarblePattern,x:number,y:number,z:number):number {
  const u=x*Math.cos(p.phase)+z*Math.sin(p.phase),v=z*Math.cos(p.phase)-x*Math.sin(p.phase);
  if(p.family==='ribbon') {
    const wave=Math.sin(4.4*u+2.9*y+1.2*Math.sin(3*v+1.8*y));
    return smooth(.6,.82,wave)*.92;
  }
  if(p.family==='bands') {
    const axis=.72*y+.6*u+p.tilt*v;
    const band=Math.min(Math.abs(axis-.39),Math.abs(axis+.39));
    return 1-smooth(.065,.12,band);
  }
  const lens=Math.abs(u+.25*Math.sin(y*3+v));
  const width=.065+.23*(1-y*y);
  return 1-smooth(width-.035,width+.015,lens);
}
