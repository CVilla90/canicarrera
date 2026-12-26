/** The volcano's own: a dragon, a mountain that stands up, and the small salamanders of the fire. */
import { BufferAttribute, BufferGeometry, Color, Group, Matrix4, Vector3, type Object3D } from 'three';
import type { Detail } from '../SceneryModels.ts';
import { at, Clay, type V } from '../Clay.ts';
import { joined, part, stone, type Skins } from './LifeKit.ts';

const COAL = 0x2b1a1c, HIDE = 0x6e1f1a, BELLY = 0xe08a3c, HORN = 0xd9c09a, EMBER = 0xff7a22;

/** A leathery wing between five fingers, scalloped at the back; the light comes through it. */
function membrane(points: readonly V[], root: V, detail: Detail): BufferGeometry {
  const position: number[] = [], color: number[] = [], c = new Color(), dark = new Color(0x3a0f10), warm = new Color(0xb4381c), steps = [2, 5, 9][detail], o = new Vector3(...root), a = new Vector3(), b = new Vector3(), p = new Vector3(), q = new Vector3();
  const put = (v: Vector3, out: number): void => { position.push(v.x, v.y, v.z); c.copy(warm).lerp(dark, Math.min(1, out)); color.push(c.r, c.g, c.b); };
  for (let i = 0; i < points.length - 1; i++) {
    a.set(...points[i]); b.set(...points[i + 1]);
    const edge = (t: number, r: number, out: Vector3): Vector3 => { const sag = Math.sin(Math.PI * t) * .26; return out.copy(a).lerp(b, t).lerp(o, sag).lerp(o, 1 - r).add(new Vector3(0, Math.sin(Math.PI * t) * Math.sin(Math.PI * r) * .16, 0)); };
    for (let k = 0; k < steps; k++) for (let r = 0; r < 3; r++) {
      const t0 = k / steps, t1 = (k + 1) / steps, r0 = r / 3, r1 = (r + 1) / 3, tone = (t: number, x: number): number => .15 + .75 * Math.abs(t - .5) * x + (x > .95 ? .25 : 0);
      for (const [t, x] of [[t0, r0], [t1, r1], [t0, r1], [t0, r0], [t1, r0], [t1, r1]] as const) put(edge(t, x, t === t0 ? p : q), tone(t, x));
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.computeVertexNormals(); return g;
}

export interface Dragon { root: Group; /** Seconds, how hard it beats its wings, how open the mouth is. */ pose: (time: number, effort: number, roar: number, look?: number) => void; mouth: Object3D }
/** Nose towards +z, about eleven metres from end to end and thirteen across. */
export function buildDragon(skins: Skins, detail: Detail): Dragon {
  const root = new Group(), skin = skins.clay(.62), web = skins.own('dragon-web', () => { const m = skins.clay(.7).clone(); m.side = 2; m.emissive.setHex(0x5a1408); m.emissiveIntensity = .55; return m; }), scale = (_: Vector3, n: Vector3, c: Color): void => { if (n.y < -.25) c.setHex(BELLY); else if (n.y > .75) c.setHex(COAL); };
  root.name = 'life-dragon';
  const trunk = new Clay(detail).limb([[0, 0, -1.7], [0, .1, -.6], [0, .12, .7], [0, .3, 1.7]], [.42, .78, .92, .56], HIDE, (along, _, c, n) => { const up = n.y; if (up > .55) c.setHex(COAL); else if (up < -.55) c.lerp(new Color(BELLY), .85); if (Math.sin(along * 60) > .7) c.multiplyScalar(.82); });
  for (let i = 0; i < 9; i++) trunk.cone([0, .98 - Math.abs(i - 4.5) * .07, -1.7 + i * .42], [.07, .3, .2], HORN, [-.5, 0, 0]);
  for (const s of [-1, 1]) { trunk.limb([[s * .5, -.25, -.9], [s * .85, -.7, -1.3], [s * .7, -.95, -2]], [.36, .24, .1], HIDE).limb([[s * .6, -.2, 1.1], [s * .85, -.75, .9], [s * .7, -.85, .3]], [.28, .19, .09], HIDE); for (const k of [-1, 0, 1]) trunk.cone([s * .7 + k * .11, -1, -2.15], [.045, .16, .045], HORN, [-1.8, 0, 0]).cone([s * .7 + k * .09, -.9, .14], [.04, .13, .04], HORN, [-1.8, 0, 0]); }
  part(root, trunk.build(), skin, 'life-dragon-body');
  // Neck and head in two joints, so that it can look back while it flies on.
  const neck = new Group(), head = new Group(), jaw = new Group(), mouth = new Group(); neck.position.set(0, .32, 1.6); head.position.set(0, 1.0, 1.75); root.add(neck); neck.add(head); head.add(jaw, mouth); jaw.position.set(0, -.1, .15); mouth.position.set(0, -.05, 1.3);
  const nk = new Clay(detail).limb([[0, -.05, -.1], [0, .35, .5], [0, .85, 1.1], [0, 1.02, 1.8]], [.56, .4, .32, .33], HIDE, (_, __, c, n) => { const up = n.y; if (up > .5) c.setHex(COAL); else if (up < -.5) c.lerp(new Color(BELLY), .9); });
  for (let i = 0; i < 6; i++) nk.cone([0, .5 + i * .155, .02 + i * .27], [.05, .22, .14], HORN, [-.7, 0, 0]); part(neck, nk.build(), skin, 'life-dragon-neck');
  const hd = new Clay(detail).orb([0, .05, .1], [.38, .33, .5], HIDE, undefined, scale).orb([0, .04, .72], [.25, .19, .5], HIDE, undefined, scale).orb([0, .16, 1.08], [.18, .1, .18], COAL);
  for (const s of [-1, 1]) hd.limb([[s * .2, .25, -.05], [s * .34, .52, -.5], [s * .3, .62, -1.05]], [.1, .07, .015], HORN).limb([[s * .32, .02, -.05], [s * .52, .05, -.45], [s * .56, .16, -.75]], [.07, .05, .01], HORN).orb([s * .24, .25, .34], [.13, .07, .19], COAL, [0, 0, s * -.4]).cone([s * .13, -.12, 1.08], [.03, .09, .03], 0xfff2dc, [Math.PI, 0, 0]).cone([s * .16, -.1, .85], [.025, .07, .025], 0xfff2dc, [Math.PI, 0, 0]);
  part(head, hd.build(), skin, 'life-dragon-head'); part(head, new Clay(detail).orb([-.27, .16, .4], [.06, .07, .09], 0xffb52a).orb([.27, .16, .4], [.06, .07, .09], 0xffb52a).orb([0, -.04, .5], [.14, .05, .4], EMBER).build(), skins.glow(3), 'life-dragon-eyes');
  part(jaw, new Clay(detail).orb([0, -.08, .5], [.2, .09, .46], HIDE, undefined, scale).cone([-.12, .03, .82], [.025, .07, .025], 0xfff2dc).cone([.12, .03, .82], [.025, .07, .025], 0xfff2dc).build(), skin, 'life-dragon-jaw');
  const tails: Group[] = []; let from: Object3D = root;
  for (let i = 0; i < 5; i++) { const g = new Group(), a = .42 - i * .075, b = Math.max(.05, .42 - (i + 1) * .075); g.position.set(0, 0, i ? -1.25 : -1.6); from.add(g); const t = new Clay(detail).limb([[0, 0, .1], [0, 0, -.6], [0, 0, -1.3]], [a, (a + b) / 2, b], HIDE, (_, __, c, n) => { if (n.y > .5) c.setHex(COAL); else if (n.y < -.6) c.lerp(new Color(BELLY), .8); }).cone([0, a + .05, -.2], [.045, .2 - i * .02, .12], HORN, [-.6, 0, 0]).cone([0, a, -.85], [.04, .18 - i * .02, .1], HORN, [-.6, 0, 0]); if (i === 4) for (const s of [-1, 1]) t.cone([s * .22, 0, -1.4], [.05, .34, .16], EMBER, [0, 0, s * 1.2]); part(g, t.build(), skin, 'life-dragon-tail'); tails.push(g); from = g; }
  const wings = [-1, 1].map((s) => {
    const inner = new Group(), outer = new Group(); inner.position.set(s * .55, .5, .85); outer.position.set(s * 2.5, .28, .55); root.add(inner); inner.add(outer);
    const bone = new Clay(detail).limb([[0, 0, 0], [s * 1.3, .2, .05], [s * 2.5, .28, .55]], [.26, .17, .13], HIDE).limb([[s * 2.4, .28, .5], [s * 1.9, .16, -1.4], [s * 1.7, .05, -2.5]], [.07, .05, .02], COAL).cone([s * 2.5, .5, .7], [.05, .2, .05], HORN, [.5, 0, 0]); part(inner, bone.build(), skin, 'life-dragon-arm');
    part(inner, membrane([[s * 2.5, .28, .5], [s * 1.7, .05, -2.5], [s * .1, -.1, -2.1]], [0, 0, 0], detail), web, 'life-dragon-web').userData.castsShadow = true;
    const tips: V[] = [[s * 4.1, .1, .1], [s * 3.3, 0, -1.7], [s * 1.3, -.1, -2.9], [s * -.8, -.23, -3.05]], fingers = new Clay(detail); tips.slice(0, 3).forEach((p) => fingers.limb([[0, 0, 0], [p[0] * .5, p[1] * .5 + .12, p[2] * .5 + .1], p], [.1, .06, .015], COAL)); part(outer, fingers.build(), skin, 'life-dragon-fingers'); part(outer, membrane(tips, [0, 0, 0], detail), web, 'life-dragon-web');
    return { s, inner, outer };
  });
  return { root, mouth, pose: (time, effort, roar, look = 0) => {
    const beat = time * 5.2, up = Math.sin(beat), late = Math.sin(beat - .9); for (const { s, inner, outer } of wings) { inner.rotation.z = s * (.14 + .62 * up * effort); inner.rotation.x = -.12 * Math.cos(beat) * effort; outer.rotation.z = s * (-.18 + .6 * late * effort); outer.rotation.y = s * .12 * (1 - effort); }
    root.children[0].position.y = -.16 * up * effort; tails.forEach((g, i) => { g.rotation.y = .17 * Math.sin(time * 1.7 - i * .75); g.rotation.x = .09 * Math.sin(beat - 1.2 - i * .6) * effort + .03; });
    neck.rotation.set(-.08 - .22 * roar + .05 * up * effort, look * .5, 0); head.rotation.set(.34 + .12 * roar, look * .6, 0); jaw.rotation.x = .12 + .62 * roar;
  } };
}

export interface Titan { root: Group; pose: (time: number, risen: number, look: number, cheer: number) => void; height: number }
/** A golem as tall as a house: plates of rock around a heart of lava. Faces +z. */
export function buildTitan(skins: Skins, detail: Detail, seed: number): Titan {
  const root = new Group(), rock = skins.own('titan-rock', () => { const m = skins.clay(.95).clone(); m.flatShading = true; return m; }), fire = skins.glow(2.4), A = 0x6d5f60, B = 0x2a2124; root.name = 'life-titan'; let n = seed;
  const slab = (p: V, s: V, turn: V = [0, 0, 0]): [BufferGeometry, Matrix4] => [stone(n += 3.7, detail, A, B, .3), at(p, s, turn)], heart = (list: readonly (readonly [V, V])[]): BufferGeometry => { const c = new Clay(detail); list.forEach(([p, s]) => c.orb(p, s, 0xff5a14, undefined, (q, _, t) => t.setHex(Math.sin(q.x * 3 + q.y * 5) > .2 ? 0xffa028 : 0xf0420c))); return c.build(); };
  const torso = new Group(), head = new Group(), arms: { shoulder: Group; elbow: Group; s: number }[] = []; torso.position.y = 4.4; root.add(torso);
  part(root, joined(slab([-1.7, 1.2, .2], [1.35, 1.5, 1.6]), slab([1.7, 1.2, .2], [1.35, 1.5, 1.6]), slab([-1.6, 3, 0], [1.15, 1.3, 1.2]), slab([1.6, 3, 0], [1.15, 1.3, 1.2])), rock, 'life-titan-legs'); part(root, heart([[[-1.65, 2.2, .1], [1, 1.1, 1.1]], [[1.65, 2.2, .1], [1, 1.1, 1.1]]]), fire, 'life-titan-core');
  part(torso, joined(slab([0, .3, 0], [2.3, 1.3, 1.6]), slab([-1.25, 2.4, .35], [1.6, 1.5, 1.55], [0, 0, .2]), slab([1.25, 2.4, .35], [1.6, 1.5, 1.55], [0, 0, -.2]), slab([0, 2.2, -.8], [2.5, 1.9, 1.3]), slab([0, 3.9, -.5], [2.2, .9, 1.3]), slab([-.7, 4.6, -1.1], [.8, 1.4, .7], [-.4, 0, .3]), slab([.9, 4.5, -1.1], [.7, 1.2, .6], [-.4, 0, -.3])), rock, 'life-titan-body');
  part(torso, heart([[[0, 1.6, .25], [2.1, 1.9, 1.5]], [[0, 3.2, 0], [2.3, 1, 1.1]]]), fire, 'life-titan-core');
  head.position.set(0, 4.7, .75); torso.add(head); part(head, joined(slab([0, .55, .1], [1.15, .95, 1.1]), slab([0, -.15, .5], [.95, .5, .9]), slab([0, 1.2, .55], [1.1, .3, .65], [.25, 0, 0]), slab([-.95, 1.2, -.1], [.35, .8, .4], [0, 0, .5]), slab([.95, 1.2, -.1], [.35, .8, .4], [0, 0, -.5])), rock, 'life-titan-head');
  part(head, new Clay(detail).orb([-.45, .72, 1.02], [.24, .13, .14], 0xffc040, [0, 0, -.25]).orb([.45, .72, 1.02], [.24, .13, .14], 0xffc040, [0, 0, .25]).orb([0, .14, .95], [.6, .07, .3], 0xff6a18).build(), skins.glow(4), 'life-titan-eyes');
  for (const s of [-1, 1]) {
    const shoulder = new Group(), elbow = new Group(); shoulder.position.set(s * 3, 3.1, 0); elbow.position.set(s * .7, -2.7, .2); torso.add(shoulder); shoulder.add(elbow);
    part(shoulder, joined(slab([s * .2, .2, 0], [1.35, 1.25, 1.35]), slab([s * .55, -1.4, .1], [.95, 1.3, 1])), rock, 'life-titan-arm'); part(shoulder, heart([[[s * .4, -.7, 0], [.85, 1.2, .85]], [[s * .7, -2.6, .15], [.65, .7, .65]]]), fire, 'life-titan-core');
    part(elbow, joined(slab([0, -1.2, .2], [1.1, 1.35, 1.1]), slab([0, -2.9, .35], [1.35, 1.1, 1.3])), rock, 'life-titan-fist'); part(elbow, heart([[[0, -2.05, .25], [.9, .8, .9]]]), fire, 'life-titan-core'); arms.push({ shoulder, elbow, s });
  }
  return { root, height: 11, pose: (time, risen, look, cheer) => {
    const breath = Math.sin(time * 1.3); torso.scale.setScalar(1 + .012 * breath); torso.rotation.set((1 - risen) * .75 + .02 * breath, look * .35, 0); head.rotation.set((1 - risen) * .5 - .14 * cheer, look * .75, .05 * Math.sin(time * .9));
    for (const { shoulder, elbow, s } of arms) { const lift = cheer * (s > 0 ? 1 : .55); shoulder.rotation.set(-.15 - lift * 2.3 + (1 - risen) * -.5, 0, s * (.12 + .25 * lift + .03 * breath)); elbow.rotation.x = -.35 - lift * .5 - (1 - risen) * .6; }
  } };
}

export interface Newt { root: Group; pose: (time: number, run: number, look?: number, blink?: number) => void }
/** A fire salamander the size of a cat. The one with the brightest back is Blaze's friend. */
export function buildNewt(skins: Skins, detail: Detail, spots = 0xffa52e, back = 0x2a2228, belly = 0xf2b98a): Newt {
  const root = new Group(), skin = skins.clay(.42), D = back, L = belly; root.name = 'life-newt';
  const body = new Clay(detail).limb([[0, .2, -.42], [0, .235, -.1], [0, .235, .22], [0, .26, .42]], [.1, .185, .175, .12], D, (_, __, c, n) => { if (n.y < -.35) c.setHex(L); }); for (let i = 0; i < 9; i++) { const a = i * 2.4; body.orb([Math.sin(a) * .1, .385 - Math.abs(Math.sin(a)) * .035, -.36 + i * .085], [.05, .022, .055], spots); } part(root, body.build(), skin, 'life-newt-body');
  const head = new Group(); head.position.set(0, .3, .46); root.add(head); const hd = new Clay(detail).orb([0, .03, .08], [.2, .145, .21], D, undefined, (_, n, c) => { if (n.y < -.3) c.setHex(L); }).orb([0, .15, .02], [.055, .03, .07], spots).orb([-.1, .13, -.06], [.035, .02, .045], spots).orb([.1, .13, -.06], [.035, .02, .045], spots); for (const s of [-1, 1]) hd.orb([s * .125, .13, .16], [.075, .08, .07], 0xfff6e6).orb([s * .035, .05, .285], [.012, .01, .01], 0x140c10); part(head, hd.build(), skin, 'life-newt-head');
  const pupils = part(head, new Clay(detail).orb([-.15, .14, .215], [.036, .046, .022], 0x120a0e).orb([.15, .14, .215], [.036, .046, .022], 0x120a0e).orb([-.138, .16, .236], .012, 0xffffff).orb([.162, .16, .236], .012, 0xffffff).build(), skins.clay(.2), 'life-newt-eyes'), lids = part(head, new Clay(detail).orb([-.125, .135, .165], [.08, .085, .075], D).orb([.125, .135, .165], [.08, .085, .075], D).build(), skin, 'life-newt-lids');
  const tail: Group[] = []; let from: Object3D = root; for (let i = 0; i < 4; i++) { const g = new Group(); g.position.set(0, i ? 0 : .2, i ? -.22 : -.42); from.add(g); part(g, new Clay(detail).limb([[0, 0, .03], [0, 0, -.12], [0, 0, -.24]], [.1 - i * .022, .09 - i * .022, .078 - i * .022], i === 3 ? spots : D).build(), skin, 'life-newt-tail'); tail.push(g); from = g; }
  const legs = ([[-1, .27], [1, .27], [-1, -.26], [1, -.26]] as const).map(([s, z], i) => { const g = new Group(); g.position.set(s * .15, .2, z); root.add(g); const leg = new Clay(detail).limb([[0, 0, 0], [s * .16, .03, .02], [s * .22, -.17, .05]], [.05, .042, .03], D); for (const k of [-1, 0, 1]) leg.orb([s * .23 + k * .03, -.18, .1], [.018, .012, .035], L); part(g, leg.build(), skin, 'life-newt-leg'); return { g, s, phase: i === 0 || i === 3 ? 0 : Math.PI }; });
  return { root, pose: (time, run, look = 0, blink = 0) => {
    const step = time * 17; legs.forEach(({ g, s, phase }) => { g.rotation.set(Math.max(0, Math.sin(step + phase)) * -.35 * run, s * -.75 * Math.cos(step + phase) * run, 0); }); root.children[0].rotation.y = .1 * Math.sin(step) * run; head.rotation.set(-.05 + .04 * Math.sin(step * 2) * run, look - .12 * Math.sin(step) * run, 0);
    tail.forEach((g, i) => { g.rotation.y = (.22 * Math.sin(step - i * .8) * run + .16 * Math.sin(time * 1.6 - i * .6) * (1 - run)); g.rotation.x = .1 - i * .02; }); const shut = blink > .5; lids.visible = shut; pupils.visible = !shut;
  } };
}
