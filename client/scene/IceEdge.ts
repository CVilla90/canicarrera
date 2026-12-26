/**
 * Glacier's rim: a roll of wind-packed snow with blue ice breaking through it.
 *
 * Striped kerbs belong to Grand Prix alone. Every other course is edged with what
 * the place is made of: cut bark, rail, basalt, snow. It lies on the rim, above
 * the highest line a marble can take, so it touches nothing.
 */
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, OctahedronGeometry, Quaternion, Vector3 } from 'three';
import { stream } from '@shared/rng.ts';
import type { TrackFrame } from '@shared/curve.ts';

export interface EdgeCourse { total: number; tubeRadius: number; table: { frameAt(s: number): TrackFrame } }

export function buildIceEdge(course: EdgeCourse, seed: string, arc: number): Group {
  const group = new Group(), rng = stream(seed, 'cosmetic:glacier:edge:v1'), radius = course.tubeRadius; group.name = 'ice-edge';
  const steps = Math.max(80, Math.ceil(course.total / .55)), sides = 8, phase = rng.range(0, 6.28);
  const out = new Vector3(), up = new Vector3(), centre = new Vector3(), n = new Vector3();
  /** The rim at one place: `out` points away from the course, `up` towards the sky side. */
  const rim = (s: number, edge: number): void => {
    const f = course.table.frameAt(s), sin = Math.sin(edge * arc), cos = Math.cos(edge * arc);
    out.set(f.d.x * cos + f.side.x * sin, f.d.y * cos + f.side.y * sin, f.d.z * cos + f.side.z * sin).normalize();
    up.set(-f.d.x * Math.abs(sin) + f.side.x * cos * edge, -f.d.y * Math.abs(sin) + f.side.y * cos * edge, -f.d.z * Math.abs(sin) + f.side.z * cos * edge).normalize();
    centre.set(f.p.x, f.p.y, f.p.z).addScaledVector(out, radius + .05).addScaledVector(up, .03);
  };
  const lump = (s: number, edge: number): number => .15 + .035 * Math.sin(s * 1.9 + phase + edge) + .03 * Math.sin(s * 4.7 + phase * 2 + edge * 2) + .02 * Math.sin(s * 11.3 + edge);
  const position = new Float32Array(2 * (steps + 1) * (sides + 1) * 3), normal = new Float32Array(position.length), color = new Float32Array(position.length), index: number[] = [];
  const snow = new Color(0xf3f9ff), shade = new Color(0xb5d3e8), tone = new Color(); let k = 0;
  for (const edge of [-1, 1]) for (let i = 0; i <= steps; i++) {
    const s = i / steps * course.total, size = lump(s, edge); rim(s, edge);
    for (let j = 0; j <= sides; j++, k += 3) {
      const a = j / sides * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      n.copy(out).multiplyScalar(x).addScaledVector(up, y).normalize();
      position.set([centre.x + out.x * x * size * 1.35 + up.x * y * size, centre.y + out.y * x * size * 1.35 + up.y * y * size, centre.z + out.z * x * size * 1.35 + up.z * y * size], k);
      normal.set([n.x, n.y, n.z], k); tone.copy(shade).lerp(snow, .5 + .5 * y); color.set([tone.r, tone.g, tone.b], k);
      if (i && j) { const b = k / 3, c = b - sides - 1; index.push(c - 1, b - 1, c, b - 1, b, c); }
    }
  }
  const roll = new BufferGeometry(); roll.setAttribute('position', new BufferAttribute(position, 3)); roll.setAttribute('normal', new BufferAttribute(normal, 3)); roll.setAttribute('color', new BufferAttribute(color, 3)); roll.setIndex(index);
  const berm = new Mesh(roll, new MeshStandardMaterial({ vertexColors: true, roughness: .9, metalness: 0 })); berm.name = 'snow-rim'; group.add(berm);

  // Splinters of old ice, in clusters with gaps between them: a natural edge has no beat.
  const spots: { s: number; edge: number; size: number; lean: number; turn: number }[] = [];
  for (const edge of [-1, 1]) for (let s = rng.range(1, 5); s < course.total - 1; s += rng.range(2.5, 9)) {
    for (let i = rng.int(4) + 1; i > 0; i--) spots.push({ s: s + rng.range(-.5, .5), edge, size: rng.range(.09, .24), lean: rng.range(-.35, .35), turn: rng.range(0, 6.28) });
  }
  const ice = new InstancedMesh(new OctahedronGeometry(1, 0), new MeshStandardMaterial({ color: 0x8fd4f2, emissive: 0x1c6f98, emissiveIntensity: .35, roughness: .12, metalness: .05, flatShading: true }), spots.length);
  ice.name = 'ice-rim-splinters';
  const m = new Matrix4(), q = new Quaternion(), spin = new Quaternion(), dir = new Vector3(), Y = new Vector3(0, 1, 0), size = new Vector3();
  spots.forEach((p, i) => {
    rim(Math.max(.2, Math.min(course.total - .2, p.s)), p.edge); dir.copy(up).addScaledVector(out, .35 + p.lean).normalize();
    q.setFromUnitVectors(Y, dir).multiply(spin.setFromAxisAngle(Y, p.turn));
    ice.setMatrixAt(i, m.compose(centre.addScaledVector(dir, p.size * .55), q, size.set(p.size * .42, p.size * 1.35, p.size * .5)));
  });
  ice.instanceMatrix.needsUpdate = true; group.add(ice);
  return group;
}
