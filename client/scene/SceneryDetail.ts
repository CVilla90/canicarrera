/**
 * Mid and High scenery, laid over the worlds that `World` and `GraphWorld` build.
 *
 * Those builders own what exists and where. This module only decides how finely
 * it is drawn: it swaps the flat-triangle plants, dunes, shards and basalt for
 * the models in `SceneryModels`, and adds ground cover. Low gets the original
 * meshes back untouched, and never builds any of this.
 */
import { BufferGeometry, Color, DoubleSide, Group, InstancedMesh, Material, Matrix4, Mesh, MeshLambertMaterial, MeshStandardMaterial, Quaternion,
  Vector3, type Object3D } from 'three';
import type { Palette } from '@shared/palette.ts';
import { leafAtlas } from '../render/leafAtlas.ts';
import { JUNGLE_CHUNK_SIZE, type JungleLayer } from './JungleLayout.ts';
import { buildCoverLayer, coverLayers, type CoverKind, type CoverPlant, type CoverSite } from './GroundCoverLayout.ts';
import { coverGeometry, plantGeometry, propModel, type Detail } from './SceneryModels.ts';

const PLANTS: ReadonlySet<CoverKind> = new Set(['tree', 'oak', 'shrub', 'fern', 'tuft', 'scrub']);
/** Metres from the course where a tree drops to the next simpler model. */
const TREE_STEPS = { near: 34, middle: 84 } as const;
const COVER_CHUNK = 56;

interface Original { mesh: InstancedMesh; geometry: BufferGeometry; material: Material | Material[] }
interface CoverMesh { mesh: InstancedMesh; mid: number; high: number }

export class SceneryDetail {
  /** Added next to the world, so tearing down one never frees the other's meshes. */
  readonly group = new Group();
  private detail: Detail = 0;
  private readonly time = { value: 0 };
  private readonly models = new Map<string, BufferGeometry>();
  private readonly originals: Original[] = [];
  /** Lambert: a forest covers the screen several times over, and leaves have no reflections to lose. */
  private foliage: MeshLambertMaterial | null = null;
  private ice: MeshStandardMaterial | null = null;
  private stone: MeshStandardMaterial | null = null;
  private cover: CoverMesh[] | null = null;

  constructor(private readonly palette: Palette, private readonly seed: string, world: Object3D, private readonly site: CoverSite | null) {
    this.group.name = 'scenery-detail';
    world.traverse((object) => {
      if (object instanceof InstancedMesh && /^(foliage-|scenery-|graph-props-)/.test(object.name))
        this.originals.push({ mesh: object, geometry: object.geometry, material: object.material });
    });
  }

  update(time: number): void { this.time.value = time; }

  setDetail(detail: Detail): void {
    if (detail === this.detail) return;
    this.detail = detail;
    for (const original of this.originals) {
      const { mesh } = original, upgrade = detail ? this.upgradeFor(mesh.name, detail) : null;
      mesh.geometry = upgrade?.geometry ?? original.geometry; mesh.material = upgrade?.material ?? original.material;
    }
    if (detail && !this.cover) this.cover = this.buildCover();
    for (const part of this.cover ?? []) {
      part.mesh.count = detail === 2 ? part.high : detail === 1 ? part.mid : 0; part.mesh.visible = part.mesh.count > 0;
      const [, kind, variant, range] = part.mesh.name.split('/');
      if (detail) part.mesh.geometry = this.coverModel(kind as CoverKind, Number(variant), range === 'far' ? 0 : range === 'middle' ? 1 : detail);
    }
  }

  private upgradeFor(name: string, detail: Detail): { geometry: BufferGeometry; material: Material } | null {
    const plant = /^foliage-[^/]*\/(\w+)\/(\d)$/.exec(name);
    if (plant) return { geometry: this.plant(plant[1] as JungleLayer, Number(plant[2]), detail), material: this.foliageMaterial() };
    const model = this.model(`prop:${this.palette.props}:${detail}`, () => propModel(this.palette.props, detail));
    if (!model) return null;
    return { geometry: model, material: this.palette.props === 'shards' ? this.iceMaterial()
      : this.originals.find((o) => o.mesh.name === name)!.material as Material };
  }

