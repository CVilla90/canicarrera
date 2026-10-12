/** Version-four open motorsport layouts. Existing segment builders/physics stay v1. */
import { stream } from './rng.ts';
import { buildTrack, type Track } from './track.ts';
import type { Segment, TrackSpec } from './spec.ts';

export const CIRCUIT_TEMPLATES = ['apex', 'ess', 'club'] as const;
export type CircuitTemplate = typeof CIRCUIT_TEMPLATES[number];
/** Road, kerbs and immediate shoulder, plus dense-sampling error. */
export const CIRCUIT_CLEARANCE = 5.4;
export const CIRCUIT_LOCAL_ARC = 9;

export function circuitTemplate(seed: string): CircuitTemplate {
  return stream(seed, 'track.circuit').pick(CIRCUIT_TEMPLATES);
}

export function makeCircuitTrack(seed: string, template = circuitTemplate(seed), attempt = 0): TrackSpec {
  const rng = stream(seed, `track.circuit.${template}.${attempt}`);
  const scale = attempt < 0 ? 1.11 : rng.range(1.095, 1.125);
  const grade = attempt < 0 ? 0.074 : rng.range(0.070, 0.078);
  const dir = attempt < 0 ? 1 : (rng.chance(0.5) ? 1 : -1);
  const ramp = (len: number, slope = grade): Segment => ({k:'ramp',len:len*scale,drop:len*scale*slope});
  const sweep = (radius: number, degrees: number): Segment => {
    const turn = degrees * Math.PI / 180 * dir;
    const len = radius * scale * Math.abs(turn);
    return {k:'sweep',len,turn,drop:len*grade};
  };
  const chicane = (len: number, swing: number): Segment => ({
    k:'chicane',len:len*scale,swing:swing*scale*dir,beats:1,
    drop:Math.hypot(len, swing * 4.4)*scale*grade,
  });
  const hairpin = (radius: number): Segment => ({k:'hairpin',radius:radius*scale,dir,drop:Math.PI*radius*scale*grade});
  const finish = (len: number): Segment => ({k:'runout',len:len*scale,drop:len*scale*grade*0.9});
  const opening: Segment = {k:'ramp',len:28,drop:3.36};
  const segments: Segment[] = template === 'apex'
    ? [opening,sweep(12,80),ramp(18),chicane(28,2.1),hairpin(11),ramp(20),sweep(12,-100),finish(32)]
    : template === 'ess'
      ? [opening,sweep(14,65),ramp(18),chicane(30,2.5),hairpin(12),ramp(24),sweep(12,-100),finish(32)]
      : [opening,sweep(13,95),ramp(14),chicane(30,1.9),sweep(13,135),ramp(22),sweep(11,-75),finish(34)];
  return {heading:attempt < 0 ? 0 : rng.range(0,Math.PI*2),segments,tubeRadius:0.95,finishOffset:12};
}

/** Dense plan-space clearance; elevation is never used to excuse a crossing. */
export function circuitMeasurements(track: Track) {
  const n = Math.ceil(track.total / 0.75);
  const samples = Array.from({length:n+1},(_,i)=>{
    const s=i*track.total/n, f=track.table.frameAt(s);
    return {s,x:f.p.x,y:f.p.y,z:f.p.z,grade:Math.abs(f.t.y)};
  });
  let clearance = Infinity;
  const skip = Math.ceil(CIRCUIT_LOCAL_ARC / (track.total/n));
  for(let i=0;i<samples.length;i++) for(let j=i+skip;j<samples.length;j++) {
    const a=samples[i],b=samples[j];
    clearance=Math.min(clearance,Math.hypot(a.x-b.x,a.z-b.z));
  }
  return {length:track.total,drop:samples[0].y-samples[n].y,
    maxGrade:Math.max(...samples.map(p=>p.grade)),clearance};
}

export function validCircuit(track: Track): boolean {
  const m = circuitMeasurements(track);
  return m.length>=160 && m.length<=240 && m.drop<=24 && m.maxGrade<=0.16 && m.clearance>=CIRCUIT_CLEARANCE;
}

export function buildCircuitTrack(seed: string): TrackSpec {
  for(let attempt=0;attempt<6;attempt++) {
    const candidate=makeCircuitTrack(seed, circuitTemplate(seed), attempt);
    if(validCircuit(buildTrack(candidate))) return candidate;
  }
  const fallback=makeCircuitTrack('APEX-FALLBACK', 'apex', -1);
  if(!validCircuit(buildTrack(fallback))) throw new Error('Invalid Circuit fallback.');
  return fallback;
}
