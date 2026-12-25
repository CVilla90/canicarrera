/** Renderer for the serializable connected jungle water layout. */
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Group, IcosahedronGeometry,
  Mesh, MeshStandardMaterial, Quaternion, SphereGeometry, Vector3,
  Points, PointsMaterial,
} from 'three';
import { stream } from '@shared/rng.ts';
import { PALETTES } from '@shared/palette.ts';
import { waterMaterial, type WaterMaterial } from '../render/waterMaterial.ts';
import type { GroundHeightAt, SceneryCourse, PropExclusionZone } from './WorldLayout.ts';
import type { WaterFeatureLayout, WaterPoint } from './WaterFeatureLayout.ts';
import { buildWaterBankLayout } from './WaterBankLayout.ts';
import { buildWaterBanks } from './WaterBanks.ts';

export interface WaterWorldParts { group: Group; update: (time: number) => void;setPreset:(preset:string)=>void }

function strip(points: readonly WaterPoint[], start: number, end: number, water: WaterMaterial): { mesh: Mesh; initial: Float32Array } {
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = [];
  let downstream = 0;
  for (let segment = start; segment < end; segment++) {
    const a = points[segment], b = points[segment + 1];
    const dx = b.x - a.x, dz = b.z - a.z, length = Math.hypot(dx, dz) || 1;
    const nx = -dz / length, nz = dx / length;
    for (let step = 0; step <= 6; step++) {
      uvs.push(0, downstream + length * step / 6, 1, downstream + length * step / 6);
      const t = step / 6, x = a.x + dx * t, z = a.z + dz * t;
      const y = a.y + (b.y - a.y) * t + .035, half = (a.width + (b.width - a.width) * t) * .5;
      vertices.push(x + nx * half, y, z + nz * half, x - nx * half, y, z - nz * half);
      if (step) {
        const k = vertices.length / 3 - 2;
        indices.push(k - 2, k - 1, k, k - 1, k + 1, k);
      }
    }
    downstream += length;
  }
  const geometry = new BufferGeometry(), initial = new Float32Array(vertices);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(initial), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, water.material);
  return { mesh, initial };
}

