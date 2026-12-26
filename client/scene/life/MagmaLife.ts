/** Everything that burns, creeps and flies around the volcano. */
import { BufferAttribute, BufferGeometry, Color, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { stream } from '@shared/rng.ts';
import { worldLight } from '../../render/worldLight.ts';
import { PALETTES } from '@shared/palette.ts';
import type { Volcano } from '../MagmaLayout.ts';
import { at, Clay } from '../Clay.ts';
import { buildDragon, buildNewt, buildTitan } from './MagmaBeasts.ts';
import { disposeTree, extentOf, horizon, line, lowArcs, ridges, type Peak } from './Landmarks.ts';
import { burst, drawHappenings, face, flock, joined, mix, onScreen, part, Puffs, Room, scatter, screenPath, Skins, smooth, stone, toScreen, window01, type Flyer, type Happening, type Life, type Playing, type Site } from './LifeKit.ts';

const FIRE = { color: 0xffb84a, to: 0xd8300a } as const, SMOKE = { color: 0x4a3331, to: 0x211a1f } as const;

/** Six-sided columns, as lava leaves them when it cools slowly: taller in the middle. */
function columns(rngSeed: number, detail: number): BufferGeometry {
  const parts: [BufferGeometry, Matrix4][] = [], c = new Color(); let k = rngSeed;
  const next = (): number => (k = (k * 16807) % 2147483647) / 2147483647;
  for (let q = -2; q <= 2; q++) for (let r = -2; r <= 2; r++) {
    const away = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)); if (away > 2) continue; const h = (3.1 - away * .85) * (.65 + next() * .7), g = new CylinderGeometry(.56, .58, h, 6, detail ? 3 : 1).toNonIndexed(); g.deleteAttribute('uv'); g.computeVertexNormals();
    const n = g.getAttribute('normal'), p = g.getAttribute('position'), tone = new Float32Array(p.count * 3), shade = .8 + next() * .35;
    for (let i = 0; i < p.count; i++) { const top = n.getY(i) > .9; c.setHex(top ? 0x7b7274 : 0x453c42).multiplyScalar(shade * (.62 + .38 * (p.getY(i) / h + .5))); tone.set([c.r, c.g, c.b], i * 3); } g.setAttribute('color', new BufferAttribute(tone, 3));
    parts.push([g, at([(q + r / 2) * 1.02, h / 2 - .5, r * .88], [1, 1, 1], [0, 0, 0])]);
  }
  return joined(...parts);
}
/** A burnt tree with a few live coals left in it. */
function cinder(detail: 0 | 1 | 2, turn: number): { wood: BufferGeometry; coals: BufferGeometry } {
  const wood = new Clay(detail).limb([[0, -.4, 0], [.12, 1.1, .05], [-.08, 2.3, .1], [.18, 3.5, -.05]], [.34, .22, .15, .05], 0x1d171a), coals = new Clay(0); let k = 3 + turn * 7;
  for (let i = 0; i < 6; i++) { const a = i * 2.4 + turn, y = 1.3 + i * .36, l = 1.25 - i * .13; wood.limb([[0, y, 0], [Math.cos(a) * l * .5, y + .35, Math.sin(a) * l * .5], [Math.cos(a) * l, y + .95, Math.sin(a) * l]], [.1, .06, .015], 0x1d171a); k += 1.7; coals.orb([Math.cos(a) * l * .55, y + .4, Math.sin(a) * l * .55], .055, 0xff5a18); }
  for (let i = 0; i < 5; i++) coals.orb([Math.sin(i * 2) * .2, .3 + i * .5, Math.cos(i * 2) * .2], [.07, .12, .07], 0xff4a10); return { wood: wood.build(), coals: coals.build() };
}

