/** Fixed-tick visual trace, owned only by the selected client race. */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import { createRaceSim, COUNTDOWN, OUTRO, type SimSummary } from '@shared/sim.ts';
import { PHYSICS, type RaceSpec } from '@shared/spec.ts';
import type { Track } from '@shared/track.ts';
import { PALETTES } from '@shared/palette.ts';
import { Vec3, clamp } from '@shared/vec3.ts';
import { ChaseCamera } from './ChaseCamera.ts';
import { CHASE_FOV, insertCamera, roadTimeline, shotAt, type CameraPlan } from './CameraDirector.ts';
import { hasPodium, INTRO, outroSeconds, PODIUM } from '@shared/ceremony.ts';
import { poseIntro, posePodium, type Stage } from './Ceremony.ts';
import type { PodiumSite } from './Podium.ts';
import { marblePresentationPosition, roadContactPosition, roadPoint, ROAD_CONTACT_GAP } from './TrackPresentation.ts';

export const PRESENTATION_VERSION = 1;
export const PRESENTATION_MAX_TICKS = Math.ceil((COUNTDOWN + PHYSICS.maxRaceSeconds + OUTRO) / PHYSICS.dt) + 3;
const MARBLE_STRIDE = 9; // position xyz, orientation xyzw, arc length, lateral offset
const CAMERA_STRIDE = 7;

export function presentationSample(count: number) {
  return { time: 0, stage: 'race' as Stage, /** Seconds since the current stage began; 0 while racing. */ stageAge: 0,
    shotId: 'chase', subjectIds: [] as number[], fov: CHASE_FOV,
    camera: { position: new Vector3(), quaternion: new Quaternion() },
    marbles: Array.from({ length: count }, () => ({ position: new Vector3(), quaternion: new Quaternion(), s: 0, lateral: 0 })),
    standings: new Uint8Array(count) };
}
export type PresentationSample = ReturnType<typeof presentationSample>;

/** The three fastest: a straggler does not slow the sound of a race, nor does a winner who has stopped. */
export const leading = (speeds: number[]): number => speeds.sort((a, b) => b - a).slice(0, 3).reduce((sum, v) => sum + Math.max(0, v), 0) / Math.min(3, speeds.length);
/** Rounded, so that a score reads the same on every machine. */
export function paceOf(speeds: number[], step: number): { step: number; samples: number[] } {
  const top = Math.max(1e-6, ...speeds);
  return { step, samples: speeds.map(speed => Math.round(speed / top * 1000) / 1000) };
}

export class PresentationTimeline {
  plan: CameraPlan | null = null;
  /** Set by the scene once it knows where a stage fits. Without it the video stays at the finish line. */
  podium: PodiumSite | null = null;
  /** Seconds of introduction before the countdown, at negative times. */
  lead = 0;
  /** When the picture cuts to the podium. */
  readonly podiumAt: number;
  private readonly places: number[];
  readonly summary: SimSummary;
  readonly byteLength: number;
  readonly ticks: number;
  readonly firstFinishTime: number;
  private readonly poses: Float32Array;
  private readonly cameras: Float32Array;
  private readonly order: Uint8Array;
  private readonly qa = new Quaternion();
  private readonly qb = new Quaternion();
  private readonly insert = new PerspectiveCamera();

  constructor(readonly spec: RaceSpec, readonly track: Track) {
    const count = spec.marbles.length;
    this.poses = new Float32Array(PRESENTATION_MAX_TICKS * count * MARBLE_STRIDE);
    this.cameras = new Float32Array(PRESENTATION_MAX_TICKS * CAMERA_STRIDE * 2);
    this.order = new Uint8Array(PRESENTATION_MAX_TICKS * count);
    this.byteLength = this.poses.byteLength + this.cameras.byteLength + this.order.byteLength;
    if (this.byteLength > 8 * 1024 * 1024) throw Error('Presentation trace exceeds 8 MiB budget');
    const sim = createRaceSim(spec, track, { trace: true });
    const marbles = Array.from({ length: count }, () => ({ position: new Vector3(), quaternion: new Quaternion(), spin: 0 }));
    const road = PALETTES[spec.palette].trackStyle === 'road';
    const directors = [16 / 9, 9 / 16].map(aspect => new ChaseCamera(sim, track, marbles, road, aspect));
    const position = new Vec3(), axis = new Vector3(), rotation = new Quaternion();
    let tick = 0;
    for (; tick < PRESENTATION_MAX_TICKS; tick++) {
      if (tick) sim.step();
      for (const marble of sim.marbles) {
        const visual = marbles[marble.id], frame = track.table.frameAt(marble.s);
        const theta = sim.theta(marble.id), lateral = theta * (track.tubeRadius - PHYSICS.marbleRadius - .05);
        const aside = sim.besideRoad(marble.id);
        if (aside) roadPoint(frame, track.tubeRadius, lateral + aside, PHYSICS.marbleRadius + ROAD_CONTACT_GAP, position);
        else if (road) roadContactPosition(track, marble.s, lateral, PHYSICS.marbleRadius + ROAD_CONTACT_GAP, position);
        else marblePresentationPosition(PALETTES[spec.palette].trackStyle, frame, track.tubeRadius, theta, position);
        visual.position.set(position.x, position.y, position.z);
        axis.set(frame.side.x, frame.side.y, frame.side.z).normalize();
        rotation.setFromAxisAngle(axis, marble.spin - visual.spin);
        visual.quaternion.premultiply(rotation).normalize();
        visual.spin = marble.spin;
        const offset = (tick * count + marble.id) * MARBLE_STRIDE;
        visual.position.toArray(this.poses, offset);
        visual.quaternion.toArray(this.poses, offset + 3);
        this.poses[offset + 7] = marble.s;
        this.poses[offset + 8] = lateral + aside;
      }
      directors.forEach((director, index) => {
        director.updateCamera(tick ? PHYSICS.dt : 0);
        const offset = (tick * 2 + index) * CAMERA_STRIDE;
        director.camera.position.toArray(this.cameras, offset);
        director.camera.quaternion.toArray(this.cameras, offset + 3);
      });
      this.order.set(sim.standings().map(m => m.id), tick * count);
      if (sim.phase === 'finished' && sim.time >= sim.endTime + OUTRO) break;
    }
    if (tick === PRESENTATION_MAX_TICKS) throw Error('Presentation exceeded bounded race duration');
    this.ticks = tick + 1;
    this.podiumAt = hasPodium(spec.version) ? sim.endTime + PODIUM.start : Infinity;
    this.places = sim.marbles.map(marble => marble.place);
    this.summary = { metrics: sim.metrics(), endTime: sim.endTime, videoDuration: sim.endTime + outroSeconds(spec.version),
      finishOrder: sim.finishOrder.map(({ id, name, place, finishTime }) => ({ id, name, place, finishTime })),
      events: sim.events, tension: sim.tension };
    this.firstFinishTime = sim.events.find(event => event.kind === 'finish')?.t ?? Infinity;
  }