function waterfall(points: readonly WaterPoint[], segment: number, water: WaterMaterial): { mesh: Mesh; initial: Float32Array } {
  const a = points[segment], b = points[segment + 1], dx = b.x - a.x, dz = b.z - a.z;
  const length = Math.hypot(dx, dz) || 1, nx = -dz / length, nz = dx / length;
  const vertices: number[] = [], indices: number[] = [], uvs: number[] = [], drop = Math.hypot(length, b.y - a.y);
  for (let ribbon = -1; ribbon <= 1; ribbon++) {
    for (let step = 0; step <= 12; step++) {
      uvs.push(0, drop * step / 12 + ribbon * 7, 1, drop * step / 12 + ribbon * 7);
      const t = step / 12, bend = Math.sin(t * Math.PI * 2 + ribbon * 1.7) * .12;
      const x = a.x + dx * t + nx * (ribbon * 1.35 + bend);
      const z = a.z + dz * t + nz * (ribbon * 1.35 + bend);
      const y = a.y + (b.y - a.y) * t + .04;
      const half = .51 + Math.sin(t * Math.PI + ribbon) * .06;
      vertices.push(x + nx * half, y, z + nz * half, x - nx * half, y, z - nz * half);
      if (step) { const k = vertices.length / 3 - 2; indices.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  const geometry = new BufferGeometry(), initial = new Float32Array(vertices);
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(initial), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(indices); geometry.computeVertexNormals();
  const mesh = new Mesh(geometry, water.material);
  return { mesh, initial };
}

export function buildWaterWorld(layout: WaterFeatureLayout, groundAt: GroundHeightAt,options:{course?:SceneryCourse;preset?:string;reserved?:readonly PropExclusionZone[];sky?:number}={}): WaterWorldParts {
  const group = new Group(); group.name = 'jungle-connected-water';
  const banks=buildWaterBanks(options.course?buildWaterBankLayout(options.course,layout,groundAt,options.reserved):[],options.preset??'estandar');group.add(banks.group);
  const sky = options.sky ?? PALETTES.jungla.background, river = waterMaterial('river', sky), sheet = waterMaterial('fall', sky);
  const upper = strip(layout.river, 0, layout.waterfallSegment, river);
  const falling = waterfall(layout.river, layout.waterfallSegment, sheet);
  const lower = strip(layout.river, layout.waterfallSegment + 1, layout.river.length - 1, river);
  upper.mesh.name = 'river-upper'; falling.mesh.name = 'waterfall'; lower.mesh.name = 'pool-outflow';
  group.add(upper.mesh, falling.mesh, lower.mesh);
  const foamMaterial = new MeshStandardMaterial({ color: 0xc8e9dc, roughness: .9, emissive: 0x193f3b });
  const impact = layout.river[layout.waterfallSegment + 1];
  const lip = layout.river[layout.waterfallSegment];
  const fallLength = Math.hypot(impact.x - lip.x, impact.z - lip.z) || 1;
  const fallSideX = -(impact.z - lip.z) / fallLength, fallSideZ = (impact.x - lip.x) / fallLength;
  const cliffMaterial = new MeshStandardMaterial({ color: 0x756d5b, roughness: 1, flatShading: true });
  for (const bank of [-1, 1]) {
    const cliff = new Mesh(new IcosahedronGeometry(1, 0), cliffMaterial);
    cliff.name = `waterfall-cliff-${bank}`;
    cliff.position.set((impact.x + lip.x) * .5 + fallSideX * bank * 3.8,
      (impact.y + lip.y) * .5 - .45,
      (impact.z + lip.z) * .5 + fallSideZ * bank * 3.8);
    cliff.scale.set(2.7, (layout.waterfallHeight + 2) * .57, 2.3);
    cliff.rotation.y = bank * .27;
    cliff.rotation.z = bank * .09;
    group.add(cliff);
  }
  for (let i = -1; i <= 1; i++) {
    const foam = new Mesh(new SphereGeometry(1, 10, 5), foamMaterial);
    foam.name = `waterfall-impact-foam-${i}`;
    foam.position.set(impact.x + fallSideX * i * 1.55, impact.y + .1,
      impact.z + fallSideZ * i * 1.55);
    foam.scale.set(.95, .065, .48 + (i === 0 ? .2 : 0)); group.add(foam);
  }
  const lipFoam = new Mesh(new SphereGeometry(1, 12, 6), foamMaterial);
  lipFoam.name = 'waterfall-lip-foam'; lipFoam.position.set(lip.x, lip.y + .08, lip.z);
  lipFoam.scale.set(lip.width * .55, .06, .3); group.add(lipFoam);
  const mistRng = stream(layout.seed, 'cosmetic:jungle:mist:v1'), mistBase = new Float32Array(24 * 3);
  for (let i = 0; i < 24; i++) {
    mistBase[i * 3] = impact.x + mistRng.range(-3.5, 3.5);
    mistBase[i * 3 + 1] = impact.y + mistRng.range(.25, 2.5);
    mistBase[i * 3 + 2] = impact.z + mistRng.range(-3.5, 3.5);
  }
  const mistGeometry = new BufferGeometry();
  mistGeometry.setAttribute('position', new BufferAttribute(new Float32Array(mistBase), 3));
  const mist = new Points(mistGeometry, new PointsMaterial({ color: 0xbde6dc, size: .35,
    transparent: true, opacity: .3, depthWrite: false }));
  mist.name = 'waterfall-mist'; group.add(mist);

  // The existing channel stays the running surface. Structural beams and piers
  // explain the high crossing without moving physical track geometry.
  const bridge = layout.bridge, tangent = new Vector3(bridge.tangent.x, bridge.tangent.y, bridge.tangent.z).normalize();
  const side = new Vector3(-tangent.z, 0, tangent.x).normalize();
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), tangent);
  const supportMaterial = new MeshStandardMaterial({ color: 0x756b55, roughness: 1, flatShading: true });
  for (const edge of [-1, 1]) {
    const beam = new Mesh(new BoxGeometry(.34, .48, bridge.span), supportMaterial);
    beam.name = `bridge-beam-${edge}`;
    beam.position.set(bridge.centre.x, bridge.roadY - 1.28, bridge.centre.z).addScaledVector(side, edge * 1.1);
    beam.quaternion.copy(rotation); group.add(beam);
    for (const end of [-1, 1]) {
      const x = bridge.centre.x + tangent.x * end * bridge.span * .48 + side.x * edge * 1.1;
      const z = bridge.centre.z + tangent.z * end * bridge.span * .48 + side.z * edge * 1.1;
      const footY = groundAt(x, z), topY = bridge.roadY + tangent.y * end * bridge.span * .48 - 1.5;
      const height = Math.max(.5, topY - footY);
      const pier = new Mesh(new BoxGeometry(.52, height, .52), supportMaterial);
      pier.name = `bridge-pier-${edge}-${end}`;
      pier.position.set(x, footY + height * .5, z); group.add(pier);
    }
  }
  const update = (time: number): void => {
    banks.update(time); river.update(time); sheet.update(time);
    for (const part of [upper, falling, lower]) {
      const positions = part.mesh.geometry.attributes.position as BufferAttribute;
      for (let i = 0; i < positions.count; i++) {
        const x = part.initial[i * 3], y = part.initial[i * 3 + 1], z = part.initial[i * 3 + 2];
        positions.setY(i, y + Math.sin(time * 2.6 + x * .8 + z * .55) * (part === falling ? .11 : .045));
      }
      positions.needsUpdate = true;
      part.mesh.geometry.computeVertexNormals();
    }
    const mistPositions = mistGeometry.attributes.position as BufferAttribute;
    for (let i = 0; i < mistPositions.count; i++) {
      mistPositions.setXYZ(i,
        mistBase[i * 3] + Math.sin(time * .7 + i * 1.3) * .45,
        mistBase[i * 3 + 1] + ((time * (.3 + i % 4 * .07)) % 2.5),
        mistBase[i * 3 + 2] + Math.cos(time * .6 + i * 1.7) * .4);
    }
    mistPositions.needsUpdate = true;
  };
  update(0);
  return { group, update, setPreset:banks.setPreset };
}
