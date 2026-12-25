/**
 * Solid things in Space, modelled in code: asteroids, the wheel station, rockets,
 * saucers and the five visitors who watch the race from rocks of their own.
 */
import { BufferAttribute, BufferGeometry, Color, IcosahedronGeometry, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { stream, type Rng } from '@shared/rng.ts';
import { Clay, type V } from './Clay.ts';
import type { Detail } from './SceneryModels.ts';
import type { Visitor } from './SpaceLayout.ts';

// ---------------------------------------------------------------- asteroids

const swell = (p: Vector3, waves: readonly { d: Vector3; k: number; o: number }[]): number => waves.reduce((sum, w, i) => sum + Math.sin(p.dot(w.d) * w.k + w.o) / (1 + i * .42), 0);
/** One lump of rock, radius about 1, with craters. `aVein` marks the cracks where ore shows. */
export function rockGeometry(variant: number, faces: number): BufferGeometry {
  const rng = stream(`rock-${variant}`, 'cosmetic/space-rock-v2'), dir = (r: Rng): Vector3 => new Vector3(r.range(-1, 1), r.range(-1, 1), r.range(-1, 1)).normalize();
  const waves = Array.from({ length: 9 }, (_, i) => ({ d: dir(rng), k: 1.5 + i * .95, o: rng.range(0, 6.283) })), pits = Array.from({ length: 11 }, () => ({ d: dir(rng), r: .16 + rng.next() ** 2 * .5 })), squash = new Vector3(rng.range(.8, 1.2), rng.range(.62, .9), rng.range(.85, 1.25)), veins = Array.from({ length: 3 }, () => ({ d: dir(rng), k: rng.range(-.4, .4) }));
  let g: BufferGeometry = new IcosahedronGeometry(1, faces); g.deleteAttribute('uv'); g.deleteAttribute('normal'); g = mergeVertices(g, 1e-4); const p = g.getAttribute('position'), v = new Vector3(), tone = new Float32Array(p.count * 3), vein = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize(); let h = 1 + swell(v, waves) * .075, shade = .5 + swell(v, waves.slice(4)) * .1;
    for (const pit of pits) { const e = Math.acos(Math.min(1, v.dot(pit.d))) / pit.r; if (e < 1.5) { h += pit.r * (e < 1 ? (e * e - 1) * .3 : 0) + pit.r * .1 * Math.exp(-((e - 1) ** 2) * 30); shade += e < 1 ? -.12 : .06; } }
    vein[i] = Math.max(...veins.map((w) => Math.max(0, 1 - Math.abs(v.dot(w.d) - w.k + Math.sin(v.x * 9 + v.y * 7) * .06) * 13))); h -= vein[i] * .05;
    const c = Math.max(.24, Math.min(.85, shade)); tone.set([c * .74, c * .62, c * .52], i * 3); v.multiplyScalar(h).multiply(squash); p.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('color', new BufferAttribute(tone, 3)); g.setAttribute('aVein', new BufferAttribute(vein, 1)); g.computeVertexNormals(); return g;
}

// ---------------------------------------------------------------- station and ships

export interface Model { solid: BufferGeometry; lamps: BufferGeometry }
const HULL = 0xd9dfe6, DARK = 0x4a5563, TRIM = 0xf08a35, PANEL = 0x1f4d9c, WARM = 0xffd38a, COOL = 0x86e6ff, RED = 0xff5a48;
/** A wheel 20 across that turns for gravity, with a docking hub and wings of solar cells. +Y is its axle. */
export function stationModel(d: Detail): { wheel: Model; hub: Model } {
  const w = new Clay(d), wl = new Clay(d, true), h = new Clay(d), hl = new Clay(d, true), R = 17, arms = 6, parts = [12, 24, 36][d];
  w.ring([0, 0, 0], R, 1.5, HULL).ring([0, 0, 0], R - 1.75, .32, DARK).ring([0, 0, 0], R + 1.55, .22, TRIM); for (const y of [-1.42, 1.42]) w.ring([0, y, 0], R, .26, DARK);
  for (let i = 0; i < arms; i++) { const a = i / arms * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); w.rod([c * R / 2, 0, s * R / 2], .42, R, HULL, [0, -a, Math.PI / 2]).box([c * (R + .2), 0, s * (R + .2)], [3.8, 3.5, 3.8], i % 2 ? HULL : 0xb7c0ca, [0, -a, 0]).box([c * R * .5, 0, s * R * .5], [1.8, 1.15, 1.15], TRIM, [0, -a, 0]); }
  for (let i = 0; i < parts; i++) { const a = (i + .5) / parts * Math.PI * 2; for (const y of [-.55, .55]) wl.orb([Math.cos(a) * (R + 1.42), y, Math.sin(a) * (R + 1.42)], [.2, .15, .2], i % 5 ? WARM : COOL); }
  h.rod([0, 0, 0], 2.5, 7, HULL).rod([0, 4.6, 0], 1.7, 3, DARK).rod([0, -5.2, 0], 1.5, 4.4, 0xb7c0ca).ring([0, 6.1, 0], 1.7, .25, TRIM).ring([0, 2.2, 0], 2.55, .2, TRIM).ring([0, -2.2, 0], 2.55, .2, TRIM).rod([0, -11.5, 0], .3, 9, HULL).cone([0, -8.2, 0], [1.6, .9, 1.6], DARK).orb([0, -17, 0], [1.7, .5, 1.7], HULL);
  for (const side of [-1, 1]) { h.rod([side * 5.4, -12.5, 0], .16, 11, HULL, [0, 0, Math.PI / 2]); for (let i = 0; i < 3; i++) { const x = side * (4 + i * 3.4); h.box([x, -12.5, 0], [3, .1, 9.4], PANEL); for (let j = -2; j <= 2; j++) h.box([x, -12.42, j * 1.85], [3, .08, .1], 0x9fc0ea); } }
  hl.orb([0, 6.4, 0], [1.2, .2, 1.2], COOL).orb([0, -17.6, 0], .3, RED).orb([0, 8.3, 0], .24, RED); h.rod([0, 7.2, 0], .07, 2.2, HULL);
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; hl.orb([Math.cos(a) * 2.5, .6, Math.sin(a) * 2.5], [.26, .4, .26], WARM); }
  return { wheel: { solid: w.build(), lamps: wl.build() }, hub: { solid: h.build(), lamps: hl.build() } };
}
/** Nose towards +Z, about 4 long. */
export function rocketModel(d: Detail): Model {
  const m = new Clay(d), l = new Clay(d, true); m.limb([[0, 0, -1.3], [0, 0, 0], [0, 0, 1], [0, 0, 1.9]], [.42, .62, .5, .06], 0xf3f0e8, (t, _, c) => { if (t > .74) c.setHex(0xe2422f); else if (t > .1 && t < .17) c.setHex(0xe2422f); }).rod([0, 0, -1.55], .34, .4, DARK, [Math.PI / 2, 0, 0]).ring([0, .5, .45], .24, .06, 0xb9c4cf, [.25, 0, 0]);
  for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + Math.PI / 2, x = Math.cos(a), y = Math.sin(a); m.limb([[x * .45, y * .45, -.5], [x * .95, y * .95, -1.1], [x * 1.05, y * 1.05, -1.75]], [.13, .13, .05], 0xe2422f); }
  l.orb([0, .52, .45], [.2, .07, .2], COOL, [.25, 0, 0]); return { solid: m.build(), lamps: l.build() };
}
export function saucerModel(d: Detail): Model {
  const m = new Clay(d), l = new Clay(d, true); m.orb([0, 0, 0], [1.9, .36, 1.9], 0xaab6c4).orb([0, -.12, 0], [1.2, .4, 1.2], 0x6d7b8c).ring([0, .02, 0], 1.86, .08, 0xe8eef4).orb([0, .62, 0], [.26, .3, .26], 0x86d655).orb([0, .3, 0], [.2, .2, .2], 0x86d655);
  for (const x of [-.12, .12]) l.orb([x, .68, .2], [.09, .12, .06], 0x101820); for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; l.orb([Math.cos(a) * 1.55, -.2, Math.sin(a) * 1.55], .13, [COOL, 0xff7ad9, 0xffe07a][i % 3]); } l.orb([0, -.46, 0], [.5, .1, .5], 0xa8ffd6); return { solid: m.build(), lamps: l.build() };
}
/** The see-through half of a saucer or a helmet. */
export const domeModel = (d: Detail, at: V, size: V): BufferGeometry => new Clay(d, true).orb(at, size, 0xffffff).build();

