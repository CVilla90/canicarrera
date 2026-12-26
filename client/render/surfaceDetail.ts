/**
 * What tracks and scenery are made of, per tier, on the materials they already have.
 *
 *   - Low: the plain palette colour.
 *   - Mid: grain, relief and large colour patches, computed in the shader.
 *   - High: the same patches plus photo-scanned surfaces (`surfaceTextures.ts`).
 *
 * The palette stays in charge. A photo contributes its light and dark, its relief
 * and a share of its hue, scaled around its own average, so a jungle floor stays
 * the jungle's green instead of becoming whatever was photographed.
 *
 * Only shading changes. Marble contact, clearances and race results never see it.
 */
import { Color, Material, Mesh, MeshStandardMaterial, Texture, Vector3, Vector4, type Object3D } from 'three';
import type { PaletteName } from '@shared/spec.ts';
import { NOISE_GLSL, noiseTexture } from './noiseTexture.ts';
import { loadSurface, SURFACE_MEAN, surfaceIfReady, type SurfaceName } from './surfaceTextures.ts';

interface Layer {
  photo: SurfaceName;
  /** Metres one copy of the photo covers. */
  metres: number;
  /** Share of the photo's own hue, 0-1. */
  hue: number;
  /** Strength of the photo's relief. */
  relief: number;
}
interface Surface extends Layer {
  /** Mid's grain: cells per metre and bump height in metres. */
  grain: number;
  bump: number;
  /** Map along the mesh's own UVs (metres along the track, metres across). */
  uv?: boolean;
  /** What shows through where the ground is steep, and its colour. */
  cliff?: Layer & { tint: number };
  /** How flat ground must be to keep its soil, as the up component of its normal. */
  steep?: number;
  /** Contrast of the horizontal layers in cut rock. */
  strata?: number;
  /** Large patches of other colours, so land is not one flat tone. */
  patches?: readonly [number, number];
  /** The second layer is chosen by the mesh's own `aBlend`, not by steepness, and keeps its colour. */
  blend?: boolean;
}

