/**
 * The sky of Space: the Milky Way, coloured clouds and far galaxies, painted once
 * into a cube when a race loads and only looked up afterwards. Stars are separate
 * points, so they stay sharp at any size of screen.
 */
import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, Color, Data3DTexture, GLSL3, LinearFilter, LinearMipmapLinearFilter, Mesh, NoBlending, OrthographicCamera, Points,
  RawShaderMaterial, RepeatWrapping, Scene, ShaderMaterial, SphereGeometry, Vector2, Vector3, Vector4, WebGLCubeRenderTarget, WebGLRenderTarget, type CubeTexture, type IUniform, type WebGLRenderer } from 'three';
import { stream } from '@shared/rng.ts';
import type { SpaceLayout } from './SpaceLayout.ts';

/**
 * Random numbers on a 64 x 64 x 64 grid. Reading them is what keeps painting quick:
 * worked out in the shader instead, the noise took Windows 3 to 6 s to compile.
 */
let volume: Data3DTexture | null = null;
export function noiseVolume(): Data3DTexture {
  if (volume) return volume; const grid = new Uint8Array(64 ** 3 * 4); { const rng = stream('NOISE', 'cosmetic:noise-volume:v1'); for (let i = 0; i < grid.length; i++) grid[i] = Math.floor(rng.next() * 256); }
  const t = new Data3DTexture(grid, 64, 64, 64); t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = t.wrapR = RepeatWrapping; t.needsUpdate = true; return volume = t;
}
export function disposeNoiseVolume(): void { volume?.dispose(); volume = null; }
const NOISE = /* glsl */ `
  uniform highp sampler3D uGrid;
  float hash(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 hash3(vec3 p) { return texelFetch(uGrid, ivec3(p) & 63, 0).rgb; }
  float noise(vec3 p) { vec3 i = floor(p), f = p - i; f = f * f * f * (f * (f * 6. - 15.) + 10.); return textureLod(uGrid, (i + f + .5) / 64., 0.).a; }
  float fbm(vec3 p, int n) { float s = 0., a = .5, t = 0.; for (int i = 0; i < n; i++) { s += a * noise(p); t += a; p = p * 2.03 + vec3(17.1, 9.2, 5.7); a *= .5; } return s / t; }
  float ridge(vec3 p, int n) { float s = 0., a = .5, t = 0.; for (int i = 0; i < n; i++) { float r = 1. - abs(2. * noise(p) - 1.); s += a * r * r; t += a; p = p * 2.07 + vec3(7.3, 19.1, 3.9); a *= .5; } return s / t; }
  vec3 warp(vec3 p, float k) { return p + k * (vec3(fbm(p + 3.1, 3), fbm(p + 11.7, 3), fbm(p + 23.5, 3)) - .5); }
`;