  private model(key: string, build: () => BufferGeometry | null): BufferGeometry | null {
    let g = this.models.get(key) ?? null;
    if (!g) { g = build(); if (g) this.models.set(key, g); }
    return g;
  }
  private plant(layer: JungleLayer, variant: number, detail: Detail): BufferGeometry {
    return this.model(`plant:${layer}:${variant}:${detail}`, () => plantGeometry(layer, variant, detail))!; }
  private coverModel(kind: CoverKind, variant: number, detail: Detail): BufferGeometry {
    return kind === 'tree' ? this.plant('canopy', variant, detail) : this.model(`cover:${kind}:${variant}:${detail}`, () => coverGeometry(kind, variant, detail))!; }

  private buildCover(): CoverMesh[] {
    if (!this.site) return [];
    const parts: CoverMesh[] = [], matrix = new Matrix4(), q = new Quaternion(), p = new Vector3(), s = new Vector3(), up = new Vector3(0, 1, 0), color = new Color();
    for (const layer of coverLayers(this.palette.name)) {
      const buckets = new Map<string, CoverPlant[]>(), tree = layer.kind === 'tree' || layer.kind === 'oak', chunk = tree ? COVER_CHUNK : JUNGLE_CHUNK_SIZE;
      for (const plant of buildCoverLayer(this.site, layer, this.seed)) {
        const range = !tree || plant.distance < TREE_STEPS.near ? 'near' : plant.distance < TREE_STEPS.middle ? 'middle' : 'far';
        const key = `cover:${Math.floor(plant.x / chunk)}:${Math.floor(plant.z / chunk)}/${layer.kind}/${range === 'near' ? plant.variant : plant.variant % 2}/${range}`;
        const bucket = buckets.get(key); if (bucket) bucket.push(plant); else buckets.set(key, [plant]);
      }
      const material = PLANTS.has(layer.kind) ? this.foliageMaterial() : layer.kind === 'crystals' ? this.iceMaterial() : this.stoneMaterial();
      for (const [key, plants] of buckets) {
        const [, kind, variant] = key.split('/');
        const mesh = new InstancedMesh(this.coverModel(kind as CoverKind, Number(variant), 1), material, plants.length);
        mesh.name = kind === 'rock' ? key.replace('cover:', 'scenery-stone:') : key;
        plants.forEach((plant, i) => {
          q.setFromAxisAngle(up, plant.rotation); p.set(plant.x, plant.y - (kind === 'rock' ? plant.scale * .12 : 0), plant.z);
          const squash = kind === 'rock' ? .62 + .3 * plant.rank : 1;
          mesh.setMatrixAt(i, matrix.compose(p, q, s.set(plant.scale, plant.scale * squash, plant.scale))); mesh.setColorAt(i, color.setHex(plant.tint));
        });
        mesh.computeBoundingSphere(); mesh.computeBoundingBox();
        // A leaf's shadow on grass is invisible from the track; a tree's is not.
        mesh.userData.castsShadow = tree || kind === 'shrub' || kind === 'crystals' || kind === 'rock';
        this.group.add(mesh); parts.push({ mesh, high: plants.length, mid: plants.filter((plant) => plant.rank < layer.mid).length });
      }
    }
    return parts;
  }

