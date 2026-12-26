/** Serializable shot decisions. Music and render cadence never enter this plan. */
import { PerspectiveCamera, Vector3 } from 'three';
import { COUNTDOWN } from '@shared/sim.ts';
import type { Track } from '@shared/track.ts';
import { PALETTES } from '@shared/palette.ts';
import { PHYSICS } from '@shared/spec.ts';
import { stream } from '@shared/rng.ts';
import type { PresentationTimeline, PresentationSample } from './PresentationTimeline.ts';
import { surfaceFrame } from './TrackPresentation.ts';
import type { WaterFeatureLayout } from './WaterFeatureLayout.ts';

export type ShotKind = 'chase' | 'side' | 'aerial' | 'trackside' | 'podium';
export interface Shot {
  id: string;
  kind: ShotKind;
  startTime: number;
  endTime: number;
  subjectIds: number[];
  anchorS: number;
  side: -1 | 1;
  scale: number;
  stationHeight?: number;
  waterView?: boolean;
  waterFocus?: { lip: { x: number; y: number; z: number }; pool: { x: number; y: number; z: number } };
  reason: 'default' | 'podium' | 'battle' | 'landmark' | 'passby' | 'split' | 'merge';
  /** Stable cosmetic extension; independent of physics and playback cadence. */
  extraSeconds?: number;
}
export interface CameraPlan { shots: Shot[]; rejected: { id: string; reason: string }[] }
export interface ShotValidator { (shot: Shot): boolean; reason?: string }
export const CHASE_FOV = 58;
export const shotFov = (kind: ShotKind) => ({ chase: CHASE_FOV, side: 46, aerial: 52, trackside: 72, podium: 40 })[kind];

/** Half-open intervals; the final endpoint belongs to the last shot. */
export function shotAt(plan: CameraPlan, time: number): Shot {
  return plan.shots.find(shot => time >= shot.startTime && time < shot.endTime)
    ?? (time < 0 ? plan.shots[0] : plan.shots[plan.shots.length - 1]);
}

/** Keep the encoded frame's opening shot for its entire forward shutter. */
export function shutterTimes(plan: CameraPlan, time: number, duration: number, samples: number): number[] {
  // The introduction flows into the countdown without a cut.
  if (time < 0) return Array.from({ length: samples }, (_, i) => time + i * duration / samples);
  const shot = shotAt(plan, time), end = Math.max(shot.startTime, shot.endTime - 1e-7);
  return Array.from({ length: samples }, (_, i) => Math.min(end, Math.max(shot.startTime, time + i * duration / samples)));
}

/** Direct geometry at a canonical sample; no stateful smoothing across cuts. */
export function insertCamera(shot: Shot, sample: PresentationSample, track: Track, road: boolean, aspect: number, camera: PerspectiveCamera): void {
  const subjects = shot.subjectIds.map(id => sample.marbles[id]);
  const centre = new Vector3();
  for (const subject of subjects) centre.add(subject.position);
  centre.multiplyScalar(1 / subjects.length);
  const s = subjects.reduce((sum, m) => sum + m.s, 0) / subjects.length;
  const frame = track.table.frameAt(shot.kind === 'trackside' ? shot.anchorS : s);
  const up = new Vector3(-frame.d.x, -frame.d.y, -frame.d.z);
  const right = new Vector3(frame.side.x, frame.side.y, frame.side.z);
  const forward = new Vector3(frame.t.x, frame.t.y, frame.t.z);
  const framing = shot.scale * (aspect < 1 ? 1.45 : 1);
  camera.position.copy(centre);
  if (shot.kind === 'side') camera.position.addScaledVector(right, shot.side * 5 * framing).addScaledVector(up, 1.8 * framing).addScaledVector(forward, -1.5);
  if (shot.kind === 'aerial') camera.position.addScaledVector(up, 12 * framing).addScaledVector(forward, -5 * framing);
  if (shot.waterView) camera.position.copy(centre)
    .add(new Vector3(0, 18 * framing, 0)).addScaledVector(forward, -2 * framing);
  if (shot.kind === 'trackside') {
    const anchor = road ? surfaceFrame(track, shot.anchorS).centre : frame.p;
    camera.position.set(anchor.x, anchor.y, anchor.z).addScaledVector(right, shot.side * 7.4 * framing)
      .addScaledVector(up, (shot.stationHeight ?? 2.6) * framing);
  }
  camera.up.copy(shot.waterView ? new Vector3(0, 1, 0) : up);
  camera.aspect = aspect;
  camera.fov = shotFov(shot.kind);
  let target = shot.waterView ? centre.clone().add(new Vector3(0, -1, 0)) : centre;
  if (shot.kind === 'trackside') {
    // Both the position and orientation are fixed. Tracking the moving pack
    // here would turn a pass-by into a pan and remove its sense of speed.
    const anchor = road ? surfaceFrame(track, shot.anchorS).centre : frame.p;
    target = new Vector3(anchor.x, anchor.y, anchor.z).addScaledVector(up,
      road ? PHYSICS.marbleRadius : -(track.tubeRadius - PHYSICS.marbleRadius - .05));
  }
  if (shot.waterFocus) {
    // Frame the actual fall and racers together through the channel aperture.
    // The old overhead racer target could not show a fall 25 m beside the road.
    const { lip, pool } = shot.waterFocus;
    const points = [...subjects.map(s => s.position), new Vector3(lip.x, lip.y, lip.z), new Vector3(pool.x, pool.y, pool.z)];
    const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const point of points) { min.min(point); max.max(point); }
    target = min.clone().add(max).multiplyScalar(.5);
    const halfFov = shotFov(shot.kind) * Math.PI / 360;
    const limitingFov = Math.min(halfFov, Math.atan(Math.tan(halfFov) * aspect));
    const radius = Math.max(...points.map(p => p.distanceTo(target))) + 1.5;
    const distance = radius / Math.sin(limitingFov) / .78 * shot.scale;
    // Stay above the open channel: its high rim otherwise hides racer flanks
    // when a camera is placed downstream of the distant waterfall.
    camera.position.copy(centre).add(new Vector3(0, distance, 0))
      .addScaledVector(right, shot.side * .35 * distance);
  }
  camera.lookAt(target);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

