/**
 * Real sun shadows that follow the pack.
 *
 * A course is 400-700 m long, so one shadow map over all of it would spend
 * about 30 cm on every texel: a marble's shadow would be a single blurry square.
 * Instead the map travels with the race.
 *
 *   - `near` (Mid): one map around the pack, redrawn every frame.
 *   - `cascaded` (High): a tight map around the pack for crisp marble shadows,
 *     plus a wide one for the landscape that only redraws when the focus crosses
 *     into another grid cell.
 *
 * ## Determinism
 *
 * The map's position depends only on the focus point, which comes from the
 * sampled presentation. It is snapped to whole texels, so a shadow edge does not
 * crawl as the camera moves, and preview and export land on the same texel.
 *
 * ## The second light
 *
 * three.js has no blending between two maps of one sun. The far map is carried
 * by a second light of zero intensity, and the shared shader chunk below reads
 * both maps for the first light and skips the second.
 */
import { DirectionalLight, InstancedMesh, Material, Matrix4, Mesh, MeshBasicMaterial, Object3D,
  ShaderChunk, ShaderMaterial, Vector3 } from 'three';
import type { RenderPreset } from './presets.ts';

const PATCH_MARK = '/* canicarrera sun */';
const FUNCTIONS = /* glsl */ `
  ${PATCH_MARK}
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0 && defined( SHADOWMAP_TYPE_PCF )
    // Each read is already a filtered 2x2. Mid has one map and pays for four.
    #if NUM_DIR_LIGHT_SHADOWS > 1
      #define CANI_SUN_TAPS 9
    #else
      #define CANI_SUN_TAPS 4
    #endif
    float caniSunTap( sampler2DShadow map, vec2 size, float bias, float radius, vec3 coord ) {
      float turn = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, lit = 0.;
      coord.z += bias;
      if ( coord.z > 1. ) return 1.;
      for ( int i = 0; i < CANI_SUN_TAPS; i ++ )
        lit += textureLod( map, vec3( coord.xy + vogelDiskSample( i, CANI_SUN_TAPS, turn ) * radius / size, coord.z ), 0. );
      return lit / float( CANI_SUN_TAPS );
    }
    // 1 in the middle of a map, 0 at its border, so its edge never shows.
    float caniSunWeight( vec3 coord ) {
      vec2 edge = abs( coord.xy * 2. - 1. );
      return ( 1. - smoothstep( .82, .98, max( edge.x, edge.y ) ) ) * step( coord.z, 1. );
    }
    float caniSun() {
      vec3 near = vDirectionalShadowCoord[ 0 ].xyz / vDirectionalShadowCoord[ 0 ].w;
      // Under a closed canopy it is dark where no map reaches; a negative radius says so.
      float open = step( 0., directionalLightShadows[ 0 ].shadowRadius );
      float nearWeight = caniSunWeight( near ), beyond = open;
      #if NUM_DIR_LIGHT_SHADOWS > 1
        if ( nearWeight < 1. ) {
          vec3 far = vDirectionalShadowCoord[ 1 ].xyz / vDirectionalShadowCoord[ 1 ].w;
          float farWeight = caniSunWeight( far );
          if ( farWeight > 0. ) beyond = mix( open, caniSunTap( directionalShadowMap[ 1 ],
            directionalLightShadows[ 1 ].shadowMapSize, directionalLightShadows[ 1 ].shadowBias,
            directionalLightShadows[ 1 ].shadowRadius, far ), farWeight );
        }
      #endif
      if ( nearWeight <= 0. ) return beyond;
      return mix( beyond, caniSunTap( directionalShadowMap[ 0 ], directionalLightShadows[ 0 ].shadowMapSize,
        directionalLightShadows[ 0 ].shadowBias, abs( directionalLightShadows[ 0 ].shadowRadius ), near ), nearWeight );
    }
  #endif
`;

/** Runs once per page: chunks are global and compiled programs read them by name. */
function patchShaderChunks(): void {
  if (ShaderChunk.shadowmap_pars_fragment.includes(PATCH_MARK)) return;
  const call = /directionalLightShadow = directionalLightShadows\[ i \];\s*directLight\.color \*= [^\n]*;/;
  if (!call.test(ShaderChunk.lights_fragment_begin)) return; // Unknown three.js version: keep its own shadows.
  ShaderChunk.shadowmap_pars_fragment += FUNCTIONS;
  ShaderChunk.lights_fragment_begin = ShaderChunk.lights_fragment_begin.replace(call, `
    #if UNROLLED_LOOP_INDEX == 0
      directLight.color *= ( directLight.visible && receiveShadow ) ? caniSun() : 1.0;
    #endif`);
}

interface Level { light: DirectionalLight; half: number; grid: number; key: string }
const REACH = 210; // Light camera distance from the focus; the far plane doubles it.

export class SunShadows {
  private readonly direction = new Vector3();
  private readonly right = new Vector3();
  private readonly up = new Vector3();
  private levels: Level[] = [];
  private readonly far = new DirectionalLight(0xffffff, 0);

