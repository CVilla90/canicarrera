/** The jungle's own: monkeys, macaws, elephants and a sloth. */
import { BufferAttribute, BufferGeometry, Color, Group, Vector3, type Object3D } from 'three';
import type { Detail } from '../SceneryModels.ts';
import { Clay, type V } from '../Clay.ts';
import { part, type Skins } from './LifeKit.ts';

/** Two big eyes with a spark in them, and lids to close. */
export function eyes(head: Object3D, skins: Skins, detail: Detail, places: readonly V[], r: number, iris: number, lid: number, ahead: V = [0, 0, 1]): (blink: number, look?: number) => void {
  const white = new Clay(detail), dark = new Clay(detail), lids = new Clay(detail), [ax, ay, az] = ahead;
  for (const [x, y, z] of places) { white.orb([x, y, z], r, 0xfffaf0); const k = (d: number, up = 0, side = 0): V => [x + ax * d + side, y + ay * d + up, z + az * d]; dark.orb(k(r * .55), r * .62, iris).orb(k(r * .84), r * .38, 0x0d0a0c).orb(k(r * 1.02, r * .3, r * .22), r * .17, 0xffffff); lids.orb([x, y, z], r * 1.1, lid); }
  const ball = part(head, white.build(), skins.clay(.25), 'life-eyes'), pupil = part(head, dark.build(), skins.clay(.12), 'life-pupils'), shut = part(head, lids.build(), skins.clay(.8), 'life-lids');
  return (blink, look = 0) => { shut.visible = blink > .5; pupil.visible = ball.visible = blink <= .5; pupil.position.x = look * r * .3; };
}
export const blinkAt = (t: number, every = 3.7): number => (t % every < .13 ? 1 : 0);

export interface Monkey { root: Group; /** Hanging by one hand from the origin, or sitting on it. */ pose: (time: number, hang: number, joy: number, look?: number) => void }
/** About a metre and a half from hand to feet. Faces +z. */
export function buildMonkey(skins: Skins, detail: Detail, coat = 0xa86a36, face = 0xf0c79a): Monkey {
  const root = new Group(), body = new Group(), head = new Group(), skin = skins.clay(.85); root.name = 'life-monkey'; root.add(body); body.add(head); head.position.set(0, .5, .05);
  part(body, new Clay(detail).orb([0, .05, 0], [.26, .36, .22], coat).orb([0, .02, .1], [.18, .27, .16], face).build(), skin, 'life-monkey-body');
  const h = new Clay(detail).orb([0, .12, 0], [.32, .29, .28], coat).orb([-.1, .16, .17], [.14, .15, .13], face).orb([.1, .16, .17], [.14, .15, .13], face).orb([0, .02, .2], [.19, .13, .14], face).orb([0, .07, .335], [.035, .022, .02], 0x5a3320).cone([0, .43, .02], [.06, .1, .06], coat, [-.4, 0, 0]);
  for (const s of [-1, 1]) h.orb([s * .33, .14, -.02], [.1, .12, .05], coat).orb([s * .34, .14, .015], [.065, .08, .035], face); part(head, h.build(), skin, 'life-monkey-head');
  const grin = part(head, new Clay(detail).orb([0, -.045, .29], [.1, .055, .045], 0x7c2430).orb([0, -.02, .315], [.085, .018, .03], 0xffffff).build(), skin, 'life-monkey-mouth'), look = eyes(head, skins, detail, [[-.1, .18, .27], [.1, .18, .27]], .062, 0x5a3416, face);
  const limb = (x: number, y: number, arm: boolean): { up: Group; low: Group } => { const up = new Group(), low = new Group(), a = arm ? .4 : .28; up.position.set(x, y, 0); low.position.y = -a; body.add(up); up.add(low); part(up, new Clay(detail).limb([[0, 0, 0], [0, -a * .5, 0], [0, -a, 0]], [.085, .07, .06], coat).build(), skin, 'life-monkey-limb'); part(low, new Clay(detail).limb([[0, 0, 0], [0, -a * .5, 0], [0, -a, 0]], [.06, .055, .05], coat).orb([0, -a - .05, .02], arm ? [.075, .08, .06] : [.07, .055, .12], face).build(), skin, 'life-monkey-limb'); return { up, low }; };
  const arms = [limb(-.24, .26, true), limb(.24, .26, true)], legs = [limb(-.13, -.24, false), limb(.13, -.24, false)], tail: Group[] = []; let from: Object3D = body;
  for (let i = 0; i < 5; i++) { const g = new Group(); g.position.set(0, i ? 0 : -.2, i ? -.2 : -.18); from.add(g); part(g, new Clay(detail).limb([[0, 0, .02], [0, 0, -.1], [0, 0, -.21]], [.045, .042, .038], coat).build(), skin, 'life-monkey-tail'); tail.push(g); from = g; }
  return { root, pose: (t, hang, joy, turn = 0) => {
    // Held by the right hand: the body hangs a whole arm below the grip.
    body.position.set(-.24 * hang, hang * -1.12 + (1 - hang) * (.46 + .12 * joy * Math.abs(Math.sin(t * 8))), 0); body.rotation.z = hang * .16 * Math.sin(t * 2.6);
    arms[1].up.rotation.set(0, 0, hang * 3.05 + (1 - hang) * (.35 + 2.2 * joy + .3 * joy * Math.sin(t * 13))); arms[1].low.rotation.set(-.35 * (1 - hang), 0, 0);
    arms[0].up.rotation.set(-.3, 0, -(.5 + 1.9 * joy + .35 * joy * Math.sin(t * 11))); arms[0].low.rotation.set(-.6 - .5 * Math.sin(t * 5) * joy, 0, 0);
    legs.forEach(({ up, low }, i) => { const k = hang * Math.sin(t * 5 + i * 2) * .5; up.rotation.x = -(1 - hang) * 1.35 - .5 * hang + k; low.rotation.x = (1 - hang) * 1.5 + hang * (.9 - k); }); tail.forEach((g, i) => { g.rotation.x = .32 + .1 * Math.sin(t * 2 - i * .5); g.rotation.y = .16 * Math.sin(t * 1.7 - i * .7); });
    head.rotation.set(.06 * Math.sin(t * 2.3), turn * .8, .1 * Math.sin(t * 1.9)); grin.scale.set(1, .5 + .8 * joy, 1); look(blinkAt(t), turn);
  } };
}

