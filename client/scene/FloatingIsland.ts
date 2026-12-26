/**
 * Small floating islands: what spectators stand on, and what the podium is built on.
 *
 * Nothing reaches down to the ground, so there are no posts to clutter the
 * picture and nothing to line up with the terrain below.
 */
import { BufferAttribute, BufferGeometry, IcosahedronGeometry } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Palette } from '@shared/palette.ts';

export interface IslandLook { top: number; rim: number; body: number; /** Light the body gives off on its own. */ glow: number }

/** What each world would float, if it floated something. */
export function islandLook(palette: Palette): IslandLook {
  switch (palette.name) {
    case 'jungla': return { top: 0x78a63f, rim: 0x5b8433, body: 0x74512f, glow: .08 };
    case 'selvaoscura': return { top: 0x6f8f5a, rim: 0x8b8d7c, body: 0x5f625a, glow: .22 };
    case 'desierto': return { top: 0xe9bd75, rim: 0xd79a55, body: 0xb06a3a, glow: .06 };
    case 'glaciar': return { top: 0xf6fbff, rim: 0xd9effa, body: 0x8fcdec, glow: .14 };
    case 'magma': return { top: 0x54464c, rim: 0x6a5157, body: 0x3a2d31, glow: .12 };
    case 'grandprix': return { top: 0xd9dbd6, rim: 0xd6333c, body: 0x59636c, glow: .04 };
    case 'space': return { top: 0xcfd8e6, rim: 0x59c8ff, body: 0x6d7691, glow: .16 };
    default: return { top: palette.wire, rim: palette.ringA, body: palette.wire, glow: .22 };
  }
}

/** Cheap, repeatable roughness. No randomness: every island of a kind is the same stone, turned. */
const rough = (a: number, b: number): number => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };

/**
 * The rock under a platform: top edge of radius 1 at y = 0, ragged point at y = -1.
 * Faces do not share corners, so it reads as cut stone at any distance.
 */
export function islandRock(sides = 13, rows = 5): BufferGeometry {
  const at = (row: number, side: number): [number, number, number] => {
    const t = row / rows, k = side % sides, angle = (k + (row % 2) * .5) / sides * Math.PI * 2;
    const wide = row === 0 ? 1 : (1 - t) ** .72 * (.86 + .3 * rough(row, k)), drop = row === 0 ? 0 : -t * (.86 + .28 * rough(k, row + 7));
    return [Math.cos(angle) * wide, drop, Math.sin(angle) * wide];
  };
  const points: number[] = [], tip: [number, number, number] = [.06, -1.08, -.04];
  for (let row = 0; row < rows; row++) for (let side = 0; side < sides; side++) {
    const a = at(row, side), b = at(row, side + 1);
    if (row === rows - 1) { points.push(...a, ...b, ...tip); continue; }
    const c = at(row + 1, side), d = at(row + 1, side + 1), late = row % 2 === 1;
    // The half step between rows decides which way the quad is cut.
    if (late) points.push(...a, ...b, ...d, ...a, ...d, ...c); else points.push(...a, ...b, ...c, ...b, ...d, ...c);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3)); g.computeVertexNormals(); return g;
}

/** Loose stones that keep an island company. One mesh, turned as a whole. */
export function islandPebbles(count = 6): BufferGeometry {
  const parts = Array.from({ length: count }, (_, i) => {
    const size = .1 + .13 * rough(i, 3), angle = (i + rough(i, 9) * .6) / count * Math.PI * 2, reach = .86 + .34 * rough(i, 5);
    return new IcosahedronGeometry(size, 0).scale(1, .8 + .5 * rough(i, 1), 1).rotateY(i * 1.7).translate(Math.cos(angle) * reach, -.34 - .55 * rough(i, 2), Math.sin(angle) * reach);
  });
  const merged = mergeGeometries(parts)!; parts.forEach((g) => g.dispose()); return merged;
}