const ROCK: Layer = { photo: 'rock', metres: 5.5, hue: .35, relief: 1.1 };
const SURFACES = {
  stone: { ...ROCK, grain: 3.8, bump: .018 },
  bark: { photo: 'bark', metres: 1.7, hue: .5, relief: 1.2, grain: 7, bump: .012 },
  logBark: { photo: 'bark', metres: 1.9, hue: .5, relief: 1.3, grain: 7, bump: .012, uv: true },
  wood: { photo: 'wood', metres: 2.2, hue: .12, relief: .5, grain: 10, bump: .007 },
  logWood: { photo: 'wood', metres: 2.4, hue: .1, relief: .45, grain: 10, bump: .007, uv: true },
  asphalt: { photo: 'asphalt', metres: 1.6, hue: .3, relief: .55, grain: 22, bump: .003 },
  gravel: { photo: 'gravel', metres: 1.5, hue: .3, relief: .8, grain: 16, bump: .006 },
  packedSand: { photo: 'sand', metres: 2.2, hue: .25, relief: .5, grain: 12, bump: .004 },
  packedSnow: { photo: 'snow', metres: 5, hue: .1, relief: .3, grain: 9, bump: .004 },
  sand: { photo: 'sand', metres: 6, hue: .25, relief: 1, grain: 7, bump: .008 },
  jungleFloor: { photo: 'forest', metres: 8, hue: .5, relief: 1.2, grain: 4.5, bump: .012,
    cliff: { ...ROCK, tint: 0x6f6a58 }, patches: [0x77693a, 0x2c5526] },
  dunes: { photo: 'sand', metres: 7, hue: .25, relief: 1.1, grain: 7, bump: .01,
    steep: .86, strata: .42, cliff: { ...ROCK, metres: 8, tint: 0xb0703f }, patches: [0xd9ab6c, 0xa9743f] },
  // A dune is sand all the way: its steep side is not a cliff.
  drift: { photo: 'sand', metres: 7, hue: .22, relief: 1.1, grain: 7, bump: .01 },
  snowfield: { photo: 'snow', metres: 11, hue: .1, relief: .7, grain: 5, bump: .007,
    steep: .68, cliff: { ...ROCK, hue: .05, tint: 0x8698a8 }, patches: [0xc3dcec, 0x8fb4cc] },
  ash: { ...ROCK, metres: 7, hue: .1, grain: 3.8, bump: .02,
    cliff: { ...ROCK, metres: 9, hue: .1, relief: 1.3, tint: 0x3b3438 }, patches: [0x6e6262, 0x3d3639] },
  meadow: { photo: 'grass', metres: 4.2, hue: .22, relief: .9, grain: 9, bump: .008,
    cliff: { ...ROCK, tint: 0x7c7358 }, patches: [0x7c8a4c, 0x4c6b38] },
  // The Dark Forest. Its meshes carry their own shade, so tints stay close to white.
  darkFloor: { photo: 'forest', metres: 6.5, hue: .55, relief: 1.5, grain: 4.5, bump: .02,
    steep: .74, cliff: { ...ROCK, metres: 7, hue: .2, relief: 1.3, tint: 0x3f4238 }, patches: [0x3a2c1c, 0x2c4220] },
  darkBark: { photo: 'bark', metres: 2.6, hue: .4, relief: 1.6, grain: 4, bump: .03 },
  darkStone: { ...ROCK, metres: 3.4, hue: .08, relief: 1.3, grain: 5, bump: .02 },
  darkCave: { ...ROCK, metres: 6.5, hue: .22, relief: 1.7, grain: 2.2, bump: .05 },
  darkTimber: { photo: 'wood', metres: 1.8, hue: .3, relief: .9, grain: 9, bump: .008 },
  trackWoodMud: { photo: 'wood', metres: 2.4, hue: .1, relief: .5, grain: 9, bump: .008, uv: true, blend: true, cliff: { photo: 'forest', metres: 2.6, hue: .35, relief: 1.1, tint: 0xffffff } },
  trackMudStone: { photo: 'forest', metres: 2.6, hue: .35, relief: 1.1, grain: 8, bump: .012, uv: true, blend: true, cliff: { ...ROCK, metres: 2.8, hue: .08, relief: .9, tint: 0xffffff } },
  trackStoneRock: { ...ROCK, metres: 2.8, hue: .08, relief: .9, grain: 8, bump: .012, uv: true, blend: true, cliff: { ...ROCK, metres: 4.2, hue: .3, relief: 1.4, tint: 0xffffff } },
  ridgeWoodMud: { photo: 'bark', metres: 2, hue: .5, relief: 1.5, grain: 6, bump: .02, blend: true, cliff: { photo: 'forest', metres: 4, hue: .5, relief: 1.6, tint: 0xffffff } },
  ridgeMudStone: { photo: 'forest', metres: 4, hue: .5, relief: 1.6, grain: 5, bump: .02, blend: true, cliff: { ...ROCK, metres: 3.4, hue: .08, relief: 1.2, tint: 0xffffff } },
  ridgeStoneRock: { ...ROCK, metres: 3.4, hue: .08, relief: 1.2, grain: 5, bump: .02, blend: true, cliff: { ...ROCK, metres: 5.5, hue: .22, relief: 1.7, tint: 0xffffff } },
} as const satisfies Record<string, Surface>;
type SurfaceKey = keyof typeof SURFACES;

const GROUND: Partial<Record<PaletteName, SurfaceKey>> = {
  jungla: 'jungleFloor', selvaoscura: 'darkFloor', desierto: 'dunes', glaciar: 'snowfield', magma: 'ash', grandprix: 'meadow' };

interface Handles {
  level: { value: number };
  photos: { surface: SurfaceName; color: { value: Texture | null }; relief: { value: Texture | null } }[];
}
const handles = new WeakMap<Material, Handles>();

const f = (value: number): string => value.toFixed(4);

