/**
 * What living scenery is made of: particles, creatures and the paths they follow.
 *
 * Everything is a function of the race clock. Nothing remembers the frame before,
 * so a jump in time, a preview and an exported video all show the same instant.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CatmullRomCurve3, Color, DoubleSide, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, NormalBlending, PerspectiveCamera, Points, Quaternion, ShaderMaterial, UniformsLib, UniformsUtils, Vector2, Vector3, type Material, type Object3D } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stream, type Rng } from '@shared/rng.ts';
import type { PaletteName } from '@shared/spec.ts';
import { sampleTrackPlan, distanceToTrackPlan, clearsPropExclusions, type GroundHeightAt, type PlanPoint, type PropExclusionZone, type SceneryCourse } from '../WorldLayout.ts';
import type { WaterFeatureLayout } from '../WaterFeatureLayout.ts';
import type { MagmaLayout } from '../MagmaLayout.ts';
import type { LavaLake } from '../LavaLakeLayout.ts';
import type { Detail } from '../SceneryModels.ts';

export const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Up, stay, down: 0 outside `from`..`to`. */
export const window01 = (t: number, from: number, to: number, rise: number, fall = rise): number => smooth(from, from + rise, t) * (1 - smooth(to - fall, to, t));

// ------------------------------------------------------------------ the place

/** What the viewer sees at one moment, in the widescreen picture. */
export interface View { position: Vector3; quaternion: Quaternion; fov: number; steady: boolean }
/** Everything a world's life may know about its race. All of it is settled before the first frame. */
export interface Site {
  seed: string; world: PaletteName; course: SceneryCourse; groundAt: GroundHeightAt; detail: Detail;
  reserved: PropExclusionZone[];
  /** Race seconds of the last marble home, the first one home and the podium. */
  endTime: number; firstHome: number; podiumAt: number;
  view: (time: number) => View;
  leader: (time: number) => Vector3;
  water?: WaterFeatureLayout | null; magma?: MagmaLayout | null; lakes?: readonly LavaLake[];
  /** The top of the course's edge at arc `s`: +1 one side, -1 the other. */
  rim: (s: number, side: number, out?: Vector3) => Vector3;
  /** Arcs covered by a mountain or a crossing, where nothing else fits. */
  covered: readonly { startS: number; endS: number }[];
}

