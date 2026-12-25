/**
 * What High adds after the scene has been drawn, all read back from its depth:
 *
 *   1. **Contact darkening.** Creases, the line where a track meets its posts,
 *      the ground under a bush. Without it everything looks pasted on.
 *   2. **Light shafts.** Each pixel's view ray is walked through the sun's shadow
 *      maps, so a beam exists exactly where the sun really gets through.
 *   3. **Lens blur**, only while a cinematic insert is on screen.
 *
 * 1 and 2 are smooth, so they are computed at half size and joined back along
 * depth edges. Everything runs on linear light, before bloom and tone mapping,
 * once per motion-blur sub-frame.
 */
import { ClampToEdgeWrapping, Color, HalfFloatType, LinearFilter, LinearSRGBColorSpace, Matrix4, NearestFilter,
  NoBlending, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget, type DirectionalLight, type PerspectiveCamera,
  type Texture, type WebGLRenderer } from 'three';

export interface EffectsView {
  /** Shadow-casting suns, tight map first. Empty turns the shafts off. */
  suns: readonly DirectionalLight[];
  sunDirection: Vector3;
  sunColor: Color;
  /** How much light the air itself scatters. 0 is a vacuum. */
  haze: number;
  /** False under a closed canopy: no shafts where no shadow map reaches. */
  openAir?: boolean;
  /** Metres to the subject. */
  focus: number;
  /** Lens blur strength; 0 keeps everything sharp. */
  aperture: number;
}

const QUAD = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';
const DEPTH = /* glsl */ `
  uniform sampler2D uDepth; uniform mat4 uInverseProjection;
  vec3 viewAt(vec2 uv) {
    vec4 p = uInverseProjection * vec4(vec3(uv, texture2D(uDepth, uv).r) * 2. - 1., 1.);
    return p.xyz / p.w;
  }
  float turnNoise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

const GATHER = /* glsl */ `
  varying vec2 vUv;
  ${DEPTH}
  uniform vec2 uTexel; uniform float uScale, uFrame, uHaze, uMaps, uOpenAir;
  uniform mat4 uCameraWorld, uSunMatrix0, uSunMatrix1;
  uniform vec3 uSun;
  #ifdef SUNS
  uniform highp sampler2DShadow uSunMap0; uniform highp sampler2DShadow uSunMap1;
  #endif
  const float RADIUS = 1.15;

  #ifdef SUNS
  float sunAt(vec3 world) {
    vec3 a = (uSunMatrix0 * vec4(world, 1.)).xyz;
    if (all(greaterThan(a.xy, vec2(.01))) && all(lessThan(a.xy, vec2(.99))) && a.z < 1.) return textureLod(uSunMap0, a, 0.);
    if (uMaps < 1.5) return uOpenAir;
    vec3 b = (uSunMatrix1 * vec4(world, 1.)).xyz;
    if (all(greaterThan(b.xy, vec2(.01))) && all(lessThan(b.xy, vec2(.99))) && b.z < 1.) return textureLod(uSunMap1, b, 0.);
    return uOpenAir;
  }
  #endif

  void main() {
    vec3 p = viewAt(vUv);
    float turn = turnNoise(gl_FragCoord.xy + uFrame * 5.588238), occlusion = 0.;
    // The nearer neighbour on each axis, so silhouettes do not bend the normal.
    vec3 l = p - viewAt(vUv - vec2(uTexel.x, 0.)), r = viewAt(vUv + vec2(uTexel.x, 0.)) - p;
    vec3 d = p - viewAt(vUv - vec2(0., uTexel.y)), u = viewAt(vUv + vec2(0., uTexel.y)) - p;
    vec3 n = normalize(cross(abs(l.z) < abs(r.z) ? l : r, abs(d.z) < abs(u.z) ? d : u));
    float reach = min(RADIUS * uScale / max(-p.z, .3), .16);
    if (-p.z < 160. && reach > uTexel.y) {
      for (int i = 0; i < 11; i++) {
        float t = (float(i) + turn) / 11., angle = float(i) * 2.399963 + turn * 6.2831853;
        vec2 offset = vec2(cos(angle), sin(angle)) * t * reach;
        offset.x *= uTexel.x / uTexel.y;
        vec3 v = viewAt(vUv + offset) - p;
        float vv = dot(v, v), vn = dot(v, n) - .012 - .0016 * -p.z;
        float f = max(RADIUS * RADIUS - vv, 0.);
        occlusion += f * f * f * max(vn / (.02 + vv), 0.);
      }
      float r6 = RADIUS * RADIUS * RADIUS; r6 *= r6;
      occlusion = clamp(occlusion * 5. / (r6 * 11.), 0., 1.);
      occlusion *= 1. - smoothstep(90., 160., -p.z);
    }
    float shaft = 0.;
    #ifdef SUNS
    if (uHaze > 0.) {
      float distance = min(length(p), 130.);
      vec3 origin = uCameraWorld[3].xyz, ray = mat3(uCameraWorld) * normalize(p);
      // Denser samples near the lens, where a beam has visible edges.
      float previous = 0.;
      for (int i = 0; i < 14; i++) {
        float t = (float(i) + turn) / 14.; t *= t;
        float at = t * distance;
        shaft += sunAt(origin + ray * at) * (at - previous);
        previous = at;
      }
      float facing = dot(ray, uSun);
      shaft *= uHaze * (.32 + 1.5 * pow(max(facing * .5 + .5, 0.), 5.));
    }
    #endif
    gl_FragColor = vec4(1. - occlusion, shaft, -p.z, 1.);
  }