export interface Macaw { root: Group; pose: (time: number, effort: number) => void }
/** Nose towards +z; a metre and a half from wing to wing. */
export function buildMacaw(skins: Skins, detail: Detail, main: number, edge: number, tip: number): Macaw {
  const root = new Group(), skin = skins.clay(.75), sheet = skins.own('feathers', () => { const m = skins.clay(.8).clone(); m.side = 2; return m; }); root.name = 'life-macaw';
  const b = new Clay(detail).limb([[0, 0, -.42], [0, .02, 0], [0, .06, .34]], [.06, .15, .11], main).orb([0, .12, .46], [.12, .12, .14], main).orb([0, .1, .54], [.1, .07, .07], 0xfff4e6).limb([[0, .15, .56], [0, .12, .68], [0, .02, .7]], [.06, .05, .012], 0x2a2320);
  for (const s of [-1, 1]) b.orb([s * .085, .155, .53], [.022, .026, .026], 0x15100e); for (const [k, tone] of [[-1, edge], [0, main], [1, tip]] as const) b.limb([[k * .03, 0, -.38], [k * .07, -.03, -.8], [k * .09, -.05, -1.15 - (k ? 0 : .25)]], [.045, .04, .012], tone); part(root, b.build(), skin, 'life-macaw-body');
  const fan = (tips: readonly V[], tones: readonly number[]): BufferGeometry => { const p: number[] = [], c: number[] = [], k = new Color(); tips.slice(0, -1).forEach((a, i) => { const n = tips[i + 1], o: V = [0, 0, (a[2] + n[2]) * .16]; for (const [q, t] of [[o, 0], [a, 1], [n, 1]] as const) { p.push(...q); k.setHex(t ? tones[Math.min(tones.length - 1, i + 1)] : tones[0]); c.push(k.r, k.g, k.b); } }); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3)); g.computeVertexNormals(); return g; };
  const wings = [-1, 1].map((s) => { const a = new Group(), o = new Group(); a.position.set(s * .1, .08, .16); o.position.set(s * .42, 0, .02); root.add(a); a.add(o); part(a, fan([[0, 0, .12], [s * .44, .02, .1], [s * .44, 0, -.34], [s * .2, 0, -.4], [0, 0, -.34]], [main, main, edge, edge]), sheet, 'life-macaw-wing'); part(o, fan([[0, .02, .1], [s * .34, 0, .06], [s * .56, 0, -.12], [s * .48, 0, -.32], [s * .26, 0, -.38], [0, 0, -.36]], [main, edge, tip, tip, edge]), sheet, 'life-macaw-wing'); return { s, a, o }; });
  return { root, pose: (t, effort) => { const w = t * 15, u = Math.sin(w), l = Math.sin(w - .9); for (const { s, a, o } of wings) { a.rotation.z = s * (.12 + .75 * u * effort); o.rotation.z = s * (-.1 + .6 * l * effort); } root.children[0].position.y = -.04 * u * effort; } };
}

