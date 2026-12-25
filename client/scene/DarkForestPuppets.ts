/**
 * The Dark Forest's spectators, modelled in code: a jaguar, a masked warrior, a
 * tree boa, a sloth, a capybara and a stone idol.
 *
 * Every one faces +Z with its feet on the origin, about 2.4 m tall, and comes
 * apart into the few pieces that move. The warrior belongs to an invented
 * people; nothing here copies a real tribe's dress or paint.
 */
import { BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { stream } from '@shared/rng.ts';
import { Mason } from './DarkForestModels.ts';
import type { Puppet } from './DarkForestCastLayout.ts';
import type { Detail } from './SceneryModels.ts';

type V = readonly [number, number, number];
/** `eyes` are drawn without shading, so they read in the dark. */
export type Slot = 'body' | 'head' | 'eyes' | 'arm' | 'spear' | 'tail';
export interface PartPlan { slot: Slot; pivot: V; parent?: Slot; shape: (detail: Detail) => BufferGeometry }

const at = (p: V, s: V, turn: V = [0, 0, 0]): Matrix4 => new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...s));
type Paint = (p: Vector3, n: Vector3, c: Color) => void;

/** Soft shapes with their colour in the vertices, joined into one mesh. */
class Clay {
  private readonly parts: BufferGeometry[] = [];
  constructor(readonly detail: Detail, readonly flat = false) {}
  private take(g: BufferGeometry, color: number, matrix?: Matrix4, paint?: Paint): this {
    g.deleteAttribute('uv'); if (matrix) g.applyMatrix4(matrix);
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), out = new Float32Array(p.count * 3), base = new Color(color), c = new Color(), v = new Vector3(), up = new Vector3();
    for (let i = 0; i < p.count; i++) { up.fromBufferAttribute(n, i); c.copy(base); paint?.(v.fromBufferAttribute(p, i), up, c); if (!this.flat) c.multiplyScalar(.8 + .2 * up.y); out.set([c.r, c.g, c.b], i * 3); }
    g.setAttribute('color', new BufferAttribute(out, 3)); this.parts.push(g); return this;
  }
  orb(p: V, s: V | number, color: number, turn?: V, paint?: Paint): this {
    const size: V = typeof s === 'number' ? [s, s, s] : s, wide = Math.max(...size), big = wide > .28, tiny = wide < .06, d = this.detail;
    return this.take(new SphereGeometry(1, big ? [12, 20, 36][d] : tiny ? [5, 7, 12][d] : [6, 10, 16][d], big ? [8, 14, 24][d] : tiny ? [3, 5, 8][d] : [5, 7, 11][d]), color, at(p, size, turn), paint);
  }
  cone(p: V, s: V, color: number, turn?: V): this { return this.take(new ConeGeometry(1, 2, [5, 8, 14][this.detail]), color, at(p, s, turn)); }
  ring(p: V, r: number, thick: number, color: number, turn: V = [Math.PI / 2, 0, 0], squash = 1): this { return this.take(new TorusGeometry(r, thick, [4, 6, 8][this.detail], [10, 16, 28][this.detail]), color, at(p, [1, squash, 1], turn)); }
  rod(p: V, r: number, length: number, color: number, turn?: V): this { return this.take(new CylinderGeometry(r, r, length, [5, 8, 12][this.detail]), color, at(p, [1, 1, 1], turn)); }
  /** A bent tube with round ends. `paint` gets the place along it in `p.x` and around it in `p.y`. */
  limb(path: readonly V[], radii: readonly number[], color: number, paint?: (along: number, around: number, c: Color) => void): this {
    const curve = new CatmullRomCurve3(path.map((q) => new Vector3(...q))), rows = Math.max(3, Math.round((path.length - 1) * [2, 6, 10][this.detail])), sides = (Math.max(...radii) < .06 ? [4, 6, 10] : [6, 10, 18])[this.detail], frames = curve.computeFrenetFrames(rows, false);
    const position: number[] = [], normal: number[] = [], tone: number[] = [], index: number[] = [], base = new Color(color), c = new Color(), o = new Vector3(), n = new Vector3(), all: { row: number; t: number; close: number }[] = [];
    all.push({ row: 0, t: 0, close: 0 }, { row: 0, t: 0, close: .7 }); for (let i = 0; i <= rows; i++) all.push({ row: i, t: i / rows, close: 1 }); all.push({ row: rows, t: 1, close: .7 }, { row: rows, t: 1, close: 0 });
    all.forEach(({ row, t, close }, k) => {
      const f = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f)), r = radii[i] + (radii[i + 1] - radii[i]) * (f - i), cap = close === 1 ? 0 : (k < 2 ? -1 : 1) * Math.sqrt(1 - close * close);
      curve.getPoint(t, o).addScaledVector(frames.tangents[row], cap * r * .8);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2; n.copy(frames.normals[row]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[row], Math.sin(a)); position.push(o.x + n.x * r * close, o.y + n.y * r * close, o.z + n.z * r * close);
        n.multiplyScalar(close).addScaledVector(frames.tangents[row], cap).normalize(); normal.push(n.x, n.y, n.z); c.copy(base); paint?.(t, a, c); c.multiplyScalar(.8 + .2 * n.y); tone.push(c.r, c.g, c.b);
        if (k && j) { const b = k * (sides + 1) + j, d = b - sides - 1; index.push(d - 1, d, b - 1, d, b, b - 1); }
      }
    });
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(tone), 3)); g.setIndex(index); this.parts.push(g); return this;
  }
  /** Markings lying on an ellipsoid: `ring` gives a jaguar's open rosettes, otherwise a dot. */
  spots(p: V, s: V, turn: V, count: number, size: number, dark: number, light: number | null, keep: (n: Vector3) => boolean = () => true): this {
    const m = at(p, s, turn), n = new Vector3(), o = new Vector3(), q = new Quaternion(), out = new Vector3(), Z = new Vector3(0, 0, 1);
    for (let i = 0; i < count; i++) {
      const y = 1 - (i + .5) / count * 2, a = i * 2.39996, r = Math.sqrt(1 - y * y); n.set(Math.cos(a) * r, y, Math.sin(a) * r); if (!keep(n)) continue;
      o.copy(n).applyMatrix4(m); out.set(n.x / s[0], n.y / s[1], n.z / s[2]).normalize().applyEuler(new Euler(...turn)); q.setFromUnitVectors(Z, out);
      const wide = size * (.8 + .4 * ((i * .618) % 1)), put = (g: BufferGeometry, scale: number, color: number, lift: number): void => { this.take(g, color, new Matrix4().compose(o.clone().addScaledVector(out, lift), q, new Vector3(scale, scale * .82, scale * .22))); };
      const dot = (): BufferGeometry => this.detail ? new SphereGeometry(1, [6, 8, 12][this.detail], [3, 4, 6][this.detail]) : new CircleGeometry(1, 6);
      put(dot(), wide, dark, this.detail ? 0 : .012); if (light !== null) put(dot(), wide * .56, light, this.detail ? wide * .13 : .02);
    }
    return this;
  }
  build(): BufferGeometry { const g = mergeGeometries(this.parts)!; this.parts.forEach((p) => p.dispose()); g.computeBoundingSphere(); return g; }
}

