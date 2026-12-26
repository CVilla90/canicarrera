/** Canonical-tick chase director. No renderer, DOM or GPU ownership. */
import { PerspectiveCamera, Vector3 } from 'three';
import { COUNTDOWN, type RaceSim } from '@shared/sim.ts';
import type { Track } from '@shared/track.ts';
import { clamp } from '@shared/vec3.ts';
import { surfaceFrame } from './TrackPresentation.ts';

export class ChaseCamera {
  readonly camera = new PerspectiveCamera(55, 16/9, .1, 1000);
  private readonly camTarget = new Vector3();
  private readonly camLook = new Vector3();
  private readonly tmpVec = new Vector3();
  private orbitAngle = 0;
  constructor(readonly sim: RaceSim, readonly track: Track,
    readonly marbles: {position: Vector3}[], readonly road: boolean, aspect: number) {
    this.camera.aspect = aspect;
    this.resetCamera();
  }
  /** Snap to where the countdown camera starts, so frame 0 is already framed. */
  resetCamera(): void {
    const track = this.track!;
    if(this.road) {
      const f=surfaceFrame(track,1.5),portrait=this.camera.aspect<1;
      const angle=portrait?-.3:-1.0,distance=portrait?15:12;
      this.camera.position.set(f.centre.x,f.centre.y,f.centre.z)
        .addScaledVector(new Vector3(f.forward.x,f.forward.y,f.forward.z),-Math.cos(angle)*distance)
        .addScaledVector(new Vector3(f.right.x,f.right.y,f.right.z),Math.sin(angle)*distance)
        .addScaledVector(new Vector3(f.up.x,f.up.y,f.up.z),portrait?7:5.6);
      const look=surfaceFrame(track,portrait?3.5:6).centre;
      this.camLook.set(look.x,look.y+.34,look.z);this.camera.up.set(f.up.x,f.up.y,f.up.z);
      this.camera.lookAt(this.camLook);return;
    }
    this.camera.up.set(0,1,0);
    const start = track.table.frameAt(1.5);
    const portrait = this.camera.aspect < 1;
    const angle = portrait ? -.22 : -1.15, distance = portrait ? 15 : 12;
    this.camera.position.set(
      start.p.x - start.t.x * Math.cos(angle) * distance + start.side.x * Math.sin(angle) * distance,
      start.p.y + (portrait ? 7 : 5.2),
      start.p.z - start.t.z * Math.cos(angle) * distance + start.side.z * Math.sin(angle) * distance,
    );
    const ahead = track.table.frameAt(7).p;
    this.camLook.set(ahead.x, ahead.y, ahead.z);
    if (portrait) this.gridCentre(this.camLook);
    this.camera.lookAt(this.camLook);
  }

  updateCamera(dt: number): void {
    const sim = this.sim!;
    const track = this.track!;
    if(this.road) {this.updateGrandPrixCamera(dt);return;}

    if (sim.phase === 'finished') {
      // Slow orbit of the finish line while the podium reads.
      this.orbitAngle = (sim.time - sim.endTime) * 0.3;
      const centre = track.table.frameAt(track.finishS);
      this.camTarget.set(
        centre.p.x + Math.cos(this.orbitAngle) * 14,
        centre.p.y + 6.5,
        centre.p.z + Math.sin(this.orbitAngle) * 14,
      );
      this.tmpVec.set(centre.p.x, centre.p.y, centre.p.z);
    } else if (sim.phase === 'countdown') {
      // Three-quarter view of the grid, arcing slowly behind the marbles.
      // Looking straight down the tube from behind frames a black screen with a
      // ring in it and tells you nothing about the track you are about to race.
      const t = 1 - sim.countdownLeft / COUNTDOWN;
      const start = track.table.frameAt(1.5);
      const portrait = this.camera.aspect < 1;
      const angle = (portrait ? -.22 : -1.15) + t * (portrait ? .12 : .5);
      const distance = (portrait ? 15 : 12) - t * 2;
      this.camTarget.set(
        start.p.x - start.t.x * Math.cos(angle) * distance + start.side.x * Math.sin(angle) * distance,
        start.p.y + (portrait ? 7 : 5.2) - t * 0.7,
        start.p.z - start.t.z * Math.cos(angle) * distance + start.side.z * Math.sin(angle) * distance,
      );
      const ahead = track.table.frameAt(7 + t * 5).p;
      this.tmpVec.set(ahead.x, ahead.y, ahead.z);
      if (portrait) this.gridCentre(this.tmpVec);
    } else {
      const standings = sim.standings();
      const leader = standings[0];
      const second = standings[1];
      // Battle cam: when the front two are close, drop in behind them. The
      // camera is the only place the broadcast gets to have an opinion.
      //
      // Held off for the first seconds, because the grid is by definition a
      // dead heat and tightening there just buries the camera in the pack.
      const gap = second ? Math.abs(leader.s - second.s) : 99;
      const settled = clamp((sim.raceTime - 2) / 3, 0, 1);
      const tight = clamp(1 - gap / 3, 0, 1) * settled;
      const distance = 8.5 - tight * 3;
      const height = 4.4 - tight * 1.2;

      // Early on, `leader.s - distance` is before the start of the tube. Clamping
      // it to 0 puts the camera exactly where the marbles are; instead, keep
      // backing off along the opening tangent.
      const behindS = leader.s - distance;
      const behind = track.table.frameAt(Math.max(behindS, 0));
      const overshoot = behindS < 0 ? -behindS : 0;

      // Offset along the track's own up, not world up. On a steep plunge world
      // up hangs the camera out over the drop and the pack slides to the bottom
      // of frame; the local frame keeps the shot square to the chute whatever
      // the gradient is doing.
      this.camTarget.set(
        behind.p.x - behind.d.x * height - behind.t.x * (1.6 + overshoot),
        behind.p.y - behind.d.y * height - behind.t.y * (1.6 + overshoot),
        behind.p.z - behind.d.z * height - behind.t.z * (1.6 + overshoot),
      );
      const ahead = track.table.frameAt(Math.min(leader.s + 3.5, track.total)).p;
      this.tmpVec.set(ahead.x, ahead.y, ahead.z);
    }

    const k = 1 - Math.pow(0.0015, dt);
    this.camera.position.lerp(this.camTarget, k);
    this.camLook.lerp(this.tmpVec, k);
    this.camera.lookAt(this.camLook);
  }

