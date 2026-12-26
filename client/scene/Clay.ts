/** Soft shapes modelled in code, with their colour in the vertices: how every character here is built. */
import { BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, CircleGeometry, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, SphereGeometry, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Detail } from './SceneryModels.ts';

export type V = readonly [number, number, number];
export const at = (p: V, s: V, turn: V = [0, 0, 0]): Matrix4 => new Matrix4().compose(new Vector3(...p), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(...s));
export type Paint = (p: Vector3, n: Vector3, c: Color) => void;

/** Soft shapes with their colour in the vertices, joined into one mesh. */
export class Clay {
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
  box(p: V, s: V, color: number, turn?: V): this { return this.take(new BoxGeometry(1, 1, 1), color, at(p, s, turn)); }
  cone(p: V, s: V, color: number, turn?: V): this { return this.take(new ConeGeometry(1, 2, [5, 8, 14][this.detail]), color, at(p, s, turn)); }
  ring(p: V, r: number, thick: number, color: number, turn: V = [Math.PI / 2, 0, 0], squash = 1): this { return this.take(new TorusGeometry(r, thick, [4, 6, 8][this.detail], [10, 16, 28][this.detail]), color, at(p, [1, squash, 1], turn)); }
  rod(p: V, r: number, length: number, color: number, turn?: V): this { return this.take(new CylinderGeometry(r, r, length, [5, 8, 12][this.detail]), color, at(p, [1, 1, 1], turn)); }
  /** A bent tube with round ends. `paint` gets the place along it (0 to 1), around it (radians) and which way the skin faces there. */
  limb(path: readonly V[], radii: readonly number[], color: number, paint?: (along: number, around: number, c: Color, facing: Vector3) => void): this {
    const curve = new CatmullRomCurve3(path.map((q) => new Vector3(...q))), rows = Math.max(3, Math.round((path.length - 1) * [2, 6, 10][this.detail])), sides = (Math.max(...radii) < .06 ? [4, 6, 10] : [6, 10, 18])[this.detail], frames = curve.computeFrenetFrames(rows, false);
    const position: number[] = [], normal: number[] = [], tone: number[] = [], index: number[] = [], base = new Color(color), c = new Color(), o = new Vector3(), n = new Vector3(), all: { row: number; t: number; close: number }[] = [];
    all.push({ row: 0, t: 0, close: 0 }, { row: 0, t: 0, close: .7 }); for (let i = 0; i <= rows; i++) all.push({ row: i, t: i / rows, close: 1 }); all.push({ row: rows, t: 1, close: .7 }, { row: rows, t: 1, close: 0 });
    all.forEach(({ row, t, close }, k) => {
      const f = t * (radii.length - 1), i = Math.min(radii.length - 2, Math.floor(f)), r = radii[i] + (radii[i + 1] - radii[i]) * (f - i), cap = close === 1 ? 0 : (k < 2 ? -1 : 1) * Math.sqrt(1 - close * close);
      curve.getPoint(t, o).addScaledVector(frames.tangents[row], cap * r * .8);
      for (let j = 0; j <= sides; j++) {
        const a = j / sides * Math.PI * 2; n.copy(frames.normals[row]).multiplyScalar(Math.cos(a)).addScaledVector(frames.binormals[row], Math.sin(a)); position.push(o.x + n.x * r * close, o.y + n.y * r * close, o.z + n.z * r * close);
        n.multiplyScalar(close).addScaledVector(frames.tangents[row], cap).normalize(); normal.push(n.x, n.y, n.z); c.copy(base); paint?.(t, a, c, n); c.multiplyScalar(.8 + .2 * n.y); tone.push(c.r, c.g, c.b);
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