/** Two big bright eyes: the whole of cartoon friendliness. */
function eyes(d: Detail, x: number, y: number, z: number, r: number, white: number, iris: number, slit = false): BufferGeometry {
  const m = new Clay(d, true);
  for (const side of [-1, 1]) { m.orb([side * x, y, z], [r, r, r * .7], white).orb([side * x * .97, y, z + r * .5], [r * .66, r * .66, r * .36], iris).orb([side * x * .95, y, z + r * .78], [r * (slit ? .16 : .36), r * (slit ? .5 : .38), r * .16], 0x07080c).orb([side * x * .95 + r * .24, y + r * .3, z + r * .88], r * .15, 0xffffff); }
  return m.build();
}

// ---------------------------------------------------------------- jaguar

const GOLD = 0xd9912f, CREAM = 0xf3dfb4, INK = 0x2a1a12, AMBER = 0xa35c17;
const pale: Paint = (_, n, c) => { c.lerp(new Color(CREAM), Math.max(0, Math.min(1, n.z * 1.5 - .55))); };
const JAGUAR: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d), side = (n: Vector3): boolean => n.z < .52 && n.y > -.75;
    m.orb([0, .62, -.42], [.66, .6, .74], GOLD).spots([0, .62, -.42], [.66, .6, .74], [0, 0, 0], 40, .115, INK, AMBER, side);
    m.orb([0, 1.02, .02], [.5, .82, .5], GOLD, [.32, 0, 0], pale).spots([0, 1.02, .02], [.5, .82, .5], [.32, 0, 0], 40, .1, INK, AMBER, side);
    for (const s of [-1, 1]) {
      m.limb([[s * .27, 1.12, .28], [s * .3, .6, .46], [s * .27, .1, .5]], [.2, .165, .145], GOLD, (t, a, c) => { if (Math.sin(t * 26) > .72 && Math.cos(a) > -.2) c.set(INK); }).orb([s * .27, .1, .6], [.19, .13, .25], CREAM);
      m.orb([s * .56, .4, -.12], [.26, .4, .46], GOLD).spots([s * .56, .4, -.12], [.26, .4, .46], [0, 0, 0], 20, .085, INK, AMBER, (n) => n.x * s > .1).orb([s * .56, .1, .34], [.18, .12, .28], CREAM);
      for (const k of [-1, 0, 1]) m.orb([s * .27 + k * .1, .07, .82], [.04, .04, .05], INK).orb([s * .56 + k * .09, .07, .6], [.04, .04, .05], INK);
    } return m.build(); } },
  { slot: 'head', pivot: [0, 1.86, .34], shape: (d) => { const m = new Clay(d);
    m.orb([0, 0, 0], [.53, .47, .48], GOLD).spots([0, 0, 0], [.53, .47, .48], [0, 0, 0], 44, .05, INK, null, (n) => n.z < .35 && n.y > -.4);
    for (const s of [-1, 1]) { m.orb([s * .15, -.17, .42], [.2, .16, .2], CREAM).orb([s * .39, .4, -.04], [.18, .2, .09], GOLD).orb([s * .39, .4, .035], [.11, .13, .05], INK).orb([s * .2, .33, .3], [.13, .07, .12], CREAM);
      for (const k of [0, 1, 2]) m.orb([s * (.16 + k * .06), -.15 - k * .03, .6 - k * .03], .017, INK); m.limb([[0, -.22, .6], [s * .1, -.29, .59], [s * .2, -.25, .54]], [.018, .02, .012], INK); }
    m.orb([0, -.27, .36], [.19, .1, .18], 0xffffff).orb([0, -.04, .6], [.1, .07, .07], 0xb5503f); return m.build(); } },
  { slot: 'eyes', parent: 'head', pivot: [0, 0, 0], shape: (d) => eyes(d, .21, .11, .385, .135, 0xfdf6c8, 0xc6e23a, true) },
  { slot: 'tail', pivot: [.1, .4, -1], shape: (d) => new Clay(d).limb([[0, 0, 0], [.25, -.1, -.45], [.75, 0, -.55], [1.1, .5, -.4], [1.05, .95, -.35]], [.12, .11, .1, .1, .09], GOLD, (t, _, c) => { if (Math.sin(t * 34) > .25 || t > .9) c.set(INK); }).build() },
];

