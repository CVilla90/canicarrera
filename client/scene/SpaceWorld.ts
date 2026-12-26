/**
 * Space, put together: the sky, its worlds and great sights, an asteroid belt the
 * track dives through, traffic, and visitors watching from rocks of their own.
 *
 * Everything moves with the race's own clock, so preview and video match.
 */
import { AdditiveBlending, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Material, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion,
  ShaderMaterial, TorusGeometry, Vector3, type BufferGeometry, type WebGLRenderer } from 'three';
import type { Palette } from '@shared/palette.ts';
import { glowPoints } from '../render/glowPoints.ts';
import type { SceneryCourse } from './WorldLayout.ts';
import type { Detail } from './SceneryModels.ts';
import { buildSpaceLayout, type Berth, type Flightline, type Rock, type Sight, type SpaceLayout, type Visitor } from './SpaceLayout.ts';
import { domeModel, ORE, rocketModel, rockGeometry, saucerModel, stationModel, visitorGeometry } from './SpaceModels.ts';
import { buildPlanet } from './SpacePlanets.ts';
import { buildBlackHole, buildGalaxy, buildPulsar, buildRemnant, buildSun, FACING, RIBBON, ribbon } from './SpaceSights.ts';
import { buildSpaceSky, noiseVolume, paintAll } from './SpaceSky.ts';
import { Clay } from './Clay.ts';

const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
const TURN = 'vec3 turned(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1. - c); }';
/** Builds each level of detail the first time it is wanted and keeps it. */
class Levels<T extends BufferGeometry> { private readonly made = new Map<Detail, T>(); constructor(private readonly make: (d: Detail) => T) {} at(d: Detail): T { let g = this.made.get(d); if (!g) this.made.set(d, g = this.make(d)); return g; } dispose(): void { this.made.forEach((g) => g.dispose()); this.made.clear(); } }
interface Piece { setDetail?: (d: Detail) => void; update?: (time: number, eye: Vector3) => void; prepare?: (d: Detail) => void; dispose?: () => void }

// ---------------------------------------------------------------- the belt

