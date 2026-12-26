/** Draws the Dark Forest that `DarkForestLayout` planned, on every tier. */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Matrix4, Mesh, MeshLambertMaterial, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, PointLight, Quaternion, Vector3, type Material } from 'three';
import { stream } from '@shared/rng.ts';
import { ATLAS } from '../render/leafAtlas.ts';
import { foliageMaterial } from '../render/foliageMaterial.ts';
import { glowPoints, type GlowPoint } from '../render/glowPoints.ts';
import { waterMaterial, type WaterMaterial } from '../render/waterMaterial.ts';
import { lumps } from './CavernLayout.ts';
import type { DarkForest, Spot, Temple } from './DarkForestLayout.ts';
import { buildDarkCast, perchStone, perchWood } from './DarkForestCast.ts';
import { forestAir, type AirState } from './DarkForestAir.ts';
import { buildDarkLife } from './DarkForestLife.ts';
import { bakedGlow, bakeGlow, canopyMask, canopySky, flames, type GlowSource, gemMaterial, glowMaterial, groundMist, lightBeams } from './DarkForestLight.ts';
import { cartGeometry, crownGeometry, gateGeometry, gemGeometry, headGeometry, Mason, mushroomGeometry, spikeGeometry, stoneGeometry, templeGeometry, torchGeometry, trunkGeometry, undergrowthGeometry } from './DarkForestModels.ts';
import { GREENS, Mould, rockGeometry, type Detail } from './SceneryModels.ts';
import { buildWaterWorld } from './WaterWorld.ts';

export interface DarkForestParts {
  group: Group;
  setPreset: (preset: string) => void;
  update: (time: number) => void;
  /** Everything that depends on where the race is: air, travelling light, glints. */
  follow: (time: number, s: number, pack: Vector3, party?: number) => AirState;
  dispose: () => void;
}
type Shape = (detail: Detail) => BufferGeometry;
interface Piece { mesh: Mesh; shape: Shape; look: (detail: Detail) => Material; counts?: readonly [number, number, number] }

const UP = new Vector3(0, 1, 0), CHUNK = 48;
/** Simple shapes at full number: what camera shots are checked against, so every tier gets the same ones. */
export const PLANNING = 'planning';
const detailOf = (preset: string): Detail => preset === 'alto' ? 2 : preset === 'ligero' || preset === PLANNING ? 0 : 1;

/** Gives a plain shape the vertex colours every material here expects: lighter on top. */
function shaded(g: BufferGeometry, tone: number, moss = 0): BufferGeometry {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), color = new Float32Array(p.count * 3), base = new Color(tone), green = new Color(0x46592c), c = new Color();
  for (let i = 0; i < p.count; i++) { const y = n.getY(i); c.copy(base).multiplyScalar(.72 + .28 * y).lerp(green, moss * Math.max(0, y - .3)); color.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new BufferAttribute(color, 3)); return g;
}