// ---------------------------------------------------------------- warrior

const SKIN = 0xa86a42, WHITE = 0xf4efe2, STRAW = 0xc9a45a, RED = 0xd6402c, TEAL = 0x1f9e96, YELLOW = 0xf4b92f, WOOD = 0x6f4526, OCHRE = 0xe6b35a, NIGHT = 0x223a4a, BLUE = 0x2766c9;
const banded = (from: number, to: number, count: number) => (t: number, _: number, c: Color): void => { if (t > from && t < to && ((t - from) / (to - from) * count) % 1 < .42) c.set(WHITE); };
const GUERRERO: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d);
    for (const s of [-1, 1]) m.limb([[s * .2, .88, 0], [s * .23, .48, .03], [s * .22, .1, 0]], [.17, .145, .115], SKIN, banded(.5, .9, 3)).orb([s * .22, .08, .08], [.13, .09, .21], SKIN).ring([s * .22, .24, 0], .135, .035, STRAW);
    m.orb([0, 1.24, 0], [.4, .52, .29], SKIN).ring([0, .94, 0], .36, .06, RED, [Math.PI / 2, 0, 0], .8);
    // Skirt of palm fibre, two layers.
    for (let i = 0, n = [12, 20, 30][d]; i < n; i++) { const a = i / n * Math.PI * 2, r = .35 + (i % 2) * .04; m.cone([Math.sin(a) * r, .7, Math.cos(a) * r * .84], [.085, .27, .035], i % 3 ? STRAW : 0xa7813c, [Math.PI - Math.cos(a) * .22, a * 0, Math.sin(a) * .22]); }
    // White paint: a sun on the chest, dots along the collar, bands across the ribs.
    m.orb([0, 1.32, .265], [.1, .1, .03], WHITE); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; m.orb([Math.cos(a) * .17, 1.32 + Math.sin(a) * .17, .262 - Math.abs(Math.cos(a)) * .025], [.028, .028, .02], WHITE); }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) m.limb([[s * .1, 1.08 - i * .055, .275 - i * .006], [s * .24, 1.11 - i * .055, .225 - i * .004], [s * .34, 1.16 - i * .055, .12]], [.017, .019, .012], WHITE);
    // Seeds and teeth.
    for (let i = 0; i < 15; i++) { const a = (i / 14 - .5) * 2.5, y = 1.6 - Math.cos(a) * .1; m.orb([Math.sin(a) * .29, y, Math.cos(a) * .24], .042, i % 2 ? RED : 0x2c211c); if (i % 3 === 1) m.cone([Math.sin(a) * .29, y - .09, Math.cos(a) * .255], [.026, .055, .022], WHITE, [Math.PI, 0, 0]); }
    m.limb([[.4, 1.55, 0], [.56, 1.24, .02], [.42, .98, .2]], [.12, .1, .085], SKIN, banded(.12, .6, 3)).orb([.4, .97, .22], .1, SKIN); return m.build(); } },
  { slot: 'head', pivot: [0, 1.92, .02], shape: (d) => { const m = new Clay(d);
    m.orb([0, 0, -.04], [.36, .4, .35], SKIN).orb([0, .12, -.14], [.4, .37, .35], 0x15110f);
    // The mask: a tall board of pale wood, painted in bands and steps. It has to read as a carved thing and never as a face.
    m.orb([0, -.02, .27], [.42, .74, .13], OCHRE, undefined, (q, _, c) => { const x = Math.abs(q.x), y = q.y;
      if (y > .36) c.set(TEAL); else if (y > .3) c.set(WHITE); else if (y < -.3 && y > -.36) c.set(WHITE); else if (y <= -.36) c.set((Math.floor((y + 2) * 9) + Math.floor(x * 9)) % 2 ? TEAL : NIGHT); if (y > .36 && Math.abs(y - .62 + x * 1.1) < .035) c.set(WHITE); if (y < .3 && y > -.3 && x > .27) c.set(TEAL); });
    // Raised frame, square brow and a straight ridge down the middle; the mouth is a small round hole for blowing a whistle.
    m.limb([[-.3, .29, .37], [0, .31, .43], [.3, .29, .37]], [.045, .055, .045], NIGHT).limb([[0, .56, .33], [0, .28, .43], [0, -.12, .44]], [.03, .045, .05], NIGHT).ring([0, -.23, .4], .06, .026, NIGHT, [0, 0, 0]);
    for (const s of [-1, 1]) { m.ring([s * .175, .1, .392], .115, .026, NIGHT, [0, s * .16, 0]); for (let i = 0; i < 3; i++) m.limb([[s * .1, -.07 - i * .06, .41 - i * .004], [s * .24, -.05 - i * .06, .375 - i * .004]], [.014, .014], NIGHT); }
    // Palm fibre hangs from the edge and hides the neck.
    for (let i = 0, n = [9, 15, 23][d]; i < n; i++) { const a = (i / (n - 1) - .5) * 2.5; m.cone([Math.sin(a) * .36, -.52 - .1 * Math.cos(a), .1 + Math.cos(a) * .2], [.05, .24, .025], i % 3 ? STRAW : 0xe2c37c, [Math.PI, 0, Math.sin(a) * .12]); }
    // Macaw feathers, fanned.
    const tones = [RED, YELLOW, BLUE, RED, TEAL], n = [7, 11, 15][d];
    for (let i = 0; i < n; i++) { const a = (i / (n - 1) - .5) * 2.5, long = .46 + .2 * Math.cos(a), r = .47 + long * .8; m.orb([Math.sin(a) * r * .86, .16 + Math.cos(a) * r, .04 - .06 * (i % 2)], [.085, long, .03], tones[i % 5], [-.1, 0, -a]).orb([Math.sin(a) * (r + long * .72) * .86, .16 + Math.cos(a) * (r + long * .72), .05 - .06 * (i % 2)], [.05, .1, .03], i % 2 ? WHITE : 0x15110f, [-.1, 0, -a]); }
    m.limb([[-.4, .3, .16], [-.24, .5, .25], [0, .57, .27], [.24, .5, .25], [.4, .3, .16]], [.05, .06, .06, .06, .05], YELLOW, (t, _, c) => { if ((t * 9) % 1 < .3) c.set(RED); }); return m.build(); } },
  { slot: 'eyes', parent: 'head', pivot: [0, 0, 0], shape: (d) => eyes(d, .175, .1, .352, .082, 0xffffff, 0x5a351d) },
  { slot: 'spear', pivot: [-.44, 1.5, .02], shape: (d) => { const m = new Clay(d);
    m.limb([[0, 0, 0], [-.18, -.24, .08], [-.2, -.24, .42]], [.12, .1, .08], SKIN, banded(.1, .62, 3)).orb([-.2, -.22, .48], .11, SKIN);
    m.rod([-.2, -.16, .5], .036, 2.7, WOOD).ring([-.2, .98, .5], .045, .04, RED).ring([-.2, .9, .5], .045, .035, YELLOW).orb([-.2, 1.36, .5], [.1, .3, .035], 0x4f5a63).orb([-.2, 1.36, .5], [.035, .27, .05], 0x9fb0b8);
    for (let i = 0; i < 3; i++) m.orb([-.2 + (i - 1) * .09, .74 - Math.abs(i - 1) * -.03, .53], [.045, .17, .02], [RED, BLUE, YELLOW][i], [0, 0, (i - 1) * .35]); return m.build(); } },
];

