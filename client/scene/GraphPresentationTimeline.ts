/** Internal v2 trace. No graph is cast to the legacy single-curve Track. */
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';
import type { GraphRaceSpec, GraphSimEvent } from '@shared/graphSim.ts';
import { createGraphSim } from '@shared/graphPackSim.ts';
import { COUNTDOWN, OUTRO } from '@shared/sim.ts';
import { hasPodium, INTRO, PODIUM } from '@shared/ceremony.ts';
import { poseIntro, posePodium, type Stage } from './Ceremony.ts';
import type { PodiumSite } from './Podium.ts';
import { PHYSICS } from '@shared/spec.ts';
import { graphProgress, type TrackGraph } from '@shared/trackGraph.ts';
import { Vec3, clamp } from '@shared/vec3.ts';
import { graphRoadContact } from './GraphTrackPresentation.ts';
import { GraphRaceObserver, type GraphRaceSummary } from '@shared/graphObservation.ts';

const MAX_TICKS = Math.ceil((COUNTDOWN + PHYSICS.maxRaceSeconds + OUTRO) / PHYSICS.dt) + 3;
const STRIDE = 8; // localS, lateral, quaternion xyzw, speed, common ranking progress
const CAMERA_STRIDE = 7;
import { buildGraphSplitShot, graphSplitCamera, type GraphSplitShot, type GraphCompositionTrace } from '@shared/graphComposition.ts';
import type { CameraPlan } from './CameraDirector.ts';
import { leading, paceOf } from './PresentationTimeline.ts';
export type GraphPresentationSummary = GraphRaceSummary;

export function graphPresentationSample(spec: GraphRaceSpec) {
  return { time: 0, stage: 'race' as Stage, /** Seconds since the current stage began; 0 while racing. */ stageAge: 0,
    shotId: 'chase' as 'chase' | 'split-overview' | 'intro' | 'podium', fov: 55,
    camera: { position: new Vector3(), quaternion: new Quaternion() },
    marbles: spec.marbles.slice().sort((a, b) => a.id - b.id).map(m => ({ id: m.id,
      edgeId: '', routeId: null as string | null, localS: 0, progress: 0, lateral: 0, speed: 0,
      position: new Vector3(), quaternion: new Quaternion() })), standings: [] as number[] };
}
export type GraphPresentationSample = ReturnType<typeof graphPresentationSample>;

export class GraphPresentationTimeline {
  /** Export keyframes use the same half-open cuts as sample/shutterTimes. */
  get plan():CameraPlan {
    const base={subjectIds:[] as number[],anchorS:0,side:1 as const,scale:1,reason:'default' as const};
    const shot=this.splitShot,end=this.podium?this.podiumAt:this.summary.videoDuration;
    const podium=this.podium?[{...base,id:'podium',kind:'podium' as const,subjectIds:this.summary.finishOrder.slice(0,3).map(m=>m.id),startTime:end,endTime:this.summary.videoDuration}]:[];
    return {rejected:[],shots:shot ? [
      {...base,id:'chase-before',kind:'chase',startTime:0,endTime:shot.start},
      {...base,id:'split-overview',kind:'aerial',reason:'split',subjectIds:shot.subjectIds,startTime:shot.start,endTime:shot.end},
      {...base,id:'chase-after',kind:'chase',startTime:shot.end,endTime:end},...podium,
    ]:[{...base,id:'chase',kind:'chase',startTime:0,endTime:end},...podium]};
  }
  /** Set by the scene once it knows where a stage fits. */
  podium: PodiumSite | null = null;
  /** Seconds of introduction before the countdown, at negative times. */
  lead = 0;
  readonly podiumAt: number;
  private readonly places: number[];
  readonly graph: TrackGraph;
  readonly summary: GraphPresentationSummary;
  readonly ticks: number;
  readonly byteLength: number;
  readonly firstFinishTime: number;
  readonly splitShot: GraphSplitShot | null;
  private readonly ids: number[];
  private readonly edgeIds: string[];
  private readonly poses: Float32Array;
  private readonly edges: Uint8Array;
  private readonly order: Uint8Array;
  private readonly cameras: Float32Array;
  private readonly crossings: Map<number, GraphSimEvent[]>;
  private readonly qa = new Quaternion();
  private readonly qb = new Quaternion();
  private readonly insert = new PerspectiveCamera(60, 1, .1, 1000);

