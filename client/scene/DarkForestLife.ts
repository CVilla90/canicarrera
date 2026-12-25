/**
 * The Dark Forest's small animals. Butterflies, macaws and bats fly on fixed
 * loops worked out on the graphics card from the race clock alone, so a whole
 * flock costs one draw and an exported video matches the preview.
 */
import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, UniformsLib, UniformsUtils, Vector3 } from 'three';
import { stream } from '@shared/rng.ts';
import { headingAt } from '@shared/darkForest.ts';
import { glowPoints, type GlowPoint } from '../render/glowPoints.ts';
import type { AirState } from './DarkForestAir.ts';
import type { DarkForest, Spot } from './DarkForestLayout.ts';

export type Flyer = 'butterfly' | 'macaw' | 'bat';
export interface Flight extends Spot { kind: Flyer; radius: number; speed: number; phase: number; size: number; tint: number }
export interface Wildlife { flights: Flight[]; caimans: (Spot & { turn: number })[] }
/** Wing beats a second, and how much the loop is shaken: a butterfly never flies straight. */
const HABIT: Record<Flyer, { beat: number; flutter: number; lift: number; own: number }> = { butterfly: { beat: 3.1, flutter: .55, lift: .9, own: .5 }, macaw: { beat: 1.7, flutter: 0, lift: 1.6, own: .28 }, bat: { beat: 5.2, flutter: .3, lift: 1.2, own: .16 } };

export function planWildlife(forest: DarkForest): Wildlife {
  const { points, mouth, plan, cavern, course } = forest, rng = stream(forest.seed, 'cosmetic:dark-forest:wildlife:v1'), flights: Flight[] = [], caimans: Wildlife['caimans'] = [], open = points.filter((p) => p.s < (mouth?.s ?? course.finishS) - 8);
  for (let i = 0; i < 46; i++) {
    const p = open[rng.int(open.length)], a = rng.range(0, 6.3), off = rng.range(5.5, 12);
    flights.push({ kind: 'butterfly', x: p.x + Math.cos(a) * off, y: p.y + rng.range(-2.4, 1.8), z: p.z + Math.sin(a) * off, radius: rng.range(1.2, 2.6), speed: rng.range(.35, .7) * (rng.chance(.5) ? 1 : -1), phase: rng.next(), size: rng.range(.5, .85), tint: 0 });
  }
  // Pairs of macaws, as they really travel, crossing above the track among the crowns.
  const high = open.filter((p) => p.s < plan.treetopEnd + 40);
  for (let i = 0; i < 5; i++) {
    const p = high[rng.int(high.length)], h = headingAt(points, points.indexOf(p)), ahead = 14, radius = rng.range(15, 22), speed = .32 * (rng.chance(.5) ? 1 : -1), phase = rng.next();
    for (let k = 0; k < 2; k++) flights.push({ kind: 'macaw', x: p.x + h.x * ahead + k * 1.6, y: p.y + 7.5 + rng.range(0, 3) + k * .6, z: p.z + h.z * ahead, radius: radius - k, speed, phase: (phase + k * .035) % 1, size: rng.range(1.15, 1.4), tint: i % 2 });
  }
  if (mouth && cavern) {
    const inside = forest.rooms.filter((r) => r.s > mouth.s + 12 && r.s < course.finishS);
    for (let i = 0; i < 9 && inside.length; i++) {
      const r = inside[rng.int(inside.length)], y = r.y + Math.max(5.6, r.roof * .62); let radius = 6;
      while (radius > 1.5 && [0, 1, 2, 3, 4, 5, 6, 7].some((k) => cavern.at(r.x + Math.cos(k * .785) * radius, y + 1.4, r.z + Math.sin(k * .785) * radius) > -.8)) radius -= .75;
      if (radius <= 1.5) continue;
      for (let k = 0; k < 4; k++) flights.push({ kind: 'bat', x: r.x, y: y + rng.range(-.5, .6), z: r.z, radius: radius * rng.range(.6, 1), speed: rng.range(.9, 1.5) * (rng.chance(.5) ? 1 : -1), phase: rng.next(), size: rng.range(.6, .9), tint: 0 });
    }
  }
  // Caimans wait where the river passes under the race, in deep water only.
  const river = forest.water?.river ?? [];
  for (let i = 1; i < river.length - 1; i++) {
    const a = river[i], b = river[i + 1]; if (Math.abs(a.y - b.y) > .35 || caimans.length > 4 || !open.some((p) => Math.hypot(p.x - a.x, p.z - a.z) < 24)) continue;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1, off = rng.range(-1.3, 1.3), t = rng.next(); if (!rng.chance(.5)) continue;
    caimans.push({ x: a.x + (b.x - a.x) * t - (b.z - a.z) / l * off, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t + (b.x - a.x) / l * off, turn: rng.range(0, 6.3) });
  }
  return { flights, caimans };
}