// ---------------------------------------------------------------- boa

const LEAF = 0x2fae4c, LIME = 0xd9ec6a, BELLY = 0xf0e38a;
const scales = (long: number) => (t: number, a: number, c: Color): void => { const u = Math.abs(((t * long) % 1) - .5), wide = .15 + .1 * Math.cos(a * 2); if (u < wide) c.set(LIME); else if (u < wide + .1) c.set(0x146b30); };
/** Hangs from the origin, which is on its bough, and lifts its head to look. */
const BOA: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d), coil: V[] = [];
    for (let i = 0; i <= 18; i++) { const a = i / 18 * Math.PI * 5.4 + 2.2, r = .37; coil.push([-.95 + i * .085, Math.sin(a) * r, Math.cos(a) * r]); }
    m.limb([[-1.35, -.5, .15], [-1.2, -.25, .3], ...coil], [.05, .1, .15, .18, .2, .21, .21], LEAF, scales(13));
    m.limb([coil[coil.length - 1], [.66, -.35, .3], [.62, -.95, .22], [.3, -1.6, .05], [-.1, -2.15, .05], [-.3, -2.6, .3], [-.1, -2.75, .72], [.05, -2.5, 1.02]], [.21, .22, .215, .21, .2, .18, .16, .15], LEAF, scales(10)); return m.build(); } },
  { slot: 'head', pivot: [.06, -2.42, 1.1], shape: (d) => { const m = new Clay(d); m.orb([0, .04, .04], [.31, .22, .34], LEAF).orb([0, -.01, .32], [.23, .15, .25], LEAF).orb([0, -.1, .26], [.23, .08, .3], BELLY).orb([0, .22, -.04], [.09, .04, .2], LIME);
    for (const s of [-1, 1]) m.orb([s * .08, .04, .55], .022, 0x123d1e).orb([s * .2, .16, .16], [.14, .12, .14], LEAF).limb([[s * .02, -.09, .565], [s * .13, -.1, .5], [s * .23, -.03, .32]], [.016, .018, .01], 0x123d1e);
    m.limb([[0, -.09, .54], [0, -.12, .72], [.05, -.1, .84]], [.02, .018, .008], RED).limb([[0, -.12, .7], [-.05, -.1, .84]], [.016, .008], RED); return m.build(); } },
  { slot: 'eyes', parent: 'head', pivot: [0, 0, 0], shape: (d) => eyes(d, .2, .2, .23, .115, 0xfff3b0, 0xf2a51f, true) },
];