/** Positions of the course, for keeping creatures off it. */
export class Room {
  readonly plan: PlanPoint[]; private readonly rail: Vector3[] = []; private readonly arcs: number[] = []; private readonly times: Float32Array;
  constructor(readonly site: Site) {
    this.plan = sampleTrackPlan(site.course);
    for (let s = 0; s <= site.course.total; s += 2) { const p = site.course.table.frameAt(s).p; this.rail.push(new Vector3(p.x, p.y, p.z)); this.arcs.push(s); }
    // When the front of the race passes each point: the moment it is nearest.
    const best = new Float32Array(this.rail.length).fill(1e9); this.times = new Float32Array(this.rail.length);
    for (let t = 3; t <= site.endTime; t += .2) { const at = site.leader(t); this.rail.forEach((p, i) => { const d = p.distanceToSquared(at); if (d < best[i]) { best[i] = d; this.times[i] = t; } }); }
  }
  /** Metres to the course, in the air. */
  gap(p: Vector3): number { let best = Infinity; for (const q of this.rail) best = Math.min(best, p.distanceToSquared(q)); return Math.sqrt(best); }
  /** Whether something wide and tall here would stand between a side camera and the race. */
  blocksShot(x: number, z: number, radius: number): boolean {
    for (let t = 0; t <= this.site.endTime; t += .4) {
      const { position: c, steady } = this.site.view(t); if (steady) continue;
      const p = this.site.leader(t), dx = p.x - c.x, dz = p.z - c.z, k = Math.max(0, Math.min(1.15, ((x - c.x) * dx + (z - c.z) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(c.x + dx * k - x, c.z + dz * k - z) < radius) return true;
    }
    return false;
  }
  /** Metres to the course, on the map. */
  beside(x: number, z: number): number { return distanceToTrackPlan(x, z, this.plan); }
  arrival(s: number): number { return this.times[Math.max(0, Math.min(this.times.length - 1, Math.round(s / 2)))]; }
  /** Somewhere on the ground near arc `s` with room for a thing of `radius`. */
  spot(rng: Rng, s: number, near: number, far: number, radius: number, tries = 24): { x: number; y: number; z: number; s: number; turn: number } | null {
    const { course, groundAt, reserved } = this.site;
    for (let i = 0; i < tries; i++) {
      const f = course.table.frameAt(Math.max(0, Math.min(course.total, s + rng.range(-6, 6)))), side = rng.chance(.5) ? 1 : -1, off = rng.range(near, far) * side, l = Math.hypot(f.side.x, f.side.z) || 1, x = f.p.x + f.side.x / l * off, z = f.p.z + f.side.z / l * off;
      if (this.beside(x, z) < radius + 5.5 || !clearsPropExclusions(x, z, radius, reserved)) continue;
      return { x, y: groundAt(x, z), z, s, turn: Math.atan2(f.p.x - x, f.p.z - z) };
    }
    return null;
  }
}

const lens = new PerspectiveCamera();
/** The point `far` metres away that is drawn at `x`, `y` of the picture (-1 to 1) at that moment. */
export function onScreen(view: View, x: number, y: number, far: number, out = new Vector3()): Vector3 {
  const h = Math.tan(view.fov * Math.PI / 360); out.set(x * h * 16 / 9, y * h, -1).normalize().multiplyScalar(far).applyQuaternion(view.quaternion).add(view.position); return out;
}
/** Where a point of the world is drawn; `z` is its distance in front of the lens. */
export function toScreen(view: View, p: Vector3, out = new Vector3()): Vector3 {
  lens.quaternion.copy(view.quaternion).invert(); out.copy(p).sub(view.position).applyQuaternion(lens.quaternion); const h = Math.tan(view.fov * Math.PI / 360), z = -out.z; return out.set(out.x / (z * h * 16 / 9), out.y / (z * h), z);
}

/** A flight planned on the picture: `keys` are moments, places on screen and distances. Rises over whatever is in the way. */
export function screenPath(room: Room, keys: readonly [time: number, x: number, y: number, far: number][], radius: number): Track3 | null {
  const points = keys.map(([t, x, y, far]) => {
    const view = room.site.view(t), p = onScreen(view, x, y, far);
    p.y = Math.max(p.y, room.site.groundAt(p.x, p.z) + radius * 1.1);
    for (let i = 0; i < 12 && room.gap(p) < radius + 3; i++) p.y += 1.2;
    return p;
  });
  const path = new Track3(points, keys.map((k) => k[0]));
  for (let t = path.from; t < path.to; t += .1) if (room.gap(path.at(t, new Vector3())) < radius + 1.4) return null;
  return path;
}
/** A smooth way through points at given times. */
export class Track3 {
  private readonly curve: CatmullRomCurve3; readonly from: number; readonly to: number;
  constructor(readonly points: Vector3[], readonly times: readonly number[]) { this.curve = new CatmullRomCurve3(points, false, 'centripetal'); this.from = times[0]; this.to = times[times.length - 1]; }
  at(t: number, out: Vector3): Vector3 {
    const { times } = this, n = times.length - 1; let i = 0; while (i < n - 1 && t > times[i + 1]) i++;
    return this.curve.getPoint(Math.max(0, Math.min(1, (i + Math.max(0, Math.min(1, (t - times[i]) / (times[i + 1] - times[i])))) / n)), out);
  }
  private readonly a = new Vector3(); private readonly b = new Vector3();
  heading(t: number, out: Vector3): Vector3 { const e = .08, a = Math.max(this.from, Math.min(this.to - e, t)); return out.copy(this.at(a + e, this.b)).sub(this.at(a, this.a)).normalize(); }
}

const UP = new Vector3(0, 1, 0), X = new Vector3(), Y = new Vector3(), Z = new Vector3(), M = new Matrix4();
/** Turns an object whose nose is +z towards `ahead`, leaning `bank` radians into the bend. */
export function face(object: Object3D, ahead: Vector3, bank = 0): void {
  Z.copy(ahead).normalize(); X.crossVectors(UP, Z); if (X.lengthSq() < 1e-6) X.set(1, 0, 0); X.normalize(); Y.crossVectors(Z, X); object.quaternion.setFromRotationMatrix(M.makeBasis(X, Y, Z)); if (bank) object.rotateZ(bank);
}

// ------------------------------------------------------------------ particles

export interface Puff {
  p: Vector3 | readonly [number, number, number]; v?: readonly [number, number, number];
  /** Second it appears and seconds it lasts; with `every` it comes back again and again. */
  born: number; life: number; every?: number;
  /** Metres at birth and at death. */
  size: readonly [number, number];
  color: number; to?: number; alpha?: number;
  /** Metres per second squared downwards, and how fast the air stops it. */
  gravity?: number; drag?: number;
}
const buffer = new Vector2();
/**
 * Thousands of particles in one draw. Each one is written once, with its whole life in it;
 * the graphics card works out where it is now. `smoke` is lit and soft, `fire` adds its light.
 */
export class Puffs {
  private readonly list: Puff[] = []; points: Points | null = null; private readonly time = { value: 0 }; private readonly height = { value: 1080 }; readonly light = { value: new Color(1, 1, 1) }; private share = 1;
  constructor(readonly name: string, readonly kind: 'smoke' | 'fire' | 'snow', readonly wind: readonly [number, number, number] = [0, 0, 0]) {}
  add(...puffs: Puff[]): this { this.list.push(...puffs); return this; }
  get count(): number { return this.list.length; }
  build(parent: Group): void {
    if (!this.list.length || this.points) return;
    // Shuffled, so that showing fewer of them thins every cloud evenly.
    const n = this.list.length, order = Array.from({ length: n }, (_, i) => i).sort((a, b) => ((a * .618034) % 1) - ((b * .618034) % 1)), g = new BufferGeometry(), c = new Color();
    const data = { position: [3], aVel: [3], aTime: [4], aLook: [4], aHue: [3], aEnd: [3], aEvery: [1] } as Record<string, [number]>, arrays: Record<string, Float32Array> = {}; for (const key in data) arrays[key] = new Float32Array(n * data[key][0]);
    order.forEach((from, i) => {
      const q = this.list[from], p = Array.isArray(q.p) ? q.p as unknown as [number, number, number] : (q.p as Vector3).toArray(); arrays.position.set(p, i * 3); arrays.aVel.set(q.v ?? [0, 0, 0], i * 3); arrays.aTime.set([q.born, q.life, q.gravity ?? 0, q.drag ?? 0], i * 4);
      arrays.aLook.set([q.size[0], q.size[1], q.alpha ?? 1, (from * .754877) % 1], i * 4); c.setHex(q.color); arrays.aHue.set([c.r, c.g, c.b], i * 3); c.setHex(q.to ?? q.color); arrays.aEnd.set([c.r, c.g, c.b], i * 3); arrays.aEvery[i] = q.every ?? 0;
    });
    for (const key in data) g.setAttribute(key, new BufferAttribute(arrays[key], data[key][0]));
    const fire = this.kind === 'fire', soft = this.kind === 'smoke';
    const material = new ShaderMaterial({ transparent: true, depthWrite: false, blending: fire ? AdditiveBlending : NormalBlending, fog: true,
      uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: this.time, uHeight: this.height, uLight: this.light, uWind: { value: new Vector3(...this.wind) } },
      vertexShader: /* glsl */ `
        attribute vec3 aVel, aHue, aEnd; attribute vec4 aTime, aLook; attribute float aEvery; uniform float uTime, uHeight; uniform vec3 uWind; varying vec4 vTone; varying vec2 vWay; varying float vRush;
        #include <fog_pars_vertex>
        void main() {
          float t = uTime - aTime.x; vRush = 0.; if (aEvery > 0. && t > 0.) t = mod(t, aEvery);
          float age = t / aTime.y;
          if (t < 0. || age >= 1.) { gl_Position = vec4(2., 2., 2., 1.); gl_PointSize = 0.; vTone = vec4(0.); return; }
          // Slowed by the air: goes as far as its speed carries it, then hangs with the wind.
          float k = aTime.w, run = k > 0. ? (1. - exp(-k * t)) / k : t; vec3 p = position + aVel * run - vec3(0., .5 * aTime.z * t * t, 0.) + uWind * t * (k > 0. ? 1. - exp(-t) : 0.);
          vec4 mvPosition = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mvPosition; float size = mix(aLook.x, aLook.y, ${fire ? 'age' : 'sqrt(age)'}), px = size * projectionMatrix[1][1] * uHeight * .5 / max(-mvPosition.z, .1);
          gl_PointSize = min(max(px, 1.6), 700.); float near = smoothstep(.3, 2.4, -mvPosition.z), fade = ${fire ? '1. - age * age' : 'smoothstep(0., .12, age) * (1. - smoothstep(.55, 1., age))'};
          vTone = vec4(mix(aHue, aEnd, ${fire ? 'smoothstep(0., .8, age)' : 'age'}), aLook.z * fade * near * min(1., px / 1.6)); float a = aLook.w * 6.283 + t * (aLook.w - .5) * .8; vWay = vec2(cos(a), sin(a));
          ${fire ? `// Sparks are drawn out along their flight, as an eye or a camera sees them.
          vec3 rush = (viewMatrix * vec4(aVel * exp(-k * t) - vec3(0., aTime.z * t, 0.), 0.)).xyz; float fast = length(rush.xy); if (fast > .5) { vWay = rush.xy / fast; vRush = clamp(fast * .075, 0., 1.); }` : ''}
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight; varying vec4 vTone; varying vec2 vWay; varying float vRush;
        #include <fog_pars_fragment>
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          vec2 q = gl_PointCoord * 2. - 1.; float d = length(q); if (d > 1.) discard; vec2 r = mat2(vWay.x, vWay.y, -vWay.y, vWay.x) * q;
          ${soft ? `float lump = n(r * 2.1 + vWay * 9.) * .62 + n(r * 4.7 - vWay * 5.) * .38, body = smoothstep(1., .25, d + (lump - .5) * .95); if (body < .01) discard;
          // Light from above, thicker and darker underneath: a cloud, not a disc.
          float shade = .62 + .38 * clamp(-q.y * .7 + (lump - .5) * 1.7 + .35, 0., 1.); gl_FragColor = vec4(vTone.rgb * uLight * shade, vTone.a * body);`
          : fire ? `vec2 way = vec2(vWay.x, -vWay.y); float along = dot(q, way), across = q.x * way.y - q.y * way.x, thin = mix(1., 2.9, vRush); d = length(vec2(along, across * thin)); if (d > 1.) discard;
          float tongue = n(vec2(along, across * thin) * 2.4 + vTone.xy * 40. + vWay * 6.), core = pow(1. - d, 1.35) * mix(1.25, .35 + tongue * 1.5, 1. - vRush); gl_FragColor = vec4(vTone.rgb * vTone.a * core * 1.35, 1.);`
          : 'gl_FragColor = vec4(vTone.rgb * uLight * (.86 + .14 * -q.y), vTone.a * smoothstep(1., .55, d));'}
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${fire ? `float veil = 1.;
          #ifdef USE_FOG
            veil = 1. - smoothstep(fogNear, fogFar, vFogDepth);
          #endif
          gl_FragColor.rgb *= veil;` : '#include <fog_fragment>'}
        }` });
    const points = new Points(g, material); points.name = `life-${this.name}`; points.frustumCulled = false; points.renderOrder = fire ? 4 : 3; points.raycast = () => {};
    points.onBeforeRender = (renderer) => { this.height.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(buffer).y; }; this.points = points; parent.add(points); this.thin(this.share);
  }
  /** Shows only this part of the particles. */
  thin(share: number): void { this.share = share; this.points?.geometry.setDrawRange(0, Math.ceil(this.count * share)); }
  update(time: number): void { this.time.value = time; }
  dispose(): void { this.points?.geometry.dispose(); (this.points?.material as ShaderMaterial | undefined)?.dispose(); }
}

/** A burst: `count` puffs leaving `at` in every direction inside a cone around straight up (or `aim`). */
export function burst(rng: Rng, at: Vector3, born: number, count: number, speed: readonly [number, number], spread: number, look: Omit<Puff, 'p' | 'v' | 'born' | 'life'> & { life: readonly [number, number]; jitter?: number; over?: number }, aim: Vector3 = UP): Puff[] {
  const turn = new Quaternion().setFromUnitVectors(UP, aim.clone().normalize()), v = new Vector3(), { life, jitter = 0, over = 0, ...rest } = look;
  return Array.from({ length: count }, () => {
    const a = rng.range(0, Math.PI * 2), tilt = Math.sqrt(rng.next()) * spread, s = rng.range(...speed); v.set(Math.sin(tilt) * Math.cos(a), Math.cos(tilt), Math.sin(tilt) * Math.sin(a)).applyQuaternion(turn).multiplyScalar(s);
    return { ...rest, p: [at.x + rng.range(-jitter, jitter), at.y + rng.range(-jitter, jitter) * .4, at.z + rng.range(-jitter, jitter)], v: [v.x, v.y, v.z], born: born + rng.range(0, over), life: rng.range(...life) };
  });
}

// ------------------------------------------------------------------ bodies

/** Materials shared by a whole world's creatures. */
export class Skins {
  private readonly made = new Map<string, Material>();
  private get(key: string, make: () => Material): Material { let m = this.made.get(key); if (!m) this.made.set(key, m = make()); return m; }
  clay(rough = .8, metal = 0): MeshStandardMaterial { return this.get(`clay${rough}/${metal}`, () => new MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal })) as MeshStandardMaterial; }
  /** Shines by itself: `power` above 1 blooms. */
  glow(power = 2): MeshStandardMaterial {
    return this.get(`glow${power}`, () => {
      const m = new MeshStandardMaterial({ vertexColors: true, roughness: .6, emissive: 0xffffff, emissiveIntensity: power });
      m.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor.rgb;'); }; m.customProgramCacheKey = () => 'life-glow-v1'; return m;
    }) as MeshStandardMaterial;
  }
  own(key: string, make: () => Material): Material { return this.get(key, make); }
  dispose(): void { for (const m of this.made.values()) m.dispose(); }
}
export function part(parent: Object3D, geometry: BufferGeometry, material: Material, name = 'life-part', at?: readonly [number, number, number]): Mesh {
  const mesh = new Mesh(geometry, material); mesh.name = name; mesh.userData.hollow = true; if (at) mesh.position.set(...at); parent.add(mesh); return mesh;
}
/** Many copies of one shape, standing still. */
export function scatter(parent: Object3D, geometry: BufferGeometry, material: Material, name: string, places: readonly { x: number; y: number; z: number; scale: number | readonly [number, number, number]; turn: number; tilt?: number }[]): InstancedMesh | null {
  if (!places.length) { geometry.dispose(); return null; }
  const mesh = new InstancedMesh(geometry, material, places.length), q = new Quaternion(), lean = new Quaternion(), m = new Matrix4(), s = new Vector3(), axis = new Vector3();
  places.forEach((p, i) => { q.setFromAxisAngle(UP, p.turn); if (p.tilt) q.premultiply(lean.setFromAxisAngle(axis.set(Math.cos(p.turn * 3), 0, Math.sin(p.turn * 3)), p.tilt)); typeof p.scale === 'number' ? s.setScalar(p.scale) : s.set(...p.scale); mesh.setMatrixAt(i, m.compose(axis.set(p.x, p.y, p.z), q, s)); });
  mesh.name = name; mesh.instanceMatrix.needsUpdate = true; mesh.computeBoundingSphere(); mesh.userData.hollow = true; parent.add(mesh); return mesh;
}