`;

/** Averages along one axis, but never across a jump in depth. */
const SMOOTH = /* glsl */ `
  varying vec2 vUv; uniform sampler2D uSource; uniform vec2 uStep;
  void main() {
    vec4 c = texture2D(uSource, vUv); vec2 sum = c.rg * .2; float total = .2;
    for (int i = 1; i <= 4; i++) for (int s = -1; s <= 1; s += 2) {
      vec4 q = texture2D(uSource, vUv + uStep * float(i * s));
      float w = (.2 - float(i) * .032) * exp(-abs(q.b - c.b) * 9. / (1. + c.b * .05));
      sum += q.rg * w; total += w;
    }
    gl_FragColor = vec4(sum / total, c.b, 1.);
  }
`;

const APPLY = /* glsl */ `
  varying vec2 vUv;
  ${DEPTH}
  uniform sampler2D uScene, uEffects; uniform vec2 uEffectSize; uniform vec3 uSunColor;
  void main() {
    vec3 color = texture2D(uScene, vUv).rgb;
    float depth = -viewAt(vUv).z;
    vec2 cell = vUv * uEffectSize - .5, base = floor(cell), f = cell - base, sum = vec2(0.); float total = 1e-5;
    for (int y = 0; y < 2; y++) for (int x = 0; x < 2; x++) {
      vec4 q = texture2D(uEffects, (base + vec2(x, y) + .5) / uEffectSize);
      float w = (x == 0 ? 1. - f.x : f.x) * (y == 0 ? 1. - f.y : f.y) + .001;
      w *= exp(-abs(q.b - depth) * 12. / (1. + depth * .05)) + 1e-4;
      sum += q.rg * w; total += w;
    }
    sum /= total;
    // Occlusion belongs to skylight: a surface in full sun keeps most of its light.
    float bright = clamp(dot(color, vec3(.3, .6, .1)) * .9, 0., .55);
    color *= mix(pow(sum.x, 1.35), 1., bright);
    gl_FragColor = vec4(color + uSunColor * sum.y, 1.);
  }
`;

const LENS = /* glsl */ `
  varying vec2 vUv;
  ${DEPTH}
  uniform sampler2D uScene; uniform vec2 uTexel; uniform float uFocus, uAperture, uFrame;
  float blurAt(float depth) {
    // Sharp through the whole pack, then growing with distance from it.
    float away = max(abs(depth - uFocus) - uFocus * .22, 0.) / max(depth, 1.);
    return min(away * uAperture, .0085);
  }
  void main() {
    float depth = -viewAt(vUv).z, mine = blurAt(depth);
    vec3 sum = texture2D(uScene, vUv).rgb; float total = 1.;
    float turn = turnNoise(gl_FragCoord.xy + uFrame * 5.588238) * 6.2831853;
    for (int i = 0; i < 30; i++) {
      float r = sqrt((float(i) + .5) / 30.), a = float(i) * 2.399963 + turn;
      vec2 offset = vec2(cos(a) * uTexel.x / uTexel.y, sin(a)) * r * .0085;
      float other = -viewAt(vUv + offset).z, theirs = blurAt(other);
      // A sharp thing never smears over a blurred one behind it.
      float reach = other < depth ? theirs : min(theirs, mine);
      float w = smoothstep(r * .0085 - .0012, r * .0085 + .0004, reach);
      sum += min(texture2D(uScene, vUv + offset).rgb, vec3(6.)) * w; total += w;
    }
    gl_FragColor = vec4(sum / total, 1.);
  }