/** Flat, coloured triangles. Wings are the vertices away from the middle; the shader folds them. */
function wings(kind: Flyer): BufferGeometry {
  const position: number[] = [], color: number[] = [], c = new Color();
  const tri = (tone: number, ...p: number[]): void => { position.push(...p); c.setHex(tone); for (let i = 0; i < 3; i++) color.push(c.r, c.g, c.b); };
  const both = (tone: number, ax: number, az: number, bx: number, bz: number, cx: number, cz: number, y = 0): void => { tri(tone, ax, y, az, bx, y, bz, cx, y, cz); tri(tone, -ax, y, az, -cx, y, cz, -bx, y, bz); };
  const body = (tone: number, wide: number, from: number, to: number): void => { const m = (from + to) / 2; for (const s of [-1, 1]) { tri(tone, 0, wide, m, s * wide, 0, m, 0, 0, to); tri(tone, 0, wide, m, 0, 0, from, s * wide, 0, m); tri(tone, 0, -wide, m, 0, 0, to, s * wide, 0, m); } };
  if (kind === 'butterfly') {
    // A morpho: black edge first, blue on top of it.
    both(0x0a1020, .02, .1, .62, .5, .68, .08); both(0x0a1020, .02, .1, .68, .08, .02, -.1); both(0x0a1020, .02, 0, .56, -.02, .42, -.48); both(0x0a1020, .02, 0, .42, -.48, .02, -.16);
    for (const y of [.004, -.004]) { both(0x2f8bff, .03, .1, .5, .39, .56, .1, y); both(0x46b4ff, .03, .1, .56, .1, .03, -.06, y); both(0x2f8bff, .03, -.02, .46, -.05, .36, -.38, y); both(0x46b4ff, .03, -.02, .36, -.38, .03, -.12, y); } body(0x14141c, .035, -.24, .26);
  } else if (kind === 'macaw') {
    both(0xe03a26, .06, .22, .5, .3, .52, -.04); both(0xe03a26, .06, .22, .52, -.04, .06, -.14); both(0xf5bd2c, .5, .3, .84, .2, .52, -.04); both(0x2257cc, .84, .2, 1.2, -.12, .52, -.04); both(0x2257cc, .52, -.04, 1.2, -.12, .5, -.24); both(0x2257cc, .52, -.04, .5, -.24, .06, -.14);
    body(0xd8321f, .12, -.4, .46); body(0xf6efe2, .085, .3, .6); body(0x1c1c20, .05, .52, .7); for (const s of [-1, 1]) tri(0xd8321f, 0, .01, -.3, s * .09, 0, -.4, 0, 0, -1.35); tri(0x2257cc, -.07, -.01, -.4, .07, -.01, -.4, 0, -.01, -1.05);
  } else {
    both(0x2c2333, .04, .14, .42, .26, .5, -.02); both(0x241c2a, .42, .26, .95, .02, .5, -.02); both(0x2c2333, .04, .14, .5, -.02, .3, -.2); both(0x2c2333, .04, .14, .3, -.2, .04, -.12); both(0x241c2a, .5, -.02, .95, .02, .66, -.24); body(0x3a2c36, .08, -.16, .22); for (const s of [-1, 1]) tri(0x3a2c36, s * .02, .05, .16, s * .08, .05, .14, s * .07, .18, .15);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); return g;
}