  constructor(private readonly key: DirectionalLight, direction: Vector3) {
    patchShaderChunks();
    this.direction.copy(direction).normalize();
    this.far.name = 'world-far-shadow';
    this.right.crossVectors(new Vector3(0, 1, 0), this.direction).normalize();
    this.up.crossVectors(this.direction, this.right).normalize();
  }

  /** Maps in use, for the light-shaft pass. */
  get active(): readonly DirectionalLight[] { return this.levels.map((level) => level.light); }

  get sunDirection(): Vector3 { return this.direction; }

  /** `closed` is for a world under a roof of leaves: no sun outside the maps. */
  configure(mode: RenderPreset['shadows'], constrained: boolean, closed = false): void {
    this.levels = [];
    this.key.castShadow = mode !== 'none';
    this.far.castShadow = mode === 'cascaded';
    this.far.removeFromParent(); this.far.target.removeFromParent();
    if (mode === 'none') return;
    const parent = this.key.parent;
    parent?.add(this.key.target);
    if (mode === 'near') this.addLevel(this.key, constrained ? 38 : 58, constrained ? 1024 : 2048, 0, 1.6);
    else {
      this.addLevel(this.key, 27, 2048, 0, 2.6);
      parent?.add(this.far, this.far.target);
      this.addLevel(this.far, 150, constrained ? 2048 : 4096, 22, 1.8);
    }
    if (closed) this.key.shadow.radius *= -1;
  }

  private addLevel(light: DirectionalLight, half: number, size: number, grid: number, radius: number): void {
    const shadow = light.shadow;
    if (shadow.mapSize.x !== size) { shadow.map?.dispose(); shadow.map = null; shadow.mapSize.set(size, size); }
    Object.assign(shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: REACH * 2 });
    shadow.camera.updateProjectionMatrix();
    shadow.autoUpdate = false;
    const texel = half * 2 / size;
    shadow.bias = -.00016; shadow.normalBias = texel * .55; shadow.radius = radius;
    this.levels.push({ light, half, grid: grid || texel, key: '' });
  }

  /** Call once per drawn frame, after the scene has been posed. */
  update(focus: Vector3): void {
    for (const level of this.levels) {
      const step = level.grid;
      const a = Math.round(focus.dot(this.right) / step) * step, b = Math.round(focus.dot(this.up) / step) * step;
      // Depth along the sun only needs a coarse step; it never moves a shadow edge.
      const c = Math.round(focus.dot(this.direction) / 20) * 20;
      const target = level.light.target.position.copy(this.right).multiplyScalar(a)
        .addScaledVector(this.up, b).addScaledVector(this.direction, c);
      level.light.position.copy(target).addScaledVector(this.direction, REACH);
      level.light.updateMatrixWorld(); level.light.target.updateMatrixWorld();
      const key = `${a}:${b}:${c}`;
      if (level.light === this.key || key !== level.key) { level.key = key; level.light.shadow.needsUpdate = true; }
    }
  }

  /** The landscape changed shape (new race, other tier): redraw the wide map too. */
  invalidate(): void { for (const level of this.levels) level.key = ''; }

  /** World position to shadow-map coordinates, valid after the maps have been drawn. */
  matrix(index: number): Matrix4 | null { return this.levels[index]?.light.shadow.matrix ?? null; }

  dispose(): void {
    this.far.removeFromParent(); this.far.target.removeFromParent();
    this.far.dispose(); this.levels = [];
  }

  /**
   * Things that move would leave a frozen shadow in the wide map, which is only
   * redrawn now and then. They skip it and stay in the near one.
   */
  excludeMoving(root: Object3D): void {
    root.traverse((object) => {
      if (!(object instanceof Mesh)) return;
      let start = 0, count = Infinity;
      object.onBeforeShadow = (_renderer, _object, _camera, shadowCamera, geometry) => {
        ({ start, count } = geometry.drawRange);
        if (shadowCamera === this.far.shadow.camera) geometry.setDrawRange(0, 0);
      };
      object.onAfterShadow = (_renderer, _object, _camera, _shadowCamera, geometry) => geometry.setDrawRange(start, count);
    });
  }
}

const NEVER_CASTS = /terrain-ground|graph-all-edge-terrain|gp-graded-earth|gp-connected-verge|gp-corner-runoff|gp-service-apron|^asphalt$|finish-paint|route-paint|lava|water|pool|foam|mist|river|contact-shadows|section-marker|halo|lining|attribution/;

/** Solid, lit things cast and receive. Glass, glows, paint, water and air do not. */
export function markShadowActors(root: Object3D): void {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material];
    const lit = materials.every((m) => !m.transparent && !(m instanceof MeshBasicMaterial) && !(m instanceof ShaderMaterial));
    // Water is clear, yet under a roof of leaves it must be dark like the ground beside it.
    object.receiveShadow = lit || object.userData.receivesShadow === true;
    object.castShadow = lit && object.userData.castsShadow !== false && !NEVER_CASTS.test(object.name) && !(object instanceof InstancedMesh && object.count === 0);
  });
}