export function buildDarkForest(forest: DarkForest, preset: string): DarkForestParts {
  const group = new Group(); group.name = 'dark-forest';
  const pieces: Piece[] = [], shapes = new Map<string, BufferGeometry>(), wind = { value: 0 }, pack = { value: new Vector3() };
  const shared = (key: string, build: () => BufferGeometry): BufferGeometry => { let g = shapes.get(key); if (!g) shapes.set(key, g = build()); return g; };
  const solid = (roughness = .95): MeshStandardMaterial => new MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  const bark = solid(1), stone = solid(), timber = solid(.9), rock = solid(.86), cavern = bakedGlow(solid(.82)), lit = bakedGlow(solid(.9)), glow = glowMaterial(), gem = gemMaterial(pack);
  // The leaf sheet needs a canvas to be painted on, so it waits until a tier asks for it.
  let leaves: Material | null = null; const plain = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const leafy = (detail: Detail): Material => detail ? leaves ??= foliageMaterial(wind, 1.25) : plain, only = (material: Material) => (): Material => material;

  const piece = (name: string, shape: Shape, look: (detail: Detail) => Material, casts = true): Mesh => {
    const mesh = new Mesh(new BufferGeometry(), stone); mesh.name = name; mesh.userData.castsShadow = casts; mesh.userData.hollow = true; pieces.push({ mesh, shape, look }); group.add(mesh); return mesh; };
  /** Instances in 48 m squares. `keep` is the share of them each tier shows, lowest rank first. */
  const crowd = <T extends Spot & { rank?: number }>(name: string, items: readonly T[], kind: (item: T) => string, shape: (kind: string, detail: Detail) => BufferGeometry, look: (detail: Detail) => Material,
    place: (item: T, m: Matrix4) => void, options: { keep?: readonly [number, number, number]; tint?: (item: T) => number; casts?: boolean } = {}): void => {
    const buckets = new Map<string, T[]>(), keep = options.keep ?? [1, 1, 1], m = new Matrix4(), color = new Color();
    for (const item of items) { const key = `${kind(item)}/${Math.floor(item.x / CHUNK)}:${Math.floor(item.z / CHUNK)}`, bucket = buckets.get(key); if (bucket) bucket.push(item); else buckets.set(key, [item]); }
    for (const [key, bucket] of buckets) {
      bucket.sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)); const which = key.split('/')[0], mesh = new InstancedMesh(new BufferGeometry(), stone, bucket.length);
      bucket.forEach((item, i) => { place(item, m); mesh.setMatrixAt(i, m); if (options.tint) mesh.setColorAt(i, color.setHex(options.tint(item))); });
      mesh.name = `${name}/${key}`; mesh.userData.castsShadow = options.casts ?? true; group.add(mesh);
      pieces.push({ mesh, look, shape: (detail) => shared(`${name}:${which}:${detail}`, () => shape(which, detail)),
        counts: keep.map((share) => bucket.filter((item) => (item.rank ?? 0) < share).length) as unknown as [number, number, number] });
    }
  };
  const p = new Vector3(), q = new Quaternion(), r = new Quaternion(), s = new Vector3();
  const upright = (item: Spot & { scale: number; turn: number }, m: Matrix4): void => { m.compose(p.set(item.x, item.y, item.z), q.setFromAxisAngle(UP, item.turn), s.setScalar(item.scale)); };

  // ---- sky and ground
  const sky = canopySky(forest.terrain.reach); sky.mesh.position.set(forest.terrain.centre.x, forest.terrain.centre.y, forest.terrain.centre.z); group.add(sky.mesh);
  const ground = new Mesh(groundGeometry(forest), new MeshStandardMaterial({ vertexColors: true, roughness: .92, metalness: 0 })); ground.name = 'terrain-ground'; group.add(ground);

  // ---- trees, close ones finer than far ones
  crowd('dark-trunk', forest.trees, (t) => `${t.variant}${t.distance < 27 ? 'n' : 'f'}`, (kind, detail) => trunkGeometry(Number(kind[0]), kind[1] === 'n' ? detail : Math.max(0, detail - 1) as Detail), only(bark), upright, { keep: [.8, 1, 1] });
  const tints = [0x8fae7a, 0x7a9d78, 0xa3b070, 0x6f9a80];
  crowd('dark-crown', forest.trees.filter((t) => t.canopy), (t) => `${t.variant}${t.distance < 22 ? 'n' : 'f'}`, (kind, detail) => crownGeometry(Number(kind[0]), kind[1] === 'n' ? detail : Math.min(1, detail) as Detail), leafy,
    (t, m) => { m.compose(p.set(t.x, t.y + t.crown, t.z), q.setFromAxisAngle(UP, t.turn), s.setScalar(t.scale)); }, { keep: [.8, 1, 1], tint: (t) => tints[Math.floor(t.rank * 31) % 4], casts: false });
  crowd('dark-growth', forest.undergrowth, (u) => `${u.variant}`, (kind, detail) => undergrowthGeometry(Number(kind), detail), leafy, upright, { keep: [.55, .8, 1], tint: (u) => tints[Math.floor(u.rank * 47) % 4], casts: false });
  crowd('dark-fungus', forest.glow, (g) => `${g.variant}`, (kind, detail) => mushroomGeometry(Number(kind), detail), only(glow), upright, { casts: false });
  piece('dark-creepers', (detail) => creeperGeometry(forest, detail), leafy, false);
  if (forest.bridge) piece('dark-timber-bridge', (detail) => bridgeGeometry(forest.bridge!, detail), only(timber));

  // ---- what people left in the forest
  const setTemple = (temple: Temple, name: string, sources?: readonly GlowSource[]): void => {
    const at = new Matrix4().makeRotationY(temple.turn).setPosition(temple.x, temple.y, temple.z);
    const mesh = piece(name, (detail) => { const g = templeGeometry(temple.half, temple.height, temple.tiers, detail, `${forest.seed}:${name}`); if (sources) bakeGlow(g, sources, at); return g; }, only(sources ? lit : stone));
    mesh.position.set(temple.x, temple.y, temple.z); mesh.rotation.y = temple.turn; };
  if (forest.temple) setTemple(forest.temple, 'dark-temple');
  const standing = (item: Spot & { turn: number; tilt: number; scale: number }, m: Matrix4): void => { m.compose(p.set(item.x, item.y, item.z), q.setFromAxisAngle(UP, item.turn).multiply(r.setFromAxisAngle(p.clone().set(0, 0, 1), item.tilt)), s.setScalar(item.scale)); m.setPosition(item.x, item.y, item.z); };
  crowd('dark-stone', forest.stones, (i) => `${i.variant}`, (kind, detail) => stoneGeometry(Number(kind), detail), only(stone), standing);
  crowd('dark-head', forest.heads, () => '0', (_, detail) => headGeometry(detail), only(stone), standing);

  // ---- who came to watch
  const cast = buildDarkCast(forest, stone), life = buildDarkLife(forest); group.add(cast.group, life.group);
  if (cast.perches.some((p) => p.support === 'column')) piece('dark-stone-perches', (detail) => perchStone(cast.perches, detail), only(stone));
  if (cast.perches.some((p) => p.support !== 'column')) piece('dark-trunk-perches', (detail) => perchWood(cast.perches, detail), only(bark));

  // ---- light
  const mask = canopyMask(forest.rays), beams = lightBeams(forest.rays), mist = groundMist(forest); group.add(mask.mesh, beams.group, mist.mesh);
  const waters: WaterMaterial[] = [];
  const water = forest.water ? buildWaterWorld(forest.water, forest.terrain.meshHeightAt, { course: forest.course, preset, reserved: forest.exclusions, sky: 0x1d3d38 }) : null; if (water) { water.group.traverse((o) => { o.userData.receivesShadow = true; }); group.add(water.group); }

  // ---- the way in, and the cave
  const eyes = new MeshBasicMaterial({ color: 0x000000 }), guards = gateTorches(forest), fires: Spot[] = [...forest.cave?.torches ?? [], ...guards], sources = glowSources(forest);
  if (forest.mouth) buildMouth(forest, group, piece, crowd, stone, rock, eyes, waters);
  if (forest.cavern && forest.cave) {
    const { cave } = forest;
    const shell = new Mesh(cavernGeometry(forest), cavern); bakeGlow(shell.geometry, sources); shell.name = 'dark-cave-rock'; group.add(shell);
    crowd('dark-spikes', cave.spikes, (k) => `${k.variant}`, (kind, detail) => spikeGeometry(Number(kind), detail), only(rock), (k, m) => { const wide = 1.1 + Math.min(3.2, k.scale * .55); m.compose(p.set(k.x, k.y, k.z), q.setFromAxisAngle(UP, k.turn).multiply(r.setFromAxisAngle(new Vector3(1, 0, 0), k.up ? 0 : Math.PI)), s.set(wide, k.scale, wide)); }, { keep: [.7, 1, 1] });
    crowd('dark-cave-rubble', cave.rubble, (k) => `${k.variant}`, (kind, detail) => shaded(rockGeometry(detail ? detail + 1 : 1, `cave:${kind}`), 0x6c625e), only(rock), upright);
    const clear = [0xe4f6ff, 0x7dfbe4, 0xc9a2ff];
    crowd('dark-gems', cave.gems, (g) => `${g.variant}`, (kind, detail) => gemGeometry(Number(kind), detail), only(gem), (g, m) => { m.compose(p.set(g.x - g.nx * .16 * g.scale, g.y - g.ny * .16 * g.scale, g.z - g.nz * .16 * g.scale), q.setFromUnitVectors(UP, new Vector3(g.nx, g.ny, g.nz).normalize()), s.setScalar(g.scale)); }, { tint: (g) => clear[g.tint], casts: false });
    crowd('dark-fungus-cave', cave.mushrooms, (k) => `${k.variant}`, (kind, detail) => mushroomGeometry(Number(kind), detail), only(glow), upright, { keep: [.7, 1, 1], casts: false });
    cave.temples.forEach((temple, i) => setTemple(temple, `dark-temple-cave-${i}`, sources));
    crowd('dark-torch', fires, () => '0', (_, detail) => torchGeometry(detail), only(stone), (t, m) => { m.makeTranslation(t.x, t.y, t.z); });
    crowd('dark-timber-cart', cave.carts, (c) => c.full ? 'full' : 'empty', (kind, detail) => cartGeometry(kind === 'full', detail), only(timber), standing);
    if (cave.rails.length || cave.frames.length) piece('dark-timber-mine', (detail) => mineGeometry(forest, detail), only(timber));
    const flow = waterMaterial('river', 0x2a6f88); flow.material.emissive = new Color(0x06262a); waters.push(flow);
    if (cave.stream.length > 3) { const mesh = new Mesh(streamGeometry(cave.stream), flow.material); mesh.name = 'dark-cave-stream-river'; mesh.userData.receivesShadow = true; mesh.userData.hollow = true; group.add(mesh); }
  }
  const fire = flames(fires); if (fires.length) group.add(fire.mesh); else { fire.mesh.geometry.dispose(); (fire.mesh.material as Material).dispose(); }

  // ---- things that shine on their own
  const halos = glowPoints(fungusHalos(forest), 0, .12); group.add(halos.points); halos.points.name = 'dark-halos';
  const flies = glowPoints(fireflies(forest), .8, 1), swarm = glowPoints(companions(forest.seed), .5, .25), embers = fires.length ? glowPoints(sparks(forest), .35, .6) : null;
  group.add(flies.points, swarm.points); if (embers) group.add(embers.points);
  const company = new PointLight(0xffdfa6, 0, 46, 1.55), lamps = [new PointLight(0xffffff, 0, 46, 1.6), new PointLight(0xffffff, 0, 46, 1.6)]; company.name = 'dark-company-light'; group.add(company, ...lamps);

  const air = forestAir(forest), sites = lampSites(forest), pairs = [sites.filter((_, i) => i % 2 === 0), sites.filter((_, i) => i % 2 === 1)], lift = new Vector3();
  let detail: Detail = 0, ready = -1;
  const setPreset = (id: string): void => {
    detail = detailOf(id); cast.setDetail(detail); life.setShare([.45, .75, 1][detail]); water?.setPreset(id); const state = id === PLANNING ? -2 : detail; if (ready === state) return; ready = state;
    for (const { mesh, shape, look, counts } of pieces) {
      mesh.geometry = shapeOf(mesh, shape, detail); mesh.material = look(detail);
      if (counts && mesh instanceof InstancedMesh) { mesh.count = counts[id === PLANNING ? 2 : detail]; mesh.visible = mesh.count > 0; mesh.computeBoundingSphere(); }
    }
    beams.pools.visible = detail === 0; beams.strength.value = [.34, .9, .6][detail]; mist.mesh.visible = detail > 0; mist.mesh.count = detail === 2 ? mist.mesh.instanceMatrix.count : Math.ceil(mist.mesh.instanceMatrix.count * .55);
    mask.mesh.visible = detail > 0; flies.points.geometry.setDrawRange(0, detail ? Infinity : 90);
  };
  const shapeOf = (mesh: Mesh, shape: Shape, at: Detail): BufferGeometry => shared(`own:${mesh.name}:${mesh instanceof InstancedMesh ? 'crowd' : ''}:${at}`, () => shape(at));
  setPreset(preset);

  const update = (time: number): void => {
    wind.value = beams.time.value = mist.time.value = fire.time.value = flies.time.value = swarm.time.value = halos.time.value = time; if (embers) embers.time.value = time;
    for (const w of waters) w.update(time); water?.update(time); };
  const follow = (time: number, at: number, centre: Vector3, party = 0): AirState => {
    const now = air(at); cast.follow(time, at, centre, party); life.follow(time, now, centre); pack.value.copy(centre); mask.follow(centre); sky.air.value.copy(now.fog); sky.open.value = now.open; mist.color.value.copy(now.fog).lerp(now.skyLight, .16);
    lift.copy(centre); lift.y += 3.1; company.position.copy(lift); company.color.copy(now.companyColor); company.intensity = 46 * now.company * (.96 + .04 * Math.sin(time * 2.3));
    swarm.points.position.copy(centre); swarm.strength.value = Math.min(1, now.company); flies.strength.value = 1 - now.open * .8;
    // Two lamps take turns along the cave. Each is dark whenever it moves to its next place.
    lamps.forEach((lamp, i) => { let best: LampSite | null = null, w = 0; for (const site of pairs[i]) { const near = 1 - Math.abs(at + 7 - site.s) / site.reach; if (near > w) { w = near; best = site; } }
      if (!best) { lamp.intensity = 0; return; } lamp.position.set(best.x, best.y, best.z); lamp.color.setHex(best.color); lamp.intensity = best.power * Math.min(1, w * 2.4) * (best.fire ? .86 + .1 * Math.sin(time * 9.1 + i) + .06 * Math.sin(time * 17.3) : 1); });
    const wake = forest.mouth ? Math.max(0, 1 - Math.abs(at + 10 - forest.mouth.s) / 34) : 0; eyes.color.setRGB(.25 + 3.4 * wake, .1 + 1.5 * wake, .02 + .25 * wake);
    return now;
  };
  update(0); follow(0, 0, new Vector3(forest.points[0].x, forest.points[0].y, forest.points[0].z));
  return { group, setPreset, update, follow, dispose: () => { cast.dispose(); life.dispose(); shapes.forEach((g) => g.dispose()); for (const m of [bark, stone, timber, rock, cavern, lit, glow, gem, leaves, plain, eyes]) m?.dispose(); } };
}

