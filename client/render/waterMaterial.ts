/**
 * River and waterfall surface.
 *
 * `uv.x` runs bank to bank and `uv.y` counts metres downstream, so ripples and
 * foam travel with the current whichever way the river bends. Clear at the
 * edges, dark in the middle, and mirroring the sky at a low angle: those three
 * things are what tell an eye "water" before any detail does.
 */
import { Color, DoubleSide, MeshStandardMaterial } from 'three';
import { NOISE_GLSL, noiseTexture } from './noiseTexture.ts';

export interface WaterMaterial { material: MeshStandardMaterial; update: (time: number) => void }

export function waterMaterial(kind: 'river' | 'fall', sky: number): WaterMaterial {
  const time = { value: 0 }, fall = kind === 'fall';
  const material = new MeshStandardMaterial({ color: fall ? 0x9fc9c2 : 0x2f5f4c, roughness: fall ? .5 : .12, metalness: 0,
    transparent: true, opacity: 1, depthWrite: !fall, side: DoubleSide, envMapIntensity: 1.1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterTime = time; shader.uniforms.uNoise = { value: noiseTexture() }; shader.uniforms.uWaterSky = { value: new Color(sky) };
    shader.vertexShader = 'varying vec2 vWater; varying vec3 vWaterPosition;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvWater = uv; vWaterPosition = (modelMatrix * vec4(position, 1.)).xyz;');
    shader.fragmentShader = /* glsl */ `varying vec2 vWater; varying vec3 vWaterPosition;
      uniform float uWaterTime; uniform sampler2D uNoise; uniform vec3 uWaterSky;
      ${NOISE_GLSL}
      float waterWave(vec2 p) { return detailNoise(vec3(p.x, 0., p.y)); }
    ` + shader.fragmentShader
      .replace('#include <color_fragment>', fall ? /* glsl */ `#include <color_fragment>
        // Falling water is white threads with gaps, stretched along the drop.
        vec2 fallP = vec2(vWater.x * 9., vWater.y * .55 - uWaterTime * 3.4);
        float threads = waterWave(fallP) * .6 + waterWave(fallP * vec2(2.3, 1.7) + 5.) * .4, edge = min(vWater.x, 1. - vWater.x);
        diffuseColor.rgb = mix(diffuseColor.rgb * .55, vec3(.93, .98, .96), smoothstep(.34, .72, threads));
        diffuseColor.a = (.5 + .5 * smoothstep(.3, .6, threads)) * smoothstep(0., .16, edge);`
      : /* glsl */ `#include <color_fragment>
        vec2 flow = vec2(vWater.x * 5., vWater.y * 1.1 - uWaterTime * 1.5);
        float edge = min(vWater.x, 1. - vWater.x), depthHere = smoothstep(.02, .34, edge);
        float broken = waterWave(flow * vec2(1.7, 1.)) * .55 + waterWave(flow * 2.9 + 3.) * .45;
        float foam = smoothstep(.13, .015, edge + (broken - .5) * .12) * smoothstep(.36, .62, broken)
          + smoothstep(.74, .86, waterWave(flow * vec2(.55, .3) + 9.)) * smoothstep(.45, .7, broken) * .7;
        // Mud shows through the shallows.
        diffuseColor.rgb = mix(vec3(.17, .15, .075), diffuseColor.rgb, depthHere) * (.8 + .4 * broken);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.78, .86, .82), saturate(foam));
        diffuseColor.a = mix(.5, .96, max(depthHere, saturate(foam)));`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${fall ? '' : 'roughnessFactor = mix(roughnessFactor, .8, saturate(foam));'}`)
      .replace('#include <normal_fragment_maps>', fall ? '#include <normal_fragment_maps>' : /* glsl */ `#include <normal_fragment_maps>
        vec2 rippleP = vWaterPosition.xz * 1.5, drift = vec2(uWaterTime * .5, -uWaterTime * .4); const float E = .22;
        float r0 = waterWave(rippleP + drift) + .5 * waterWave(rippleP * 2.7 - drift * 1.6);
        float rx = waterWave(rippleP + drift + vec2(E, 0.)) + .5 * waterWave((rippleP + vec2(E, 0.)) * 2.7 - drift * 1.6);
        float ry = waterWave(rippleP + drift + vec2(0., E)) + .5 * waterWave((rippleP + vec2(0., E)) * 2.7 - drift * 1.6);
        normal = normalize(normal + (viewMatrix * vec4(r0 - rx, 0., r0 - ry, 0.)).xyz * .55);`)
      .replace('#include <emissivemap_fragment>', fall ? '#include <emissivemap_fragment>' : /* glsl */ `#include <emissivemap_fragment>
        // Sky at a low angle. Works on every tier, including the one without an environment map.
        float mirror = pow(1. - saturate(abs(dot(normal, normalize(vViewPosition)))), 4.);
        totalEmissiveRadiance += uWaterSky * mirror * .55 * (1. - saturate(foam));`);
  };
  material.customProgramCacheKey = () => `water-v1:${kind}`;
  return { material, update: (t) => { time.value = t; } };
}
