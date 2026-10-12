/** Thick bark, pale heartwood, exposed cut edges and end-grain rings; no bitmap assets. */
import { BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial } from 'three';
import type { Track } from '@shared/track.ts';
import { logSection, logSurfaceData, LOG_ARC } from './LogTrackLayout.ts';

export function woodMaterial(color: number, kind: 'heartwood' | 'bark' | 'cut') {
  const material = new MeshStandardMaterial({ color, roughness: kind === 'bark' ? 1 : .88,
    metalness: 0, side: DoubleSide, envMapIntensity: .12 });
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vWood;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWood = uv;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vWood;');
    const grain = kind === 'bark' ? `
      float ridge = sin(vWood.y * 47.0 + sin(vWood.x * .52) * .7);
      float fissure = smoothstep(.64, .94, ridge);
      float broken = smoothstep(.3, .7, sin(vWood.x * 2.2 + vWood.y * 8.0));
      diffuseColor.rgb *= .76 + .20 * sin(vWood.y * 23.0 + sin(vWood.x * .17)) - .36 * fissure * (.5 + .5 * broken);
    ` : kind === 'cut' ? `
      float rings = sin(vWood.y * 130.0 + sin(vWood.x * 9.0) * .65);
      diffuseColor.rgb *= .85 + .15 * smoothstep(-.5, .8, rings);
    ` : `
      float bend = sin(vWood.x * .41 + vWood.y * 1.9) * .7 + sin(vWood.x * .13) * .5;
      float grain = sin(vWood.y * 43.0 + bend) * .065 + sin(vWood.y * 107.0 + bend * 2.0) * .035;
      vec2 knot = vec2(mod(vWood.x + 4.0, 13.0) - 6.5, vWood.y - sin(floor((vWood.x + 4.0) / 13.0) * 2.7) * .63);
      float ring = length(knot * vec2(1.35, 4.0));
      float knotInk = (1.0 - smoothstep(.55, 1.8, ring)) * (.18 + .12 * sin(ring * 19.0));
      diffuseColor.rgb *= .96 + grain - knotInk;
    `;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' + grain);
  };
  material.customProgramCacheKey = () => `half-log-${kind}-v1`;
  return material;
}

function geometry(data: { positions: Float32Array; uvs: Float32Array; indices: Uint32Array }) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.positions, 3));
  g.setAttribute('uv', new BufferAttribute(data.uvs, 2));
  g.setIndex(new BufferAttribute(data.indices, 1)); g.computeVertexNormals(); return g;
}

export function buildLogTrack(track: Track) {
  const group = new Group(); group.name = 'jungle-half-log';
  const inner = logSurfaceData(track), outer = logSurfaceData(track, true);
  const heartwood = new Mesh(geometry(inner), woodMaterial(0xb8824f, 'heartwood'));
  heartwood.name = 'log-light-heartwood';
  const bark = new Mesh(geometry(outer), woodMaterial(0x503423, 'bark')); bark.name = 'log-dark-bark';
  group.add(heartwood, bark);
  const vertices: number[] = [], uvs: number[] = [], indices: number[] = [];
  const pair = (s: number, theta: number, endGrain: boolean) => {
    const f = track.table.frameAt(s), start = vertices.length / 3;
    for (const outside of [false, true]) {
      const p = logSection(track.tubeRadius, theta, outside, s);
      vertices.push(f.p.x + f.d.x * p.down + f.side.x * p.side,
        f.p.y + f.d.y * p.down + f.side.y * p.side, f.p.z + f.d.z * p.down + f.side.z * p.side);
      uvs.push(endGrain ? theta : s, track.tubeRadius + (outside ? .18 : 0));
    }
    return start;
  };
  for (const edge of [-1, 1]) for (let i = 0; i <= inner.steps; i++) {
    const k = pair(track.total * i / inner.steps, edge * LOG_ARC, false);
    if (i) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
  }
  for (const s of [0, track.total]) for (let j = 0; j <= inner.radial; j++) {
    const k = pair(s, -LOG_ARC + j * 2 * LOG_ARC / inner.radial, true);
    if (j) indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
  }
  const cuts = new Mesh(geometry({ positions: new Float32Array(vertices), uvs: new Float32Array(uvs),
    indices: new Uint32Array(indices) }), woodMaterial(0xd39d60, 'cut'));
  cuts.name = 'log-cut-rims-and-end-grain'; group.add(cuts);
  return group;
}