// ---------------------------------------------------------------- ground and rock

function groundGeometry(forest: DarkForest): BufferGeometry {
  const { terrain } = forest, { segments, size, centre } = terrain, n = segments + 1, position = new Float32Array(n * n * 3), color = new Float32Array(n * n * 3), index: number[] = [], c = new Color();
  const mud = new Color(0x3b2d1e), moss = new Color(0x2f4022), pale = new Color(0x4d4a34), low = centre.x - size / 2, back = centre.z - size / 2, step = size / segments;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = low + i * step, z = back + j * step, k = (j * n + i) * 3, y = terrain.meshHeightAt(x, z), a = lumps(x * .22, 0, z * .22, 3), b = lumps(x * .7, 2, z * .7, 9);
    position.set([x, y, z], k); c.copy(mud).lerp(moss, Math.max(0, Math.min(1, .5 + a * 1.4))).lerp(pale, Math.max(0, b) * .5); color.set([c.r, c.g, c.b], k);
  }
  const at = (v: number): [number, number, number] => [position[v * 3], position[v * 3 + 1], position[v * 3 + 2]];
  const open = (...corner: number[]): boolean => {
    if (!forest.mouth) return false; const [a, b, d] = corner.map(at); if (Math.hypot(a[0] - forest.mouth.x, a[2] - forest.mouth.z) > 40) return false;
    // A cliff triangle can span the whole height of the wall, so test all over it and not just its corners.
    for (let u = 0; u <= 6; u++) for (let v = 0; v <= 6 - u; v++) { const f = u / 6, g = v / 6, h = 1 - f - g; if (forest.opens(a[0] * h + b[0] * f + d[0] * g, a[1] * h + b[1] * f + d[1] * g, a[2] * h + b[2] * f + d[2] * g)) return true; }
    return false; };
  // Same diagonal as PlaneGeometry, which is what `meshHeightAt` interpolates.
  for (let j = 0; j < segments; j++) for (let i = 0; i < segments; i++) { const a = j * n + i, b = a + n, c1 = b + 1, d = a + 1; if (!open(a, b, d)) index.push(a, b, d); if (!open(b, c1, d)) index.push(b, c1, d); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(position, 3)); g.setAttribute('color', new BufferAttribute(color, 3)); g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