  constructor(readonly spec: GraphRaceSpec) {
    const sim = createGraphSim(spec, true), observer = new GraphRaceObserver(); this.graph = sim.graph;
    this.ids = sim.marbles.map(m => m.id); this.edgeIds = [...this.graph.edges.keys()];
    const count = this.ids.length, rows = new Map(this.ids.map((id, row) => [id, row]));
    this.poses = new Float32Array(MAX_TICKS * count * STRIDE);
    this.edges = new Uint8Array(MAX_TICKS * count); this.order = new Uint8Array(MAX_TICKS * count);
    this.cameras = new Float32Array(MAX_TICKS * CAMERA_STRIDE * 2);
    this.byteLength = this.poses.byteLength + this.edges.byteLength + this.order.byteLength + this.cameras.byteLength;
    if (this.byteLength > 8 * 1024 * 1024) throw Error('Graph presentation exceeds 8 MiB');
    const visuals = sim.marbles.map(() => ({ position: new Vector3(), quaternion: new Quaternion(), spin: 0 }));
    const directors = [4 / 3, 9 / 16].map(aspect => ({ camera: new PerspectiveCamera(55, aspect, .1, 1000), look: new Vector3() }));
    const position = new Vec3(), axis = new Vector3(), rotation = new Quaternion();
    let tick = 0;
    for (; tick < MAX_TICKS; tick++) {
      if (tick) sim.step();
      observer.update(sim);
      sim.marbles.forEach((marble, row) => {
        const edge = this.graph.edges.get(marble.edgeId)!, frame = edge.table.frameAt(marble.localS);
        const physical = sim.position(marble), lateral = physical.clone().sub(frame.p).dot(frame.side);
        graphRoadContact(this.graph, edge, marble.localS, lateral, position);
        const visual = visuals[row]; visual.position.set(position.x, position.y, position.z);
        axis.set(frame.side.x, frame.side.y, frame.side.z);
        rotation.setFromAxisAngle(axis, marble.spin - visual.spin); visual.quaternion.premultiply(rotation).normalize(); visual.spin = marble.spin;
        const offset = (tick * count + row) * STRIDE;
        this.poses[offset] = marble.localS; this.poses[offset + 1] = lateral;
        visual.quaternion.toArray(this.poses, offset + 2);
        this.poses[offset + 6] = marble.v; this.poses[offset + 7] = graphProgress(this.graph, marble);
        this.edges[tick * count + row] = this.edgeIds.indexOf(marble.edgeId);
      });
      const standings = sim.standings(), leader = standings[0], leaderRow = rows.get(leader.id)!;
      const frame = this.graph.edges.get(leader.edgeId)!.table.frameAt(leader.localS);
      directors.forEach(({ camera, look }, index) => {
        const target = visuals[leaderRow].position.clone();
        const second = standings[1];
        // A metre gap exists only on the same edge. Different routes never
        // tighten the chase camera using normalized ranking progress.
        if (second && second.edgeId === leader.edgeId && Math.abs(leader.localS - second.localS) < 10)
          target.lerp(visuals[rows.get(second.id)!].position, .35);
        const portrait = index === 1;
        const wanted = target.clone().addScaledVector(new Vector3(frame.t.x, frame.t.y, frame.t.z), -(portrait ? 13 : 10))
          .addScaledVector(new Vector3(frame.d.x, frame.d.y, frame.d.z), -(portrait ? 8 : 6));
        if (!tick) { camera.position.copy(wanted); look.copy(target); }
        else { const k = 1 - Math.pow(.0015, PHYSICS.dt); camera.position.lerp(wanted, k); look.lerp(target, k); }
        camera.up.set(-frame.d.x, -frame.d.y, -frame.d.z); camera.lookAt(look);
        const offset = (tick * 2 + index) * CAMERA_STRIDE;
        camera.position.toArray(this.cameras, offset); camera.quaternion.toArray(this.cameras, offset + 3);
      });
      this.order.set(standings.map(m => rows.get(m.id)!), tick * count);
      if (sim.phase === 'finished' && sim.time >= sim.endTime + OUTRO) break;
    }
    if (tick === MAX_TICKS) throw Error('Graph presentation exceeded bounded duration');
    this.ticks = tick + 1;
    this.summary = observer.summary(sim);
    this.podiumAt = hasPodium(spec.version) ? sim.endTime + PODIUM.start : Infinity;
    this.places = sim.marbles.map(marble => marble.place);
    this.firstFinishTime = sim.events.find(e => e.kind === 'finish')?.t ?? Infinity;
    this.crossings = new Map(this.ids.map(id => [id, sim.events.filter(e => e.marbleId === id && (e.kind === 'route-enter' || e.kind === 'merge'))]));
    this.splitShot = buildGraphSplitShot(this.graph, this.compositionTrace());
  }

