/**
 * What High's marbles reflect: the course itself, photographed as they roll.
 *
 * A small panorama is taken from the middle of the leading group every half
 * second of RACE time, and each frame blends the two it falls between. Tying
 * the panoramas to race time instead of to drawn frames is what keeps preview,
 * scrubbing and export identical: moment 12.3 s always blends 12.0 and 12.5.
 *
 * The marbles themselves are left out. A panorama is taken from inside the pack,
 * and one marble filling half of it would smear across every other.
 */
import { CubeCamera, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, MeshPhysicalMaterial, PMREMGenerator, ShaderChunk,
  WebGLCubeRenderTarget, type Object3D, type Scene, type Texture, type Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three';

const STEP = .5;
/** Must equal the size `buildEnvironment` prefilters at: one shader layout reads both. */
const SIZE = 256;
interface Slot { index: number; target: WebGLRenderTarget | null }

export class MarbleProbes {
  readonly uniforms = { uProbeA: { value: null as Texture | null }, uProbeB: { value: null as Texture | null },
    uProbeMix: { value: 0 }, uProbeOn: { value: 0 } };
  private readonly cube = new WebGLCubeRenderTarget(SIZE, { type: HalfFloatType, generateMipmaps: true,
    minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter });
  /** Short sight: at 256 pixels a tree 260 m away is one dot, and there are thousands. */
  private readonly camera = new CubeCamera(.25, 260, this.cube);
  private readonly pmrem: PMREMGenerator;
  private slots: [Slot, Slot] = [{ index: -1, target: null }, { index: -1, target: null }];

  constructor(private readonly renderer: WebGLRenderer) { this.pmrem = new PMREMGenerator(renderer); }

  /**
   * `pose` puts the scenery at a race time and returns where to stand. It runs
   * only when a panorama is missing; the caller poses the real frame afterwards.
   */
  update(time: number, scene: Scene, hidden: readonly (Object3D | null | undefined)[], pose: (time: number) => Vector3): void {
    const index = Math.floor(Math.max(0, time) / STEP);
    const a = this.need(index, index + 1, scene, hidden, pose), b = this.need(index + 1, index, scene, hidden, pose);
    this.uniforms.uProbeA.value = a.target!.texture; this.uniforms.uProbeB.value = b.target!.texture;
    this.uniforms.uProbeMix.value = Math.max(0, time) / STEP - index; this.uniforms.uProbeOn.value = 1;
  }

  private need(index: number, keep: number, scene: Scene, hidden: readonly (Object3D | null | undefined)[], pose: (time: number) => Vector3): Slot {
    const found = this.slots.find((slot) => slot.index === index); if (found) return found;
    const slot = this.slots.find((candidate) => candidate.index !== keep)!;
    this.camera.position.copy(pose(index * STEP));
    const visible = hidden.map((object) => object?.visible ?? false);
    hidden.forEach((object) => { if (object) object.visible = false; });
    this.camera.update(this.renderer, scene);
    hidden.forEach((object, i) => { if (object) object.visible = visible[i]; });
    slot.target = this.pmrem.fromCubemap(this.cube.texture, slot.target); slot.index = index;
    return slot;
  }

  /** The scenery changed; the same race times now look different. */
  invalidate(): void { this.slots.forEach((slot) => { slot.index = -1; }); }

  dispose(): void {
    this.uniforms.uProbeOn.value = 0; this.uniforms.uProbeA.value = this.uniforms.uProbeB.value = null;
    this.slots.forEach((slot) => slot.target?.dispose()); this.cube.dispose(); this.pmrem.dispose();
  }
}

/**
 * Clear glass over a coloured core.
 *
 * The pattern is painted on an inner ball and found by bending the view ray at
 * the surface, so it shifts under the glass as the marble rolls. Refraction at
 * 1.5 never lets a ray pass further than 0.67 radii from the centre, so every
 * ray that enters meets a core of 0.8. Rivals of rock, metal or paint are not
 * `clear`: they take the reflections of the place and keep their skin outside.
 */
export function makeGlass(material: MeshPhysicalMaterial, probes: MarbleProbes['uniforms'], clear = true): void {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, probes);
    shader.vertexShader = 'varying vec3 vGlass; varying vec3 vGlassEye;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      vGlass = position; vGlassEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlass; varying vec3 vGlassEye;\nuniform sampler2D uProbeA, uProbeB; uniform float uProbeMix, uProbeOn;')
      .replace('#include <envmap_physical_pars_fragment>', /* glsl */ `
        #ifdef ENVMAP_TYPE_CUBE_UV
          vec4 glassSurroundings(vec3 direction, float rough) {
            vec4 studio = textureCubeUV(envMap, direction, rough);
            if (uProbeOn < .5) return studio;
            vec3 place = mix(textureCubeUV(uProbeA, direction, rough).rgb, textureCubeUV(uProbeB, direction, rough).rgb, uProbeMix);
            // The studio's lamps stay in faintly: a crisp highlight is how an eye reads polish.
            return vec4(place * 1.25 + studio.rgb * .3, 1.);
          }
        #endif
        ${ShaderChunk.envmap_physical_pars_fragment.replace('textureCubeUV( envMap, envMapRotation * reflectVec, roughness )', 'glassSurroundings( envMapRotation * reflectVec, roughness )')}`);
    if (clear) shader.fragmentShader = shader.fragmentShader
      .replace('#include <map_fragment>', /* glsl */ `
        vec3 glassOut = normalize(vGlass), glassRay = refract(normalize(vGlass - vGlassEye), glassOut, .6667);
        float glassAlong = dot(glassOut, glassRay), glassDepth = -glassAlong - sqrt(max(glassAlong * glassAlong - .36, 0.));
        vec3 glassCore = normalize(glassOut + glassRay * glassDepth);
        vec2 glassUv = vec2(atan(glassCore.z, -glassCore.x) / 6.2831853, 1. - acos(clamp(glassCore.y, -1., 1.)) / 3.14159265);
        diffuseColor *= textureGrad(map, glassUv, dFdx(vMapUv) * .8, dFdy(vMapUv) * .8);
      `)
      .replace('#include <emissivemap_fragment>', /* glsl */ `
        #ifdef USE_EMISSIVEMAP
          totalEmissiveRadiance *= textureGrad(emissiveMap, glassUv, dFdx(vMapUv) * .8, dFdy(vMapUv) * .8).rgb;
        #endif
        // Light gathered by the shell leaves again near the rim.
        float glassRim = 1. - saturate(dot(normal, normalize(vViewPosition)));
        totalEmissiveRadiance += (diffuseColor.rgb * .8 + .05) * glassRim * glassRim * .42;`);
  };
  material.customProgramCacheKey = () => `marble-glass-v2:${clear}`;
}