  private gridCentre(out: Vector3): void {
    out.set(0, 0, 0);
    for (const marble of this.marbles) out.add(marble.position);
    out.multiplyScalar(1 / this.marbles.length);
  }

  /** Current chase director, targeting the visible flat-road pack. No cinematic cuts. */
  private updateGrandPrixCamera(dt:number):void {
    const sim=this.sim!,track=this.track!,portrait=this.camera.aspect<1;
    let reference=surfaceFrame(track,sim.leader().s);
    if(sim.phase==='countdown') {
      const t=1-sim.countdownLeft/COUNTDOWN,f=surfaceFrame(track,1.5);
      const angle=(portrait?-.3:-1)+t*.28,distance=(portrait?15:12)-t*1.2;
      this.camTarget.set(f.centre.x,f.centre.y,f.centre.z)
        .addScaledVector(new Vector3(f.forward.x,f.forward.y,f.forward.z),-Math.cos(angle)*distance)
        .addScaledVector(new Vector3(f.right.x,f.right.y,f.right.z),Math.sin(angle)*distance)
        .addScaledVector(new Vector3(f.up.x,f.up.y,f.up.z),(portrait?7:5.6)-t*.35);
      const look=surfaceFrame(track,portrait?3.5:6).centre;
      this.tmpVec.set(look.x,look.y+.34,look.z);reference=f;
    } else if(sim.phase==='finished') {
      this.orbitAngle=(sim.time-sim.endTime)*.2;
      const f=surfaceFrame(track,track.finishS);
      this.camTarget.set(f.centre.x,f.centre.y,f.centre.z)
        .addScaledVector(new Vector3(f.forward.x,f.forward.y,f.forward.z),-Math.cos(this.orbitAngle)*(portrait?18:12))
        .addScaledVector(new Vector3(f.right.x,f.right.y,f.right.z),Math.sin(this.orbitAngle)*(portrait?18:12))
        .addScaledVector(new Vector3(f.up.x,f.up.y,f.up.z),portrait?9:7);
      this.tmpVec.set(f.centre.x,f.centre.y+.34,f.centre.z);reference=f;
    } else {
      const standings=sim.standings(),leader=standings[0],second=standings[1];
      const gap=second?Math.abs(leader.s-second.s):99;
      const settled=clamp((sim.raceTime-2)/3,0,1),tight=clamp(1-gap/3,0,1)*settled;
      const distance=(portrait?10.8:8.5)-tight*1.1,height=(portrait?6:4.8)-tight*.5;
      const s=leader.s-distance,f=surfaceFrame(track,Math.max(0,s));reference=f;
      this.camTarget.set(f.centre.x,f.centre.y,f.centre.z)
        .addScaledVector(new Vector3(f.up.x,f.up.y,f.up.z),height)
        .addScaledVector(new Vector3(f.forward.x,f.forward.y,f.forward.z),-Math.max(0,-s));
      this.tmpVec.copy(this.marbles[leader.id].position);
      if(second&&gap<10)this.tmpVec.lerp(this.marbles[second.id].position,.42);
      // Looks past the leader, so that a level road leaves room for the sky and whatever flies in it.
      if(!portrait)this.tmpVec.addScaledVector(new Vector3(f.forward.x,f.forward.y,f.forward.z),2.6*settled).addScaledVector(new Vector3(f.up.x,f.up.y,f.up.z),.75*settled);
    }
    const k=1-Math.pow(.0015,dt);
    this.camera.position.lerp(this.camTarget,k);this.camLook.lerp(this.tmpVec,k);
    this.camera.up.lerp(new Vector3(reference.up.x,reference.up.y,reference.up.z),k).normalize();
    this.camera.lookAt(this.camLook);
  }


}