/** Lava running from the foot of a volcano to the nearest low ground, laid on the real terrain. */
function rivers(site: Site, room: Room, volcanoes: readonly Volcano[]): Mesh | null {
  const lakes = site.lakes ?? [], position: number[] = [], way: number[] = [], index: number[] = [], rng = stream(site.seed, 'cosmetic:magma:rivers:v1');
  for (const v of volcanoes) {
    if (v.id % 3 === 1) continue; const goal = lakes.map((l) => ({ l, d: Math.hypot(l.x - v.x, l.z - v.z) - l.radius })).filter(({ d }) => d > 4 && d < 120).sort((a, b) => a.d - b.d)[0]; if (!goal) continue;
    const tx = goal.l.x, tz = goal.l.z, d = Math.hypot(tx - v.x, tz - v.z), hx = (tx - v.x) / d, hz = (tz - v.z) / d, from = v.radius * .5, to = d - goal.l.radius * .55, steps = Math.ceil((to - from) / 1.6), wave = rng.range(0, 6), swing = rng.range(4, 9), half = rng.range(1.7, 2.9); let last = Infinity; const first = position.length / 3;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, r = from + (to - from) * t, off = Math.sin(t * 7 + wave) * swing * Math.sin(Math.PI * t), x = v.x + hx * r - hz * off, z = v.z + hz * r + hx * off, w = half * (.8 + .35 * Math.sin(t * 13 + wave)) * (.75 + t * .7);
      last = Math.min(last, site.groundAt(x, z) + .8);
      for (const s of [-1, -.5, 0, .5, 1]) { const px = x - hz * w * s, pz = z + hx * w * s; position.push(px, site.groundAt(px, pz) + .3 - Math.abs(s) * .16, pz); way.push(r, s); }
      if (i) for (let k = 0; k < 4; k++) { const b = first + i * 5 + k, a = b - 5; index.push(a, b, a + 1, a + 1, b, b + 1); }
    }
  }
  if (!index.length) return null;
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('aWay', new BufferAttribute(new Float32Array(way), 2)); g.setIndex(index); g.computeVertexNormals();
  const time = { value: 0 }, m = new MeshStandardMaterial({ color: 0x2a1512, roughness: .8, side: 2 });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFlow = time; shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aWay; varying vec2 vWay;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWay = aWay;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vWay; uniform float uFlow; float rh(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5453); } float rn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(rh(i), rh(i + vec2(1, 0)), f.x), mix(rh(i + vec2(0, 1)), rh(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      float mid = 1. - abs(vWay.y), run = vWay.x * .55 - uFlow * (.5 + .5 * mid); vec2 q = vec2(run, vWay.y * 2.4 + 9.); float w = rn(q * .6) * 1.4, plate = rn(q * vec2(1.1, 1.5) + w) * .62 + rn(q * 3.1 - w) * .38;
      float molten = smoothstep(.62, .3, plate - mid * .28) * smoothstep(0., .22, mid + (rn(q * 2.) - .5) * .18), hot = rn(q * 1.7 + 4.);
      totalEmissiveRadiance = (mix(vec3(.75, .07, .008), vec3(1.7, .46, .05), hot * hot) + vec3(1.2, .6, .12) * smoothstep(.45, .1, plate) * mid) * molten; diffuseColor.rgb = mix(vec3(.028, .018, .02), vec3(.2, .05, .01), molten);`);
  };
  m.customProgramCacheKey = () => 'life-lava-river-v1'; const mesh = new Mesh(g, m); mesh.name = 'life-lava-river'; mesh.userData.flow = time; mesh.frustumCulled = false; void room; return mesh;
}

export function buildMagmaLife(site: Site, wanted?: readonly string[]): Life {
  const group = new Group(), skins = new Skins(), room = new Room(site), rng = stream(site.seed, 'cosmetic:magma:life:v1'), { detail, groundAt, course } = site, updates: ((time: number, pack: Vector3, party: number) => void)[] = []; group.name = 'life-magma'; const moving = new Group(); moving.name = 'life-moving'; group.add(moving);
  const smoke = new Puffs('magma-smoke', 'smoke', [1.6, .4, .5]), fire = new Puffs('magma-fire', 'fire', [.7, .2, .2]); smoke.light.value.setRGB(1.25, 1.02, .95);
  const clay = skins.clay(.92), rock = skins.own('flat-rock', () => { const m = skins.clay(.95).clone(); m.flatShading = true; return m; }), glow = skins.glow(2.4), palette = PALETTES.magma, volcanoes = site.magma?.volcanoes ?? [], extent = extentOf(site);

  // ---- giants on the horizon, one of them always at work
  const giants: { x: number; y: number; z: number; tall: number; wide: number }[] = [], turn = rng.range(0, 6.3), far = Math.min(640, extent.reach + 330), peaks: Peak[] = Array.from({ length: 9 }, (_, i) => {
    const big = i % 3 === 0, tall = big ? rng.range(150, 205) : rng.range(60, 110), wide = tall * rng.range(1.15, 1.5), seed = rng.range(0, 9), angle = turn + i * .698 + rng.range(-.12, .12), away = far + rng.range(-20, 40), streams = 3 + rng.int(3), mouth = .1;
    if (big) giants.push({ x: extent.x + Math.cos(angle) * away, y: extent.low - 26 + tall * .93, z: extent.z + Math.sin(angle) * away, tall, wide });
    return { angle, far: away, wide, tall, shape: (u, r) => r < mouth ? .8 + r / mouth * .17 : Math.pow(1 - (r - mouth) / (1 - mouth), 1.55) * (.93 + .1 * ridges(u, seed, 6) * Math.sin(Math.min(1, r * 3) * Math.PI)) + .04 * ridges(u, seed * 2, 9) * (1 - r),
      paint: (u, r, h, c) => { const lane = Math.abs(((u * streams + Math.sin(r * 9 + seed) * .07 + 1) % 1) - .5) * 2, run = big && r > .07 && r < .74 && lane < .11 * (1.2 - r); if (run) c.setRGB(1.75 - r * .8, .42 - r * .34, .05); else if (r <= .09 && big) c.setRGB(1.9, .62, .1); else c.setHex(0x59434a).multiplyScalar(.62 + .4 * ridges(u, seed, 11) + h * .15); } };
  });
  const [lx, ly, lz] = worldLight('magma', false).direction, back = horizon(site, extent, peaks, new Vector3(lx, ly, lz), new Color(palette.background), .55, 'volcanoes'); group.add(back);
  for (const g of giants) for (let i = 0; i < 26; i++) smoke.add({ p: [g.x, g.y, g.z], v: [rng.range(-2, 3), rng.range(9, 15), rng.range(-2, 2)], born: -40 + i * 1.55, every: 40, life: 40, size: [14, 95], drag: .12, alpha: .62, color: 0x6a4038, to: 0x35262b });

  // ---- lava on its way down
  const river = rivers(site, room, volcanoes); if (river) { group.add(river); updates.push((t) => { (river.userData.flow as { value: number }).value = t; }); }

  // ---- cooled land beside the course
  for (let v = 0; v < 2; v++) scatter(group, columns(77 + v * 991, detail), rock, 'life-basalt-columns', line(room, rng, [9, 16, 24][detail], 8, 24, 2.7, [.7, 1.75]).map((p) => ({ ...p, y: p.y - .3, tilt: rng.range(0, .16) })));
  for (let v = 0; v < 2; v++) { const { wood, coals } = cinder(Math.min(1, detail) as 0 | 1, v), spots = line(room, rng, [8, 15, 24][detail], 7, 30, 1, [.75, 1.6]); scatter(group, wood, clay, 'life-burnt-trees', spots); scatter(group, coals, glow, 'life-burnt-trees-glow', spots); }
  { const shard = new Clay(detail, false); [[0, 0, 0, 1.5], [.45, .2, .25, 1], [-.42, .1, .3, .85], [.1, .3, -.46, .7]].forEach(([x, , z, h], i) => shard.cone([x, h * .5, z], [.3, h, .26], i ? 0x17131b : 0x211a26, [z * .5, i, -x * .6])); const veins = new Clay(0); for (let i = 0; i < 5; i++) veins.orb([Math.sin(i * 2.2) * .42, .08, Math.cos(i * 2.2) * .42], [.2, .05, .2], 0xff5a14); const spots = line(room, rng, [10, 22, 34][detail], 7, 26, .9, [.7, 1.9]); scatter(group, shard.build(), skins.clay(.16, .1), 'life-obsidian', spots); scatter(group, veins.build(), glow, 'life-obsidian-glow', spots); }
  // Vents: a cone of ash, a glowing throat and smoke that never stops.
  { const cone = new Clay(detail).cone([0, .55, 0], [1.25, .75, 1.25], 0x4b3f41).cone([.3, .4, .5], [.7, .5, .7], 0x3b3135), throat = new Clay(detail).orb([0, 1.22, 0], [.22, .1, .22], 0xff7a1c), spots = line(room, rng, [7, 12, 17][detail], 8.5, 34, 1.5, [.7, 1.5]); scatter(group, cone.build(), clay, 'life-vents', spots); scatter(group, throat.build(), skins.glow(4), 'life-vents-glow', spots);
    for (const p of spots) { const n = [5, 9, 13][detail]; for (let i = 0; i < n; i++) smoke.add({ p: [p.x, p.y + 1.3 * p.scale, p.z], v: [rng.range(-.2, .3), rng.range(1.6, 2.5), rng.range(-.2, .2)], born: -9 + i * 9 / n, every: 9, life: 9, size: [.5, 4.4 * p.scale], drag: .16, alpha: .4, color: 0x806a68, to: 0x4a3b40 }); for (let i = 0; i < 5; i++) fire.add({ p: [p.x, p.y + 1.3 * p.scale, p.z], v: [rng.range(-.5, .8), rng.range(2, 4.4), rng.range(-.5, .5)], born: -rng.range(0, 5), every: rng.range(3, 5), life: rng.range(1, 2), size: [.09, .03], ...FIRE, gravity: 1.6 }); } }

  // ---- salamanders warming themselves on the stones
  const friends = line(room, rng, [3, 5, 7][detail], 6.6, 9.5, .9, [1.5, 2.3]).map((p, i) => { const m = buildNewt(skins, detail, i % 3 ? 0xffa52e : 0xff5a2a), slab = part(group, stone(i + 4, detail, 0x6a5b5d, 0x32292d, .3), rock, 'life-newt-stone', [p.x, p.y + .2, p.z]); slab.scale.set(1.5 * p.scale * .6, .7, 1.4 * p.scale * .6); m.root.position.set(p.x, p.y + .82, p.z); m.root.scale.setScalar(p.scale); m.root.rotation.y = p.turn; moving.add(m.root); return { m, p, phase: rng.next() * 9 }; });
  updates.push((t, pack, party) => { for (const { m, p, phase } of friends) { const want = Math.atan2(pack.x - p.x, pack.z - p.z) - p.turn, look = Math.max(-1, Math.min(1, Math.atan2(Math.sin(want), Math.cos(want)))), near = smooth(26, 9, Math.hypot(pack.x - p.x, pack.z - p.z)); m.pose(t + phase, near * .12 + party * .3, look * .9, (t + phase) % 3.7 < .13 ? 1 : 0); m.root.position.y = p.y + .82 + Math.abs(Math.sin((t + phase) * 9)) * .25 * (near * .6 + party); } });

  // ---- embers with wings
  { const list: Flyer[] = []; for (let i = 0; i < [16, 34, 60][detail]; i++) { const f = course.table.frameAt(rng.range(20, course.finishS)); list.push({ center: new Vector3(f.p.x + rng.range(-13, 13), f.p.y + rng.range(-1, 5), f.p.z + rng.range(-13, 13)), radius: rng.range(1.5, 4), speed: rng.range(.5, 1) * (rng.chance(.5) ? 1 : -1), phase: rng.next(), size: rng.range(.35, .7), tint: rng.chance(.5) ? 0xff8a2a : 0xffc24a }); } const moths = flock(group, 'fire-moths', 'moth', list, 1.6); if (moths) updates.push((t) => moths.update(t)); }

  // ---- the old dragon: its ribs still stand, and the course runs through them
  const arcs = lowArcs(room, 34, 15).slice(0, 12), lair = arcs.length ? arcs[rng.int(Math.min(4, arcs.length))] : null;
  if (lair) {
    const bone = new Clay(detail), B = 0xcfc3ab, frames = Array.from({ length: 9 }, (_, i) => course.table.frameAt(lair.s + i * 4)), side = new Vector3(), p = new Vector3(), spine: [number, number, number][] = [];
    frames.forEach((f, i) => {
      side.set(f.side.x, 0, f.side.z).normalize(); const wide = [6.6, 8.2, 9.2, 9.6, 9.5, 9, 8.2, 7.2, 6.2][i], top = f.p.y + [6.8, 8.6, 9.8, 10.2, 10, 9.4, 8.5, 7.6, 6.9][i]; p.set(f.p.x, top, f.p.z); spine.push([p.x, p.y, p.z]); bone.orb([p.x, p.y + .2, p.z], [.85, .7, .95], B).cone([p.x, p.y + 1.4, p.z], [.16, .85, .42], B);
      if (i && i < 8) for (const s of [-1, 1]) { const q = (k: number, y: number): [number, number, number] => [f.p.x + side.x * s * wide * k, y, f.p.z + side.z * s * wide * k], foot = groundAt(f.p.x + side.x * s * wide * .86, f.p.z + side.z * s * wide * .86); if ((i * 5 + (s > 0 ? 1 : 0)) % 7 === 3) bone.limb([q(.05, top), q(.55, top - .4), q(.92, top - 2.6)], [.42, .38, .16], B); else bone.limb([q(.05, top), q(.6, top - .5), q(1, mix(top, foot, .42)), q(1.02, mix(top, foot, .72)), q(.86, foot - .8)], [.42, .4, .34, .28, .14], B); }
    });
    bone.limb(spine, spine.map(() => .5), B); part(group, bone.build(), clay, 'life-dragon-bones');
    // Its skull lies on the ground just before, looking at whoever comes.
    const skull = room.spot(rng, Math.max(12, lair.s - 8), 9.5, 14, 3.4) ?? room.spot(rng, Math.max(12, lair.s - 16), 9.5, 18, 3.4);
    if (skull) { const g = new Group(), h = new Clay(detail).orb([0, 1.7, 0], [1.75, 1.5, 1.9], B).orb([0, 1.35, 2.1], [1.15, .85, 1.9], B).orb([0, .5, 1.7], [1.2, .3, 2], 0xb8ab92); for (const s of [-1, 1]) { h.limb([[s * .9, 2.7, -.6], [s * 1.8, 3.9, -2], [s * 1.7, 4.3, -3.9]], [.45, .34, .06], 0xa89876).orb([s * .95, 2.1, 1.25], [.52, .48, .36], 0x1a1012).orb([s * .32, 1.75, 3.8], [.2, .16, .16], 0x1a1012); for (let k = 0; k < 6; k++) h.cone([s * (.95 - k * .06), .82, 1.5 + k * .42], [.12, .32, .12], 0xe6dcc6, [Math.PI, 0, 0]); } part(g, h.build(), clay, 'life-dragon-skull'); part(g, new Clay(detail).orb([-.98, 2.1, 1.35], [.22, .2, .2], 0xff6a1c).orb([.98, 2.1, 1.35], [.22, .2, .2], 0xff6a1c).build(), skins.glow(3), 'life-dragon-skull-eyes'); g.position.set(skull.x, skull.y - .3, skull.z); g.rotation.y = skull.turn; group.add(g); }
  }

  // ------------------------------------------------------------------ what may happen
  const flashes: { from: number; power: number }[] = [], dark = new Vector3();
  const boulderTrail = (from: Vector3, v: Vector3, born: number, fall: number, size: number, own: typeof rng): void => { const n = Math.ceil(fall * [16, 34, 56][detail]); for (let k = 0; k < n; k++) { const t = k / n * fall, p: [number, number, number] = [from.x + v.x * t, from.y + v.y * t - 4.9 * t * t, from.z + v.z * t]; fire.add({ p, v: [v.x * .12 + own.range(-.5, .5), (v.y - 9.8 * t) * .12, v.z * .12 + own.range(-.5, .5)], born: born + t, life: own.range(.35, .95), size: [size * 2.6, size * .5], ...FIRE, alpha: .6 }); if (k % 5 === 0) smoke.add({ p, v: [0, .6, 0], born: born + t, life: own.range(1.4, 2.8), size: [size * 1.3, size * 5], ...SMOKE, alpha: .42 }); } };
  const bombs: { rock: Mesh; from: Vector3; v: Vector3; born: number; fall: number }[] = [], pebble = stone(9, detail, 0xff8a3a, 0x3a1c18, .35), throwRock = (from: Vector3, v: Vector3, born: number, own: typeof rng, size: number): void => {
    // Flies until it meets the ground.
    let fall = .1; while (fall < 9 && from.y + v.y * fall - 4.9 * fall * fall > groundAt(from.x + v.x * fall, from.z + v.z * fall)) fall += .04; const end = new Vector3(from.x + v.x * fall, 0, from.z + v.z * fall); end.y = groundAt(end.x, end.z);
    const mesh = part(moving, pebble, skins.glow(.9), 'life-lava-bomb'); mesh.scale.setScalar(size); mesh.visible = false; bombs.push({ rock: mesh, from, v, born, fall }); boulderTrail(from, v, born, fall, size, own);
    fire.add(...burst(own, end, born + fall, [14, 34, 60][detail], [2, 9], 1.25, { life: [.4, 1.1], size: [.34 * size + .1, .05], ...FIRE, gravity: 9 })); smoke.add(...burst(own, end, born + fall, [4, 9, 15][detail], [1, 4], 1.4, { life: [1.6, 3.6], size: [size, size * 5], drag: 1.4, ...SMOKE, alpha: .6 }));
  };
  updates.push((t) => { for (const { rock: mesh, from, v, born, fall } of bombs) { const a = t - born; mesh.visible = a > 0 && a < fall + 6; if (!mesh.visible) continue; const k = Math.min(a, fall - .02); mesh.position.set(from.x + v.x * k, from.y + v.y * k - 4.9 * k * k, from.z + v.z * k); mesh.rotation.set(k * 5, k * 3, 0); } });

  const all: Happening[] = [
    { id: 'eruption', chance: .55, length: 7, stage: (from, own) => {
      // A volcano of the course if one is in the picture, otherwise the giant that is.
      const view = site.view(from + 1.5), seen = volcanoes.filter((v) => v.id % 3 !== 1).map((v) => ({ p: new Vector3(v.x, v.y + v.height * .95, v.z), size: v.height / 30, far: 0 })).concat(giants.map((g) => ({ p: new Vector3(g.x, g.y, g.z), size: g.tall / 34, far: 1 })))
        .map((c) => ({ ...c, at: toScreen(view, c.p) })).filter((c) => c.at.z > 24 && Math.abs(c.at.x) < .85 && c.at.y > -.7 && c.at.y < .98).sort((a, b) => a.far - b.far || a.at.z - b.at.z)[0]; if (!seen) return null;
      const { p, size } = seen, strength = Math.sqrt(size);
      fire.add(...burst(own, p, from, [260, 700, 1300][detail], [15 * strength, 38 * strength], .36, { over: 4.8, life: [1.6 * strength, 3.4 * strength], size: [3.1 * size, .9 * size], ...FIRE, gravity: 9, jitter: size * 1.4, alpha: .5 }), ...burst(own, p, from, [40, 90, 160][detail], [4 * strength, 15 * strength], .5, { over: 4.8, life: [.8, 1.7 * strength], size: [4 * size, 9 * size], drag: .8, color: 0xffc060, to: 0xc42406, alpha: .3 }));
      smoke.add(...burst(own, p, from, [50, 120, 210][detail], [9 * strength, 27 * strength], .26, { over: 6, life: [6, 10], size: [5 * size, 26 * size], drag: .36, color: 0xa8553a, to: 0x35282c, alpha: .9, jitter: size * 2 }));
      if (!seen.far) for (let i = 0; i < [5, 9, 14][detail]; i++) { const a = own.range(0, 6.3), s = own.range(5, 11); throwRock(p.clone(), new Vector3(Math.cos(a) * s, own.range(13, 22), Math.sin(a) * s), from + own.range(0, 3.4), own, own.range(.7, 1.5)); }
      flashes.push({ from, power: 1 }, { from: from + 1.7, power: .55 }, { from: from + 3.3, power: .4 }); return { from, to: from + 7 };
    } },
    { id: 'dragon', chance: .45, length: 6.4, stage: (from, own) => {
      const s = own.chance(.5) ? 1 : -1, path = screenPath(room, [[from, -1.6 * s, .42, 80], [from + 1.5, -.8 * s, .3, 56], [from + 3, -.12 * s, .16, 40], [from + 4.4, .55 * s, .34, 38], [from + 6.4, 1.9 * s, 1.3, 50]], 5.5); if (!path) return null;
      for (const t of [from + 1.5, from + 2.4, from + 3.2, from + 4]) { const q = toScreen(site.view(t), path.at(t, new Vector3())); if (Math.abs(q.x) > .95 || q.y > .62 || q.y < -.45) return null; }
      const beast = buildDragon(skins, detail), p = new Vector3(), h = new Vector3(), next = new Vector3(), a = new Vector3(); moving.add(beast.root); beast.root.visible = false; beast.root.scale.setScalar(1.3);
      // The breath, worked out ahead of time from where the mouth will be.
      const steps = [40, 110, 230][detail]; for (let i = 0; i < steps; i++) { const t = from + 2.1 + 1.7 * i / steps; path.at(t, p); path.heading(t, h); h.y -= .3; h.normalize(); a.copy(p).addScaledVector(h, 5.6); a.y += 1.1; const v = h.clone().multiplyScalar(own.range(17, 25)); fire.add({ p: a.clone(), v: [v.x + own.range(-1.6, 1.6), v.y + own.range(-1.6, 1.6), v.z + own.range(-1.6, 1.6)], born: t, life: own.range(.55, 1.05), size: [1.1, 6.4], drag: 1.1, color: 0xffd890, to: 0xd8300a, alpha: .34 }); if (i % 6 === 0) smoke.add({ p: a.clone(), v: [v.x * .8, v.y * .8 + 1, v.z * .8], born: t + .5, life: 2.4, size: [1.4, 5], drag: 1.2, ...SMOKE, alpha: .35 }); }
      return { from, to: from + 6.4, update: (t) => { const on = t >= from && t <= from + 6.4; beast.root.visible = on; if (!on) return; path.at(t, p); path.heading(t, h); path.heading(t + .35, next); const bend = Math.asin(Math.max(-1, Math.min(1, h.x * next.z - h.z * next.x))); beast.root.position.copy(p); face(beast.root, h, Math.max(-.8, Math.min(.8, bend * 2.2))); const roar = window01(t, from + 1.9, from + 4, .3); beast.pose(t, .55 + .45 * Math.sin(t * .9) ** 2 - roar * .25, roar, -bend * 2); } };
    } },
    { id: 'rocks', chance: .5, length: 6, stage: (from, own) => {
      let made = 0; for (let i = 0; i < 40 && made < [5, 8, 12][detail]; i++) {
        const born = from + own.range(0, 3.6), view = site.view(born + 1.6), hit = onScreen(view, own.range(-1, 1), own.range(-.15, .35), own.range(22, 60)); hit.y = groundAt(hit.x, hit.z); if (room.beside(hit.x, hit.z) < 7) continue; const fall = own.range(1.5, 2.1), start = new Vector3(hit.x + own.range(-26, 26), hit.y + own.range(42, 60), hit.z + own.range(-26, 26)), v = hit.clone().sub(start).multiplyScalar(1 / fall); v.y += 4.9 * fall;
        let near = Infinity; for (let t = 0; t < fall; t += .1) near = Math.min(near, room.gap(dark.set(start.x + v.x * t, start.y + v.y * t - 4.9 * t * t, start.z + v.z * t))); if (near < 5) continue; throwRock(start, v, born, own, own.range(.6, 1.5)); flashes.push({ from: born + fall, power: .16 }); made++;
      } return made > 2 ? { from, to: from + 6 } : null;
    } },
    { id: 'golem', chance: .45, length: 8, stage: (from, own) => {
      // Stands up where the camera will be looking four seconds later, clear of everything.
      for (let i = 0; i < 60; i++) {
        const view = site.view(from + 1.6), later = site.view(from + 5), p = onScreen(view, own.range(-.8, .8), own.range(-.2, .3), own.range(44, 80)), size = own.range(1.25, 1.75); p.y = groundAt(p.x, p.z); if (room.beside(p.x, p.z) < 6.4 * size + 3 || room.gap(new Vector3(p.x, p.y + 8 * size, p.z)) < 7 * size) continue; const top = toScreen(view, new Vector3(p.x, p.y + 9 * size, p.z)), foot = toScreen(view, p.clone()); const then = toScreen(later, new Vector3(p.x, p.y + 8 * size, p.z)); if (Math.abs(top.x) > .85 || top.y > .9 || top.y < -.1 || foot.y < -1.1 || then.z < 9 || Math.abs(then.x) > .92 || then.y > 1 || then.y < -.6) continue;
        if ([...volcanoes.map((v) => [v.x, v.z, v.radius * .8]), ...(site.lakes ?? []).map((l) => [l.x, l.z, l.radius * .9])].some(([x, z, r]) => Math.hypot(p.x - x, p.z - z) < r + 4)) continue;
        const titan = buildTitan(skins, detail, own.range(0, 90)); titan.root.scale.setScalar(size); moving.add(titan.root); titan.root.visible = false; const toward = site.leader(from + 2.5), turnTo = Math.atan2(toward.x - p.x, toward.z - p.z); titan.root.rotation.y = turnTo; const e = new Vector3(p.x, p.y + .4, p.z);
        smoke.add(...burst(own, e, from, [24, 60, 110][detail], [2, 9], 1.5, { over: 2.2, life: [2, 4.4], size: [1.6, 8 * size], drag: 1, color: 0x7a6058, to: 0x3b2e31, alpha: .7, jitter: 3.4 * size })); fire.add(...burst(own, e, from, [40, 110, 220][detail], [5, 15], .9, { over: 1.8, life: [.8, 2], size: [.4, .06], ...FIRE, gravity: 10, jitter: 3 * size })); flashes.push({ from: from + .1, power: .3 });
        return { from, to: from + 8, update: (t) => { titan.root.visible = t >= from; if (t < from) return; const risen = smooth(from, from + 2.7, t), shake = (1 - smooth(from + 2, from + 3.4, t)) * .12; titan.root.position.set(p.x + Math.sin(t * 47) * shake, p.y - 12.5 * size * (1 - risen) - .3, p.z + Math.cos(t * 53) * shake); const pack = site.leader(t), want = Math.atan2(pack.x - p.x, pack.z - p.z) - turnTo; titan.pose(t, risen, Math.max(-1, Math.min(1, Math.atan2(Math.sin(want), Math.cos(want)))), window01(t, from + 3, from + 6.6, .8)); } };
      } return null;
    } },
    { id: 'jets', chance: .5, length: 6, stage: (from, own) => {
      // Fountains that answer the race: each pair wakes as the marbles reach it.
      let made = 0; for (let s = 12; s < course.finishS - 8; s += 9) { const t = room.arrival(s); if (t < from + .4 || t > from + 5.4) continue; for (const side of [-1, 1]) { const f = course.table.frameAt(s), l = Math.hypot(f.side.x, f.side.z) || 1, off = side * own.range(9, 11.5), p = new Vector3(f.p.x + f.side.x / l * off, 0, f.p.z + f.side.z / l * off); p.y = groundAt(p.x, p.z); const lift = f.p.y - p.y; if (room.beside(p.x, p.z) < 7.6 || lift > 20) continue; const up = Math.sqrt(2 * 9 * (lift + own.range(4, 7))), born = t - 1.1 - up / 18;
        fire.add(...burst(own, p, born, [50, 130, 260][detail], [up * .8, up * 1.05], .075, { over: 1.9, life: [up / 9 * .8, up / 9 * 1.7], size: [.75, .22], ...FIRE, gravity: 9, jitter: .4, alpha: .85 })); smoke.add(...burst(own, p, born, [5, 10, 18][detail], [up * .4, up * .7], .16, { over: 2, life: [2, 4], size: [1, 5.5], drag: .5, ...SMOKE, alpha: .45 })); flashes.push({ from: born + .5, power: .12 }); made++; } }
      return made > 2 ? { from, to: from + 6 } : null;
    } },
    { id: 'salamanders', chance: .45, length: 6.5, stage: (from, own) => {
      // A family running along the edge of the course, just ahead of the marbles.
      const side = own.chance(.5) ? 1 : -1, arcs: [number, number][] = []; for (let s = 4; s < course.finishS - 4; s += 2) { const t = room.arrival(s); if (t > from - .5 && t < from + 7.4) arcs.push([t, s]); } if (arcs.length < 12) return null; const span = arcs[arcs.length - 1][1] - arcs[0][1]; if (span < 30 || span > 160) return null;
      const where = (t: number): number => { let i = 0; while (i < arcs.length - 2 && arcs[i + 1][0] < t) i++; const [t0, s0] = arcs[i], [t1, s1] = arcs[i + 1]; return s0 + (s1 - s0) * Math.max(0, Math.min(1.5, (t - t0) / Math.max(.01, t1 - t0))); }, sizes = [2.9, 2.1, 1.7, 1.45], crew = sizes.slice(0, [2, 3, 4][detail]).map((size, i) => { const m = buildNewt(skins, detail, 0x2a1a1c, i ? 0xf2702a : 0xe8402a, 0xffd9a0); m.root.scale.setScalar(size); m.root.visible = false; moving.add(m.root); return { m, lead: 9 - i * 2.9, size }; }), p = new Vector3(), q = new Vector3();
      return { from, to: from + 6.5, update: (t) => { const on = t > from && t < from + 6.5; for (const { m, lead: ahead, size } of crew) { m.root.visible = on; if (!on) continue; const enter = 1 - smooth(from, from + .7, t), leave = smooth(from + 5.7, from + 6.5, t), s = Math.min(course.finishS - 1, where(t) + ahead + leave * 6); site.rim(s, side, p); site.rim(Math.min(course.finishS, s + .8), side, q); q.sub(p); m.root.position.copy(p); m.root.position.y += .02 * size + Math.sin(Math.PI * leave) * 2.4 - (enter + leave * leave * 1.6) * 3.2; face(m.root, q); m.pose(t + ahead, 1, side * -.25 * Math.sin(t * 1.3), 0); } } };
    } },
  ];
  const { planned, playing } = drawHappenings(site, all, wanted), playingNow = playing.filter((p): p is Playing & { update: (time: number) => void } => !!p.update); smoke.build(group); fire.build(group);
  const update = (race: number, pack: Vector3, party: number): void => { smoke.update(race); fire.update(race); for (const u of updates) u(race, pack, party); for (const p of playingNow) p.update(race); };
  return { group, moving, planned, horizon: back, update, weather: (t) => { let flash = 0; for (const f of flashes) { const a = t - f.from; if (a > 0 && a < 2.4) flash += f.power * smooth(0, .08, a) * Math.exp(-a * 2.3) * (.8 + .2 * Math.sin(a * 40)); } return { dim: 1, fog: 0, flash }; }, dispose: () => { smoke.dispose(); fire.dispose(); disposeTree(group); skins.dispose(); } };
}