type Uniforms = Record<string, IUniform>;
interface Job { source: string; uniforms: Uniforms; target: WebGLCubeRenderTarget | WebGLRenderTarget }
let queue: Job[] = [];
/** Jobs wait their turn, so each keeps the settings it was asked with. */
const keep = (uniforms: Uniforms): Uniforms => Object.fromEntries(Object.entries(uniforms).map(([name, u]) => [name, { value: u.value }]));
const FACE = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3)));
FACE.frustumCulled = false; const stage = new Scene().add(FACE), flat = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
/** Asks for `vec4 paint(vec3 direction)` over all six faces of a cube. Drawn by `paintAll`. */
export function paintCube(size: number, paint: string, uniforms: Uniforms, mips = true): WebGLCubeRenderTarget {
  const target = new WebGLCubeRenderTarget(size, { generateMipmaps: mips, minFilter: mips ? LinearMipmapLinearFilter : LinearFilter, magFilter: LinearFilter, depthBuffer: false });
  queue.push({ target, uniforms: keep(uniforms), source: `uniform int uFace;\n${paint}
    void main() { float u = vAt.x, v = vAt.y; vec3 d = uFace == 0 ? vec3(1., -v, -u) : uFace == 1 ? vec3(-1., -v, u) : uFace == 2 ? vec3(u, 1., v) : uFace == 3 ? vec3(u, -1., -v) : uFace == 4 ? vec3(u, -v, 1.) : vec3(-u, -v, -1.); outColor = paint(normalize(d)); }` }); return target;
}
/** Asks for `vec4 paint(vec2 at)`, -1 to 1 both ways, over one picture. */
export function paintFlat(size: number, paint: string, uniforms: Uniforms): WebGLRenderTarget {
  const target = new WebGLRenderTarget(size, size, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, depthBuffer: false });
  queue.push({ target, uniforms: keep(uniforms), source: `${paint}\nvoid main() { outColor = paint(vAt); }` }); return target;
}
/** Paints everything asked for. All shaders start compiling before the first is needed, so they do it side by side. */
export function paintAll(renderer: WebGLRenderer): void {
  const jobs = queue; queue = []; if (!jobs.length) return;
  const pens = new Map<string, RawShaderMaterial>(), before = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel(), clears = renderer.autoClear, shadows = renderer.shadowMap.autoUpdate;
  for (const job of jobs) if (!pens.has(job.source)) {
    const uniforms: Uniforms = { uGrid: { value: noiseVolume() }, uFace: { value: 0 }, ...keep(job.uniforms) };
    const pen = new RawShaderMaterial({ glslVersion: GLSL3, depthTest: false, depthWrite: false, blending: NoBlending, uniforms, vertexShader: 'precision highp float; in vec3 position; out vec2 vAt; void main() { vAt = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `precision highp float; precision highp int; in vec2 vAt; out vec4 outColor;\n${NOISE}\n${job.source}` });
    pens.set(job.source, pen); FACE.material = pen; renderer.compile(stage, flat);
  }
  renderer.autoClear = false; renderer.shadowMap.autoUpdate = false;
  for (const { source, uniforms, target } of jobs) {
    const pen = pens.get(source)!, texture = target.texture, mips = texture.generateMipmaps, sides = target instanceof WebGLCubeRenderTarget ? 6 : 1; FACE.material = pen; for (const name in uniforms) pen.uniforms[name].value = uniforms[name].value;
    // The smaller copies are made once, from the finished cube.
    for (let i = 0; i < sides; i++) { pen.uniforms.uFace.value = i; pen.uniformsNeedUpdate = true; texture.generateMipmaps = mips && i === sides - 1; renderer.setRenderTarget(target, i); renderer.render(stage, flat); } texture.generateMipmaps = mips;
  }
  renderer.setRenderTarget(before, face, mip); renderer.autoClear = clears; renderer.shadowMap.autoUpdate = shadows; pens.forEach((pen) => pen.dispose());
}

/** Dark tones are stored as square roots: eight bits would show steps in a sky this dark. */
export const SKY_LOOKUP = /* glsl */ `vec3 skyAt(samplerCube sky, vec3 d) { vec3 c = textureCube(sky, d).rgb; return c * c * 1.6; }`;

const PAINT = /* glsl */ `
  uniform vec3 uPole, uHeart; uniform vec4 uClouds[5]; uniform vec3 uTones[5]; uniform vec3 uVeil; uniform float uSeed;
  vec4 paint(vec3 d) {
    vec3 o = vec3(uSeed * 1.7, uSeed * .9, uSeed * 2.3); vec3 c = uVeil * (.55 + .45 * fbm(d * 1.3 + o, 3));
    // The Milky Way: a band of dust and unresolved stars, brightest towards its heart.
    float off = dot(d, uPole) + (fbm(d * 1.6 + o, 4) - .5) * .3, heart = pow(max(0., .5 + .5 * dot(d, uHeart)), 5.), grain = fbm(warp(d * 3.4 + o, .9), 7);
    float band = exp(-off * off * (16. - 9. * heart)), lane = smoothstep(.5, .72, ridge(d * 2.6 + o + 5., 6)) * exp(-off * off * 90.), glow = band * (.22 + 1.15 * heart) * (.35 + 1.3 * grain * grain);
    c += glow * .62 * mix(vec3(.10, .12, .24), vec3(.38, .23, .14), clamp(heart * 1.15 + exp(-off * off * 60.) * .22, 0., 1.)) * (1. - .86 * lane);
    // Coloured clouds: hot gas with dark dust in front.
    for (int i = 0; i < 5; i++) {
      float near = dot(d, uClouds[i].xyz), mask = smoothstep(1. - uClouds[i].w * .62, 1.02, near); if (mask <= 0.) continue;
      vec3 q = warp(d * 4.2 + o + float(i) * 13.7, 1.5); float gas = smoothstep(.36, .82, fbm(q, 7)), thread = ridge(q * 1.7 + 4., 6), dark = smoothstep(.52, .74, fbm(q * 1.35 + 31., 6)), core = smoothstep(.55, 1.02, near);
      vec3 tone = uTones[i], other = uTones[(i + 1) % 5]; vec3 light = mix(tone, other, smoothstep(.35, .7, fbm(q * .8 + 60., 4))) * (gas * .55 + pow(thread, 3.) * gas * 1.1) + mix(tone, vec3(1., .93, .85), .55) * pow(gas, 3.) * core * .7;
      c = mix(c, c * .25, mask * dark * .85) + light * mask * mask * (1. - .85 * dark) * .46;
    }
    // Dust of stars too faint to draw one by one, thicker in the band; and a few far galaxies.
    vec3 g = d * 420.; float s = hash(floor(g)); c += step(.9965 - .012 * band, s) * (.25 + 2.2 * fract(s * 913.)) * (.10 + .2 * band) * mix(vec3(.7, .82, 1.), vec3(1., .85, .68), fract(s * 377.)) * smoothstep(.62, .1, length(fract(g) - .5));
    vec3 h = d * 9., cell = floor(h), r = hash3(cell + 7.); if (r.x > .74) { vec3 a = fract(h) - .3 - .4 * r.yzx, n = normalize(r - .5); float along = dot(a, n), e = length(a - n * along * .72); c += (exp(-e * 34.) * .55 + exp(-e * 11.) * .07) * mix(vec3(1., .8, .6), vec3(.6, .75, 1.), r.y) * .55; }
    return vec4(sqrt(clamp(c / 1.6, 0., 1.)), 1.);
  }`;

export interface SpaceSky { group: { sky: Mesh; stars: Points }; cube: { value: CubeTexture | null }; prepare: (detail: number) => void; setDetail: (detail: number) => void; update: (time: number, camera: Vector3) => void; dispose: () => void }
const STARS = [1500, 3400, 6500] as const, SIZE = [512, 1024, 1536] as const, SPARKS = 70;

export function buildSpaceSky(layout: SpaceLayout, seed: string, tones: readonly number[], veil: number): SpaceSky {
  const rng = stream(seed, 'cosmetic/space-sky-v2'), cube = { value: null as CubeTexture | null }, time = { value: 0 }, height = { value: 1080 }, pole = new Vector3(layout.pole.x, layout.pole.y, layout.pole.z), first = layout.clouds[2], heart = new Vector3(first.x, first.y, first.z).projectOnPlane(pole).normalize();
  const uniforms = { uPole: { value: pole }, uHeart: { value: heart }, uClouds: { value: layout.clouds.map((c) => new Vector4(c.x, c.y, c.z, c.size)) }, uTones: { value: tones.map((t) => new Color(t)) }, uVeil: { value: new Color(veil) }, uSeed: { value: rng.range(0, 40) } };
  // `z = w` puts both at the far end of whatever camera looks, the small one inside the marbles' reflections too.
  const sky = new Mesh(new SphereGeometry(1, 32, 20), new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false, uniforms: { uSky: cube },
    vertexShader: 'varying vec3 vWay; void main() { vWay = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `uniform samplerCube uSky; varying vec3 vWay; ${SKY_LOOKUP}
      void main() { gl_FragColor = vec4(skyAt(uSky, normalize(vWay)), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // A grain too fine to see hides the steps between neighbouring dark tones.
        gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
      }` })); sky.name = 'space-sky'; sky.renderOrder = -20; sky.frustumCulled = false; sky.raycast = () => {};

  const n = STARS[2], way = new Float32Array(n * 3), look = new Float32Array(n * 4), paint = new Float32Array(n * 3), tone = new Color(), v = new Vector3(), side = new Vector3().crossVectors(pole, heart);
  for (let i = 0; i < n; i++) {
    // Half of them lie along the Milky Way.
    if (i % 2) { const a = rng.range(0, 6.283), up = (rng.next() + rng.next() + rng.next() - 1.5) * .42; v.copy(heart).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).addScaledVector(pole, up).normalize(); } else { const u = rng.range(-1, 1), a = rng.range(0, 6.283), r = Math.sqrt(1 - u * u); v.set(r * Math.cos(a), u, r * Math.sin(a)); }
    way.set([v.x, v.y, v.z], i * 3); const spark = i < SPARKS, warm = rng.next(), power = spark ? rng.range(.9, 1.6) : .16 + .9 * rng.next() ** 5; tone.setHSL(warm < .2 ? .04 + warm * .3 : warm < .45 ? .12 : .6, warm < .45 ? .85 : .6, .8); look.set([spark ? rng.range(15, 34) : 1.7 + power * 2.6, power, Number(spark), rng.next()], i * 4); paint.set([tone.r, tone.g, tone.b], i * 3);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(way, 3)); g.setAttribute('aLook', new BufferAttribute(look, 4)); g.setAttribute('color', new BufferAttribute(paint, 3));
  const buffer = new Vector2(), stars = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, uniforms: { uTime: time, uHeight: height },
    vertexShader: /* glsl */ `
      attribute vec4 aLook; attribute vec3 color; uniform float uTime, uHeight; varying vec3 vTone; varying float vSpark;
      void main() { vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; float scale = uHeight / 1080.; gl_PointSize = max(1.6, aLook.x * scale);
        vSpark = aLook.z; vTone = color * aLook.y * min(1., aLook.x * scale / 1.6) * (.82 + .18 * sin(uTime * (1.4 + aLook.w * 2.6) + aLook.w * 40.)); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vTone; varying float vSpark;
      void main() { vec2 p = gl_PointCoord * 2. - 1.; float r = length(p); if (r > 1.) discard;
        float dot_ = smoothstep(1., .15, r), rays = max(exp(-abs(p.x) * 34.) * exp(-abs(p.y) * 4.2), exp(-abs(p.y) * 34.) * exp(-abs(p.x) * 4.2)), glow = exp(-r * r * 150.) * 2.4 + exp(-r * 7.) * .34 + rays * .62;
        gl_FragColor = vec4(vTone * mix(dot_, glow * (1. - r), vSpark), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` })); stars.name = 'space-stars'; stars.renderOrder = -19; stars.frustumCulled = false; stars.raycast = () => {};
  stars.onBeforeRender = (renderer) => { height.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(buffer).y; };
  let target: WebGLCubeRenderTarget | null = null, painted = -1;
  return { group: { sky, stars }, cube, setDetail: (detail) => g.setDrawRange(0, STARS[detail]), update: (now) => { time.value = now; },
    prepare: (detail) => { if (painted === detail) return; painted = detail; target?.dispose(); target = paintCube(SIZE[detail], PAINT, uniforms, false); cube.value = target.texture; },
    dispose: () => { target?.dispose(); target = null; cube.value = null; painted = -1; } };
}