// ---------------------------------------------------------------- sloth

const FUR = 0x9a8462, MOSSY = 0x7f8a55, FACE = 0xead9b4, PATCH = 0x4b3626;
const shaggy: Paint = (p, n, c) => { c.lerp(new Color(MOSSY), Math.max(0, n.y * .5 + .1)).multiplyScalar(.9 + .16 * Math.sin(p.x * 31 + p.y * 9) * Math.sin(p.z * 27)); };
const claws = (m: Clay, x: number, y: number, z: number, down: number): void => { for (const k of [-1, 0, 1]) m.limb([[x + k * .06, y, z], [x + k * .06, y + .04 * down, z + .12], [x + k * .05, y - .08 * down, z + .17]], [.025, .024, .01], 0xe9dcc0); };
/** Hugs a liana that runs through the origin, belly to it, and looks around it. */
const PEREZOSO: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d); m.orb([0, .72, -.42], [.5, .68, .42], FUR, [-.12, 0, 0], shaggy).orb([0, .4, -.5], [.42, .4, .36], FUR, undefined, shaggy);
    for (const s of [-1, 1]) { m.limb([[s * .34, .3, -.4], [s * .52, .02, -.02], [s * .14, -.05, .12]], [.17, .14, .11], FUR); claws(m, s * .1, -.04, .12, 1); }
    m.limb([[.32, 1.12, -.36], [.52, 1.5, -.1], [.12, 1.78, .08]], [.15, .125, .1], FUR); claws(m, .08, 1.8, .08, 1); return m.build(); } },
  { slot: 'head', pivot: [-.36, 1.42, -.1], shape: (d) => { const m = new Clay(d); m.orb([0, 0, 0], [.42, .38, .36], FUR, undefined, shaggy).orb([0, -.02, .14], [.35, .3, .27], FACE).orb([0, -.08, .39], [.085, .06, .05], 0x2b1d18);
    for (const s of [-1, 1]) m.orb([s * .17, .03, .3], [.15, .085, .1], PATCH, [0, 0, s * -.45]).limb([[0, -.16, .4], [s * .1, -.19, .385], [s * .2, -.12, .34]], [.02, .02, .012], PATCH); return m.build(); } },
  { slot: 'eyes', parent: 'head', pivot: [0, 0, 0], shape: (d) => eyes(d, .15, .05, .36, .072, 0xffffff, 0x3b2413) },
  { slot: 'arm', pivot: [-.36, 1.02, -.42], shape: (d) => { const m = new Clay(d); m.limb([[0, 0, 0], [-.4, .12, .06], [-.66, .5, .1]], [.15, .125, .1], FUR); claws(m, -.66, .56, .08, -1); return m.build(); } },
];