  /** Speed of the three fastest, against the fastest moment of the race. What the rolling sound follows. */
  pace(step = .25): { step: number; samples: number[] } {
    const count = this.ids.length, every = Math.round(step / PHYSICS.dt), speeds: number[] = [];
    for (let tick = every; tick < this.ticks; tick += every)
      speeds.push(leading(Array.from({ length: count }, (_, row) => this.poses[(tick * count + row) * STRIDE + 6])));
    return paceOf(speeds, step);
  }

  compositionTrace(): GraphCompositionTrace {
    const count = this.ids.length;
    return { ticks: this.ticks, events: this.summary.events, endTime: this.summary.endTime,
      orderAt: tick => Array.from({ length: count }, (_, row) => this.ids[this.order[tick * count + row]]),
      poseAt: (tick, id) => {
        const row = this.ids.indexOf(id), offset = (tick * count + row) * STRIDE;
        return { id, edgeId: this.edgeIds[this.edges[tick * count + row]], localS: this.poses[offset], lateral: this.poses[offset + 1] };
      } };
  }

  /** Pure queries: preview, shutter subframes and exports share this trace. */
  shutterTimes(time: number, duration: number, samples: number): number[] {
    if (!Number.isFinite(time) || !Number.isFinite(duration) || duration < 0 || !Number.isSafeInteger(samples) || samples < 1)
      throw Error('Invalid graph shutter query');
    const shot = this.splitShot;
    if (time < 0) return Array.from({ length: samples }, (_, i) => time + i * duration / samples);
    if (this.podium && time >= this.podiumAt) return Array.from({ length: samples }, (_, i) => Math.min(this.summary.videoDuration, time + i * duration / samples));
    const start = shot && time >= shot.end ? shot.end : shot && time >= shot.start ? shot.start : 0;
    const end = shot && time < shot.start ? shot.start : shot && time < shot.end ? shot.end : this.podium ? this.podiumAt : this.summary.videoDuration;
    return Array.from({ length: samples }, (_, i) => Math.max(start, Math.min(end - 1e-7, time + i * duration / samples)));
  }

