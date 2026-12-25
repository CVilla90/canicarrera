/** Draws the track of the Dark Forest: one continuous bowl whose material changes on the way down. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, FrontSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3, type Material, type Side } from 'three';
import type { Track } from '@shared/track.ts';
import type { TrackGraph } from '@shared/trackGraph.ts';
import { graphRoadSurface } from '@shared/graphSurface.ts';
import { stream } from '@shared/rng.ts';
import { foliageMaterial } from '../render/foliageMaterial.ts';
import { bakedGlow, bakeGlow } from './DarkForestLight.ts';
import { glowSources, PLANNING } from './DarkForestWorld.ts';
import type { Detail } from './SceneryModels.ts';
import { lumps } from './CavernLayout.ts';
import type { DarkForest } from './DarkForestLayout.ts';
import { blendIn, ridgePoint, RIDGE_ROWS, surfaceStrips, undersides, zoneMix, type DarkPath, type TrackFrame } from './DarkTrackLayout.ts';
import { logSection, LOG_ARC } from './LogTrackLayout.ts';
import { Mason, undergrowthGeometry } from './DarkForestModels.ts';
import { frogGeometry } from './DarkForestPuppets.ts';

const INNER = [0xa07a4e, 0x4c3a28, 0x8f928a, 0x6e6468].map((c) => new Color(c)), OUTER = [0x5b4835, 0x3c2f20, 0x7f8279, 0x5f565c].map((c) => new Color(c));
/** Where grass has taken hold, the same on the bowl and on the ridge beside it. */
const turf = (s: number, across: number): number => Math.max(0, Math.min(1, (lumps(s * .62, across * 1.1, s * .21, 17) + .35 * lumps(s * 2.3, across * 2.7, 0, 5)) * 2.6 - .1));
const GRASS = new Color(0x55722f), MOSS = new Color(0x43582a);
const UP = new Vector3(0, 1, 0);

interface Sheet { position: number[]; color: number[]; blend: number[]; uv: number[]; index: number[] }
const sheet = (): Sheet => ({ position: [], color: [], blend: [], uv: [], index: [] });
function finish(data: Sheet, name: string, side = DoubleSide): Mesh {
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(data.position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(data.color), 3));
  g.setAttribute('aBlend', new BufferAttribute(new Float32Array(data.blend), 1)); g.setAttribute('uv', new BufferAttribute(new Float32Array(data.uv), 2)); g.setIndex(data.index); g.computeVertexNormals();
  const mesh = new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: .84, metalness: 0, side })); mesh.name = name; mesh.userData.hollow = true; return mesh;
}
const blended = (out: Color, tones: readonly Color[], mix: readonly number[]): Color => { out.setRGB(0, 0, 0); mix.forEach((w, i) => { out.r += tones[i].r * w; out.g += tones[i].g * w; out.b += tones[i].b * w; }); return out; };

const glowing = (forest: DarkForest, meshes: Mesh[]): Mesh[] => { if (forest.cave) { const sources = glowSources(forest); for (const mesh of meshes) if (mesh.name.endsWith('StoneRock')) { bakeGlow(mesh.geometry, sources); bakedGlow(mesh.material as MeshStandardMaterial); } } return meshes; };

/** One material strip at a time, `across` points per ring. */
function sweep(forest: DarkForest, path: DarkPath, total: number, name: string, across: number, spacing: number,
  ring: (s: number, j: number, mix: readonly number[], f: TrackFrame, out: { p: Vector3; color: Color; v: number }) => void): Mesh[] {
  const out = { p: new Vector3(), color: new Color(), v: 0 }, meshes: Mesh[] = [];
  for (const { pair, from, to } of surfaceStrips(forest, total)) {
    const data = sheet(), steps = Math.max(1, Math.ceil(path.length / spacing)); let rows = 0;
    for (let i = 0; i <= steps; i++) {
      const s = path.length * i / steps, course = path.courseS(s), next = path.courseS(Math.min(path.length, s + path.length / steps)), before = path.courseS(Math.max(0, s - path.length / steps));
      if (next < from || before > to) continue;
      const mix = zoneMix(forest, course), blend = blendIn(mix, pair), f = path.frameAt(s);
      for (let j = 0; j < across; j++) { ring(s, j, mix, f, out); data.position.push(out.p.x, out.p.y, out.p.z); data.color.push(out.color.r, out.color.g, out.color.b); data.blend.push(blend); data.uv.push(s, out.v);
        if (rows && j) { const k = rows * across + j, a = k - across; data.index.push(a - 1, k - 1, a, k - 1, k, a); } }
      rows++;
    }
    if (rows > 1) meshes.push(finish(data, `dark-track:${name}${pair}`)); else meshes.push();
  }
  return meshes;
}

