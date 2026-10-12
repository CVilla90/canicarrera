/** Renderer-free split camera and readability contract. Curation and drawing agree. */
import { PHYSICS } from './spec.ts';
import { COUNTDOWN } from './sim.ts';
import { Vec3 } from './vec3.ts';
import type { TrackGraph } from './trackGraph.ts';
import type { GraphSimEvent } from './graphSim.ts';
import { graphRoadContact, graphRoadSurface } from './graphSurface.ts';

export interface GraphFramePose { id: number; edgeId: string; localS: number; lateral: number }
export interface GraphSplitShot {
  start: number; end: number; subjectIds: number[]; centre: Vec3; radius: number; min: Vec3; max: Vec3;
  viewBounds: { min: Vec3; max: Vec3 }[];
}
export interface GraphCompositionTrace {
  ticks: number; endTime: number; events: readonly GraphSimEvent[];
  orderAt: (tick: number) => number[];
  poseAt: (tick: number, id: number) => GraphFramePose;
}

export function graphOverviewBasis(graph: TrackGraph, portrait: boolean) {
  const f = graph.exit.table.frameAt(0);
  const back = f.t.clone().scale(-.3).addScaled(f.side, .5).sub(f.d).normalize();
  const reference = portrait ? f.t : new Vec3(0, 1, 0);
  const right = reference.clone().cross(back).normalize(), up = back.clone().cross(right).normalize();
  return { back, right, up };
}

export function buildGraphSplitShot(graph: TrackGraph, trace: GraphCompositionTrace): GraphSplitShot | null {
  const entries = trace.events.filter(e => e.kind === 'route-enter'), merges = trace.events.filter(e => e.kind === 'merge');
  if (!entries.length || !merges.length) return null;
  const start = Math.max(COUNTDOWN + 2, entries[0].t - 1), entryTick = Math.floor(start / PHYSICS.dt);
  const subjectIds = trace.orderAt(entryTick).slice(0, 2);
  const subjectMerge = Math.max(...merges.filter(e => subjectIds.includes(e.marbleId!)).map(e => e.t));
  let end = Math.min(trace.endTime, subjectMerge + .75), stableSince = subjectMerge, previous = -1;
  for (let tick = Math.ceil(subjectMerge / PHYSICS.dt); tick < trace.ticks; tick++) {
    const leader = trace.orderAt(tick)[0], edgeId = trace.poseAt(tick, leader).edgeId;
    if (leader !== previous || edgeId !== graph.exit.spec.id) stableSince = tick * PHYSICS.dt;
    previous = leader;
    if (tick * PHYSICS.dt >= subjectMerge + .75 && tick * PHYSICS.dt - stableSince >= .35) { end = tick * PHYSICS.dt; break; }
  }
  const min = new Vec3(Infinity, Infinity, Infinity), max = new Vec3(-Infinity, -Infinity, -Infinity);
  const viewBounds = [false, true].map(() => ({ min: min.clone(), max: max.clone() }));
  const bases = [false, true].map(portrait => graphOverviewBasis(graph, portrait));
  const extend = (a: Vec3, b: Vec3, p: Vec3) => {
    a.set(Math.min(a.x, p.x), Math.min(a.y, p.y), Math.min(a.z, p.z));
    b.set(Math.max(b.x, p.x), Math.max(b.y, p.y), Math.max(b.z, p.z));
  };
  const include = (p: Vec3) => {
    extend(min, max, p);
    bases.forEach((basis, i) => extend(viewBounds[i].min, viewBounds[i].max, new Vec3(p.dot(basis.right), p.dot(basis.up), p.dot(basis.back))));
  };
  for (const branch of graph.branches) {
    const surface = graphRoadSurface(graph, branch.spec.id);
    for (let k = 0; k < surface.positions.length; k += 3) include(new Vec3(surface.positions[k], surface.positions[k + 1], surface.positions[k + 2]));
  }
  for (let tick = Math.floor(start / PHYSICS.dt); tick <= Math.min(trace.ticks - 1, Math.ceil(end / PHYSICS.dt)); tick++) {
    for (const id of subjectIds) {
      const p = trace.poseAt(tick, id); include(graphRoadContact(graph, graph.edges.get(p.edgeId)!, p.localS, p.lateral));
    }
  }
  const margin = graph.spec.halfWidth + .7;
  min.add(new Vec3(-margin, -margin, -margin)); max.add(new Vec3(margin, margin, margin));
  const centre = min.clone().add(max).scale(.5);
  viewBounds.forEach((b, i) => {
    const basis = bases[i], origin = new Vec3(centre.dot(basis.right), centre.dot(basis.up), centre.dot(basis.back));
    b.min.sub(origin).add(new Vec3(-.55, -.55, -.55)); b.max.sub(origin).add(new Vec3(.55, .55, .55));
  });
  return { start, end, subjectIds, centre, radius: min.distanceTo(max) / 2, min, max, viewBounds };
}

export function graphSplitCamera(graph: TrackGraph, shot: GraphSplitShot, aspect: number) {
  if (!Number.isFinite(aspect) || aspect <= 0) throw Error('Invalid graph camera aspect');
  const portrait = aspect < 1, basis = graphOverviewBasis(graph, portrait), vertical = Math.PI / 6;
  const horizontal = Math.atan(Math.tan(vertical) * aspect), b = shot.viewBounds[portrait ? 1 : 0];
  const top = portrait ? .42 : .86, bottom = .86, pan = portrait ? .22 : 0;
  const distance = Math.max(3, b.max.z + Math.max(Math.abs(b.min.x), Math.abs(b.max.x)) / (Math.tan(horizontal) * .86),
    (b.max.y / Math.tan(vertical) + top * b.max.z) / (top + pan),
    (-b.min.y / Math.tan(vertical) + bottom * b.max.z) / (bottom - pan), b.max.z + 2);
  const position = shot.centre.clone().addScaled(basis.back, distance).addScaled(basis.up, pan * distance * Math.tan(vertical));
  return { ...basis, position, distance, fov: 60 };
}

export function graphSplitReadability(graph: TrackGraph, shot: GraphSplitShot | null, trace: GraphCompositionTrace) {
  let landscapeMinPixels = Infinity, portraitMinPixels = Infinity, visible = shot !== null;
  if (shot) for (const [width, height] of [[1280, 720], [390, 844], [320, 844]]) {
    const camera = graphSplitCamera(graph, shot, width / height);
    for (let tick = Math.floor(shot.start / PHYSICS.dt); tick <= Math.min(trace.ticks - 1, Math.ceil(shot.end / PHYSICS.dt)); tick += 12) {
      for (const id of shot.subjectIds) {
        const pose = trace.poseAt(tick, id), p = graphRoadContact(graph, graph.edges.get(pose.edgeId)!, pose.localS, pose.lateral);
        const relative = p.sub(camera.position), depth = -relative.dot(camera.back);
        const pixels = 2 * PHYSICS.marbleRadius * height / (depth * 2 * Math.tan(Math.PI / 6));
        const x = relative.dot(camera.right) / (depth * Math.tan(Math.PI / 6) * width / height);
        const y = relative.dot(camera.up) / (depth * Math.tan(Math.PI / 6));
        visible &&= depth > .5 && Math.abs(x) < .94 && y > -.94 && y < (width < height ? .45 : .94);
        if (width > height) landscapeMinPixels = Math.min(landscapeMinPixels, pixels);
        else portraitMinPixels = Math.min(portraitMinPixels, pixels);
      }
    }
  }
  return { readable: visible && landscapeMinPixels >= 7 && portraitMinPixels >= 7,
    visible, landscapeMinPixels, portraitMinPixels };
}