`;

const target = (filter: typeof LinearFilter | typeof NearestFilter): WebGLRenderTarget => new WebGLRenderTarget(1, 1, {
  type: HalfFloatType, colorSpace: LinearSRGBColorSpace, minFilter: filter, magFilter: filter,
  wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, depthBuffer: false });
const pass = (fragmentShader: string, uniforms: Record<string, unknown>): ShaderMaterial => new ShaderMaterial({
  vertexShader: QUAD, fragmentShader, depthTest: false, depthWrite: false, blending: NoBlending, toneMapped: false,
  uniforms: Object.fromEntries(Object.entries(uniforms).map(([name, value]) => [name, { value }])) });

export class ScreenEffects {
  private readonly gathered = target(NearestFilter);
  private readonly smoothed = target(NearestFilter);
  private readonly lit = target(LinearFilter);
  private lens: WebGLRenderTarget | null = null;
  private readonly gather = pass(GATHER, { uDepth: null, uInverseProjection: new Matrix4(), uTexel: new Vector2(),
    uScale: 1, uFrame: 0, uHaze: 0, uMaps: 0, uOpenAir: 1, uCameraWorld: new Matrix4(), uSunMatrix0: new Matrix4(),
    uSunMatrix1: new Matrix4(), uSun: new Vector3(), uSunMap0: null, uSunMap1: null });
  private readonly smooth = pass(SMOOTH, { uSource: null, uStep: new Vector2() });
  private readonly apply = pass(APPLY, { uDepth: null, uInverseProjection: new Matrix4(), uScene: null, uEffects: null,
    uEffectSize: new Vector2(), uSunColor: new Color() });
  private readonly blur = pass(LENS, { uDepth: null, uInverseProjection: new Matrix4(), uScene: null,
    uTexel: new Vector2(), uFocus: 10, uAperture: 0, uFrame: 0 });

  constructor(private readonly draw: (material: ShaderMaterial, to: WebGLRenderTarget | null) => void) {}

  setSize(width: number, height: number): void {
    const w = Math.max(1, width >> 1), h = Math.max(1, height >> 1);
    this.gathered.setSize(w, h); this.smoothed.setSize(w, h);
    this.lit.setSize(width, height); this.lens?.setSize(width, height);
  }

  render(_renderer: WebGLRenderer, scene: WebGLRenderTarget, camera: PerspectiveCamera, view: EffectsView, frame: number): WebGLRenderTarget {
    const depth = scene.depthTexture as Texture, w = this.gathered.width, h = this.gathered.height;
    const g = this.gather.uniforms;
    g.uDepth.value = depth; g.uInverseProjection.value.copy(camera.projectionMatrixInverse); g.uTexel.value.set(1 / w, 1 / h);
    g.uScale.value = .5 * camera.projectionMatrix.elements[5]; g.uFrame.value = frame;
    g.uCameraWorld.value.copy(camera.matrixWorld); g.uSun.value.copy(view.sunDirection);
    const suns = view.suns.filter((sun) => sun.shadow.map?.depthTexture);
    // An unbound shadow sampler makes the driver drop the whole draw, so a world
    // without shadows (Space) compiles without them.
    if (('SUNS' in this.gather.defines) !== suns.length > 0) {
      this.gather.defines = suns.length ? { SUNS: 1 } : {}; this.gather.needsUpdate = true;
    }
    g.uMaps.value = suns.length; g.uHaze.value = view.haze; g.uOpenAir.value = view.openAir === false ? 0 : 1;
    if (suns[0]) { g.uSunMatrix0.value.copy(suns[0].shadow.matrix); g.uSunMap0.value = suns[0].shadow.map!.depthTexture; }
    if (suns[1]) { g.uSunMatrix1.value.copy(suns[1].shadow.matrix); g.uSunMap1.value = suns[1].shadow.map!.depthTexture; }
    else g.uSunMap1.value = g.uSunMap0.value;
    this.draw(this.gather, this.gathered);

    const s = this.smooth.uniforms;
    s.uSource.value = this.gathered.texture; s.uStep.value.set(1 / w, 0); this.draw(this.smooth, this.smoothed);
    s.uSource.value = this.smoothed.texture; s.uStep.value.set(0, 1 / h); this.draw(this.smooth, this.gathered);

    const a = this.apply.uniforms;
    a.uDepth.value = depth; a.uInverseProjection.value.copy(camera.projectionMatrixInverse); a.uScene.value = scene.texture;
    a.uEffects.value = this.gathered.texture; a.uEffectSize.value.set(w, h); a.uSunColor.value.copy(view.sunColor);
    this.draw(this.apply, this.lit);
    if (view.aperture <= .001) return this.lit;

    if (!this.lens) { this.lens = target(LinearFilter); this.lens.setSize(this.lit.width, this.lit.height); }
    const l = this.blur.uniforms;
    l.uDepth.value = depth; l.uInverseProjection.value.copy(camera.projectionMatrixInverse); l.uScene.value = this.lit.texture;
    l.uTexel.value.set(1 / this.lit.width, 1 / this.lit.height); l.uFocus.value = view.focus;
    l.uAperture.value = view.aperture; l.uFrame.value = frame;
    this.draw(this.blur, this.lens);
    return this.lens;
  }

  dispose(): void {
    for (const t of [this.gathered, this.smoothed, this.lit, this.lens]) t?.dispose();
    for (const m of [this.gather, this.smooth, this.apply, this.blur]) m.dispose();
  }
}
