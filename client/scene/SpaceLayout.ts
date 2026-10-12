/** Cosmic placement, without renderer or simulation state. */
import { stream } from '@shared/rng.ts';
import type { SceneryCourse } from './WorldLayout.ts';

export interface SpaceBody { kind: 'planet' | 'ringed' | 'neutron' | 'black-hole'; x: number; y: number; z: number; radius: number; phase: number; hue: number }
export interface SpaceLayout { bodies: SpaceBody[] }

export function buildSpaceLayout(course: SceneryCourse, seed: string): SpaceLayout {
  const rng = stream(seed, 'cosmetic/space-bodies-v1'), bodies: SpaceBody[] = [];
  const count = Math.ceil(course.total / 3)+1;
  const samples = Array.from({ length: count }, (_, i) => course.table.frameAt(i/(count-1)*course.total).p);
  for (let i=0; i<10; i++) {
    const kind = i===2 ? 'black-hole' : i===5 ? 'neutron' : i%3===0 ? 'ringed' : 'planet';
    for (let attempt=0; attempt<40; attempt++) {
      const f = course.table.frameAt(course.total*(i+.5)/10), radius = kind==='black-hole' ? 12 : kind==='neutron' ? 5 : rng.range(12, 27);
      const side = (i%2 ? -1 : 1)*rng.range(95, 165), lift = rng.range(35, 105);
      const x=f.p.x+f.side.x*side-f.d.x*lift, y=f.p.y+f.side.y*side-f.d.y*lift, z=f.p.z+f.side.z*side-f.d.z*lift;
      // Include the ring/accretion envelope and the entire feeding star system.
      const envelope=kind==='black-hole' ? 60 : radius*2.2;
      if (samples.some(p => Math.hypot(p.x-x,p.y-y,p.z-z)<envelope+24) || bodies.some(b=>Math.hypot(b.x-x,b.y-y,b.z-z)<envelope+b.radius*2.2+12)) continue;
      bodies.push({kind,x,y,z,radius,phase:rng.range(0,Math.PI*2),hue:rng.next()}); break;
    }
  }
  return { bodies };
}