// ---------------------------------------------------------------- visitors

/** What a piece does: keep still, wave, wag quickly, or sway. The vertex shader moves it around `pivot`. */
export type Move = 0 | 1 | 2 | 3;
interface Piece { move: Move; pivot: V; side?: number; shape: (m: Clay) => void }
const SUIT = 0xf4f5f7, GREY = 0x8b97a6, GOLD = 0xf2b134, INK = 0x14161c, GREEN = 0x7fd14b, LEAF = 0x4f9a2e, PINK = 0xe77fc6, PLUM = 0x9b3f98, STEEL = 0xb9c6d2, TEAL = 0x2fa7a0;
const astronaut = (m: Clay): void => { m.orb([0, .78, 0], [.38, .46, .32], SUIT).box([0, .86, -.36], [.56, .72, .26], GREY).box([0, .82, .3], [.34, .22, .1], GREY).orb([-.08, .84, .36], .04, 0xe4483a).orb([.08, .84, .36], .04, 0x4bc46a).ring([0, 1.18, 0], .27, .06, GOLD).orb([0, 1.5, 0], [.44, .42, .42], SUIT).orb([0, 1.5, .13], [.34, .3, .34], INK).orb([-.12, 1.62, .42], [.09, .05, .03], 0x9fd8ff, [0, 0, .5]);
  for (const s of [-1, 1]) m.limb([[s * .17, .5, 0], [s * .2, .26, .04], [s * .2, .1, .04]], [.17, .15, .14], SUIT).orb([s * .2, .07, .09], [.16, .09, .23], GREY).ring([s * .2, .2, .04], .15, .03, 0xe4483a); };