  /** Speed of the three fastest, against the fastest moment of the race. What the rolling sound follows. */
  pace(step = .25): { step: number; samples: number[] } {
    const count = this.spec.marbles.length, every = Math.round(step / PHYSICS.dt), speeds: number[] = [];
    for (let tick = every; tick < this.ticks; tick += every) {
      speeds.push(leading(Array.from({ length: count }, (_, id) => {
        const at = (tick * count + id) * MARBLE_STRIDE + 7;
        return (this.poses[at] - this.poses[at - every * count * MARBLE_STRIDE]) / step;
      })));
    }
    return paceOf(speeds, step);
  }

  /** No simulation mutation; arbitrary query order and shutter subframes are safe. */
  sample(time: number, aspect: number, out = presentationSample(this.spec.marbles.length)): PresentationSample {
    if (!Number.isFinite(time) || !Number.isFinite(aspect) || aspect <= 0) throw Error('Invalid presentation query');
    out.time = clamp(time, -this.lead, this.summary.videoDuration) + 0; // never minus zero
    // The trace covers the grid and the finish; both are held still for as long as needed.
    const at = Math.min(Math.max(0, out.time) / PHYSICS.dt, this.ticks - 1), a = Math.min(Math.floor(at), this.ticks - 1);
    const b = Math.min(a + 1, this.ticks - 1), mix = at - a, count = this.spec.marbles.length;
    const pose = (data: Float32Array, first: number, second: number, target: { position: Vector3; quaternion: Quaternion }) => {
      target.position.set(...[0, 1, 2].map(i => data[first + i] + (data[second + i] - data[first + i]) * mix) as [number, number, number]);
      this.qa.fromArray(data, first + 3).normalize();
      this.qb.fromArray(data, second + 3).normalize();
      target.quaternion.copy(this.qa).slerp(this.qb, mix).normalize();
    };
    for (let id = 0; id < count; id++) {
      const first = (a * count + id) * MARBLE_STRIDE, second = (b * count + id) * MARBLE_STRIDE;
      const target = out.marbles[id];
      pose(this.poses, first, second, target);
      target.s = this.poses[first + 7] + (this.poses[second + 7] - this.poses[first + 7]) * mix;
      target.lateral = this.poses[first + 8] + (this.poses[second + 8] - this.poses[first + 8]) * mix;
      out.standings[id] = this.order[a * count + id];
    }
    const aspectIndex = aspect < 1 ? 1 : 0;
    pose(this.cameras, (a * 2 + aspectIndex) * CAMERA_STRIDE, (b * 2 + aspectIndex) * CAMERA_STRIDE, out.camera);
    const shot = this.plan ? shotAt(this.plan, out.time) : null;
    out.shotId = shot?.id ?? 'chase';
    out.subjectIds = shot?.subjectIds.length ? shot.subjectIds.slice() : [out.standings[0], out.standings[1]];
    out.fov = CHASE_FOV; out.stage = 'race'; out.stageAge = 0;
    if (out.time < 0) {
      out.stage = out.shotId = 'intro'; out.stageAge = out.time + INTRO.seconds; poseIntro(out.stageAge, aspect, out);
    } else if (this.podium && out.time >= this.podiumAt) {
      out.stage = out.shotId = 'podium'; out.stageAge = out.time - this.podiumAt; out.subjectIds = this.summary.finishOrder.slice(0, 3).map(m => m.id);
      posePodium(out.stageAge, aspect, this.podium, this.places, out);
    } else if (shot && shot.kind !== 'chase') {
      insertCamera(shot, out, this.track, roadTimeline(this), aspect, this.insert);
      out.camera.position.copy(this.insert.position);
      out.camera.quaternion.copy(this.insert.quaternion);
      out.fov = this.insert.fov;
    }
    return out;
  }
}