function cavernGeometry(forest: DarkForest): BufferGeometry {
  const cavern = forest.cavern!, { positions, normals, indices } = cavern, color = new Float32Array(positions.length), c = new Color();
  const wall = new Color(0x7c6a62), dust = new Color(0x6b553f), cold = new Color(0x59606e), rust = new Color(0x8a5a3c);
  for (let i = 0; i < positions.length; i += 3) {
    const x = positions[i], y = positions[i + 1], z = positions[i + 2], nx = normals[i], ny = normals[i + 1], nz = normals[i + 2];
    const band = Math.sin(y * 1.15 + lumps(x * .5, 0, z * .5, 4) * 3.2), vein = lumps(x * .5, y * .8, z * .5, 21);
    // Distance to rock a few metres out: small in corners and between boulders, where less light gets in.
    const room = Math.max(0, Math.min(1, -cavern.at(x + nx * 3.2, y + ny * 3.2, z + nz * 3.2) / 2.6));
    c.copy(wall).lerp(cold, Math.max(0, band) * .55).lerp(rust, Math.max(0, vein - .15) * 1.1).lerp(dust, Math.max(0, ny - .45) * 1.5).multiplyScalar((.42 + .58 * room) * (ny < -.3 ? .72 : 1)); color.set([c.r, c.g, c.b], i);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(positions, 3)); g.setAttribute('normal', new BufferAttribute(normals, 3)); g.setAttribute('color', new BufferAttribute(color, 3)); g.setIndex(new BufferAttribute(indices, 1)); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- the mouth

function buildMouth(forest: DarkForest, group: Group, piece: (name: string, shape: Shape, look: (detail: Detail) => Material) => Mesh,
  crowd: <T extends Spot & { rank?: number }>(name: string, items: readonly T[], kind: (item: T) => string, shape: (kind: string, detail: Detail) => BufferGeometry, look: (detail: Detail) => Material, place: (item: T, m: Matrix4) => void) => void,
  stone: Material, rock: Material, eyes: Material, waters: WaterMaterial[]): void {
  const mouth = forest.mouth!, turn = Math.atan2(mouth.hx, mouth.hz), rng = stream(forest.seed, 'cosmetic:dark-forest:mouth:v1');
  const world = (aside: number, y: number, ahead: number): Vector3 => new Vector3(mouth.x - mouth.hz * aside + mouth.hx * ahead, mouth.y + y, mouth.z + mouth.hx * aside + mouth.hz * ahead);
  const gate = piece('dark-gate', gateGeometry, () => stone); gate.position.copy(world(0, 0, .6)); gate.rotation.y = turn;
  for (const side of [-1, 1]) { const eye = new Mesh(slit(), eyes); eye.name = 'dark-gate-eye'; eye.position.copy(world(side * 5.1, 11.5, -1.7)); eye.rotation.y = turn; group.add(eye); }
  // Boulders where the wall meets the hill, in front of the edge the ground was cut along.
  const boulders: (Spot & { scale: number; turn: number; tall: number })[] = [];
  for (let i = 0; i < 46; i++) {
    const t = i / 45 * 2 - 1, aside = Math.abs(t) > .62 ? Math.sign(t) * rng.range(16.5, 20) : t / .62 * 16, up = Math.abs(t) > .62 ? -11 + (1 - Math.abs(t)) / .38 * 24 : rng.range(12.6, 14.6), at = world(aside, up, Math.abs(t) > .62 ? rng.range(-.4, 2.6) : rng.range(2.2, 4.4));
    boulders.push({ x: at.x, y: at.y, z: at.z, scale: rng.range(2.1, 3.7), turn: rng.range(0, 6.3), tall: rng.range(.75, 1.2) });
  }
  const p = new Vector3(), q = new Quaternion(), s = new Vector3();
  crowd('dark-cave-boulders', boulders, (b) => `${Math.floor(b.turn * 7) % 3}`, (kind, detail) => shaded(rockGeometry(detail + 1, `mouth:${kind}`), 0x6d6c62, .9), () => rock, (b, m) => { m.compose(p.set(b.x, b.y, b.z), q.setFromAxisAngle(UP, b.turn), s.set(b.scale, b.scale * b.tall, b.scale)); });
  // Water coming down one side of the face into a small pool.
  const side = forest.streamSide * -1, fall = waterMaterial('fall', 0x1d3d38), pool = waterMaterial('river', 0x1d3d38), foot = Math.min(-8.4, forest.terrain.meshHeightAt(world(side * 13.4, 0, -4).x, world(side * 13.4, 0, -4).z) - mouth.y + .35), top = 12.8, drop = top - foot;
  waters.push(fall, pool);
  const sheet = new PlaneGeometry(3.6, drop, 6, 16), v = sheet.getAttribute('position'), uv = sheet.getAttribute('uv');
  for (let i = 0; i < v.count; i++) { const t = .5 - v.getY(i) / drop; v.setZ(i, -1.1 * Math.min(1, t * 6) - Math.sin(v.getX(i) * 2.1) * .14); v.setX(i, v.getX(i) * (1 + t * .25)); uv.setXY(i, uv.getX(i), t * drop); }
  sheet.computeVertexNormals(); const curtain = new Mesh(sheet, fall.material); curtain.name = 'dark-mouth-waterfall'; curtain.userData.receivesShadow = true; curtain.position.copy(world(side * 13.4, foot + drop / 2, -2)); curtain.rotation.y = turn; group.add(curtain);
  const disc = new PlaneGeometry(9, 7, 8, 6).rotateX(-Math.PI / 2), d = disc.getAttribute('position'); for (let i = 0; i < d.count; i++) { const x = d.getX(i) / 4.5, z = d.getZ(i) / 3.5; d.setX(i, x * Math.sqrt(1 - z * z / 2) * 4.5); d.setZ(i, z * Math.sqrt(1 - x * x / 2) * 3.5); }
  const basin = new Mesh(disc, pool.material); basin.name = 'dark-mouth-pool-water'; basin.userData.receivesShadow = true; basin.position.copy(world(side * 13.4, foot, -4.6)); basin.rotation.y = turn; group.add(basin);
}
/** Upright pupil of the stone face, facing -Z. */
function slit(): BufferGeometry {
  const points: number[] = [], n = 14, index: number[] = []; points.push(0, 0, 0);
  for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2; points.push(Math.cos(a) * .95, Math.sin(a) * .95, 0); if (i) index.push(0, i, i + 1); }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.setIndex([...index, ...[...index].reverse()]); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- creepers, bridge, mine, stream

function creeperGeometry(forest: DarkForest, detail: Detail): BufferGeometry {
  const mould = new Mould(), rng = stream(forest.seed, 'cosmetic:dark-forest:creeper-shape:v1'), stem = new Color(0x6f6b45), steps = [7, 12, 20][detail], sides = [3, 4, 6][detail], green = GREENS, out = new Vector3(), up = new Vector3();
  const leaf = (at: Vector3, size: number, light: number): void => { const a = rng.range(0, 6.3); out.set(Math.cos(a), 0, Math.sin(a)); up.set(-Math.sin(a) * .5, -.85, Math.cos(a) * .5); mould.card(at, out.clone().multiplyScalar(size), up.clone().multiplyScalar(size), UP, ATLAS.cluster, green[rng.int(3)], light, light * .8); };
  for (const c of forest.creepers) {
    const path = Array.from({ length: steps + 1 }, (_, i) => { const t = i / steps; return new Vector3(c.from.x + (c.to.x - c.from.x) * t, c.from.y + (c.to.y - c.from.y) * t - c.sag * 4 * t * (1 - t), c.from.z + (c.to.z - c.from.z) * t); });
    mould.tube(path, path.map(() => c.thick), sides, stem);
    if (detail) for (const at of path) for (let n = 0; n < (detail === 2 ? 3 : 1); n++) leaf(at.clone().add(new Vector3(rng.range(-.2, .2), .1, rng.range(-.2, .2))), rng.range(.7, 1.5), .75);
  }
  for (const c of forest.strands) {
    const n = Math.max(3, Math.ceil(steps * .6)), wave = (t: number): Vector3 => new Vector3(c.x + Math.sin(t * 5 + c.phase) * .22, c.y - c.length * t, c.z + Math.cos(t * 4.3 + c.phase) * .22), path = Array.from({ length: n + 1 }, (_, i) => wave(i / n));
    mould.tube(path, path.map((_, i) => .075 * (1 - .5 * i / n)), sides, stem); if (detail) for (let i = 0; i < (detail === 2 ? 14 : 6); i++) leaf(wave(rng.next()), rng.range(.45, 1.05), .7);
  }
  const g = mould.build(); if (!detail) darken(g, .4); return g;
}
/** Low has no leaf sheet to darken these colours, so they are darkened here. */
function darken(g: BufferGeometry, by: number): void { const c = g.getAttribute('color'); for (let i = 0; i < c.count; i++) c.setXYZ(i, c.getX(i) * by, c.getY(i) * by, c.getZ(i) * by); }

const ROPE = new Color(0x8a734c), PLANK = new Color(0x6d5235);
function bridgeGeometry(bridge: { from: Spot; to: Spot }, detail: Detail): BufferGeometry {
  const m = new Mason(stream('BRIDGE', 'cosmetic:dark-forest:bridge:v1')), span = Math.hypot(bridge.to.x - bridge.from.x, bridge.to.z - bridge.from.z), turn = Math.atan2(bridge.to.x - bridge.from.x, bridge.to.z - bridge.from.z), n = Math.round(span / (detail ? .52 : 1.04));
  const at = (t: number, side: number, lift: number): Vector3 => new Vector3(bridge.from.x + (bridge.to.x - bridge.from.x) * t + Math.cos(turn) * side, bridge.from.y - 2.4 * 4 * t * (1 - t) + lift, bridge.from.z + (bridge.to.z - bridge.from.z) * t - Math.sin(turn) * side);
  const rope = (a: Vector3, b: Vector3, thick: number): void => { const c = a.clone().add(b).multiplyScalar(.5), d = b.clone().sub(a), l = d.length(); m.block(c.x, c.y, c.z, thick, thick, l, { turn: Math.atan2(d.x, d.z), lean: -Math.asin(d.y / l), tone: ROPE, moss: 0 }); };
  for (let i = 0; i < n; i++) { const t = (i + .5) / n; if (m.rng.next() < .09) continue; const c = at(t, 0, 0); m.block(c.x, c.y, c.z, 1.5, .08, span / n * .74, { turn: turn + m.rng.range(-.07, .07), roll: m.rng.range(-.08, .08), tone: PLANK, moss: .5 }); }
  for (const side of [-.8, .8]) for (let i = 0; i < 12; i++) { rope(at(i / 12, side, 1.05), at((i + 1) / 12, side, 1.05), .07); rope(at(i / 12, side, 0), at((i + 1) / 12, side, 0), .08); if (detail) rope(at((i + .5) / 12, side, 0), at((i + .5) / 12, side, 1.05), .035); }
  return m.build();
}

const RAIL = new Color(0x8d5a3a), BEAM = new Color(0x75573a);
function mineGeometry(forest: DarkForest, detail: Detail): BufferGeometry {
  const { rails, frames } = forest.cave!, m = new Mason(stream(forest.seed, 'cosmetic:dark-forest:mine:v1')), rough = detail ? .035 : 0;
  for (const { pieces } of rails) pieces.forEach((a, i) => {
    if (m.rng.next() > .1) m.block(a.x, a.y - .06, a.z, 1.75, .14, .26, { turn: a.turn + m.rng.range(-.08, .08), roll: m.rng.range(-.05, .05), tone: BEAM, moss: .25, rough });
    const b = pieces[i + 1]; if (!b || a.missing || Math.hypot(b.x - a.x, b.z - a.z) > 1.4) return;
    const l = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), turn = Math.atan2(b.x - a.x, b.z - a.z); for (const side of [-.56, .56]) m.block((a.x + b.x) / 2 + Math.cos(turn) * side, (a.y + b.y) / 2 + .08, (a.z + b.z) / 2 - Math.sin(turn) * side, .09, .13, l * 1.03, { turn, lean: -Math.asin((b.y - a.y) / l), tone: RAIL, moss: 0 });
  });
  for (const f of frames) {
    const turn = Math.atan2(f.hx, f.hz), at = (side: number, y: number, w: number, h: number, d: number, roll = 0): void => m.block(f.x + Math.cos(turn) * side, f.y + y, f.z - Math.sin(turn) * side, w, h, d, { turn, roll, tone: BEAM, moss: .2, rough });
    for (const side of [-1, 1]) { at(side * f.width, f.height / 2, .55, f.height, .55, side * .03); at(side * (f.width - 1.1), f.height - 1.1, .34, 3, .34, side * .8); } at(0, f.height, f.width * 2 + 1.4, .6, .6, m.rng.range(-.03, .03));
  }
  return m.build();
}