/** People and animals that jump when the race goes by: any number of them in one draw. */
export class Cheer {
  readonly time = { value: 0 }; private readonly pack = { value: new Vector3() }; private readonly party = { value: 0 };
  material(skins: Skins, rough: number): Material {
    return skins.own(`cheer${rough}`, () => {
      const m = skins.clay(rough).clone();
      m.onBeforeCompile = (shader) => {
        shader.uniforms.uFanTime = this.time; shader.uniforms.uFanPack = this.pack; shader.uniforms.uFanParty = this.party;
        shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nuniform float uFanTime, uFanParty; uniform vec3 uFanPack;').replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 fan = instanceMatrix[3].xyz; float phase = fract(sin(fan.x * 12.9 + fan.z * 78.2) * 437.5) * 6.28, joy = max(uFanParty, .16 + .84 * smoothstep(34., 9., distance(fan.xz, uFanPack.xz)));
          transformed.y += abs(sin(uFanTime * (5.2 + phase * .25) + phase)) * .3 * joy; transformed.x += sin(uFanTime * 2.4 + phase) * .07 * position.y * joy; }`);
      }; m.customProgramCacheKey = () => 'life-cheer-v1'; return m;
    });
  }
  update(time: number, pack: Vector3, party: number): void { this.time.value = time; this.pack.value.copy(pack); this.party.value = party; }
}

/** Rough rock: a ball knocked about, with flat faces. `seams` paints the low places. */
export function stone(seed: number, detail: Detail, color: number, dark: number, rough = .22, grain = 1.7): BufferGeometry {
  const g = new IcosahedronGeometry(1, [1, 2, 3][detail]); g.deleteAttribute('uv'); const p = g.getAttribute('position'), v = new Vector3(), a = new Color(color), b = new Color(dark), tone = new Float32Array(p.count * 3), c = new Color();
  const wave = (x: number, y: number, z: number): number => Math.sin(x * grain + seed) * Math.sin(y * grain * 1.13 + seed * 1.7) + .5 * Math.sin(z * grain * 2.1 + seed * .6 + x) + .35 * Math.sin((x + y - z) * grain * 3.3 + seed * 2.2);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = wave(v.x, v.y, v.z); v.multiplyScalar(1 + rough * k * .5); p.setXYZ(i, v.x, v.y, v.z); }
  g.computeVertexNormals(); const n = g.getAttribute('normal');
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); c.copy(b).lerp(a, Math.max(0, Math.min(1, .5 + .5 * wave(v.x, v.y, v.z)))).multiplyScalar(.72 + .28 * n.getY(i)); tone.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('color', new BufferAttribute(tone, 3)); return g;
}
export function joined(...parts: [BufferGeometry, Matrix4][]): BufferGeometry { const g = mergeGeometries(parts.map(([q, m]) => q.index ? q.toNonIndexed().applyMatrix4(m) : q.applyMatrix4(m)))!; g.computeBoundingSphere(); return g; }

/** Birds, bats and embers that fly by themselves: loops, or a crossing between two moments. */
export interface Flyer {
  center: Vector3; radius: number; speed: number; phase: number; size: number; tint: number;
  /** Metres per second the whole loop travels, and the seconds it exists. */
  drift?: Vector3; from?: number; to?: number;
}
const WINGS = {
  bird: { beat: 2.3, glide: 1, flutter: 0 }, big: { beat: 1.1, glide: 1, flutter: 0 }, bat: { beat: 5.2, glide: 0, flutter: .3 }, moth: { beat: 3.4, glide: 0, flutter: .6 },
} as const;
export function flock(parent: Group, name: string, kind: keyof typeof WINGS, list: readonly Flyer[], own = .0): { update: (time: number) => void; thin: (share: number) => void; mesh: Mesh } | null {
  if (!list.length) return null;
  const tri: number[] = [], tone: number[] = [], add = (shade: number, ...p: number[]): void => { tri.push(...p); tone.push(shade, shade, shade); }, both = (shade: number, ...q: number[]): void => { add(shade, ...q); add(shade, -q[0], q[1], q[2], -q[6], q[7], q[8], -q[3], q[4], q[5]); };
  if (kind === 'moth') { both(1, .02, 0, .1, .6, 0, .46, .64, 0, .04); both(.9, .02, 0, .1, .64, 0, .04, .02, 0, -.1); both(.75, .02, 0, 0, .5, 0, -.04, .36, 0, -.44); both(.2, .5, 0, .4, .6, 0, .46, .64, 0, .04); }
  else if (kind === 'bat') { both(.8, .04, 0, .14, .42, 0, .26, .5, 0, -.02); both(.6, .42, 0, .26, .95, 0, .02, .5, 0, -.02); both(.8, .04, 0, .14, .5, 0, -.02, .3, 0, -.2); both(.7, .5, 0, -.02, .95, 0, .02, .66, 0, -.24); }
  else { both(1, .05, 0, .2, .55, 0, .3, .55, 0, -.06); both(.9, .05, 0, .2, .55, 0, -.06, .05, 0, -.16); both(.7, .55, 0, .3, 1.2, 0, -.02, .55, 0, -.06); both(.35, .8, 0, .2, 1.3, 0, -.14, .9, 0, -.05); }
  const w = kind === 'moth' ? .03 : .09, l = kind === 'bat' ? .2 : .5; for (const s of [-1, 1]) { add(.7, 0, w, 0, s * w, 0, 0, 0, 0, l); add(.6, 0, w, 0, 0, 0, -l, s * w, 0, 0); add(.4, 0, -w, 0, 0, 0, l, s * w, 0, 0); add(.4, 0, -w, 0, s * w, 0, 0, 0, 0, -l); if (kind === 'bird' || kind === 'big') add(.8, 0, 0, -l * .6, s * .13, 0, -l * 1.5, 0, 0, -l * 1.4); }
  const g = new InstancedBufferGeometry(), n = list.length, path = new Float32Array(n * 4), way = new Float32Array(n * 4), run = new Float32Array(n * 3), life = new Float32Array(n * 2), hue = new Float32Array(n * 3), c = new Color(), { beat, glide, flutter } = WINGS[kind];
  list.forEach((f, i) => { path.set([f.center.x, f.center.y, f.center.z, f.radius], i * 4); way.set([f.speed, f.phase, f.size, 0], i * 4); run.set(f.drift?.toArray() ?? [0, 0, 0], i * 3); life.set([f.from ?? -1e6, f.to ?? 1e6], i * 2); c.setHex(f.tint); hue.set([c.r, c.g, c.b], i * 3); });
  g.setAttribute('position', new BufferAttribute(new Float32Array(tri), 3)); g.setAttribute('shade', new BufferAttribute(new Float32Array(tone), 1)); g.setAttribute('aPath', new InstancedBufferAttribute(path, 4)); g.setAttribute('aWay', new InstancedBufferAttribute(way, 4)); g.setAttribute('aRun', new InstancedBufferAttribute(run, 3)); g.setAttribute('aLife', new InstancedBufferAttribute(life, 2)); g.setAttribute('aHue', new InstancedBufferAttribute(hue, 3)); g.instanceCount = n;
  const time = { value: 0 }, material = new ShaderMaterial({ side: DoubleSide, fog: true, uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: time }, vertexShader: /* glsl */ `
      attribute float shade; attribute vec4 aPath, aWay; attribute vec3 aRun, aHue; attribute vec2 aLife; uniform float uTime; varying vec3 vTone;
      #include <fog_pars_vertex>
      vec3 where(float t) { float a = t * aWay.x + aWay.y * 6.283; return aPath.xyz + aRun * (t - max(aLife.x, 0.)) + aPath.w * vec3(cos(a), .16 * sin(a * 2.3 + aWay.y * 9.), sin(a) * .72) + ${flutter.toFixed(2)} * vec3(sin(t * 2.7 + aWay.y * 31.), .8 * sin(t * 4.3 + aWay.y * 17.) * sin(t * 1.1), cos(t * 2.2 + aWay.y * 23.)); }
      void main() {
        if (uTime < aLife.x || uTime > aLife.y) { gl_Position = vec4(2., 2., 2., 1.); vTone = vec3(0.); return; }
        vec3 here = where(uTime), ahead = normalize(where(uTime + .06) - here), side = normalize(cross(vec3(0., 1., 0.), ahead)), up = cross(ahead, side);
        float soar = ${glide ? 'smoothstep(-.3, .3, sin(uTime * .8 + aWay.y * 40.))' : '1.'}, fold = mix(.1, sin(uTime * ${(beat * Math.PI * 2).toFixed(3)} + aWay.y * 50.) * .85 + .2, soar), wide = abs(position.x); vec3 p = position; p.x = sign(position.x) * wide * cos(fold); p.y += wide * sin(fold);
        vec3 world = here + (side * p.x + up * p.y + ahead * p.z) * aWay.z; vTone = aHue * shade * (.82 + .3 * sin(fold) * sign(position.x)); vec4 mvPosition = viewMatrix * vec4(world, 1.); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`, fragmentShader: /* glsl */ `
      varying vec3 vTone;
      #include <fog_pars_fragment>
      void main() { gl_FragColor = vec4(vTone * ${(1 + own).toFixed(2)}, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const mesh = new Mesh(g, material); mesh.name = `life-${name}`; mesh.frustumCulled = false; mesh.userData.castsShadow = false; mesh.raycast = () => {}; parent.add(mesh);
  return { mesh, update: (t) => { time.value = t; }, thin: (share) => { g.instanceCount = Math.ceil(n * share); } };
}

// ------------------------------------------------------------------ the draw

/** One thing that may happen. `stage` builds it for a moment, or answers null if it does not fit there. */
export interface Happening {
  id: string;
  /** How often a race has it, 0 to 1. */
  chance: number;
  /** Seconds on screen, and the part of the race it may start in (0 to 1). */
  length: number; when?: readonly [number, number];
  /** Needs the ordinary following camera all along. */
  steady?: boolean;
  stage: (from: number, rng: Rng) => Playing | null;
}
export interface Playing { from: number; to: number; update?: (time: number) => void }
export interface Planned { id: string; from: number; to: number }

/** One race in this many shows everything its world can do. */
export const FULL_HOUSE = 12;
export function drawHappenings(site: Site, all: readonly Happening[], wanted?: readonly string[]): { planned: Planned[]; playing: Playing[] } {
  const rng = stream(site.seed, 'cosmetic:happenings:v1'), full = rng.chance(1 / FULL_HOUSE), planned: Planned[] = [], playing: Playing[] = [];
  const cast = all.map((h) => ({ h, dice: rng.next(), order: rng.next() })).filter(({ h, dice }) => wanted ? wanted.includes(h.id) : full || dice < h.chance).sort((a, b) => a.order - b.order);
  // Never a race with nothing.
  if (!wanted && !cast.length && all.length) cast.push({ h: all[rng.int(all.length)], dice: 0, order: 0 });
  const START = 5.5, LAST = site.firstHome - 1.5;
  for (const { h } of cast) {
    const own = stream(site.seed, `cosmetic:happening:${h.id}:v1`), [a, b] = h.when ?? [0, 1], low = Math.max(START, mix(START, LAST, a)), high = Math.min(LAST - h.length, mix(START, LAST, b));
    if (high < low) continue;
    const times = Array.from({ length: Math.ceil((high - low) / .7) + 1 }, (_, i) => ({ from: Math.min(high, low + i * .7), dice: own.next() })).sort((x, y) => x.dice - y.dice); let tries = 0;
    for (const { from } of times) {
      if (tries >= 14) break;
      const to = from + h.length;
      if (planned.some((p) => from < p.to + 1.2 && to > p.from - 1.2)) continue;
      if (h.steady !== false) { let ok = true; for (let t = from; t <= to && ok; t += .4) ok = site.view(t).steady; if (!ok) continue; }
      tries++; const made = h.stage(from, own); if (!made) continue;
      planned.push({ id: h.id, from: made.from, to: made.to }); playing.push(made); break;
    }
  }
  planned.sort((a, b) => a.from - b.from); return { planned, playing };
}

/** A world's living things, as the scene uses them. */
export interface Life {
  group: Group; planned: Planned[];
  /** Far mountains, which the scene's own fog never reaches. */
  horizon?: Object3D;
  /** The part of it that never stands still: the wide shadow map leaves it out. */
  moving: Group;
  /** `time` runs with the video, `race` with the race; both only move the picture. */
  update: (race: number, pack: Vector3, party: number, camera: Vector3) => void;
  /** Weather of the moment, for the scene's own light and fog: 0 to 1 each. */
  weather?: (race: number) => Weather;
  /** Seconds since the marbles were last soaked, or null. */
  wet?: (race: number) => number;
  dispose: () => void;
}
export interface Weather { dim: number; fog: number; /** How much of the sky the tint covers; the same as the fog unless it says otherwise. */ sky?: number; tint?: Color; near?: number; far?: number; flash?: number }