export interface Elephant { root: Group; pose: (time: number, walk: number, trunk: number, look?: number) => void; nose: Object3D }
/** Three metres at the shoulder. Faces +z. */
export function buildElephant(skins: Skins, detail: Detail, skinTone = 0x7d7a78): Elephant {
  const root = new Group(), skin = skins.clay(.9), A = skinTone, P = 0xb98f86; root.name = 'life-elephant'; const body = new Group(); root.add(body);
  part(body, new Clay(detail).orb([0, 2.15, -.25], [1.12, 1.12, 1.65], A, undefined, (p, _, c) => { c.multiplyScalar(.94 + .06 * Math.sin(p.x * 9) * Math.sin(p.z * 8 + p.y * 5)); }).orb([0, 2.35, .9], [.9, .95, .8], A).limb([[0, 2.4, -1.75], [0, 1.9, -2.05], [0, 1.3, -2.05]], [.09, .06, .05], A).orb([0, 1.2, -2.05], [.08, .18, .08], 0x2c2624).build(), skin, 'life-elephant-body');
  const legs = ([[-1, .75], [1, .75], [-1, -1.2], [1, -1.2]] as const).map(([s, z], i) => { const g = new Group(); g.position.set(s * .62, 1.6, z); root.add(g); const l = new Clay(detail).limb([[0, .3, 0], [0, -.7, .04], [0, -1.45, 0]], [.46, .34, .36], A).orb([0, -1.5, .03], [.38, .14, .4], A); for (const k of [-1, 0, 1]) l.orb([k * .18, -1.5, .34], [.09, .08, .06], 0xd9cdbb); part(g, l.build(), skin, 'life-elephant-leg'); return { g, phase: i === 0 || i === 3 ? 0 : Math.PI }; });
  const head = new Group(); head.position.set(0, 2.9, 1.55); root.add(head); const h = new Clay(detail).orb([0, .05, .15], [.72, .78, .7], A).orb([0, .5, .05], [.55, .4, .5], A).orb([0, -.42, .45], [.36, .3, .4], A); for (const s of [-1, 1]) h.limb([[s * .34, -.42, .7], [s * .46, -.72, 1.15], [s * .4, -.62, 1.65]], [.11, .09, .02], 0xf6ead2); part(head, h.build(), skin, 'life-elephant-head');
  const look = eyes(head, skins, detail, [[-.5, .14, .6], [.5, .14, .6]], .1, 0x4a2f18, A, [0, 0, 1]), ears = [-1, 1].map((s) => { const g = new Group(); g.position.set(s * .6, .15, 0); head.add(g); part(g, new Clay(detail).orb([s * .55, -.1, -.1], [.66, .82, .08], A).orb([s * .55, -.12, -.03], [.5, .64, .05], P).build(), skin, 'life-elephant-ear'); return { g, s }; });
  const trunk: Group[] = []; let from: Object3D = head; for (let i = 0; i < 6; i++) { const g = new Group(), r = .27 - i * .032; g.position.set(0, i ? -.38 : -.1, i ? 0 : .72); from.add(g); part(g, new Clay(detail).limb([[0, .06, 0], [0, -.2, 0], [0, -.4, 0]], [r, r - .015, r - .03], A, (a, _, c) => { if (Math.sin(a * 30) > .5) c.multiplyScalar(.86); }).build(), skin, 'life-elephant-trunk'); trunk.push(g); from = g; } const nose = new Group(); nose.position.y = -.4; from.add(nose);
  return { root, nose, pose: (t, walk, lift, turn = 0) => { const step = t * 4.2; legs.forEach(({ g, phase }) => { g.rotation.x = .42 * Math.sin(step + phase) * walk; }); body.position.y = .05 * Math.sin(step * 2) * walk; head.rotation.set(-.1 - .3 * lift + .04 * Math.sin(t * 1.7), turn * .6, 0); ears.forEach(({ g, s }) => { g.rotation.y = s * (.35 + .3 * Math.sin(t * 2.8) + .4 * lift); }); trunk.forEach((g, i) => { g.rotation.x = (1 - lift) * (i < 3 ? -.1 : .22) - lift * (i ? .42 : .7) + .08 * Math.sin(t * 2.1 - i * .7); g.rotation.z = .06 * Math.sin(t * 1.3 - i * .5); }); look(blinkAt(t + 1, 4.3), turn); } };
}

