/** Candidate-only static-scene visibility audit; never performed per rendered frame. */
import { Box3, Mesh, PerspectiveCamera, Vector3, type Object3D } from 'three';
import { StaticVisibility } from './StaticVisibility.ts';
import { PHYSICS } from '@shared/spec.ts';
import type { PresentationTimeline } from './PresentationTimeline.ts';
import { insertCamera, roadTimeline, type Shot, type ShotValidator } from './CameraDirector.ts';

/** Everything in these groups that really blocks the view. */
export function solidMeshes(roots: readonly Object3D[]): Mesh[] {
  const meshes: Mesh[] = [];
  for (const root of roots) {
    root.updateWorldMatrix(true, true);
    root.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      // Sky, glow shells and translucent track walls are not opaque blockers.
      if (materials.every(m => !m.depthWrite || (m.transparent && m.opacity < .65))) return;
      meshes.push(object);
    });
  }
  return meshes;
}

/** `known` saves building the same geometry index twice. */
export function sceneShotValidator(timeline: PresentationTimeline, roots: Object3D[],
  protectedIntervals: readonly { startS: number; endS: number }[] = [], known?: StaticVisibility) {
  const meshes = solidMeshes(roots);
  // Hollow or sprawling shapes are only ever hit by their real faces.
  const boxes = meshes.filter(mesh => !('isInstancedMesh' in mesh) && !mesh.userData.hollow && mesh.geometry.attributes.position.count < 1000)
    .map(mesh => new Box3().setFromObject(mesh).expandByScalar(.35));
  const camera = new PerspectiveCamera(58, 16 / 9, .1, 900);
  const visibility = known ?? new StaticVisibility(meshes), projected = new Vector3();
  const blocked = (from: Vector3, to: Vector3, endMargin = .01) => visibility.blocked(from, to, endMargin);
  const validate: ShotValidator = (shot: Shot): boolean => {
    validate.reason = undefined;
    const fail = (reason: string): false => { validate.reason = reason; return false; };
    for (const aspect of [16 / 9, 4 / 3, 9 / 16, 320 / 844]) {
      let previous: Vector3 | null = null;
      // 40 Hz validation plus a 0.35 m swept/near-plane allowance.
      const steps = Math.ceil((shot.endTime - shot.startTime) * 40);
      for (let step = 0; step <= steps; step++) {
        const sample = timeline.sample(shot.startTime + (shot.endTime - shot.startTime) * step / steps, aspect);
        if (shot.subjectIds.some(id => protectedIntervals.some(interval =>
          sample.marbles[id].s >= interval.startS - 15 && sample.marbles[id].s <= interval.endS + 15))) return fail('authored passage');
        insertCamera(shot, sample, timeline.track, roadTimeline(timeline), aspect, camera);
        if (boxes.some(box => box.containsPoint(camera.position))) return fail('camera inside static geometry');
        if (previous && blocked(previous, camera.position)) return fail('camera path crosses static geometry');
        // Swept near-plane corners, not just the optical centre.
        const corners = [-1, 1].flatMap(x => [-1, 1].map(y => new Vector3(x, y, -1).unproject(camera)));
        for (const corner of corners) {
          const extended = corner.clone().sub(camera.position).normalize().multiplyScalar(.45).add(camera.position);
          if (blocked(camera.position, extended) || (previous && blocked(previous, extended))) return fail('near plane crosses static geometry');
        }
        for (const id of shot.subjectIds) {
          const target = sample.marbles[id].position;
          projected.copy(target).project(camera);
          const depth = target.clone().applyMatrix4(camera.matrixWorldInverse).z;
          if (depth >= -.5 || projected.z < -1 || projected.z > 1) return fail('subject behind camera or clipping plane');
          const radiusY = PHYSICS.marbleRadius / (-depth * Math.tan(camera.fov * Math.PI / 360));
          if (Math.abs(projected.x) + radiusY / aspect > .85 || Math.abs(projected.y) + radiusY > .85) return fail('subject outside safe frame');
          if (blocked(camera.position, target, PHYSICS.marbleRadius + .03)) return fail('subject hidden by static geometry');
          // Check the visible sphere's flanks and road directly beneath it.
          const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
          const front = camera.position.clone().sub(target).normalize();
          right.addScaledVector(front, -right.dot(front)).normalize();
          for (const sign of [-1, 1]) {
            // 0.8² + 0.6² = 1: probe the sphere's actual front surface.
            // The former centre-depth flank was inside the sphere, allowing
            // a channel rim behind its visible skin to falsely reject a shot.
            const flank = target.clone().addScaledVector(right, sign * PHYSICS.marbleRadius * .8)
              .addScaledVector(front, PHYSICS.marbleRadius * .6);
            if (blocked(camera.position, flank, .03)) {
              return fail(`subject flank hidden by ${visibility.lastBlocker}: ${id} at ${sample.time.toFixed(3)} (${aspect.toFixed(3)})`);
            }
          }
          const frame = timeline.track.table.frameAt(sample.marbles[id].s);
          const road = target.clone().addScaledVector(new Vector3(frame.d.x, frame.d.y, frame.d.z), PHYSICS.marbleRadius);
          if (blocked(camera.position, road, .08)) return fail(`road context hidden by ${visibility.lastBlocker}: ${id} at ${sample.time.toFixed(3)} (${aspect.toFixed(3)})`);
        }
        if (shot.waterFocus) for (const point of [shot.waterFocus.lip, shot.waterFocus.pool]) {
          const target = new Vector3(point.x, point.y + .15, point.z);
          projected.copy(target).project(camera);
          if (projected.z < -1 || projected.z > 1 || Math.abs(projected.x) > .9 || Math.abs(projected.y) > .9)
            return fail('waterfall outside safe frame');
          if (blocked(camera.position, target, .35)) return fail('waterfall hidden by static geometry');
        }
        previous = camera.position.clone();
      }
    }
    return true;
  };
  return validate;
}