const eye = (m: Clay, x: number, y: number, z: number, r: number, iris: number): void => { m.orb([x, y, z], [r, r, r * .7], 0xffffff).orb([x, y, z + r * .5], [r * .6, r * .6, r * .3], iris).orb([x, y, z + r * .72], [r * .34, r * .34, r * .16], INK).orb([x + r * .22, y + r * .28, z + r * .86], r * .14, 0xffffff); };
const arm = (side: number, color: number, tip: number, reach = .62, y = 1.0, x = .34, thick = .11): Piece => ({ move: 1, side, pivot: [side * x, y, 0], shape: (m) => { m.limb([[side * x, y, 0], [side * (x + reach * .45), y + .1, .06], [side * (x + reach * .8), y + reach * .75, .1]], [thick, thick * .92, thick * .85], color).orb([side * (x + reach * .84), y + reach * .92, .11], [thick * 1.35, thick * 1.45, thick * 1.1], tip); } });
export const VISITORS: Record<Visitor, readonly Piece[]> = {
  astronauta: [{ move: 0, pivot: [0, 0, 0], shape: astronaut }, arm(-1, SUIT, GREY, .62, 1.02, .32, .13), arm(1, SUIT, GREY, .62, 1.02, .32, .13)],
  marciano: [{ move: 0, pivot: [0, 0, 0], shape: (m) => { m.orb([0, .5, 0], [.32, .46, .28], GREEN).orb([0, .46, .16], [.2, .3, .16], 0xc7f08e).orb([0, 1.32, 0], [.58, .5, .48], GREEN).limb([[-.2, 1.1, .43], [0, 1.03, .47], [.2, 1.1, .43]], [.028, .035, .028], INK); eye(m, 0, 1.42, .4, .27, 0x7a3fd0); for (const s of [-1, 1]) m.orb([s * .17, .08, .1], [.16, .1, .24], LEAF).orb([s * .56, 1.3, 0], [.1, .16, .09], LEAF); } },
    ...([-1, 1] as const).map((s): Piece => ({ move: 3, side: s, pivot: [s * .22, 1.72, 0], shape: (m) => { m.limb([[s * .22, 1.72, 0], [s * .3, 1.95, 0], [s * .42, 2.1, .02]], [.035, .03, .028], LEAF).orb([s * .44, 2.15, .02], .1, 0xffe14d); } })), arm(-1, GREEN, LEAF, .55, .78, .26, .075), arm(1, GREEN, LEAF, .55, .78, .26, .075)],
  // A dog in a suit, for Laika.
  laika: [{ move: 0, pivot: [0, 0, 0], shape: (m) => { const FUR = 0xf6ead6, BROWN = 0x8a4f28; m.orb([0, .52, -.12], [.34, .42, .44], 0xf08a35).ring([0, .9, 0], .25, .06, GREY, [Math.PI / 2 - .2, 0, 0]).orb([0, 1.26, .04], [.38, .36, .36], BROWN).orb([0, 1.25, .16], [.17, .32, .28], FUR).orb([0, 1.15, .4], [.18, .14, .2], FUR).orb([0, 1.22, .59], [.07, .055, .05], INK).orb([0, 1.02, .46], [.06, .1, .03], 0xf07a8c);
    for (const s of [-1, 1]) { eye(m, s * .16, 1.33, .33, .085, 0x3a2414); m.orb([s * .27, 1.62, -.02], [.11, .21, .06], BROWN, [0, 0, s * -.3]).orb([s * .27, 1.59, .03], [.06, .13, .03], 0xe9a08f, [0, 0, s * -.3]).limb([[s * .16, .5, .2], [s * .17, .25, .28], [s * .17, .1, .3]], [.12, .1, .09], 0xf08a35).orb([s * .17, .07, .36], [.11, .07, .15], FUR).orb([s * .28, .16, -.12], [.15, .15, .28], 0xf08a35); } } },
    { move: 2, pivot: [0, .5, -.5], shape: (m) => { m.limb([[0, .5, -.5], [0, .8, -.72], [0, 1.02, -.6]], [.07, .1, .05], 0xf6ead6); } }],
  robot: [{ move: 0, pivot: [0, 0, 0], shape: (m) => { m.box([0, .72, 0], [.66, .66, .5], STEEL).box([0, .74, .26], [.44, .36, .04], 0x24313d).orb([-.1, .78, .29], [.05, .05, .02], 0xff5a48).orb([.06, .78, .29], [.05, .05, .02], 0xffd84d).box([0, .64, .29], [.3, .05, .02], TEAL).rod([0, 1.12, 0], .1, .16, GREY).box([0, 1.42, 0], [.78, .5, .52], TEAL).box([0, 1.43, .27], [.62, .32, .04], INK).rod([0, 1.76, 0], .025, .24, GREY).orb([0, 1.9, 0], .07, 0xff5a48);
    for (const s of [-1, 1]) m.orb([s * .16, 1.46, .3], [.09, .1, .03], 0x7ff3ff).rod([s * .42, 1.42, 0], .1, .1, GREY, [0, 0, Math.PI / 2]).rod([s * .18, .3, 0], .07, .3, GREY).box([s * .18, .09, .05], [.24, .18, .38], TEAL); m.limb([[-.13, 1.33, .3], [0, 1.29, .31], [.13, 1.33, .3]], [.018, .02, .018], 0x7ff3ff); } }, arm(-1, GREY, TEAL, .6, .94, .36, .07), arm(1, GREY, TEAL, .6, .94, .36, .07)],
  pulpo: [{ move: 0, pivot: [0, 0, 0], shape: (m) => { m.orb([0, 1.08, -.04], [.56, .64, .52], PINK).orb([0, .72, .02], [.44, .3, .42], PINK).limb([[-.13, .8, .42], [0, .75, .45], [.13, .8, .42]], [.025, .03, .025], INK); for (const s of [-1, 1]) { eye(m, s * .21, 1.02, .42, .15, 0x2f7fd6); m.orb([s * .34, .86, .36], [.08, .05, .04], 0xff9ab8); } for (const [x, y, r] of [[-.3, 1.5, .09], [.1, 1.62, .11], [.36, 1.36, .07]] as const) m.orb([x, y, .1], [r, r * .8, r], PLUM); } },
    ...[0, 1, 2, 3, 4, 5].map((i): Piece => { const a = i / 6 * Math.PI * 2 + .52, c = Math.cos(a), s = Math.sin(a); return { move: 3, side: i % 2 ? 1 : -1, pivot: [c * .3, .55, s * .3], shape: (m) => { m.limb([[c * .28, .6, s * .28], [c * .52, .26, s * .52], [c * .78, .1, s * .78], [c * .98, .24, s * .98]], [.13, .11, .085, .03], i % 2 ? PINK : 0xd96bb6); } }; }), arm(-1, PINK, PLUM, .6, .82, .36, .085), arm(1, PINK, PLUM, .6, .82, .36, .085)],
};
/** One mesh per visitor: which piece a point belongs to travels with it as `aPivot` and `aMove`. */
export function visitorGeometry(kind: Visitor, d: Detail): BufferGeometry {
  const pieces = VISITORS[kind].map((piece) => { const m = new Clay(d); piece.shape(m); const g = m.build(), n = g.getAttribute('position').count, pivot = new Float32Array(n * 3), move = new Float32Array(n * 2); for (let i = 0; i < n; i++) { pivot.set(piece.pivot, i * 3); move.set([piece.move, piece.side ?? 0], i * 2); } g.setAttribute('aPivot', new BufferAttribute(pivot, 3)); g.setAttribute('aMove', new BufferAttribute(move, 2)); return g; });
  const g = mergeGeometries(pieces)!; pieces.forEach((p) => p.dispose()); return g;
}
export const ORE = [new Color(0, 0, 0), new Color(.25, 1.5, 2.2), new Color(2.3, 1.05, .22)] as const;