function streamGeometry(points: readonly (Spot & { width: number })[]): BufferGeometry {
  const position: number[] = [], uv: number[] = [], index: number[] = []; let along = 0;
  points.forEach((a, i) => { const b = points[Math.min(points.length - 1, i + 1)], c = points[Math.max(0, i - 1)], dx = b.x - c.x, dz = b.z - c.z, l = Math.hypot(dx, dz) || 1; if (i) along += Math.hypot(a.x - c.x, a.z - c.z);
    for (const side of [-1, 1]) { position.push(a.x - dz / l * side * (a.width / 2 + 1.6), a.y, a.z + dx / l * side * (a.width / 2 + 1.6)); uv.push(side * .5 + .5, along); } if (i) { const k = i * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2)); g.setIndex(index); g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}

// ---------------------------------------------------------------- small lights

function fireflies(forest: DarkForest): GlowPoint[] {
  const rng = stream(forest.seed, 'cosmetic:dark-forest:fireflies:v1'), end = forest.mouth?.s ?? forest.course.finishS, spots = forest.points.filter((p) => p.s > forest.plan.treetopEnd * .6 && p.s < end);
  return Array.from({ length: 240 }, () => { const at = spots[rng.int(spots.length)], a = rng.range(0, 6.3), off = 4 + rng.next() * 22; return { x: at.x + Math.cos(a) * off, y: at.y + rng.range(-7, 3), z: at.z + Math.sin(a) * off, size: rng.range(.13, .3), color: [.85, 1.25, .32] as const, phase: rng.next() }; });
}
/** The fireflies that travel with the marbles, and the reason there is a light around them. */
function companions(seed: string): GlowPoint[] {
  const rng = stream(seed, 'cosmetic:dark-forest:companions:v1');
  return Array.from({ length: 26 }, () => { const a = rng.range(0, 6.3), off = rng.range(1.3, 3.6); return { x: Math.cos(a) * off, y: rng.range(.9, 3.4), z: Math.sin(a) * off, size: rng.range(.09, .17), color: [1.5, 1.15, .42] as const, phase: rng.next() }; });
}
function sparks(forest: DarkForest): GlowPoint[] {
  const rng = stream(forest.seed, 'cosmetic:dark-forest:sparks:v1');
  return forest.cave!.torches.flatMap((t) => Array.from({ length: 9 }, () => ({ x: t.x + rng.range(-.5, .5), y: t.y + 3 + rng.next() * 2.6, z: t.z + rng.range(-.5, .5), size: rng.range(.05, .1), color: [2, .8, .2] as const, phase: rng.next() })));
}

/** Two fires in front of the stone face. */
function gateTorches(forest: DarkForest): Spot[] {
  const m = forest.mouth; if (!m) return [];
  return [-1, 1].map((side) => { const x = m.x - m.hz * side * 10.6 - m.hx * 4.5, z = m.z + m.hx * side * 10.6 - m.hz * 4.5; return { x, y: forest.terrain.meshHeightAt(x, z) - .1, z }; });
}

const GLOW = { fungus: [.16, 1, .72], blue: [.3, .55, 1], gem: [.55, .75, 1], violet: [.7, .36, 1], fire: [1, .46, .14] } as const;
/** Everything that lights the cave, a little for each: the rock is shaded with it once, at load. */
export function glowSources(forest: DarkForest): GlowSource[] {
  const cave = forest.cave; if (!cave) return [];
  const list: GlowSource[] = [], add = (p: Spot, lift: number, tone: readonly [number, number, number], power: number, reach: number): void => { list.push({ x: p.x, y: p.y + lift, z: p.z, r: tone[0] * power, g: tone[1] * power, b: tone[2] * power, reach }); };
  for (const m of cave.mushrooms) add(m, m.scale + .4, m.variant === 2 ? GLOW.blue : GLOW.fungus, .5 + .4 * m.scale, 5 + 3 * m.scale);
  for (const g of cave.gems) list.push({ x: g.x + g.nx * 1.4, y: g.y + g.ny * 1.4, z: g.z + g.nz * 1.4, ...((c) => ({ r: c[0], g: c[1], b: c[2] }))((g.tint === 2 ? GLOW.violet : g.tint === 1 ? GLOW.fungus : GLOW.gem).map((v) => v * .75 * g.scale)), reach: 4 + 3.5 * g.scale });
  for (const t of cave.torches) add(t, 3.2, GLOW.fire, 5, 24);
  return list;
}
function fungusHalos(forest: DarkForest): GlowPoint[] {
  return [...forest.glow.map((g) => ({ ...g, big: 2.6 })), ...(forest.cave?.mushrooms ?? []).map((g) => ({ ...g, big: 2.2 }))].map((g) => ({ x: g.x, y: g.y + g.scale * .75, z: g.z, size: g.scale * g.big, color: g.variant === 2 ? [.03, .07, .16] as const : [.02, .15, .1] as const, phase: g.rank }));
}

interface LampSite extends Spot { s: number; color: number; power: number; reach: number; fire: boolean }
/** Where the two spare lights stand along the cave, evenly spaced so neither ever jumps while lit. */
function lampSites(forest: DarkForest): LampSite[] {
  // Daylight coming back off the temple's stairs.
  const temple = forest.temple, near = temple && forest.points.reduce((a, b) => Math.hypot(a.x - temple.x, a.z - temple.z) < Math.hypot(b.x - temple.x, b.z - temple.z) ? a : b);
  const sites: LampSite[] = temple ? [{ x: temple.x + Math.sin(temple.turn) * temple.half * 1.5, y: temple.y + temple.height * .75, z: temple.z + Math.cos(temple.turn) * temple.half * 1.5, s: near!.s, color: 0xffe2a8, power: 150, reach: 62, fire: false }] : [];
  if (!forest.cavern || !forest.mouth) return sites;
  const front = forest.mouth; sites.push({ s: front.s - 6, x: front.x - front.hx * 11, y: front.y + 7, z: front.z - front.hz * 10, color: 0xff9a4e, power: 190, reach: 44, fire: true });
  const finish = forest.course.finishS, colors = [0x52f0cf, 0xb07dff, 0x6fb4ff], GAP = 21; let i = 0;
  for (let s = forest.mouth.s + 24; s < finish - 24; s += GAP, i++) {
    const f = forest.course.table.frameAt(s), side = i % 2 ? 1 : -1, l = Math.hypot(f.side.x, f.side.z) || 1, x = f.p.x + f.side.x / l * side * 8, z = f.p.z + f.side.z / l * side * 8, y = forest.cavern.floorAt(x, f.p.y - 1.5, z) ?? f.p.y - 7;
    sites.push({ s, x, y: y + 2.2, z, color: colors[i % 3], power: 62, reach: GAP, fire: false });
  }
  const torches = forest.cave!.torches; for (const t of torches.slice(-2)) sites.push({ s: finish + 8, x: t.x, y: t.y + 3, z: t.z, color: 0xff9a48, power: 150, reach: 46, fire: true });
  return sites;
}