function detail(material: MeshStandardMaterial, key: SurfaceKey): void {
  if (material.userData.surfaceDetail) return;
  const surface: Surface = SURFACES[key], cliff = surface.cliff;
  const layers: Layer[] = cliff ? [surface, cliff] : [surface];
  const state: Handles = { level: { value: 1 },
    photos: layers.map((layer) => ({ surface: layer.photo, color: { value: null }, relief: { value: null } })) };
  handles.set(material, state);
  material.userData.surfaceDetail = state.level;
  const mean = layers.map((layer) => ({ value: new Vector4(...SURFACE_MEAN[layer.photo]) }));
  const tint = (hex: number) => { const c = new Color(hex); return { value: new Vector3(c.r, c.g, c.b) }; };
  const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey();

  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uSurfaceLevel = state.level;
    shader.uniforms.uNoise = { value: noiseTexture() };
    state.photos.forEach((photo, i) => {
      shader.uniforms[`uPhoto${i}`] = photo.color; shader.uniforms[`uRelief${i}`] = photo.relief;
      shader.uniforms[`uMean${i}`] = mean[i];
    });
    if (cliff && !surface.blend) shader.uniforms.uCliffTint = tint(cliff.tint);
    if (surface.patches) { shader.uniforms.uPatchA = tint(surface.patches[0]); shader.uniforms.uPatchB = tint(surface.patches[1]); }

    shader.vertexShader = `varying vec3 vDetailPosition; varying vec3 vDetailNormal; varying vec2 vDetailUv;\n${surface.blend ? 'attribute float aBlend; varying float vBlend;\n' : ''}`
      + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        mat4 detailMatrix = modelMatrix;
        #ifdef USE_INSTANCING
          detailMatrix = modelMatrix * instanceMatrix;
        #endif
        vDetailPosition = (detailMatrix * vec4(position, 1.)).xyz;
        vDetailNormal = mat3(detailMatrix) * objectNormal;
        vDetailUv = ${surface.uv ? 'uv.yx' : 'vec2(0.)'}; ${surface.blend ? 'vBlend = aBlend;' : ''}`);

    shader.fragmentShader = /* glsl */ `
      varying vec3 vDetailPosition; varying vec3 vDetailNormal; varying vec2 vDetailUv;
      uniform float uSurfaceLevel; ${surface.blend ? 'varying float vBlend;' : ''}
      ${layers.map((_, i) => `uniform sampler2D uPhoto${i}, uRelief${i}; uniform vec4 uMean${i};`).join('\n')}
      ${cliff && !surface.blend ? 'uniform vec3 uCliffTint;' : ''} ${surface.patches ? 'uniform vec3 uPatchA, uPatchB;' : ''}
      uniform sampler2D uNoise;
      ${NOISE_GLSL}
      vec3 detailBump = vec3(0.); float detailRough = 0.;
      // Two sizes of the same photo: the second hides the repeats of the first.
      // Slopes are passed in because these reads sit behind branches.
      vec3 detailPhoto(sampler2D map, vec2 uv, vec2 dx, vec2 dy) {
        return mix(textureGrad(map, uv, dx, dy).rgb, textureGrad(map, uv.yx * .31 + .37, dx.yx * .31, dy.yx * .31).rgb, .38);
      }
      // Three projections, but most ground only ever faces one of them.
      void detailBox(sampler2D map, sampler2D reliefMap, vec3 p, vec3 dx, vec3 dy, vec3 blend, out vec3 photo, out vec3 bump, out float rough) {
        photo = bump = vec3(0.); rough = 0.; vec3 r;
        if (blend.x > .03) { photo += detailPhoto(map, p.zy, dx.zy, dy.zy) * blend.x; r = textureGrad(reliefMap, p.zy, dx.zy, dy.zy).rgb; bump += vec3(0., r.y * 2. - 1., r.x * 2. - 1.) * blend.x; rough += r.z * blend.x; }
        if (blend.y > .03) { photo += detailPhoto(map, p.xz, dx.xz, dy.xz) * blend.y; r = textureGrad(reliefMap, p.xz, dx.xz, dy.xz).rgb; bump += vec3(r.x * 2. - 1., 0., r.y * 2. - 1.) * blend.y; rough += r.z * blend.y; }
        if (blend.z > .03) { photo += detailPhoto(map, p.xy, dx.xy, dy.xy) * blend.z; r = textureGrad(reliefMap, p.xy, dx.xy, dy.xy).rgb; bump += vec3(r.x * 2. - 1., r.y * 2. - 1., 0.) * blend.z; rough += r.z * blend.z; }
      }
      vec3 detailTone(vec3 base, vec3 photo, vec3 average, float hue) {
        const vec3 LUMA = vec3(.2126, .7152, .0722);
        // Steeper than the photo: averaged over a pixel from 15 m up, most of its contrast is gone.
        float light = pow(max(dot(photo, LUMA) / dot(average, LUMA), 1e-3), 1.45);
        return mix(base * light, photo / max(dot(photo, LUMA), 1e-3) * dot(base, LUMA) * light, hue);
      }
    ` + shader.fragmentShader;

    const sample = (i: number, layer: Layer): string => surface.uv ? /* glsl */ `
        vec2 uv${i} = vDetailUv / ${f(layer.metres)};
        vec3 photo${i} = detailPhoto(uPhoto${i}, uv${i}, d1 / ${f(layer.metres)}, d2 / ${f(layer.metres)});
        vec3 relief${i} = textureGrad(uRelief${i}, uv${i}, d1 / ${f(layer.metres)}, d2 / ${f(layer.metres)}).rgb; float rough${i} = relief${i}.z;
        // Tangent frame from how the UVs run across the surface.
        vec3 tangent = detailDx * d2.y - detailDy * d1.y, across = detailDy * d1.x - detailDx * d2.x;
        float span = max(dot(tangent, tangent), dot(across, across));
        vec3 bump${i} = span > 1e-12 ? (tangent * (relief${i}.x * 2. - 1.) + across * (relief${i}.y * 2. - 1.)) / sqrt(span) : vec3(0.);
      ` : /* glsl */ `
        vec3 photo${i}, bump${i}; float rough${i};
        detailBox(uPhoto${i}, uRelief${i}, vDetailPosition / ${f(layer.metres)}, detailDx / ${f(layer.metres)}, detailDy / ${f(layer.metres)}, blend, photo${i}, bump${i}, rough${i});
      `;

    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      float surfaceGrain = .5, surfaceHeight = 0.;
      vec3 detailDx = dFdx(vDetailPosition), detailDy = dFdy(vDetailPosition); vec2 d1 = dFdx(vDetailUv), d2 = dFdy(vDetailUv);
      if (uSurfaceLevel > .5) {
        vec3 detailUp = normalize(vDetailNormal);
        float broad = detailNoise(vDetailPosition * .38);
        ${surface.patches ? /* glsl */ `
          float land = detailNoise(vDetailPosition * .045) * .65 + detailNoise(vDetailPosition * .13 + 9.) * .35;
          diffuseColor.rgb = mix(diffuseColor.rgb, uPatchA, smoothstep(.5, .74, land) * .6);
          diffuseColor.rgb = mix(diffuseColor.rgb, uPatchB, smoothstep(.5, .26, land) * .6);` : ''}
        ${surface.blend ? /* glsl */ `
          // Two materials meeting: the seam wanders instead of running straight across the track.
          float ragged = detailNoise(vDetailPosition * 1.3) * .6 + broad * .4;
          float steep = smoothstep(.36, .64, vBlend + (ragged - .5) * .9 * (1. - abs(vBlend * 2. - 1.)));
          vec3 cliffColor = diffuseColor.rgb * (.85 + .3 * broad);` : ''}
        ${cliff && !surface.blend ? /* glsl */ `
          // Steep land sheds its soil. The noise keeps the border from being a contour line.
          float ragged = detailNoise(vDetailPosition * 1.1) * .6 + broad * .4;
          float steep = smoothstep(${f(surface.steep ?? .78)}, ${f((surface.steep ?? .78) - .12)}, abs(detailUp.y) + (ragged - .5) * .26);
          // Layers laid down flat, seen in section.
          float strata = detailNoise(vec3(vDetailPosition.x * .06, vDetailPosition.y * 1.7, vDetailPosition.z * .06));
          vec3 cliffColor = uCliffTint * (${f(.86 - (surface.strata ?? .08) / 2)} + .3 * broad + ${f(surface.strata ?? .08)} * strata);` : ''}
        if (uSurfaceLevel > 1.5) {
          vec3 blend = pow(abs(detailUp), vec3(5.)); blend /= blend.x + blend.y + blend.z; blend *= step(vec3(.03), blend); blend /= blend.x + blend.y + blend.z;
          ${sample(0, surface)}
          diffuseColor.rgb = detailTone(diffuseColor.rgb, photo0, uMean0.rgb, ${f(surface.hue)});
          detailBump = bump0 * ${f(surface.relief)}; detailRough = (rough0 - uMean0.a) * .9;
          ${cliff ? /* glsl */ `if (steep > .001) {
            ${sample(1, cliff)}
            diffuseColor.rgb = mix(diffuseColor.rgb, detailTone(cliffColor, photo1, uMean1.rgb, ${f(cliff.hue)}), steep);
            detailBump = mix(detailBump, bump1 * ${f(cliff.relief)}, steep); detailRough = mix(detailRough, (rough1 - uMean1.a) * .9, steep);
          }` : ''}
          diffuseColor.rgb *= .9 + .2 * broad;
        } else {
          ${cliff ? 'diffuseColor.rgb = mix(diffuseColor.rgb, cliffColor, steep);' : ''}
          vec3 detailP = ${surface.uv ? 'vec3(vDetailUv.x, vDetailUv.y * .15, 0.)' : 'vDetailPosition'} * ${f(surface.grain)};
          // Fade fine grain before it becomes subpixel sparkle on distant terrain.
          float detailFade = 1. - smoothstep(.35, 1.5, length(fwidth(detailP)));
          surfaceGrain = mix(.5, detailNoise(detailP), detailFade);
          diffuseColor.rgb *= .88 + .16 * broad + .16 * surfaceGrain;
          surfaceHeight = (surfaceGrain - .5) * ${f(surface.bump)};
        }
      }
    `).replace('#include <roughnessmap_fragment>', /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (surfaceGrain - .5) * .13 + detailRough, .08, 1.);
    `).replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      // Relief changes shading only; physical contact stays exact.
      if (uSurfaceLevel > 1.5) {
        vec3 lean = (viewMatrix * vec4(detailBump, 0.)).xyz;
        normal = normalize(normal + lean - normal * min(dot(lean, normal), 0.));
      } else {
        vec3 detailVx = dFdx(-vViewPosition), detailVy = dFdy(-vViewPosition);
        vec3 detailR1 = cross(detailVy, normal), detailR2 = cross(normal, detailVx);
        float detailDet = dot(detailVx, detailR1);
        vec3 detailGradient = dFdx(surfaceHeight)*detailR1 + dFdy(surfaceHeight)*detailR2;
        if (abs(detailDet) > 1e-10)
          normal = normalize(abs(detailDet)*normal - sign(detailDet)*detailGradient);
      }
    `);
  };
  material.customProgramCacheKey = () => `${cacheKey}:surface-detail-v4:${key}`;
  material.needsUpdate = true;
}