/** Earth, masonry or bark around and below the bowl. */
function ridge(forest: DarkForest, path: DarkPath, total: number): Mesh[] { return glowing(forest, bareRidge(forest, path, total)); }
function bareRidge(forest: DarkForest, path: DarkPath, total: number): Mesh[] {
  const spacing = .5, steps = Math.max(1, Math.ceil(path.length / spacing)), depth = undersides(forest, path, steps), c = new Color();
  return sweep(forest, path, total, 'ridge', RIDGE_ROWS, spacing, (s, j, mix, f, out) => {
    const rim = path.rim?.(s) ?? 1, lip = { side: path.lip.side, down: .1 + (path.lip.down - .1) * rim }, bottom = depth[Math.round(s / path.length * steps)], q = ridgePoint(mix, lip, bottom, j, path.courseS(s));
    // Follow the track's own tilt near the bowl, then hang straight down.
    const tilt = Math.min(q.down, 1.1), drop = Math.max(0, q.down - 1.1), l = Math.hypot(f.side.x, f.side.z) || 1, level = Math.min(1, drop / 2);
    out.p.set(f.p.x + f.d.x * tilt + (f.side.x * (1 - level) + f.side.x / l * level) * q.side, f.p.y + f.d.y * tilt + f.side.y * (1 - level) * q.side - drop, f.p.z + f.d.z * tilt + (f.side.z * (1 - level) + f.side.z / l * level) * q.side);
    const course = path.courseS(s), edge = Math.min(j, RIDGE_ROWS - 1 - j), patch = lumps(course * .5, j * .7, 0, 6);
    blended(out.color, OUTER, mix).multiplyScalar((.82 + .3 * patch) * (1 - .55 * Math.min(1, drop / Math.max(3, bottom))));
    // Courses of masonry, one shade per block.
    if (mix[2] > .2) out.color.multiplyScalar(1 + mix[2] * .2 * (Math.sin(Math.floor(course / 1.5 + (edge % 2) * .5) * 12.9 + edge * 78.2) * .5));
    const green = Math.max(0, 1 - edge / 7) * (mix[0] * .4 + mix[1] * 1.05 + mix[2] * .65) * (.25 + turf(course, (j < RIDGE_ROWS / 2 ? -1 : 1) * (1.85 + edge * .5))); out.color.lerp(c.copy(edge < 3 ? GRASS : MOSS), Math.min(.85, green));
    out.v = j / RIDGE_ROWS * 6;
  });
}

