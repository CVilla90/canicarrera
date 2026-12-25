/** Leaves for Mid and High: cards cut out of the painted sheet, moving in the wind. */
import { Color, DoubleSide, MeshLambertMaterial } from 'three';
import { leafAtlas } from './leafAtlas.ts';

/**
 * Lambert, because a forest covers the screen several times over and leaves have
 * no reflections to lose. `brightness` lifts the painted sheet, which is pale but
 * still darkens every tint it multiplies.
 */
export function foliageMaterial(wind: { value: number }, brightness = 1.35): MeshLambertMaterial {
  const material = new MeshLambertMaterial({ color: new Color(brightness, brightness, brightness), map: leafAtlas(), vertexColors: true,
    alphaTest: .42, alphaToCoverage: true, side: DoubleSide });
  material.name = 'foliage-detail';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWind = wind;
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
  return material;
}