// ---------------------------------------------------------------- capybara

const COAT = 0xa9713d, SNOUT = 0x6b4527;
/** Standing across, looking at the race with no hurry at all. A small bird has settled on its head. */
const CAPIBARA: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d); m.orb([0, .82, -.42], [.56, .54, .86], COAT, [.06, 0, 0]).orb([0, .8, -.92], [.52, .52, .46], COAT).orb([0, 1.05, .22], [.42, .44, .44], COAT);
    for (const s of [-1, 1]) m.limb([[s * .3, .6, .12], [s * .31, .1, .16]], [.15, .11], COAT).orb([s * .31, .07, .24], [.13, .08, .19], SNOUT).limb([[s * .34, .55, -.98], [s * .35, .1, -.94]], [.19, .12], COAT).orb([s * .35, .07, -.86], [.13, .08, .2], SNOUT); return m.build(); } },
  { slot: 'head', pivot: [0, 1.4, .46], shape: (d) => { const m = new Clay(d);
    // Long, deep and blunt, the same height from ear to nose: that is what tells it from a bear.
    m.orb([0, .02, 0], [.31, .33, .38], COAT).orb([0, .01, .3], [.275, .3, .36], COAT).orb([0, 0, .56], [.26, .285, .24], COAT, undefined, (q, _, c) => { c.lerp(new Color(SNOUT), Math.max(0, Math.min(1, (q.z - .6) * 6))); });
    for (const s of [-1, 1]) m.orb([s * .21, .34, -.16], [.075, .085, .05], SNOUT).orb([s * .085, .15, .755], [.032, .024, .025], 0x20130d).limb([[0, -.06, .8], [s * .07, -.12, .785], [s * .16, -.09, .72]], [.014, .016, .01], 0x20130d);
    return m.build(); } },
  { slot: 'eyes', parent: 'head', pivot: [0, 0, 0], shape: (d) => eyes(d, .235, .2, .235, .088, 0xfffbe8, 0x34200f) },
  { slot: 'tail', parent: 'head', pivot: [0, .4, .02], shape: (d) => { const m = new Clay(d); m.orb([0, .16, 0], [.14, .15, .18], YELLOW).orb([0, .34, .09], .12, YELLOW).cone([0, .33, .24], [.04, .06, .04], 0xe0682a, [Math.PI / 2, 0, 0]).orb([0, .15, -.24], [.06, .03, .16], 0x3b3a2a, [.3, 0, 0]);
    for (const s of [-1, 1]) m.orb([s * .13, .17, -.03], [.04, .1, .15], 0x8d8a2c).orb([s * .07, .37, .17], .026, 0x0b0b0b).rod([s * .05, .02, 0], .012, .1, 0xe0682a); return m.build(); } },
];