/** Asleep under a branch, smiling. Hangs below its origin. */
export function buildSloth(skins: Skins, detail: Detail): { root: Group; pose: (time: number, look: number) => void } {
  const root = new Group(), swing = new Group(), head = new Group(), skin = skins.clay(.95), A = 0x9a8462, F = 0xe8d6b4, D = 0x5b4630; root.name = 'life-sloth'; root.add(swing); swing.add(head); head.position.set(0, -.62, .62);
  const b = new Clay(detail).orb([0, -.72, 0], [.32, .3, .62], A); for (const [x, z] of [[-.2, .42], [.2, .42], [-.2, -.42], [.2, -.42]] as const) { b.limb([[x, -.6, z], [x * 1.5, -.3, z * 1.05], [x * .6, .04, z]], [.13, .1, .08], A); for (const k of [-1, 0, 1]) b.limb([[x * .6 + k * .05, .06, z - .03], [x * .3 + k * .05, .17, z], [x * .1 + k * .05, .1, z + .02]], [.022, .02, .008], 0x3a2f28); } part(swing, b.build(), skin, 'life-sloth-body');
  const h = new Clay(detail).orb([0, 0, 0], [.27, .25, .24], A).orb([0, 0, .12], [.21, .18, .15], F).orb([0, -.03, .27], [.05, .035, .03], 0x2a1c18).limb([[-.09, -.09, .24], [0, -.115, .265], [.09, -.09, .24]], [.01, .014, .01], 0x3a2420); for (const s of [-1, 1]) h.orb([s * .11, .02, .2], [.085, .045, .06], D, [0, 0, s * -.45]); part(head, h.build(), skin, 'life-sloth-head'); const look = eyes(head, skins, detail, [[-.1, .035, .235], [.1, .035, .235]], .034, 0x2a1c14, D);
  return { root, pose: (t, turn) => { swing.rotation.z = .07 * Math.sin(t * .8); head.rotation.set(-.15 + .05 * Math.sin(t * .6), turn * .9, .12 * Math.sin(t * .5)); look(Math.sin(t * .7) > -.2 ? 0 : 1, turn); } };
}
/** The face of the forest: a stone head as tall as a house, with eyes that wake up. */
export function buildIdol(skins: Skins, detail: Detail): { root: Group; pose: (wake: number, time: number) => void } {
  const root = new Group(), S = 0x8b8468, D = 0x5a5642, M = 0x5d7a3a, moss = (p: Vector3, n: Vector3, c: Color): void => { c.multiplyScalar(.86 + .14 * Math.sin(p.x * 5 + p.y * 3) * Math.sin(p.z * 6 + p.y * 4)); if (n.y > .45 + .35 * Math.sin(p.x * 3.1 + p.z * 2.3)) c.setHex(M); }, stoneSkin = skins.own('idol', () => { const m = skins.clay(.96).clone(); m.flatShading = false; return m; }); root.name = 'life-idol';
  const c = new Clay(detail).orb([0, 3.1, 0], [2.3, 3.1, 1.9], S, undefined, moss).orb([0, 4.35, 1.35], [1.95, .42, .85], S, undefined, moss).orb([0, 3, 1.75], [.52, 1.15, .75], S, undefined, moss).orb([-.38, 2.15, 1.95], [.34, .28, .4], S).orb([.38, 2.15, 1.95], [.34, .28, .4], S).orb([0, 1.35, 1.6], [1.15, .22, .5], D).orb([0, 1.58, 1.62], [1.2, .2, .5], S).orb([0, 1.08, 1.6], [1.1, .24, .5], S).orb([0, .35, 1], [1.5, .6, 1], S, undefined, moss);
  for (const s of [-1, 1]) { c.orb([s * .98, 3.55, 1.5], [.62, .42, .4], D).orb([s * 2.25, 3, .1], [.32, 1.2, .6], S, undefined, moss).ring([s * 2.4, 1.85, .1], .42, .15, D, [0, Math.PI / 2, 0]); for (let i = 0; i < 4; i++) c.box([s * 2.05, 4.9 + i * .1, .9 - i * .55], [.5, .5, .42], i % 2 ? S : D, [0, s * .2, 0]); }
  for (let i = 0; i < 5; i++) c.box([0, 5.75 + i * .42, -.1], [3.6 - i * .6, .46, 2.9 - i * .45], i % 2 ? D : S); part(root, c.build(), stoneSkin, 'life-idol-stone');
  const glow = skins.own('idol-eyes', () => skins.glow(1).clone()) as ReturnType<Skins['glow']>; glow.onBeforeCompile = skins.glow(1).onBeforeCompile; glow.customProgramCacheKey = skins.glow(1).customProgramCacheKey; const e = new Clay(detail).orb([0, 6.4, 1.18], [.3, .3, .1], 0x4ffFB0); for (const s of [-1, 1]) e.orb([s * .98, 3.52, 1.82], [.36, .2, .14], 0x6affb8); part(root, e.build(), glow, 'life-idol-eyes');
  return { root, pose: (wake, t) => { glow.emissiveIntensity = .12 + wake * (3.2 + .5 * Math.sin(t * 9)); } };
}