export function buildCameraPlan(timeline: PresentationTimeline, validate: ShotValidator,
  water: WaterFeatureLayout | null = null): CameraPlan {
  const duration = timeline.summary.videoDuration, firstFinish = timeline.firstFinishTime;
  const protectedStart = COUNTDOWN + 5, protectedEnd = firstFinish - 5;
  const candidates: { shot: Shot; score: number }[] = [];
  // Observe actual order swaps at 20 Hz, independently of coarse sim audio events.
  let previous = timeline.sample(protectedStart, 16 / 9).standings[0];
  for (let time = protectedStart + .05; time < protectedEnd; time += .05) {
    const observation = timeline.sample(time, 16 / 9), leader = observation.standings[0];
    if (leader !== previous) {
      const start = time - .85, end = time + 2.65;
      if (start >= protectedStart && end <= protectedEnd) candidates.push({ score: 100 - time * .001,
        shot: { id: `battle-${Math.round(time * 20)}`, kind: 'side', startTime: start, endTime: end,
          subjectIds: [previous, leader], anchorS: observation.marbles[leader].s, side: 1, scale: 1, reason: 'battle' } });
      previous = leader;
    }
  }
  // Curves create meaningful geographic reveals; these are spatial, not timed cuts.
  for (const landmark of timeline.track.landmarks.filter(l => ['sweep', 'hairpin', 'spiral', 'chicane'].includes(l.kind))) {
    for (let time = protectedStart; time + 4 <= protectedEnd; time += .25) {
      const sample = timeline.sample(time, 16 / 9), leader = sample.standings[0];
      if (Math.abs(sample.marbles[leader].s - landmark.s) > 1.5) continue;
      candidates.push({ score: 40 - time * .001,
        shot: { id: `landmark-${Math.round(landmark.s * 100)}`, kind: 'aerial', startTime: time, endTime: time + 4,
          subjectIds: [leader, sample.standings[1]], anchorS: landmark.s, side: 1, scale: 1, reason: 'landmark' } });
      break;
    }
  }
  // A short fixed station ahead of the approaching leader: real trace speed,
  // roughly five metres of travel past the lens, not a simulation speed boost.
  const passbys: { shot: Shot; score: number }[] = [];
  for (let time = protectedStart + 1; time < protectedEnd - 1; time += .5) {
    const sample = timeline.sample(time, 16 / 9), leader = sample.standings[0];
    const speed = (timeline.sample(time + .05, 16 / 9).marbles[leader].s -
      timeline.sample(time - .05, 16 / 9).marbles[leader].s) / .1;
    if (speed < 4) continue;
    const anchorS = sample.marbles[leader].s;
    const before = timeline.track.table.frameAt(anchorS - 3), after = timeline.track.table.frameAt(anchorS + 3);
    if (before.t.dot(after.t) < Math.cos(Math.PI / 7)) continue;
    const length = Math.max(.65, Math.min(1.05, 5.2 / speed));
    passbys.push({ score: 65 + Math.min(speed, 15) * .1,
      shot: { id: `passby-${Math.round(time * 20)}`, kind: 'trackside', startTime: time - length / 2, endTime: time + length / 2,
        subjectIds: [leader], anchorS, side: 1, scale: 1,
        stationHeight: PALETTES[timeline.spec.palette].trackStyle === 'channel' ? 8.5 : 2.6, reason: 'passby' } });
  }
  const passbySites: number[] = [];
  for (const candidate of passbys.sort((a, b) => b.score - a.score || a.shot.startTime - b.shot.startTime)) {
    if (passbySites.some(time => Math.abs(time - candidate.shot.startTime) < 2)) continue;
    candidates.push(candidate); passbySites.push(candidate.shot.startTime);
    if (passbySites.length === 12) break;
  }
  if (water) {
    for (let time = protectedStart; time + 3 <= protectedEnd; time += .25) {
      const sample = timeline.sample(time, 16 / 9), leader = sample.standings[0];
      if (Math.abs(sample.marbles[leader].s - water.revealS) > 1.5) continue;
      candidates.push({ score: 75 - time * .001,
        shot: { id: `waterfall-${Math.round(water.crossingS)}`, kind: 'aerial', startTime: time, endTime: time + 3,
          subjectIds: Math.abs(sample.marbles[leader].s - sample.marbles[sample.standings[1]].s) <= 12
            ? [leader, sample.standings[1]] : [leader], anchorS: water.crossingS, side: -1, scale: 1,
          waterView: true,
          waterFocus: { lip: water.river[water.waterfallSegment], pool: water.river[water.waterfallSegment + 1] },
          reason: 'landmark' } });
      break;
    }
  }
  const selected: Shot[] = [], rejected: CameraPlan['rejected'] = [];
  const budget = Math.max(0, (firstFinish - COUNTDOWN) * .25);
  for (const { shot: original } of candidates.sort((a, b) => b.score - a.score || a.shot.id.localeCompare(b.shot.id))) {
    if (selected.length >= 3) break;
    const extraSeconds = stream(timeline.spec.seed, `cosmetic/camera-duration/${original.id}`).range(2, 3);
    const shot = { ...original, extraSeconds };
    if (selected.filter(s => s.kind === shot.kind).length >= (shot.kind === 'side' || shot.kind === 'trackside' ? 1 : 2)) continue;
    if (selected.reduce((sum, s) => sum + s.endTime - s.startTime, 0) + shot.endTime - shot.startTime + extraSeconds > budget) continue;
    let accepted: Shot | null = null;
    // Try the full extension around, before and after the original beat. A
    // longer unsafe view is omitted; the visibility gate still samples all of it.
    for (const before of [.5, 1, 0]) {
      const startTime = shot.startTime - extraSeconds * before, endTime = shot.endTime + extraSeconds * (1 - before);
      if (startTime < protectedStart || endTime > protectedEnd || selected.some(s => startTime < s.endTime + 6 && endTime > s.startTime - 6)) continue;
      for (const scale of shot.kind === 'trackside' ? [1, 1.25, 1.65, 2.1] : [1, 1.12, 1.25]) {
        for (const side of [1, -1] as const) {
          const adjusted = { ...shot, startTime, endTime, scale, side };
          if (validate(adjusted)) { accepted = adjusted; break; }
        }
        if (accepted) break;
      }
      if (accepted) break;
    }
    if (accepted) selected.push(accepted);
    else rejected.push({ id: shot.id, reason: validate.reason ?? 'occupancy, sightline or aspect safety' });
  }
  const shots: Shot[] = [];
  let time = 0;
  const chase = (end: number) => {
    if (end <= time) return;
    shots.push({ id: `chase-${shots.length}`, kind: 'chase', startTime: time, endTime: end,
      subjectIds: [], anchorS: 0, side: 1, scale: 1, reason: 'default' });
  };
  for (const shot of selected.sort((a, b) => a.startTime - b.startTime)) { chase(shot.startTime); shots.push(shot); time = shot.endTime; }
  if (!timeline.podium) chase(duration);
  else {
    chase(timeline.podiumAt);
    shots.push({ id: 'podium', kind: 'podium', startTime: timeline.podiumAt, endTime: duration, subjectIds: timeline.summary.finishOrder.slice(0, 3).map(m => m.id),
      anchorS: timeline.track.finishS, side: 1, scale: 1, reason: 'podium' });
  }
  return { shots, rejected };
}

export function roadTimeline(timeline: PresentationTimeline): boolean {
  return PALETTES[timeline.spec.palette].trackStyle === 'road';
}