// ---------------------------------------------------------------- idol

const IDOLO: PartPlan[] = [
  { slot: 'body', pivot: [0, 0, 0], shape: (detail) => { const m = new Mason(stream('IDOL', 'cosmetic:dark-forest:idol:v1')), rough = detail ? .045 : 0, warm = new Color(0x9b9a88), dark = new Color(0x4a4d45);
    m.block(0, .16, 0, 1.5, .32, 1.2, { rough }); m.block(0, .82, 0, 1.12, 1.05, .82, { taperX: 1.08, rough, tone: warm }); m.block(0, 1.86, .02, 1.24, 1.05, .92, { taperX: .94, rough, tone: warm }); m.block(0, 2.52, 0, 1.44, .28, 1.08, { rough, moss: 1 }); m.block(0, 2.8, 0, 1, .34, .76, { taperX: .7, rough, moss: 1 });
    for (const s of [-1, 1]) {
      m.block(s * .3, 2.02, .44, .42, .3, .1, { tone: dark, moss: 0 }); m.block(s * .3, 2.24, .5, .5, .12, .16, { roll: s * -.18, tone: warm }); m.block(s * .72, 1.86, .04, .2, .62, .5, { rough }); m.block(s * .6, .95, .2, .24, .8, .5, { rough, tone: warm }); m.block(s * .27, .72, .46, .5, .2, .16, { roll: s * .1, tone: warm }); m.block(s * .33, .36, .42, .36, .26, .34, { rough }); }
    m.block(0, 1.86, .54, .24, .42, .18, { taperZ: .5, tone: warm }); m.block(0, 1.54, .48, .74, .2, .08, { tone: dark, moss: 0 }); if (detail) for (let i = 0; i < 5; i++) m.block((i - 2) * .14, 1.57, .52, .1, .13, .07, { tone: warm, moss: 0 });
    if (detail) for (let i = 0; i < 4; i++) m.block((i - 1.5) * .3, 2.52, .57, .17, .15, .06, { tone: dark, moss: .3 }); return m.build(); } },
  { slot: 'eyes', pivot: [0, 0, 0], shape: (d) => { const m = new Clay(d, true); for (const s of [-1, 1]) m.orb([s * .3, 2.02, .48], [.15, .1, .05], 0xffffff); return m.build(); } },
];

export const PUPPETS: Record<Puppet, readonly PartPlan[]> = { jaguar: JAGUAR, guerrero: GUERRERO, boa: BOA, perezoso: PEREZOSO, capibara: CAPIBARA, idolo: IDOLO };

/** A poison frog as long as a marble: blue with black spots, or yellow with black bands. */
export function frogGeometry(variant: number): BufferGeometry {
  const m = new Clay(1), skin = [0x1f6bff, 0xffc81e][variant], legs = [0x0f3fae, 0x1b1a16][variant];
  m.orb([0, .13, -.04], [.14, .11, .2], skin, [-.3, 0, 0]).orb([0, .2, .12], [.12, .09, .12], skin).spots([0, .13, -.04], [.14, .11, .2], [-.3, 0, 0], 14, .035, 0x0b0d14, null, (n) => n.y > .1);
  for (const s of [-1, 1]) m.orb([s * .085, .27, .15], .045, skin).orb([s * .1, .275, .175], .032, 0x08090c).orb([s * .11, .29, .2], .01, 0xffffff).orb([s * .16, .08, -.12], [.06, .07, .13], legs, [0, s * .5, 0]).orb([s * .2, .02, -.02], [.06, .02, .09], legs).limb([[s * .1, .13, .08], [s * .18, .07, .14], [s * .17, .015, .2]], [.035, .028, .03], legs);
  return m.build();
}