export interface DarkLife { group: Group; plan: Wildlife; setShare: (share: number) => void; follow: (time: number, air: AirState, pack: Vector3) => void; dispose: () => void }
export function buildDarkLife(forest: DarkForest): DarkLife {
  const plan = planWildlife(forest), group = new Group(), time = { value: 0 }, light = { value: new Color() }, pack = { value: new Vector3() }, flocks: { mesh: Mesh; all: number }[] = []; group.name = 'dark-life';
  for (const kind of ['butterfly', 'macaw', 'bat'] as const) {
    const list = plan.flights.filter((f) => f.kind === kind); if (!list.length) continue;
    const base = wings(kind), g = new InstancedBufferGeometry(), path = new Float32Array(list.length * 4), way = new Float32Array(list.length * 4), { beat, flutter, lift, own } = HABIT[kind]; g.setAttribute('position', base.getAttribute('position')); g.setAttribute('color', base.getAttribute('color'));
    list.forEach((f, i) => { path.set([f.x, f.y, f.z, f.radius], i * 4); way.set([f.speed, f.phase, f.size, f.tint], i * 4); }); g.setAttribute('aPath', new InstancedBufferAttribute(path, 4)); g.setAttribute('aWay', new InstancedBufferAttribute(way, 4)); g.instanceCount = list.length;
    const material = new ShaderMaterial({ side: DoubleSide, fog: true, uniforms: { ...UniformsUtils.clone(UniformsLib.fog), uTime: time, uLight: light, uPack: pack },
      vertexShader: /* glsl */ `
        attribute vec3 color; attribute vec4 aPath, aWay; uniform float uTime; varying vec3 vTone, vWorld; varying float vFold;
        #include <fog_pars_vertex>
        vec3 at(float t) {
          float a = t * aWay.x + aWay.y * 6.283; vec3 p = aPath.xyz + aPath.w * vec3(cos(a), ${lift.toFixed(2)} * .18 * sin(a * 2.3 + aWay.y * 9.), sin(a) * .72);
          return p + ${flutter.toFixed(2)} * vec3(sin(t * 2.7 + aWay.y * 31.), .8 * sin(t * 4.3 + aWay.y * 17.) * sin(t * 1.1), cos(t * 2.2 + aWay.y * 23.));
        }
        void main() {
          vec3 here = at(uTime), ahead = normalize(at(uTime + .06) - here), side = normalize(cross(vec3(0., 1., 0.), ahead)), up = cross(ahead, side);
          // Macaws beat a few times, then glide.
          float glide = ${kind === 'macaw' ? 'smoothstep(-.2, .4, sin(uTime * .9 + aWay.y * 6.283))' : '1.'}, fold = mix(.12, sin(uTime * ${(beat * Math.PI * 2).toFixed(3)} + aWay.y * 50.) * .95 + .22, glide), wide = abs(position.x);
          vec3 p = position; p.x = sign(position.x) * wide * cos(fold); p.y += wide * sin(fold); vFold = fold; vTone = ${kind === 'macaw' ? 'aWay.w > .5 ? (color.r > .45 && color.g < .2 ? vec3(.02, .19, .72) : color.b > .4 && color.r < .1 ? vec3(.86, .5, .03) : color) : color' : 'color'};
          vWorld = here + (side * p.x + up * p.y + ahead * p.z) * aWay.z; vec4 mvPosition = viewMatrix * vec4(vWorld, 1.); gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight, uPack; varying vec3 vTone, vWorld; varying float vFold;
        #include <fog_pars_fragment>
        void main() {
          float near = 1. / (1. + dot(vWorld - uPack, vWorld - uPack) * .012); gl_FragColor = vec4(vTone * (uLight + ${own.toFixed(2)} + near * vec3(.9, .74, .5)) * (.82 + .25 * sin(vFold)), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    const mesh = new Mesh(g, material); mesh.name = `dark-life-${kind}`; mesh.frustumCulled = false; mesh.userData.hollow = true; mesh.userData.castsShadow = false; mesh.raycast = () => {}; group.add(mesh); flocks.push({ mesh, all: list.length });
  }
  // All that shows of a caiman is a pair of eyes and the shine on its brow.
  const eyes = plan.caimans.flatMap((c, i): GlowPoint[] => [-1, 1].map((side) => ({ x: c.x + Math.cos(c.turn) * side * .2, y: c.y + .16, z: c.z - Math.sin(c.turn) * side * .2, size: .17, color: [1.9, .95, .12] as const, phase: i * .37 }))), stare = eyes.length ? glowPoints(eyes, 0, .55) : null;
  if (stare) { stare.points.name = 'dark-caiman-eyes'; group.add(stare.points); }
  return { group, plan, setShare: (share) => flocks.forEach(({ mesh, all }) => { (mesh.geometry as InstancedBufferGeometry).instanceCount = Math.ceil(all * share); }),
    follow: (now, air, centre) => { time.value = now; pack.value.copy(centre); light.value.copy(air.skyLight).multiplyScalar(.12 + .2 * air.open); if (stare) stare.time.value = now; },
    dispose: () => { for (const { mesh } of flocks) { mesh.geometry.dispose(); (mesh.material as ShaderMaterial).dispose(); } stare?.points.geometry.dispose(); (stare?.points.material as ShaderMaterial | undefined)?.dispose(); } };
}