const DARK: readonly [RegExp, SurfaceKey][] = [[/^dark-trunk/, 'darkBark'], [/^dark-(temple|gate|stone|head|torch)/, 'darkStone'],
  [/^dark-(cave|spikes)/, 'darkCave'], [/^dark-timber/, 'darkTimber']];

function surfaceFor(name: string, world: PaletteName): SurfaceKey | undefined {
  if (name.startsWith('dark-')) return /^dark-track:(\w+)/.exec(name)?.[1] as SurfaceKey | undefined ?? DARK.find(([part]) => part.test(name))?.[1];
  if (/terrain-ground|graph-all-edge-terrain|gp-graded-earth|gp-connected-verge/.test(name)) return GROUND[world];
  if (/railway-running-bed|railway-ballast/.test(name)) return world === 'desierto' ? 'packedSand' : 'gravel';
  if (/asphalt/.test(name)) return 'asphalt';
  if (/log-light|log-cut/.test(name)) return 'logWood';
  if (/log-dark/.test(name)) return 'logBark';
  if (/log-bark/.test(name)) return 'bark';
  if (/timber|trestle|bridge-/.test(name)) return 'wood';
  if (/^road-edge:/.test(name)) return ({ jungla: 'wood', grandprix: 'asphalt', desierto: 'packedSand', glaciar: 'packedSnow', magma: 'stone' } as Partial<Record<PaletteName, SurfaceKey>>)[world];
  if (/magma-rock|magma-surface-channel|fork-rock-shell/.test(name)) return 'stone';
  if (/glaciar-surface-channel/.test(name)) return 'packedSnow';
  if (/graph-props-dunes|scenery-dunes/.test(name)) return 'drift';
  if (/^life-crag/.test(name)) return 'stone';
  if (/-with-passage/.test(name)) return GROUND[world]; // grown over by whatever covers the land
  if (/mountain-with-passage|ridge-with-passage|volcano-crater-\d|mine-interior|ruin-|props-basalt|scenery-basalt|cliff|bank-stones|scenery-stone/.test(name)) return 'stone';
  return undefined;
}