function rockMaterial(time: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: .93, metalness: .05, fog: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time; shader.uniforms.uGrid = { value: noiseVolume() };
    shader.vertexShader = `attribute float aVein; attribute vec4 aSpin; attribute vec4 aOre; uniform float uTime; varying float vVein; varying vec3 vOwn, vOre; ${TURN}\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', 'float turn = aSpin.w * uTime + aOre.w; vec3 objectNormal = turned(normal, aSpin.xyz, turn);')
      .replace('#include <begin_vertex>', 'vec3 transformed = turned(position, aSpin.xyz, turn); vVein = aVein; vOwn = position * 1.7 + aOre.w * 3.; vOre = aOre.rgb;');
    shader.fragmentShader = `uniform highp sampler3D uGrid; uniform float uTime; varying float vVein; varying vec3 vOwn, vOre;
      // Grain finer than a pixel fades to its average, or far rocks would sparkle.
      float grain(vec3 p, float px) { return mix(.5, texture(uGrid, p / 64.).a, smoothstep(1.1, .35, px)); }
      float grit(vec3 p) { float px = length(fwidth(p)); return grain(p * 2.6, px * 2.6) * .34 + grain(p * 5.9 + 4., px * 5.9) * .27 + grain(p * 13. + 9., px * 13.) * .22 + grain(p * 29. + 3., px * 29.) * .17; }\n${shader.fragmentShader}`
      .replace('#include <color_fragment>', '#include <color_fragment>\n float rough_ = grit(vOwn); diffuseColor.rgb *= .42 + 1.16 * rough_;')
      .replace('#include <normal_fragment_maps>', 'vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1), hh = rough_ * .16; vec3 bent = abs(det) * normal - sign(det) * (dFdx(hh) * r1 + dFdy(hh) * r2); if (dot(bent, bent) > 1e-16) normal = normalize(bent);')
      .replace('#include <emissivemap_fragment>', 'float ore = vVein * vVein * smoothstep(.2, .6, texture(uGrid, vOwn * .11).g); totalEmissiveRadiance += vOre * ore * (1.1 + .4 * sin(uTime * 1.6 + vOwn.x));');
  };
  m.customProgramCacheKey = () => 'space-rock-v2'; return m;
}
function belt(rocks: readonly Rock[], material: MeshStandardMaterial, name: string, faces: readonly [number, number, number], share: readonly [number, number, number]): Piece & { meshes: InstancedMesh[] } {
  const m = new Matrix4(), still = new Quaternion(), sets = [0, 1, 2, 3].map((v) => rocks.filter((r) => r.variant === v)), levels = sets.map((_, v) => new Levels((d) => rockGeometry(v, faces[d])));
  const meshes = sets.map((list, v) => {
    const spin = new Float32Array(list.length * 4), ore = new Float32Array(list.length * 4), mesh = new InstancedMesh(levels[v].at(0), material, Math.max(1, list.length)); mesh.name = name; mesh.userData.list = [new InstancedBufferAttribute(spin, 4), new InstancedBufferAttribute(ore, 4)];
    list.forEach((r, i) => { mesh.setMatrixAt(i, m.compose(new Vector3(r.x, r.y, r.z), still, new Vector3(r.size, r.size, r.size))); spin.set([r.axis.x, r.axis.y, r.axis.z, r.spin], i * 4); const c = ORE[r.ore]; ore.set([c.r, c.g, c.b, r.phase], i * 4); }); mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; return mesh;
  });
  const setDetail = (d: Detail): void => meshes.forEach((mesh, v) => { const g = levels[v].at(d); const [spin, ore] = mesh.userData.list as InstancedBufferAttribute[]; g.setAttribute('aSpin', spin); g.setAttribute('aOre', ore); mesh.geometry = g; mesh.count = Math.round(sets[v].length * share[d]); });
  setDetail(0); meshes.forEach((mesh, v) => { mesh.count = sets[v].length; }); return { meshes, setDetail, dispose: () => { levels.forEach((l) => l.dispose()); } };
}

// ---------------------------------------------------------------- visitors

/** Visitors turn to the marbles, and jump as they come near. */
function visitorMaterial(time: { value: number }, pack: { value: Vector3 }, party: { value: number }): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .04, fog: false });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time; shader.uniforms.uPack = pack; shader.uniforms.uParty = party;
    shader.vertexShader = `attribute vec3 aPivot; attribute vec2 aMove; attribute float aPhase; uniform float uTime, uParty; uniform vec3 uPack; ${TURN}\n${shader.vertexShader}`
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        vec3 seat = instanceMatrix[3].xyz, look = uPack - seat; float cheer = max(uParty, smoothstep(52., 17., length(look))), t = uTime + aPhase * 3., swing = 0.; vec3 pin = vec3(0., 0., 1.);
        if (aMove.x > 2.5) swing = aMove.y * sin(t * 2.1 + aPivot.x * 5.) * .17; else if (aMove.x > 1.5) { pin = vec3(0., 1., 0.); swing = sin(t * (9. + 4. * aPhase * .1)) * .55; } else if (aMove.x > .5) swing = aMove.y * (-1.05 * (1. - cheer) + sin(t * 9.5 + aMove.y) * .42 * cheer + sin(t * 1.3) * .06);
        float yaw = atan(look.x, look.z) + sin(t * 1.9) * .05, hop = abs(sin(t * 5.2)) * .34 * cheer; vec3 objectNormal = turned(turned(normal, pin, swing), vec3(0., 1., 0.), yaw);`)
      .replace('#include <begin_vertex>', 'vec3 transformed = aPivot + turned(position - aPivot, pin, swing); transformed.y *= 1. + .035 * sin(t * 2.4) + (hop - .1) * .16 * cheer; transformed.x += transformed.y * sin(t * 2.6) * .05 * cheer; transformed = turned(transformed, vec3(0., 1., 0.), yaw); transformed.y += hop;');
  };
  m.customProgramCacheKey = () => 'space-visitor-v3'; return m;
}
const padGeometry = (d: Detail): BufferGeometry => new Clay(d).rod([0, -.12, 0], .92, .2, 0x8d99a8).rod([0, -.3, 0], .6, .3, 0x4a5563).build();
function seats(berths: readonly Berth[], time: { value: number }, pack: { value: Vector3 }, party: { value: number }, stone: MeshStandardMaterial): Piece & { group: Group } {
  const group = new Group(), material = visitorMaterial(time, pack, party), pads = new Levels(padGeometry), levels: Levels<BufferGeometry>[] = [pads], swap: ((d: Detail) => void)[] = [], m = new Matrix4(), still = new Quaternion(); group.name = 'space-visitors';
  const fill = (mesh: InstancedMesh, list: readonly Berth[], drop: number, scale: number, by = false): void => { list.forEach((b, i) => { const k = by ? b.scale * scale : scale; mesh.setMatrixAt(i, m.compose(new Vector3(b.x, b.y - drop, b.z), still, new Vector3(k, k, k))); }); mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; group.add(mesh); };
  for (const kind of new Set(berths.map((b) => b.kind)) as Set<Visitor>) {
    const list = berths.filter((b) => b.kind === kind), level = new Levels((d) => visitorGeometry(kind, d)), phase = new InstancedBufferAttribute(Float32Array.from(list, (b) => b.phase), 1), mesh = new InstancedMesh(level.at(0), material, list.length); mesh.name = `space-visitor-${kind}`; fill(mesh, list, 0, 1.12, true); levels.push(level);
    swap.push((d) => { const g = level.at(d); g.setAttribute('aPhase', phase); mesh.geometry = g; });
  }
  const metal = new MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .3, fog: false }), pad = new InstancedMesh(pads.at(0), metal, Math.max(1, berths.length)); pad.name = 'space-landing-pads'; fill(pad, berths, 0, 1); swap.push((d) => { pad.geometry = pads.at(d); });
  const ring = new InstancedMesh(new TorusGeometry(.93, .035, 6, 32).rotateX(Math.PI / 2), new MeshBasicMaterial({ fog: false }), Math.max(1, berths.length)), tones = [0x1ac7ff, 0xff5fb0, 0xffb84d, 0x7dff9a]; ring.name = 'space-landing-lights'; fill(ring, berths, .05, 1); berths.forEach((_, i) => ring.setColorAt(i, new Color(tones[i % 4]).multiplyScalar(1.7)));
  const under = belt(berths.map((b, i) => ({ x: b.x, y: b.y - 1.5, z: b.z, size: 1.3 * b.scale, variant: i % 4, axis: { x: 0, y: 1, z: 0 }, spin: 0, phase: b.phase, ore: (i % 3) as 0 | 1 | 2 })), stone, 'space-visitor-rocks', [2, 4, 7], [1, 1, 1]); under.meshes.forEach((mesh) => group.add(mesh));
  return { group, setDetail: (d) => { swap.forEach((f) => f(d)); under.setDetail!(d); }, dispose: () => { levels.forEach((l) => l.dispose()); under.dispose!(); } };
}