  private foliageMaterial(): MeshLambertMaterial {
    if (this.foliage) return this.foliage;
    const material = new MeshLambertMaterial({ color: new Color(1.35, 1.35, 1.35), map: leafAtlas(), vertexColors: true,
      alphaTest: .42, alphaToCoverage: true, side: DoubleSide });
    material.name = 'foliage-detail';
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uWind = this.time;
      shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          float sway = clamp(transformed.y / 11., 0., 1.);
          vec2 gust = vec2(sin(uWind * 1.25 + instanceMatrix[3].x * .13 + transformed.y * .38), cos(uWind * .95 + instanceMatrix[3].z * .11 + transformed.y * .32));
          transformed.xz += gust * sway * .12;
          // Leaves flutter faster than branches sway.
          transformed.xz += sin(uWind * 3.1 + dot(position, vec3(5.1, 3.7, 4.3)) + instanceMatrix[3].x) * .018 * min(transformed.y, 1.);
        #endif`);
      shader.fragmentShader = shader.fragmentShader
        // Cards borrow the crown's normal, so both faces are lit the same way.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
        .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
            // Sun shining through leaves towards the viewer.
            float through = pow(saturate(dot(-geometryViewDir, directionalLights[0].direction)), 3.);
            reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * through * .16;
          #endif`);
    };
    material.customProgramCacheKey = () => 'foliage-detail-v2';
    return this.foliage = material;
  }

  private stoneMaterial(): MeshStandardMaterial {
    return this.stone ??= new MeshStandardMaterial({ color: 0xffffff, roughness: .95, metalness: 0 });
  }

  /** Clear at a glancing angle, deep blue inside, with frozen cracks. */
  private iceMaterial(): MeshStandardMaterial {
    if (this.ice) return this.ice;
    const material = new MeshStandardMaterial({ color: 0xa9d3ea, roughness: .17, metalness: 0, envMapIntensity: 1.5, flatShading: true });
    material.onBeforeCompile = (shader) => {
      shader.vertexShader = 'varying vec3 vIce;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vIce = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz;
        #else
          vIce = (modelMatrix * vec4(position, 1.)).xyz;
        #endif`);
      shader.fragmentShader = /* glsl */ `varying vec3 vIce;
        float iceHash(vec3 p) { p = fract(p * .1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
        float iceNoise(vec3 p) { vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
          return mix(mix(mix(iceHash(i), iceHash(i+vec3(1,0,0)), f.x), mix(iceHash(i+vec3(0,1,0)), iceHash(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(iceHash(i+vec3(0,0,1)), iceHash(i+vec3(1,0,1)), f.x), mix(iceHash(i+vec3(0,1,1)), iceHash(i+vec3(1,1,1)), f.x), f.y), f.z); }
      ` + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
          // Look a little way in: cracks sit under the surface and slide as the camera moves.
          vec3 iceEye = normalize(cameraPosition - vIce), iceIn = vIce - iceEye * .35;
          float veil = iceNoise(iceIn * vec3(.9, .35, .9)), crack = smoothstep(.62, .95, veil) * (1. - smoothstep(0., .03, abs(iceNoise(iceIn * vec3(.8, .45, .8) + 7.) - .5)));
          diffuseColor.rgb = mix(diffuseColor.rgb * vec3(.42, .66, .82), diffuseColor.rgb * 1.2, veil) + crack * .22;`)
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          float iceEdge = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 2.5);
          totalEmissiveRadiance += vec3(.16, .34, .46) * (iceEdge * .5 + (1. - veil) * .1);`);
    };
    material.customProgramCacheKey = () => 'ice-detail-v1';
    return this.ice = material;
  }

  dispose(): void {
    // Hand the originals back first: the world frees what its own meshes hold.
    for (const { mesh, geometry, material } of this.originals) { mesh.geometry = geometry; mesh.material = material; }
    this.group.traverse((object) => { if (object instanceof Mesh && object instanceof InstancedMesh) object.dispose(); });
    this.models.forEach((g) => g.dispose()); this.foliage?.dispose(); this.ice?.dispose(); this.stone?.dispose();
    this.models.clear(); this.group.clear(); this.cover = null; this.foliage = this.ice = this.stone = null;
  }
}