interface Edges { set: (preset: string) => void; dispose: () => void }
function dressEdges(forest: DarkForest, path: DarkPath, group: Group, clear: (s: number) => boolean = () => true): Edges {
  const rng = stream(forest.seed, 'cosmetic:dark-forest:edges:v1'), tufts: Matrix4[] = [], copings: Matrix4[] = [], leaves: Matrix4[] = [], pebbles: Matrix4[] = [];
  const m = new Matrix4(), q = new Quaternion(), p = new Vector3(), x = new Vector3(), y = new Vector3(), z = new Vector3(), basis = new Matrix4();
  const lay = (list: Matrix4[], s: number, side: number, out: number, down: number, scale: number, upright: boolean): void => {
    const f = path.frameAt(s); p.set(f.p.x + f.side.x * side * out + f.d.x * down, f.p.y + f.side.y * side * out + f.d.y * down, f.p.z + f.side.z * side * out + f.d.z * down);
    if (upright) q.setFromAxisAngle(UP, rng.range(0, 6.3)); else q.setFromRotationMatrix(basis.makeBasis(x.set(f.side.x, f.side.y, f.side.z), y.set(-f.d.x, -f.d.y, -f.d.z), z.crossVectors(x, y)));
    list.push(m.compose(p, q, new Vector3(scale, scale, scale)).clone()); };
  for (let s = .7; s < path.length - .5; s += 1.42) {
    const course = path.courseS(s), mix = zoneMix(forest, course), { side, down } = path.lip; if (!clear(s)) { rng.next(); continue; }
    for (const e of [-1, 1]) {
      // Growth leans outwards from the lip: nothing may cover the marbles.
      if (rng.chance(mix[1] * .55 + mix[2] * .12)) lay(tufts, s + rng.range(-.6, .6), e, side + rng.range(.8, 1.2), down + .42, rng.range(.24, .42), true);
      if (mix[2] > .62 && !rng.chance(.12)) lay(copings, s, e, side + .24, down + .12, 1, false);
      if (rng.chance(mix[0] * .4)) lay(leaves, s, e, side + rng.range(.35, .8), rng.range(.5, 1), rng.range(.45, .95), true);
      if (rng.chance(mix[3] * .5 + mix[1] * .12)) lay(pebbles, s, e, side + rng.range(.4, .75), down + .16, rng.range(.14, .34), true);
    }
  }
  // Poison frogs on the damp stretches, each on its own patch of the rim, looking in.
  const frogs: [Matrix4[], Matrix4[]] = [[], []], hop = stream(forest.seed, 'cosmetic:dark-forest:frogs:v1');
  for (let s = 8; s < path.length - 4; s += hop.range(9, 21)) {
    const mix = zoneMix(forest, path.courseS(s)), e = hop.chance(.5) ? 1 : -1; if (!clear(s) || mix[1] + mix[2] < .8) continue;
    const f = path.frameAt(s), out = path.lip.side + (mix[2] > .5 ? .24 : .55), down = path.lip.down - (mix[2] > .5 ? .16 : -.05), x0 = f.side.x * -e, z0 = f.side.z * -e;
    p.set(f.p.x + f.side.x * e * out + f.d.x * down, f.p.y + f.side.y * e * out + f.d.y * down, f.p.z + f.side.z * e * out + f.d.z * down); const size = hop.range(.85, 1.2);
    frogs[hop.int(2)].push(m.compose(p, q.setFromAxisAngle(UP, Math.atan2(x0, z0) + hop.range(-.7, .7)), new Vector3(size, size, size)).clone());
  }
  const crowds: { mesh: InstancedMesh; all: number; plant?: { variant: number; shapes: Partial<Record<Detail, BufferGeometry>>; low: Material; sheet: Material | null } }[] = [], add = (name: string, list: Matrix4[], g: BufferGeometry, side: Side = DoubleSide): void => { if (!list.length) { g.dispose(); return; }
    const mesh = new InstancedMesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0, side }), list.length); list.forEach((matrix, i) => mesh.setMatrixAt(i, matrix)); mesh.name = name; mesh.computeBoundingSphere(); mesh.userData.castsShadow = !variantOf(name); group.add(mesh); crowds.push({ mesh, all: list.length, plant: variantOf(name) ? { variant: name.endsWith('tufts') ? 1 : 0, shapes: { 0: g }, low: mesh.material as Material, sheet: null } : undefined }); };
  const variantOf = (name: string): boolean => /tufts|leaves/.test(name);
  add('dark-rim-tufts', tufts, undergrowthGeometry(1, 0)); add('dark-rim-leaves', leaves, undergrowthGeometry(0, 0));
  const block = new Mason(stream('COPING', 'cosmetic:dark-forest:model:v1')); block.block(0, -.16, 0, .62, .36, 1.32, { rough: .05, moss: .8 }); add('dark-stone-coping', copings, block.build());
  const stone = new Mason(stream('PEBBLE', 'cosmetic:dark-forest:model:v1')); stone.add(new IcosahedronGeometry(1, 1), new Matrix4().makeScale(1, .7, 1.2), new Color(0x6f666a), .5); add('dark-cave-rim-rocks', pebbles, stone.build());
  frogs.forEach((list, i) => add(`dark-frogs-${i}`, list, frogGeometry(i), FrontSide));
  const set = (id: string): void => { const detail: Detail = id === 'alto' ? 2 : id === 'ligero' || id === PLANNING ? 0 : 1; crowds.forEach(({ mesh, all, plant }) => {
    mesh.count = id === 'ligero' && plant ? Math.ceil(all * .6) : all; if (!plant) return;
    mesh.geometry = plant.shapes[detail] ??= undergrowthGeometry(plant.variant, detail); mesh.material = detail ? plant.sheet ??= foliageMaterial({ value: 0 }, 1.2) : plant.low; }); }; set(PLANNING);
  return { set, dispose: () => crowds.forEach(({ plant }) => { if (!plant) return; Object.values(plant.shapes).forEach((g) => g.dispose()); plant.low.dispose(); plant.sheet?.dispose(); }) };
}