  sample(time: number, aspect: number, out = graphPresentationSample(this.spec)): GraphPresentationSample {
    if (!Number.isFinite(time) || !Number.isFinite(aspect) || aspect <= 0) throw Error('Invalid graph presentation query');
    out.time = clamp(time, -this.lead, this.summary.videoDuration) + 0; // never minus zero
    const at = Math.min(Math.max(0, out.time) / PHYSICS.dt, this.ticks - 1), a = Math.min(Math.floor(at), this.ticks - 1), b = Math.min(a + 1, this.ticks - 1);
    const mix = b === a ? 0 : at - a, count = this.ids.length;
    const interpolate = (array: Float32Array, first: number, second: number) => array[first] + (array[second] - array[first]) * mix;
    const position = new Vec3();
    out.marbles.forEach((target, row) => {
      const first = (a * count + row) * STRIDE, second = (b * count + row) * STRIDE;
      const fromId = this.edgeIds[this.edges[a * count + row]], toId = this.edgeIds[this.edges[b * count + row]];
      target.edgeId = fromId; target.localS = interpolate(this.poses, first, second);
      if (fromId !== toId) {
        const event = this.crossings.get(target.id)!.find(e => e.t >= a * PHYSICS.dt - 1e-9 && e.t <= b * PHYSICS.dt + 1e-9 &&
          (e.kind === 'route-enter' ? e.routeId === toId : toId === this.graph.exit.spec.id));
        if (!event) throw Error('Missing physical route transition in graph trace');
        const fraction = clamp((event.t - a * PHYSICS.dt) / PHYSICS.dt, 0, 1);
        if (out.time < event.t) {
          const end = this.graph.edges.get(fromId)!.length;
          target.localS = this.poses[first] + (end - this.poses[first]) * (fraction > 0 ? mix / fraction : 1);
        } else { target.edgeId = toId; target.localS = this.poses[second] * (fraction < 1 ? (mix - fraction) / (1 - fraction) : 0); }
      }
      const edge = this.graph.edges.get(target.edgeId)!;
      target.localS = clamp(target.localS, 0, edge.length);
      target.routeId = edge === this.graph.approach ? null : edge === this.graph.exit ?
        this.crossings.get(target.id)!.find(e => e.kind === 'route-enter')!.routeId! : target.edgeId;
      target.lateral = interpolate(this.poses, first + 1, second + 1); target.speed = interpolate(this.poses, first + 6, second + 6);
      target.progress = graphProgress(this.graph, target);
      graphRoadContact(this.graph, edge, target.localS, target.lateral, position); target.position.set(position.x, position.y, position.z);
      this.qa.fromArray(this.poses, first + 2); this.qb.fromArray(this.poses, second + 2);
      target.quaternion.copy(this.qa).slerp(this.qb, mix).normalize();
    });
    out.standings = Array.from({ length: count }, (_, row) => this.ids[this.order[a * count + row]]);
    const cameraIndex = aspect < 1 ? 1 : 0, first = (a * 2 + cameraIndex) * CAMERA_STRIDE, second = (b * 2 + cameraIndex) * CAMERA_STRIDE;
    out.camera.position.set(...[0, 1, 2].map(i => interpolate(this.cameras, first + i, second + i)) as [number, number, number]);
    this.qa.fromArray(this.cameras, first + 3); this.qb.fromArray(this.cameras, second + 3);
    out.camera.quaternion.copy(this.qa).slerp(this.qb, mix).normalize();
    out.fov = 55; out.shotId = 'chase'; out.stage = 'race'; out.stageAge = 0;
    if (out.time < 0) {
      out.stage = out.shotId = 'intro'; out.stageAge = out.time + INTRO.seconds; poseIntro(out.stageAge, aspect, out); return out;
    }
    if (this.podium && out.time >= this.podiumAt) {
      out.stage = out.shotId = 'podium'; out.stageAge = out.time - this.podiumAt; posePodium(out.stageAge, aspect, this.podium, this.places, out); return out;
    }
    const shot = this.splitShot;
    if (shot && out.time >= shot.start && out.time < shot.end) {
      const camera = this.insert, pose = graphSplitCamera(this.graph, shot, aspect);
      camera.aspect = aspect; camera.fov = pose.fov;
      camera.position.set(pose.position.x, pose.position.y, pose.position.z);
      camera.up.set(pose.up.x, pose.up.y, pose.up.z);
      camera.lookAt(camera.position.x - pose.back.x, camera.position.y - pose.back.y, camera.position.z - pose.back.z);
      out.camera.position.copy(camera.position); out.camera.quaternion.copy(camera.quaternion); out.fov = camera.fov; out.shotId = 'split-overview';
    }
    return out;
  }
}