/** Deliberately targets authored scenery and track surfaces, leaving actors and effects alone. */
export function improveSceneSurfaces(root: Object3D, world: PaletteName): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const key = surfaceFor(object.name, world);
    if (!key) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof MeshStandardMaterial && !material.transparent && (!material.vertexColors || /^(gp|dark|life-crag)-/.test(object.name))) detail(material, key);
    }
  });
}

function eachDetailed(root: Object3D, visit: (state: Handles) => void): void {
  const seen = new Set<Handles>();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      const state = handles.get(material);
      if (state && !seen.has(state)) { seen.add(state); visit(state); }
    }
  });
}

/** 0 plain, 1 procedural, 2 photos where they have arrived. The same material survives tier switches. */
export function setSurfaceDetail(root: Object3D, level: 0 | 1 | 2): void {
  eachDetailed(root, (state) => {
    let photos = level === 2;
    if (photos) for (const photo of state.photos) {
      const maps = surfaceIfReady(photo.surface);
      if (!maps) { photos = false; break; }
      photo.color.value = maps.color; photo.relief.value = maps.relief;
    }
    state.level.value = level === 2 && !photos ? 1 : level;
  });
}

/** Downloads whatever this scene's surfaces are missing. Never rejects. */
export async function loadSceneSurfaces(root: Object3D): Promise<void> {
  const names = new Set<SurfaceName>();
  eachDetailed(root, (state) => state.photos.forEach((photo) => names.add(photo.surface)));
  await Promise.all([...names].map(loadSurface));
}