/** Built for planning, like the world around it; the scene sets the tier afterwards. */
export interface DarkTrackParts { group: Group; setPreset: (preset: string) => void; dispose: () => void }
export function buildDarkTrack(track: Track, forest: DarkForest): DarkTrackParts {
  const group = new Group(); group.name = 'dark-track-body'; const r = track.tubeRadius, radial = 25, end = logSection(r, LOG_ARC);
  const path: DarkPath = { length: track.total, frameAt: (s) => track.table.frameAt(s), courseS: (s) => s, lip: { side: end.side, down: end.down } }, at = new Color();
  group.add(...sweep(forest, path, track.total, 'track', radial, .5, (s, j, mix, f, out) => {
    const theta = -LOG_ARC + j * 2 * LOG_ARC / (radial - 1), q = logSection(r, theta); out.p.set(f.p.x + f.d.x * q.down + f.side.x * q.side, f.p.y + f.d.y * q.down + f.side.y * q.side, f.p.z + f.d.z * q.down + f.side.z * q.side);
    paint(out.color, mix, s, theta * r, at); out.v = theta * r;
  }), ...ridge(forest, path, track.total));
  // Both ends of the bowl are closed with a plain cut face.
  for (const s of [0, track.total]) {
    const data = sheet(), f = track.table.frameAt(s), mix = zoneMix(forest, s), depth = Math.min(3.2, undersides(forest, path, 40)[s ? 40 : 0]), c = blended(new Color(), INNER, mix).multiplyScalar(.75);
    const put = (side: number, down: number): void => { data.position.push(f.p.x + f.d.x * down + f.side.x * side, f.p.y + f.d.y * down + f.side.y * side, f.p.z + f.d.z * down + f.side.z * side); data.color.push(c.r, c.g, c.b); data.blend.push(s ? 1 : 0); data.uv.push(side, down); };
    for (let j = 0; j < RIDGE_ROWS; j++) { const a = ridgePoint(mix, path.lip, depth, j, s), q = logSection(r, -LOG_ARC + j * 2 * LOG_ARC / (RIDGE_ROWS - 1)); put(q.side, q.down); put(a.side, a.down); if (j) { const k = j * 2; data.index.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
    group.add(finish(data, `dark-track:ridge${s && forest.cavern ? 'StoneRock' : s ? 'MudStone' : 'WoodMud'}`));
  }
  if (forest.starter) group.add(...starterTree(forest, 2.1));
  const edges = dressEdges(forest, path, group); return { group, setPreset: edges.set, dispose: edges.dispose };
}

/** Colour of the running surface: grain, puddles, grass and joints, all fine enough to show speed. */
function paint(out: Color, mix: readonly number[], s: number, across: number, spare: Color): void {
  blended(out, INNER, mix); const wide = lumps(s * .35, across * .8, 0, 3), fine = lumps(s * 1.9, across * 2.2, 0, 8);
  out.multiplyScalar(1 + .22 * wide + mix[0] * .16 * Math.sin(across * 14 + wide * 3) + .1 * fine);
  // Spots of grass where the mud dries, moss along old stone.
  const spot = turf(s, across), edge = Math.abs(across) / 1.85;
  out.lerp(spare.copy(GRASS), Math.min(.85, mix[1] * Math.min(1, spot * (.5 + edge * .6)) + mix[2] * Math.max(0, edge - .5) * spot));
  if (mix[2] > .1) { const joint = Math.abs(s / 1.42 - Math.round(s / 1.42)) * 1.42; out.multiplyScalar(1 - mix[2] * .32 * Math.max(0, 1 - joint / .3)); }
}

/** The old giant the race starts from, with the bough that carries the grid. */
function starterTree(forest: DarkForest, under: number): Mesh[] {
  const { x, y, z, radius, height } = forest.starter!, data = sheet(), sides = 40, rows = 26, c = new Color();
  for (let i = 0; i <= rows; i++) { const t = i / rows, h = y - 1.5 + (height + 1.5) * t, flare = 1 + 1.1 * Math.exp(-t * 11) + .16 * Math.max(0, t - .7);
    for (let j = 0; j <= sides; j++) { const a = j / sides * Math.PI * 2, fin = Math.pow(Math.max(0, Math.sin(a * 5 + 1)), 2) * Math.exp(-t * 7) * 1.1, r = radius * (flare + fin + .07 * Math.sin(a * 9 + h * .2) + .05 * Math.sin(a * 17));
      data.position.push(x + Math.cos(a) * r, h, z + Math.sin(a) * r); c.copy(OUTER[0]).multiplyScalar((.6 + .55 * t) * (.86 + .22 * Math.sin(a * 17) + .1 * lumps(a * 3, h * .4, 0, 2))).lerp(MOSS, .4 * Math.max(0, lumps(a * 1.4, h * .16, 3, 5)) + .3 * Math.exp(-t * 5)); data.color.push(c.r, c.g, c.b); data.blend.push(0); data.uv.push(h, a);
      if (i && j) { const k = i * (sides + 1) + j, b = k - sides - 1; data.index.push(b - 1, k - 1, b, k - 1, k, b); } } }
  const trunk = finish(data, 'dark-trunk-starter'), f = forest.course.table.frameAt(0), bough = sheet(), from = new Vector3(x, f.p.y - 4.2, z), to = new Vector3(f.p.x + f.t.x * 3, f.p.y + f.t.y * 3 - under, f.p.z + f.t.z * 3), bend = new Vector3(f.p.x - f.t.x * 3 + (x - f.p.x) * .45, f.p.y - under - .9, f.p.z - f.t.z * 4 + (z - f.p.z) * .45);
  const n = 32, ring = 32, at = (t: number): Vector3 => from.clone().multiplyScalar((1 - t) ** 2).addScaledVector(bend, 2 * t * (1 - t)).addScaledVector(to, t * t), side = new Vector3(), up = new Vector3(), along = new Vector3();
  for (let i = 0; i <= n; i++) { const t = i / n, p = at(t); along.copy(at(Math.min(1, t + .02))).sub(at(Math.max(0, t - .02))).normalize(); side.crossVectors(UP, along).normalize(); up.crossVectors(along, side); const r = 2.3 - 1.25 * t;
    for (let j = 0; j <= ring; j++) { const a = j / ring * Math.PI * 2, w = r * (1 + .06 * Math.sin(a * 7 + t * 5)); bough.position.push(p.x + (side.x * Math.cos(a) + up.x * Math.sin(a)) * w, p.y + (side.y * Math.cos(a) + up.y * Math.sin(a)) * w, p.z + (side.z * Math.cos(a) + up.z * Math.sin(a)) * w);
      c.copy(OUTER[0]).multiplyScalar(.75 + .25 * Math.sin(a) + .12 * Math.sin(a * 9)).lerp(MOSS, .35 * Math.max(0, Math.sin(a))); bough.color.push(c.r, c.g, c.b); bough.blend.push(0); bough.uv.push(t * 9, a); if (i && j) { const k = i * (ring + 1) + j, b = k - ring - 1; bough.index.push(b - 1, k - 1, b, k - 1, k, b); } } }
  return [trunk, finish(bough, 'dark-trunk-bough')];
}

/** Split races: the flat road of each real edge, dressed in the same materials. */
export function buildDarkGraphTrack(graph: TrackGraph, forest: DarkForest): DarkTrackParts {
  const group = new Group(); group.name = 'dark-fork-road'; const { halfWidth } = graph.spec, spare = new Color(), start = graph.approach.length, first = graph.branches[0].length, edges: Edges[] = [];
  const offsets = new Map<unknown, number>(); { let sum = 0; for (const edge of graph.edges.values()) { offsets.set(edge, sum); sum += edge.length; } }
  for (const edge of graph.edges.values()) {
    // Both routes read the same stretch of the plan, so they leave and meet in the same material.
    const isBranch = graph.branches.includes(edge), offset = offsets.get(edge)!, courseS = (s: number): number => isBranch ? start + s / edge.length * first : offset + s;
    const apart = (s: number): number => { if (!isBranch) return Math.min(1, edge === graph.approach ? (edge.length - s) / 4 : s / 4);
      const other = graph.branches[edge === graph.branches[0] ? 1 : 0]; return Math.max(0, Math.min(1, (edge.table.frameAt(s).p.distanceTo(other.table.frameAt(s / edge.length * other.length).p) - halfWidth * 2 - .68) / .5)); };
    const path: DarkPath = { length: edge.length, frameAt: (s) => edge.table.frameAt(s), courseS, lip: { side: halfWidth + .2, down: -.5 }, rim: apart }, road = graphRoadSurface(graph, edge.spec.id), over = edge === graph.branches[1] ? 1 : 0;
    const floor = sweep(forest, path, forest.course.total, 'track', 9, edge.length / road.steps, (s, j, mix, f, out) => { const u = j / 4 - 1, side = u * halfWidth; out.p.set(f.p.x + f.side.x * side, f.p.y + f.side.y * side, f.p.z + f.side.z * side); paint(out.color, mix, courseS(s), side, spare); out.v = side; });
    const walls = sweep(forest, path, forest.course.total, 'track', 4, .5, (s, j, mix, f, out) => { const e = j < 2 ? -1 : 1, top = j === 0 || j === 3, lift = top ? -.1 + .6 * apart(s) : -.02, side = e * (halfWidth + (top ? .2 : -.02)); out.p.set(f.p.x + f.side.x * side - f.d.x * lift, f.p.y + f.side.y * side - f.d.y * lift, f.p.z + f.side.z * side - f.d.z * lift); paint(out.color, mix, courseS(s), side, spare); out.v = side - e * lift; });
    // The strip between both walls would double the floor.
    for (const wall of walls) { const index = wall.geometry.getIndex()!, kept: number[] = []; for (let i = 0; i < index.count; i += 6) if ((i / 6) % 3 !== 1) for (let n = 0; n < 6; n++) kept.push(index.getX(i + n)); wall.geometry.setIndex(kept); wall.geometry.computeVertexNormals(); }
    for (const mesh of floor) { const m = mesh.material as MeshStandardMaterial; m.polygonOffset = true; m.polygonOffsetFactor = over; m.polygonOffsetUnits = 1; }
    group.add(...floor, ...walls, ...ridge(forest, path, forest.course.total)); edges.push(dressEdges(forest, path, group, (s) => apart(s) > .95));
  }
  if (forest.starter) group.add(...starterTree(forest, 1.3));
  return { group, setPreset: (id) => edges.forEach((e) => e.set(id)), dispose: () => edges.forEach((e) => e.dispose()) };
}