// ---------------------------------------------------------------- station and traffic

function solidPair(model: (d: Detail) => { solid: BufferGeometry; lamps: BufferGeometry }, name: string, metal: Material, lamp: Material): Piece & { group: Group } {
  const cache = new Map<Detail, { solid: BufferGeometry; lamps: BufferGeometry }>(), at = (d: Detail): { solid: BufferGeometry; lamps: BufferGeometry } => { let v = cache.get(d); if (!v) cache.set(d, v = model(d)); return v; };
  const group = new Group(), body = new Mesh(at(0).solid, metal), lights = new Mesh(at(0).lamps, lamp); body.name = name; lights.name = `${name}-lights`; body.userData.hollow = lights.userData.hollow = true; group.add(body, lights);
  return { group, setDetail: (d) => { body.geometry = at(d).solid; lights.geometry = at(d).lamps; }, dispose: () => cache.forEach((v) => { v.solid.dispose(); v.lamps.dispose(); }) };
}
function station(sight: Sight, metal: Material, lamp: Material): Piece & { group: Group } {
  const group = new Group(), whole = new Group(), scale = sight.radius / 20; let made = new Map<Detail, ReturnType<typeof stationModel>>(); const at = (d: Detail): ReturnType<typeof stationModel> => { let v = made.get(d); if (!v) made.set(d, v = stationModel(d)); return v; };
  const wheel = solidPair((d) => at(d).wheel, 'space-station-wheel', metal, lamp), hub = solidPair((d) => at(d).hub, 'space-station-hub', metal, lamp); group.name = 'space-station'; group.position.set(sight.x, sight.y, sight.z); whole.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), new Vector3(sight.axis.x, sight.axis.y, sight.axis.z)); whole.scale.setScalar(scale); whole.add(wheel.group, hub.group); group.add(whole);
  return { group, setDetail: (d) => { wheel.setDetail!(d); hub.setDetail!(d); }, update: (time) => { wheel.group.rotation.y = sight.phase + time * .16; hub.group.rotation.y = time * .012; }, dispose: () => { wheel.dispose!(); hub.dispose!(); made = new Map(); } };
}
const glowing = (vertexShader: string, body: string, uniforms: ShaderMaterial['uniforms']): ShaderMaterial => new ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide, blending: AdditiveBlending, vertexShader, uniforms, fragmentShader: `${body}\n` });
function traffic(lines: readonly Flightline[], sun: Vector3, clock: { value: number }, metal: Material, lamp: Material): Piece & { group: Group } {
  const group = new Group(), pieces: (Piece & { rank: number; holder: Group })[] = [], strip = ribbon(8), Z = new Vector3(0, 0, 1), glass = new MeshStandardMaterial({ color: 0xbfeaff, transparent: true, opacity: .3, roughness: .1, depthWrite: false, fog: false }), domes = new Levels((d) => domeModel(d, [0, .3, 0], [.92, .82, .92])); group.name = 'space-traffic'; let usesGlass = false;
  const rank = { comet: 0, rocket: 0, saucer: 0 };
  for (const line of lines) {
    const holder = new Group(), from = new Vector3(line.from.x, line.from.y, line.from.z), to = new Vector3(line.to.x, line.to.y, line.to.z), way = to.clone().sub(from).normalize(), parts: Piece[] = [], long = new Vector3(); holder.name = `space-${line.kind}`; let pose = (_: number, __: number): void => {};
    if (line.kind === 'comet') {
      // Its tails point away from the sun, whichever way it flies: straight blue gas and dust that lags behind.
      const gas = new Vector3(), dust = new Vector3();
      for (const [tail, tone, wide] of [[gas, 'vec3(.34, .62, 1.)', [.35, 3.4]], [dust, 'vec3(1., .86, .62)', [.7, 8]]] as const) { const t = new Mesh(strip, glowing(RIBBON, `uniform float uTime; varying vec2 vAt; void main() { float x = abs(vAt.x), y = vAt.y, thread = .72 + .28 * sin(vAt.x * 13. + sin(y * 9. - uTime * 1.4) * 1.6); gl_FragColor = vec4(${tone} * thread * exp(-x * x * 3.6) * (1. - x) * pow(max(0., 1. - y), 1.7) * .95, 1.);\n${OUT}\n}`, { uWay: { value: tail }, uWide: { value: wide.map((w) => w * line.size) }, uTime: clock })); t.frustumCulled = false; t.raycast = () => {}; holder.add(t); }
      const head = new Mesh(new PlaneGeometry(2, 2), glowing(FACING, `varying vec2 vAt; void main() { float r = length(vAt); if (r > 1.) discard; gl_FragColor = vec4((vec3(.6, .85, 1.) * (exp(-r * 6.) * 1.1 + exp(-r * r * 160.) * 5.)) * (1. - r), 1.);\n${OUT}\n}`, {})); head.scale.setScalar(line.size * 2.6); head.raycast = () => {}; holder.add(head);
      pose = (_, k) => { long.copy(holder.position).sub(sun).normalize(); gas.copy(long).multiplyScalar(line.size * 34 * k + .01); dust.copy(long).multiplyScalar(.72).addScaledVector(way, -.5).normalize().multiplyScalar(line.size * 25 * k + .01); head.scale.setScalar(line.size * 2.6 * k + .001); };
    } else {
      const rocket = line.kind === 'rocket', ship = solidPair(rocket ? rocketModel : saucerModel, `space-${line.kind}-hull`, metal, lamp); parts.push(ship); holder.add(ship.group);
      if (rocket) { const flame = new Vector3(), at = new Group(); at.position.z = -1.7; ship.group.add(at); const f = new Mesh(strip, glowing(RIBBON, `uniform float uTime; varying vec2 vAt; void main() { float x = abs(vAt.x), y = vAt.y; float f = .8 + .2 * sin(uTime * 37. + y * 21.); gl_FragColor = vec4(mix(vec3(2.6, 2.2, 1.6), vec3(1.5, .38, .06), smoothstep(0., .3, y)) * exp(-x * x * 5.) * (1. - x) * pow(max(0., 1. - y), 1.8) * f * 1.6, 1.);\n${OUT}\n}`, { uWay: { value: flame }, uWide: { value: [line.size * .42, line.size * .9] }, uTime: clock })); f.frustumCulled = false; f.raycast = () => {}; at.add(f);
        ship.group.quaternion.setFromUnitVectors(Z, way); pose = (time, k) => { ship.group.scale.setScalar(line.size * k + .001); flame.copy(way).multiplyScalar(-line.size * 9 * k - .01); void time; }; }
      else { usesGlass = true; const dome = new Mesh(domes.at(0), glass); dome.name = 'space-saucer-dome'; dome.renderOrder = 4; ship.group.add(dome); parts.push({ setDetail: (d) => { dome.geometry = domes.at(d); } }); pose = (time, k) => { ship.group.scale.setScalar(line.size * k + .001); ship.group.rotation.set(Math.sin(time * 1.7 + line.phase * 9) * .16, time * 1.3, Math.cos(time * 1.4 + line.phase * 5) * .14); }; }
    }
    group.add(holder); pieces.push({ holder, rank: rank[line.kind]++, setDetail: (d) => parts.forEach((p) => p.setDetail?.(d)), dispose: () => parts.forEach((p) => p.dispose?.()),
      update: (time) => { const u = ((time / line.period + line.phase) % 1 + 1) % 1; holder.position.lerpVectors(from, to, u); if (line.kind === 'saucer') holder.position.y += Math.sin(time * 1.1 + line.phase * 20) * 1.6; pose(time, Math.min(1, Math.min(u, 1 - u) * 14)); } });
  }
  return { group, setDetail: (d) => pieces.forEach((p) => { p.holder.visible = p.rank < [2, 4, 9][d]; p.setDetail!(d); }), update: (time, eye) => pieces.forEach((p) => p.update!(time, eye)), dispose: () => { pieces.forEach((p) => p.dispose!()); domes.dispose(); strip.dispose(); if (!usesGlass) glass.dispose(); } };
}

