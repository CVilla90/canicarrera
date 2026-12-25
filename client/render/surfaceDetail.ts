/** Small material upgrade: no displacement, new textures, geometry or draw calls. */
import { Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { PaletteName } from '@shared/spec.ts';

type Surface = 'stone' | 'sand' | 'snow' | 'earth' | 'asphalt' | 'wood';
const SCALE: Record<Surface, number> = { stone: 3.8, sand: 7, snow: 5, earth: 4.5, asphalt: 22, wood: 10 };
const RELIEF: Record<Surface, number> = { stone: .018, sand: .008, snow: .006, earth: .01, asphalt: .003, wood: .007 };

function detail(material: MeshStandardMaterial, surface: Surface): void {
  if (material.userData.surfaceDetail) return;
  const enabled = { value: 1 };
  material.userData.surfaceDetail = enabled;
  const compile = material.onBeforeCompile, cacheKey = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uSurfaceDetail = enabled;
    shader.vertexShader = 'varying vec3 vDetailPosition;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nvDetailPosition = position;');
    shader.fragmentShader = /* glsl */ `
      varying vec3 vDetailPosition;
      uniform float uSurfaceDetail;
      float detailHash(vec3 p) {
        p = fract(p * .1031); p += dot(p, p.yzx + 33.33);
        return fract((p.x + p.y) * p.z);
      }
      float detailNoise(vec3 p) {
        vec3 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(mix(detailHash(i), detailHash(i+vec3(1,0,0)),f.x),
                       mix(detailHash(i+vec3(0,1,0)),detailHash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(detailHash(i+vec3(0,0,1)),detailHash(i+vec3(1,0,1)),f.x),
                       mix(detailHash(i+vec3(0,1,1)),detailHash(i+vec3(1,1,1)),f.x),f.y),f.z);
      }
    ` + shader.fragmentShader;
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      float surfaceGrain = .5;
      float surfaceHeight = 0.;
      if (uSurfaceDetail > .5) {
        vec3 detailP = vDetailPosition * ${SCALE[surface].toFixed(2)};
        ${surface === 'wood' ? 'detailP *= vec3(.15, 1., 2.);' : ''}
        // Fade fine grain before it becomes subpixel sparkle on distant terrain.
        float detailFade = 1. - smoothstep(.35, 1.5, length(fwidth(detailP)));
        surfaceGrain = mix(.5, detailNoise(detailP), detailFade);
        float broad = detailNoise(vDetailPosition * .38);
        diffuseColor.rgb *= .88 + .16 * broad + .12 * surfaceGrain;
        surfaceHeight = (surfaceGrain - .5) * ${RELIEF[surface].toFixed(4)};
      }
    `).replace('#include <roughnessmap_fragment>', /* glsl */ `
      #include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor + (surfaceGrain - .5) * .13, .08, 1.);
    `).replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      // Derivative bump modifies shading only; physical contact stays exact.
      vec3 detailDx = dFdx(-vViewPosition), detailDy = dFdy(-vViewPosition);
      vec3 detailR1 = cross(detailDy, normal), detailR2 = cross(normal, detailDx);
      float detailDet = dot(detailDx, detailR1);
      vec3 detailGradient = dFdx(surfaceHeight)*detailR1 + dFdy(surfaceHeight)*detailR2;
      if (abs(detailDet) > 1e-10)
        normal = normalize(abs(detailDet)*normal - sign(detailDet)*detailGradient);
    `);
  };
  material.customProgramCacheKey = () => `${cacheKey}:surface-detail-v1:${surface}`;
  material.needsUpdate = true;
}

/** Deliberately target authored scenery/track surfaces, leaving actors and effects alone. */
export function improveSceneSurfaces(root: Object3D, world: PaletteName): void {
  const ground: Surface = world === 'desierto' ? 'sand' : world === 'glaciar' ? 'snow' : world === 'magma' ? 'stone' : 'earth';
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    const name = object.name;
    let surface: Surface | undefined;
    if (/terrain-ground|graph-all-edge-terrain|gp-graded-earth|gp-connected-verge/.test(name)) surface = ground;
    else if (/asphalt|railway-running-bed/.test(name)) surface = 'asphalt';
    else if (/mountain-with-passage|ridge-with-passage|volcano-crater-|mine-interior|ruin-wall-stones|graph-props-basalt/.test(name)) surface = 'stone';
    else if (/log-|timber-sleepers|mine-timber/.test(name)) surface = 'wood';
    else if (/^road-edge:/.test(name)) surface = world === 'jungla' ? 'wood' : world === 'grandprix' ? 'asphalt' : ground;
    else if (/magma-rock|fork-rock-shell/.test(name)) surface = 'stone';
    else if (/surface-channel/.test(name)) surface = ground;
    if (!surface) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material instanceof MeshStandardMaterial && !material.transparent) detail(material, surface);
    }
  });
}

/** Light keeps the original shading cost; the same resource survives preset switches. */
export function setSurfaceDetail(root: Object3D, enabled: boolean): void {
  root.traverse(object => {
    if (!(object instanceof Mesh)) return;
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) {
      if (material.userData.surfaceDetail) material.userData.surfaceDetail.value = enabled ? 1 : 0;
    }
  });
}
