/**
 * The jungle's passage: a mountain the course really goes through.
 *
 * It used to be stone hoops standing in the open, which reads as scaffolding and
 * not as a place. Now the shared mountain (`TunnelMountainLayout`) closes around
 * the course, forest grows over it, and each mouth is the carved head of a jaguar
 * whose open jaws are the way in. Where no mountain fits there is no passage.
 *
 * Every stone stays outside the bore that the layout guarantees to the camera.
 */
import { BackSide, BufferAttribute, CylinderGeometry, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, PointLight, Quaternion, TorusGeometry, BoxGeometry, Vector3 } from 'three';
import { stream } from '@shared/rng.ts';
import { Clay } from './Clay.ts';
import type { JungleLayer, JunglePlant } from './JungleLayout.ts';
import { JUNGLE_BOUNDS, JUNGLE_CHUNK_SIZE } from './JungleLayout.ts';
import type { JungleRuinLayout, LayoutVec3 } from './SetPieceLayout.ts';
import type { TunnelMountainLayout } from './TunnelMountainLayout.ts';

const vector = (p: LayoutVec3): Vector3 => new Vector3(p.x, p.y, p.z);
const STONE = 0x9a8d6c, DARK = 0x6c6350, MOSS = 0x55793a, TOOTH = 0xe2d6b4, GOLD = 0xf0b53a;

/** The jaguar's head around a mouth of this radius, looking towards +Z. */
function jaguarGate(r: number): Mesh {
  const c = new Clay(1), mossy = (p: Vector3, n: Vector3, tone: { lerp: (t: never, k: number) => unknown; setHex: (h: number) => unknown }): void => { if (n.y > .55 + .25 * Math.sin(p.x * 2.3 + p.z * 1.7)) tone.setHex(MOSS); };
  // Jaws: two thick arcs of blocks with a joint between each, wider at the brow.
  for (let i = 0; i < 26; i++) {
    const a = i / 26 * Math.PI * 2, up = Math.cos(a), out = r + .85 + (up > .3 ? .5 : 0), size = .8 + .12 * Math.sin(i * 2.4);
    c.orb([Math.sin(a) * out, up * out, .2 + .25 * Math.sin(i * 1.7)], [size, .95 + (up > .3 ? .45 : 0), 1.15], i % 3 ? STONE : DARK, [0, 0, -a], mossy as never);
  }
  // Teeth stay on the outside half of the lip: they point in, but never into the bore.
  for (const [count, middle, long] of [[7, 0, 1.5], [6, Math.PI, 1.05]] as const) for (let i = 0; i < count; i++) {
    const a = middle + (i - (count - 1) / 2) * .27, fang = i === 0 || i === count - 1 ? 1.35 : .8, d = r + .12 + long * fang * .5;
    c.cone([Math.sin(a) * d, Math.cos(a) * d, 1.35], [.34 * fang, long * fang * .5, .34 * fang], TOOTH, [0, 0, Math.PI - a]);
  }
  const brow = r + 2.5;
  c.orb([0, brow + .2, 1.1], [2.5, 1.45, 1.9], STONE, undefined, mossy as never).orb([0, brow - .35, 2.75], [1.15, .62, .55], 0x3f3a33).orb([-.42, brow - .5, 3.12], [.2, .16, .14], 0x15120f).orb([.42, brow - .5, 3.12], [.2, .16, .14], 0x15120f);
  for (const s of [-1, 1]) {
    c.orb([s * 3.1, brow + .9, .9], [1.7, 1.35, 1.35], STONE, [0, 0, s * -.35], mossy as never);
    c.orb([s * 2.75, brow + 1.05, 2.05], [.86, .6, .42], 0x2b2620, [0, 0, s * -.35]);
    c.cone([s * 4.5, brow + 3.0, .3], [1.15, 1.25, .6], STONE, [0, 0, s * -.5]).cone([s * 4.4, brow + 2.8, .72], [.62, .8, .4], DARK, [0, 0, s * -.5]);
    c.orb([s * 2.3, brow - 1.05, 2.15], [1.35, .62, .8], STONE, [0, 0, s * .25]);
    // Rosettes on the cheeks, and the pillars that carry the jaw.
    for (let i = 0; i < 5; i++) c.ring([s * (r + 2.1 + (i % 2) * .75), 1.6 + i * 1.05, .95], .34, .11, DARK, [0, s * .5, 0]);
    for (let i = 0; i < 6; i++) c.box([s * (r + 1.55), -r * .1 - i * 1.25, .5], [2.1 + (i % 2) * .22, 1.2, 1.9], i % 2 ? STONE : DARK);
  }
  // A crown of steps: the head belongs to a temple, not to a cliff.
  for (let i = 0; i < 3; i++) c.box([0, brow + 2.35 + i * .75, -.1 - i * .35], [6.6 - i * 1.7, .8, 2.2 - i * .3], i % 2 ? DARK : STONE);
  c.orb([0, brow + 2.75, 1.05], [.55, .55, .2], GOLD);
  return new Mesh(c.build(), new MeshStandardMaterial({ vertexColors: true, roughness: .95, metalness: 0 }));
}