/** The docking gate behind the finish. A plain lit ring: swirling portals were taken out of Space on request. */
function gate(at: SpaceLayout['gate']): Group {
  const group = new Group(); group.name = 'space-gate'; group.position.set(at.x, at.y, at.z); group.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(at.dir.x, at.dir.y, at.dir.z));
  const frame = new Mesh(new TorusGeometry(at.radius + .32, .42, 12, 64), new MeshStandardMaterial({ color: 0xbfc9d6, metalness: .55, roughness: .35, fog: false })); frame.name = 'space-gate-frame'; frame.userData.hollow = true; group.add(frame);
  const lamps = new InstancedMesh(new CylinderGeometry(.16, .16, .95, 10).rotateX(Math.PI / 2), new MeshBasicMaterial({ color: new Color(2.4, 1.6, .5), fog: false }), 16), m = new Matrix4(); lamps.name = 'space-gate-lamps'; for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; lamps.setMatrixAt(i, m.makeTranslation(Math.cos(a) * (at.radius + .32), Math.sin(a) * (at.radius + .32), 0)); } group.add(lamps); return group;
}

export interface SpaceWorld { group: Group; layout: SpaceLayout; sun: Vector3; update: (time: number, camera: Vector3, pack?: Vector3, party?: number) => void; setPreset: (preset: string) => void; prepare: (renderer: WebGLRenderer) => void; dispose: () => void }
const TONES = [0x3a6bff, 0xe0327a, 0x12b8a6, 0x8a3df0, 0xff7a2e];

