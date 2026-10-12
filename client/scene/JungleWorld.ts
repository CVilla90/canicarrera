/** Chunked, instanced tropical foliage. Placement belongs to JungleLayout. */
import {
  BufferAttribute, Color, ConeGeometry, CylinderGeometry, Group,
  IcosahedronGeometry, InstancedMesh, Matrix4, MeshStandardMaterial,
  Quaternion, Vector3, type BufferGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { JungleLayer, JunglePlant } from './JungleLayout.ts';
import { junglePlantVisible } from './JungleLayout.ts';

const axis = new Vector3(0, 1, 0);
const forestTints = [0xffffff, 0xd5e9c3, 0xbddca8, 0xe6e0ac];

function painted(geometry: BufferGeometry, hex: number): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  const color = new Color(hex), count = flat.attributes.position.count;
  const data = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    data[i * 3] = color.r; data[i * 3 + 1] = color.g; data[i * 3 + 2] = color.b;
  }
  flat.setAttribute('color', new BufferAttribute(data, 3));
  return flat;
}

function trunk(height: number, lean: number, upper = .19, lower = .35): BufferGeometry {
  const g = new CylinderGeometry(upper, lower, height, 6, 1);
  g.rotateZ(lean);
  g.translate(Math.sin(lean) * height * .5, height * .5, 0);
  return painted(g, 0x765b3b);
}

function crown(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number): BufferGeometry {
  const g = new IcosahedronGeometry(1, 0);
  g.scale(sx, sy, sz); g.translate(x, y, z);
  return painted(g, color);
}

function foliageGeometry(layer: JungleLayer, variant: number): BufferGeometry {
  const parts: BufferGeometry[] = [];
  if (layer === 'canopy') {
    const lean = [-.09, .11, -.15][variant];
    parts.push(trunk(8.4, lean, .23, .49));
    const branch = trunk(3.3, .72 + variant * .12, .13, .23);
    branch.translate(.3, 4.1, 0); parts.push(branch);
    const shift = [-.8, .3, .85][variant];
    parts.push(crown(shift, 9.3, 0, 2.8, 2.05, 2.55, 0x42794a));
    parts.push(crown(shift - 1.35, 8.6, .5, 1.8, 1.6, 1.9, 0x568e50));
    parts.push(crown(shift + 1.25, 10.35, -.7, 1.9, 1.65, 1.7, 0x69a35a));
  } else if (layer === 'palm') {
    const lean = variant % 2 ? .18 : -.16;
    parts.push(trunk(8.8, lean, .14, .34));
    const topX = Math.sin(lean) * 8.8;
    for (let i = 0; i < 6; i++) {
      const blade = new ConeGeometry(.77, 4.2, 3, 1);
      blade.scale(1, 1, .22);
      blade.rotateZ(Math.PI / 2.9);
      blade.rotateY(i * Math.PI / 3);
      blade.translate(topX, 8.75, 0);
      parts.push(painted(blade, i % 2 ? 0x4b934d : 0x66a95a));
    }
    parts.push(crown(topX, 8.95, 0, .55, .55, .55, 0x4b8948));
  } else if (layer === 'midstory') {
    parts.push(trunk(2.6, variant * .08 - .08, .08, .17));
    for (let i = 0; i < 4; i++) {
      const leaf = new ConeGeometry(.65, 2.35, 3);
      leaf.rotateZ(.6); leaf.rotateY(i * Math.PI / 2);
      leaf.translate(0, 2.65, 0);
      parts.push(painted(leaf, i % 2 ? 0x4c9655 : 0x69a958));
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const leaf = new ConeGeometry(.19, 1.4, 3);
      leaf.rotateZ(.35 + i * .06); leaf.rotateY(i * Math.PI * .4);
      leaf.translate(0, .55, 0);
      parts.push(painted(leaf, i % 2 ? 0x438747 : 0x62a655));
    }
  }
  const merged = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  if (!merged) throw new Error(`Cannot assemble ${layer} foliage`);
  merged.computeBoundingSphere();
  return merged;
}

export interface JungleWorldParts { group: Group; setPreset: (preset: string) => void; update: (time: number) => void }

export function buildJungleWorld(plants: readonly JunglePlant[], preset: string): JungleWorldParts {
  const group = new Group(); group.name = 'jungle-forest';
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, flatShading: true });
  const windTime = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.uJungleWindTime = windTime;
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nuniform float uJungleWindTime;');
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       float windHeight = clamp((transformed.y - 3.0) / 11.0, 0.0, 1.0);
       transformed.x += sin(uJungleWindTime * 1.25 + instanceMatrix[3].x * 0.13 + transformed.y * 0.38) * windHeight * 0.12;
       transformed.z += cos(uJungleWindTime * 0.95 + instanceMatrix[3].z * 0.11 + transformed.y * 0.32) * windHeight * 0.08;`);
  };
  material.customProgramCacheKey = () => 'jungle-wind-v1';
  const geometries = new Map<string, BufferGeometry>();
  const buckets = new Map<string, JunglePlant[]>();
  for (const plant of plants) {
    const key = `${plant.chunk}/${plant.layer}/${plant.variant}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(plant); buckets.set(key, bucket);
  }
  const meshes: { mesh: InstancedMesh; plants: JunglePlant[] }[] = [];
  const matrix = new Matrix4(), quaternion = new Quaternion();
  const position = new Vector3(), scale = new Vector3();
  for (const [key, bucket] of buckets) {
    const [, layer, variantText] = key.split('/');
    const variant = Number(variantText), geometryKey = `${layer}/${variant}`;
    let geometry = geometries.get(geometryKey);
    if (!geometry) { geometry = foliageGeometry(layer as JungleLayer, variant); geometries.set(geometryKey, geometry); }
    // The prefix count changes with the preset, while each plant keeps its transform.
    bucket.sort((a, b) => Number(!junglePlantVisible(a, 'ligero')) - Number(!junglePlantVisible(b, 'ligero'))
      || Number(!junglePlantVisible(a, 'estandar')) - Number(!junglePlantVisible(b, 'estandar')) || a.id - b.id);
    const mesh = new InstancedMesh(geometry, material, bucket.length);
    mesh.name = `foliage-${key}`;
    mesh.frustumCulled = true;
    for (let i = 0; i < bucket.length; i++) {
      const plant = bucket[i];
      position.set(plant.x, plant.y, plant.z);
      quaternion.setFromAxisAngle(axis, plant.rotation);
      scale.setScalar(plant.scale);
      mesh.setMatrixAt(i, matrix.compose(position, quaternion, scale));
      mesh.setColorAt(i, new Color(forestTints[plant.color]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere(); mesh.computeBoundingBox();
    group.add(mesh); meshes.push({ mesh, plants: bucket });
  }
  const setPreset = (id: string): void => {
    for (const { mesh, plants: bucket } of meshes) {
      mesh.count = bucket.filter(plant => junglePlantVisible(plant, id)).length;
      mesh.visible = mesh.count > 0;
    }
  };
  setPreset(preset);
  return { group, setPreset, update: time => { windTime.value = time; } };
}