export function buildJunglePassage(layout: JungleRuinLayout): Group {
  const group = new Group(), r = layout.interiorRadius, rng = stream(`${layout.startS.toFixed(3)}`, 'cosmetic:jungle:passage'); group.name = 'jungle-ruin';
  const axis = vector(layout.axis).normalize(), length = vector(layout.exit.p).distanceTo(vector(layout.entrance.p));

  // Rough living rock, dented outwards only.
  const wall = new CylinderGeometry(r, r, length + .15, 36, Math.max(8, Math.round(length / 1.6)), true), p = wall.getAttribute('position') as BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), end = Math.abs(Math.abs(y) - length / 2) < .3 ? 0 : 1;
    const d = 1 + end * .055 * (1 + Math.sin(a * 5 + y * .9) * .6 + Math.sin(a * 11 - y * 1.7) * .4);
    p.setXYZ(i, x * d, y, z * d);
  }
  wall.computeVertexNormals();
  const lining = new Mesh(wall, new MeshStandardMaterial({ color: 0x716a56, roughness: 1, metalness: 0, side: BackSide, flatShading: true }));
  lining.name = 'jungle-ruin-rock-lining'; lining.position.copy(vector(layout.centre)); lining.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), axis); group.add(lining);

  const basis = new Matrix4(), side = new Vector3(), up = new Vector3(), out = new Vector3();
  for (const [name, portal, way] of [['jungle-ruin-entrance', layout.entrance, -1], ['jungle-ruin-exit', layout.exit, 1]] as const) {
    const gate = jaguarGate(r); gate.name = name;
    // Both heads look away from the mountain, at whoever comes from outside.
    out.copy(axis).multiplyScalar(way); side.crossVectors(vector(portal.up), out).normalize(); up.crossVectors(out, side);
    gate.quaternion.setFromRotationMatrix(basis.makeBasis(side, up, out)); gate.position.copy(vector(portal.p)); group.add(gate);
    const eyes = new InstancedMesh(new OctahedronGeometry(1, 2), new MeshBasicMaterial({ color: 0xffc648 }), 2), m = new Matrix4(), q = new Quaternion(); eyes.name = `${name}-eyes`;
    [-1, 1].forEach((s, i) => eyes.setMatrixAt(i, m.compose(new Vector3(s * 2.75, r + 3.52, 2.36), q, new Vector3(.34, .4, .2))));
    gate.add(eyes);
  }

  // Carved ribs of square stones, one ring at each measured frame.
  const per = 22, ribs = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x8d8264, roughness: .98, metalness: 0 }), layout.arches.length * per);
  ribs.name = 'jungle-ruin-arches';
  const m = new Matrix4(), q = new Quaternion(), turn = new Quaternion(), at = new Vector3(), Z = new Vector3(0, 0, 1); let n = 0;
  for (const arch of layout.arches) for (let i = 0; i < per; i++) {
    const a = (i + .5) / per * Math.PI * 2, d = r - .16; side.copy(vector(arch.side)); up.copy(vector(arch.up));
    at.copy(vector(arch.p)); const along = at.clone().sub(vector(layout.entrance.p)).dot(axis); at.copy(vector(layout.entrance.p)).addScaledVector(axis, along).addScaledVector(side, Math.sin(a) * d).addScaledVector(up, Math.cos(a) * d);
    out.crossVectors(side, up).normalize(); q.setFromRotationMatrix(basis.makeBasis(side, up, out)).multiply(turn.setFromAxisAngle(Z, -a));
    ribs.setMatrixAt(n++, m.compose(at, q, new Vector3(1.72 + rng.range(-.12, .12), .42 + rng.range(-.06, .06), .85 + rng.range(-.12, .2))));
  }
  ribs.instanceMatrix.needsUpdate = true; group.add(ribs);

  const stones = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshStandardMaterial({ color: 0x75694f, roughness: 1, metalness: 0 }), layout.stones.length); stones.name = 'jungle-ruin-wall-stones';
  layout.stones.forEach((stone, i) => { q.setFromAxisAngle(up.set(stone.rotation.x, 1, stone.rotation.z).normalize(), stone.rotation.y); stones.setMatrixAt(i, m.compose(vector(stone.position), q, new Vector3(stone.radius * 1.2, stone.radius * .85, stone.radius * 1.1))); });
  group.add(stones);

  const vines = new InstancedMesh(new CylinderGeometry(1, .5, 1, 6), new MeshStandardMaterial({ color: 0x386d32, roughness: .9, metalness: 0 }), layout.vines.length); vines.name = 'jungle-ruin-vines';
  layout.vines.forEach((vine, i) => { const a = vector(vine.root), b = vector(vine.tip); q.setFromUnitVectors(new Vector3(0, 1, 0), at.copy(a).sub(b).normalize()); vines.setMatrixAt(i, m.compose(a.add(b).multiplyScalar(.5), q, new Vector3(vine.radius, vine.length, vine.radius))); });
  group.add(vines);

  layout.glyphs.forEach((glyph, i) => {
    const mark = new Mesh(new TorusGeometry(.3, .07, 5, 4), new MeshBasicMaterial({ color: glyph.color })); mark.name = `jungle-ruin-glyph-${i + 1}`; mark.position.copy(vector(glyph.position)); mark.quaternion.setFromUnitVectors(Z, axis);
    const light = new PointLight(glyph.color, glyph.intensity * 1.5, glyph.distance * 1.2, 2); light.position.copy(mark.position); group.add(mark, light);
  });
  return group;
}