/** Starts out as the camera planner needs it, with every rock in place. The scene sets the tier afterwards, so all tiers get the same shots. */
export function buildSpaceWorld(course: SceneryCourse, seed: string, palette?: Palette): SpaceWorld {
  const group = new Group(), layout = buildSpaceLayout(course, seed), time = { value: 0 }, marbles = { value: new Vector3() }, joy = { value: 0 }, pieces: Piece[] = [], put = <T extends Piece & { group: Group }>(piece: T): void => { group.add(piece.group); pieces.push(piece); }; group.name = 'space-world';
  const own = !palette || palette.name === 'space', sky = buildSpaceSky(layout, seed, own ? TONES : [palette.ringA, palette.ringB, palette.wire, palette.finish, palette.ringA], own ? 0x050a1c : palette.background); group.add(sky.group.sky, sky.group.stars); pieces.push(sky as Piece);
  const star = layout.sights.find((s) => s.kind === 'sun')!, sun = new Vector3(star.x, star.y, star.z), metal = new MeshStandardMaterial({ vertexColors: true, metalness: .35, roughness: .42, fog: false }), lamp = new MeshBasicMaterial({ vertexColors: true, color: new Color(1.9, 1.9, 1.9), fog: false });
  for (const sight of layout.sights) put(sight.kind === 'sun' ? buildSun(sight) : sight.kind === 'black-hole' ? buildBlackHole(sight, sky.cube) : sight.kind === 'galaxy' ? buildGalaxy(sight) : sight.kind === 'supernova' ? buildRemnant(sight) : sight.kind === 'pulsar' ? buildPulsar(sight) : sight.kind === 'station' ? station(sight, metal, lamp) : buildPlanet(sight, sun));
  const stone = rockMaterial(time), rocks = belt(layout.rocks, stone, 'space-asteroids', [2, 4, 8], [.45, .75, 1]); rocks.meshes.forEach((m) => group.add(m)); pieces.push(rocks);
  put(seats(layout.berths, time, marbles, joy, stone)); put(traffic(layout.lines, sun, time, metal, lamp)); group.add(gate(layout.gate));
  const specks = glowPoints(layout.dust.map((p, i) => ({ ...p, size: .045 + (i % 7) * .012, color: i % 5 ? [.55, .72, 1] as const : [1, .8, .5] as const, phase: i * .37 % 6.28 })), .25, .35); specks.points.name = 'space-dust'; specks.points.raycast = () => {}; group.add(specks.points);
  pieces.push({ update: (now) => { specks.time.value = now; }, setDetail: (d) => specks.points.geometry.setDrawRange(0, Math.round(layout.dust.length * [.4, .7, 1][d])) });
  let detail: Detail = 1; const setPreset = (value: string): void => { detail = value === 'ligero' ? 0 : value === 'estandar' ? 1 : 2; pieces.forEach((p) => p.setDetail?.(detail)); };
  return { group, layout, sun, setPreset, prepare: (renderer) => { pieces.forEach((p) => p.prepare?.(detail)); paintAll(renderer); }, dispose: () => pieces.forEach((p) => p.dispose?.()),
    update: (now, camera, pack = camera, party = 0) => { time.value = now; marbles.value.copy(pack); joy.value = party; pieces.forEach((p) => p.update?.(now, camera)); } };
}