/** Forest on the mountain's back, standing on its own faces. */
export function mountainPlants(mountain: TunnelMountainLayout, seed: string, firstId: number): JunglePlant[] {
  const rng = stream(seed, 'cosmetic:jungle:mountain-plants'), out: JunglePlant[] = [], radial = 32, rows = 9, at = (i: number, j: number): LayoutVec3 => { const k = (i * radial + (j + radial) % radial) * 3; return { x: mountain.positions[k], y: mountain.positions[k + 1], z: mountain.positions[k + 2] }; };
  const layers: readonly [JungleLayer, number, number][] = [['canopy', 16, .7], ['palm', 7, .65], ['midstory', 26, 1], ['detail', 44, 1.15]];
  for (const [layer, count, grow] of layers) for (let n = 0; n < count; n++) {
    // The crown and shoulders only, away from the two cut faces.
    const i = 1 + rng.int(rows - 3), j = rng.int(15) - 7, a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), u = rng.range(.1, .8), v = rng.range(.1, .8 - u * .5);
    const p = { x: a.x + (b.x - a.x) * u + (c.x - a.x) * v, y: a.y + (b.y - a.y) * u + (c.y - a.y) * v, z: a.z + (b.z - a.z) * u + (c.z - a.z) * v }, scale = grow * rng.range(.7, 1.1), bounds = JUNGLE_BOUNDS[layer];
    out.push({ id: firstId + out.length, layer, variant: n % 3, ...p, y: p.y - .35, scale, rotation: rng.range(0, 6.28), radius: bounds.radius * scale, height: bounds.height * scale,
      chunk: `${Math.floor(p.x / JUNGLE_CHUNK_SIZE)}:${Math.floor(p.z / JUNGLE_CHUNK_SIZE)}`, color: rng.int(4) });
  }
  return out;
}
