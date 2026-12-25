/** The great sights of Space that are made of light: a sun, a black hole, a galaxy, a supernova's remains and a pulsar. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, DataTexture, DataUtils, DoubleSide, Group, HalfFloatType, LinearFilter, Mesh, PlaneGeometry, Quaternion, RGFormat, ShaderMaterial, SphereGeometry, Vector3,
  type CubeTexture, type IUniform, type Texture, type WebGLRenderTarget } from 'three';
import { NOISE_GLSL, noiseTexture } from '../render/noiseTexture.ts';
import { paintFlat, SKY_LOOKUP } from './SpaceSky.ts';
import type { Sight } from './SpaceLayout.ts';

export interface Glow { group: Group; prepare?: (detail: number) => void; update?: (time: number) => void; dispose?: () => void }
const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
/** A square that always faces whoever looks. Its middle and size come from the mesh's place and scale. */
export const FACING = /* glsl */ `
  varying vec2 vAt; varying vec3 vWorld, vMiddle; varying float vSize;
  void main() { vMiddle = modelMatrix[3].xyz; vSize = length(modelMatrix[0].xyz); vec3 back = normalize(cameraPosition - vMiddle), side = normalize(cross(vec3(0., 1., 0.), back)), up = cross(back, side);
    vAt = position.xy; vWorld = vMiddle + (side * position.x + up * position.y) * vSize; gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.); }`;
const FACING_IN = 'varying vec2 vAt; varying vec3 vWorld, vMiddle; varying float vSize;';
const WORLD = 'varying vec3 vWorld; varying vec3 vOwn; void main() { vOwn = position; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }';
const light = (vertexShader: string, fragmentShader: string, uniforms: Record<string, IUniform>, additive = true): ShaderMaterial => new ShaderMaterial({ transparent: true, depthWrite: false, fog: false, side: DoubleSide, ...(additive ? { blending: AdditiveBlending } : {}), uniforms, vertexShader, fragmentShader });
const quiet = (mesh: Mesh, name: string, order: number): Mesh => { mesh.name = name; mesh.renderOrder = order; mesh.raycast = () => {}; return mesh; };
const facing = (material: ShaderMaterial, size: number, name: string, order: number): Mesh => { const m = quiet(new Mesh(new PlaneGeometry(2, 2), material), name, order); m.scale.setScalar(size); return m; };
const start = (sight: Sight): Group => { const g = new Group(); g.name = `space-${sight.kind}`; g.position.set(sight.x, sight.y, sight.z); return g; };

// ---------------------------------------------------------------- sun

export function buildSun(sight: Sight): Glow {
  const group = start(sight), time = { value: 0 }, noise = { value: noiseTexture() as Texture };
  const ball = new Mesh(new SphereGeometry(1, 64, 40), new ShaderMaterial({ fog: false, uniforms: { uTime: time, uNoise: noise }, vertexShader: WORLD, fragmentShader: /* glsl */ `
    uniform float uTime; uniform sampler2D uNoise; varying vec3 vWorld, vOwn; ${NOISE_GLSL}
    void main() { vec3 p = normalize(vOwn); float t = uTime * .12; vec3 w = p * 7. + vec3(detailNoise(p * 5. + t), detailNoise(p * 5. - t + 9.), 0.) * 2.4; float cells = detailNoise(w * 2. + t) * .55 + detailNoise(w * 5. - t) * .3 + detailNoise(w * 11.) * .15, spots = smoothstep(.70, .82, detailNoise(p * 3.1 + 4.));
      float edge = max(0., dot(normalize(cameraPosition - vWorld), p)); vec3 c = mix(vec3(2.6, .62, .06), vec3(5.6, 3.9, 1.9), smoothstep(.28, .74, cells)) * mix(1., .3, spots) * (.42 + .72 * sqrt(edge)); gl_FragColor = vec4(c, 1.); ${'\n'}${OUT}
    }` })); ball.name = 'space-sun-surface'; ball.scale.setScalar(sight.radius); ball.renderOrder = -10; group.add(ball);
  group.add(facing(light(FACING, /* glsl */ `
    uniform float uTime; uniform sampler2D uNoise; ${FACING_IN}
    void main() { float r = length(vAt) * ${(sight.envelope / sight.radius).toFixed(3)}, h = r - .97; if (h < 0. || length(vAt) > 1.) discard; vec2 d = normalize(vAt); float n = texture2D(uNoise, d * .11 + uTime * .0012).r * .6 + texture2D(uNoise, d * .31 - uTime * .002 + .4).r * .4, rays = .35 + 1.5 * n * n;
      float glow = exp(-h * 5.5) * 1.5 + exp(-h * 1.5) * .42 * rays + .045 / (.35 + h * h); vec3 c = mix(vec3(1., .42, .10), vec3(1., .86, .62), exp(-h * 2.2)); gl_FragColor = vec4(c * glow * smoothstep(1., .55, length(vAt)), 1.); ${'\n'}${OUT}
    }`, { uTime: time, uNoise: noise }), sight.envelope, 'space-corona', -9));
  return { group, update: (now) => { time.value = now; } };
}

// ---------------------------------------------------------------- black hole

/** Widest path of light worked out, in radii of the hole. */
const REACH = 9.4, CRITICAL = 2.598, PATHS = 256, STEPS = 256, TURNS = 3 * Math.PI;
/**
 * How light passes a black hole, worked out once. Across: how wide of the middle a
 * ray aims, finer where rays begin to fall in. Down: the angle travelled around the
 * hole. Red is 1 / distance there, green how far the ray is bent in the end.
 *
 * With this table a pixel needs a few reads instead of a hundred steps of physics.
 */
export function lightPaths(): Float32Array {
  const out = new Float32Array(PATHS * STEPS * 2);
  for (let i = 0; i < PATHS; i++) {
    const x = (i / (PATHS - 1)) * 2 - 1, aim = Math.max(.02, CRITICAL + (x < 0 ? -CRITICAL : REACH - CRITICAL) * Math.abs(x) ** 3), sub = 4, h = TURNS / (STEPS - 1) / sub; let u = 0, v = 1 / aim, bend = -1, done = false;
    for (let j = 0; j < STEPS; j++) {
      out[(j * PATHS + i) * 2] = done && bend >= 0 ? 0 : Math.min(u, 1.6);
      for (let k = 0; k < sub && !done; k++) {
        const pull = (q: number): number => -q + 1.5 * q * q, a1 = v, b1 = pull(u), a2 = v + h / 2 * b1, b2 = pull(u + h / 2 * a1), a3 = v + h / 2 * b2, b3 = pull(u + h / 2 * a2), a4 = v + h * b3, b4 = pull(u + h * a3), before = u;
        u += h / 6 * (a1 + 2 * a2 + 2 * a3 + a4); v += h / 6 * (b1 + 2 * b2 + 2 * b3 + b4);
        if (u > 1.6) { u = 1.6; done = true; } else if (u <= 0) { bend = (j * sub + k + before / (before - u)) * h - Math.PI; done = true; }
      }
    }
    // Still circling where the table ends: it does come out, after more turns than anyone could tell apart.
    if (!done && aim > CRITICAL) bend = TURNS - Math.PI;
    for (let j = 0; j < STEPS; j++) out[(j * PATHS + i) * 2 + 1] = bend < 0 ? -1 : bend;
  }
  return out;
}
let paths: Uint16Array | null = null;
function pathTexture(): DataTexture {
  paths ??= Uint16Array.from(lightPaths(), (n) => DataUtils.toHalfFloat(n)); const t = new DataTexture(paths, PATHS, STEPS, RGFormat, HalfFloatType);
  t.minFilter = t.magFilter = LinearFilter; t.wrapS = t.wrapT = ClampToEdgeWrapping; t.needsUpdate = true; return t;
}

export function buildBlackHole(sight: Sight, sky: { value: CubeTexture | null }): Glow {
  const group = start(sight), time = { value: 0 }, table = pathTexture();
  group.add(facing(light(FACING, /* glsl */ `
    uniform sampler2D uPaths, uNoise; uniform samplerCube uSky; uniform vec3 uAxis; uniform float uTime; ${FACING_IN} ${SKY_LOOKUP}
    const float PI = 3.14159265;
    vec2 path(float aim, float turn) { float w = aim - ${CRITICAL}, x = .5 + .5 * sign(w) * pow(abs(w) / (w < 0. ? ${CRITICAL} : ${(REACH - CRITICAL).toFixed(3)}), .33333); return textureLod(uPaths, vec2((x * ${PATHS - 1}. + .5) / ${PATHS}., (turn / ${TURNS.toFixed(5)} * ${STEPS - 1}. + .5) / ${STEPS}.), 0.).rg; }
    void main() {
      float aim = length(vAt) * ${REACH}; if (aim > ${REACH}) discard; aim = max(aim, .02);
      vec3 back = normalize(cameraPosition - vMiddle), e = normalize(vWorld - vMiddle), X = normalize(cross(uAxis, vec3(.31, .2, .93))), Z = cross(uAxis, X), color = vec3(0.); float bend = path(aim, 0.).g, last = aim < ${CRITICAL} ? 99. : PI + bend, left = 1.;
      float turn = atan(-dot(back, uAxis), dot(e, uAxis)); if (turn < 0.) turn += PI;
      for (int k = 0; k < 3; k++) {
        float at = turn + float(k) * PI; if (at > last) break; float u = path(aim, at).r; if (u < .12) continue; float r = 1. / u; if (r < 2.7 || r > 7.) continue;
        vec3 q = cos(at) * back + sin(at) * e; float angle = atan(dot(q, Z), dot(q, X)) / 6.2831853, streak = 0.;
        // Gas nearer in goes round faster. Two copies take turns, so it never winds up into a blur.
        for (int j = 0; j < 2; j++) { float s = fract(uTime / 26. + float(j) * .5), a = angle - (s - .5) * 26. * .42 * pow(r, -1.5); streak += (1. - abs(2. * s - 1.)) * (textureLod(uNoise, vec2(a * 1., r * .19 + float(j) * .37), 0.).r * .5 + textureLod(uNoise, vec2(a * 2., r * .61 + .2), 0.).r * .32 + textureLod(uNoise, vec2(a * 5., r * 1.7), 0.).r * .18); }
        streak = smoothstep(.22, .78, streak); float hot = pow(2.7 / r, 1.5), cover = smoothstep(2.7, 3.05, r) * smoothstep(7., 4.2, r) * (.3 + .7 * streak);
        // The side turning towards us is brighter, as it would be.
        float speed = sqrt(.5 / (r - 1.)), shift = pow(1. / (1. - speed * dot(cross(uAxis, q), back)), 1.8); vec3 tone = mix(mix(vec3(1., .20, .03), vec3(1., .60, .24), smoothstep(.2, .55, hot)), vec3(1., .93, .84), smoothstep(.55, 1., hot));
        color += left * tone * cover * hot * (.45 + 1.5 * streak) * shift * 2.7; left *= 1. - cover * .9;
      }
      if (aim > ${CRITICAL}) { vec3 v = normalize(vWorld - cameraPosition), s = normalize(e - v * dot(e, v)); float d = bend * smoothstep(${REACH}, ${(REACH * .55).toFixed(2)}, aim); color += left * skyAt(uSky, cos(d) * v - sin(d) * s); }
      color += left * vec3(1., .74, .46) * exp(-(aim - 2.63) * (aim - 2.63) * 225.) * .6;
      vec3 way = uAxis - back * dot(uAxis, back); float tall = length(way); way /= max(tall, .001); float along = abs(dot(e, way)) * aim, wide = length(e - way * dot(e, way)) * aim, w = .07 + along * .055; if (aim > ${CRITICAL} || dot(uAxis, back) * dot(e, way) > 0.) color += left * vec3(.32, .52, 1.) * exp(-wide * wide / (w * w)) * exp(-along * .34) * smoothstep(.4, 1.4, along) * .55 * tall;
      gl_FragColor = vec4(color, smoothstep(${REACH}, ${(REACH * .74).toFixed(2)}, aim)); ${'\n'}${OUT}
    }`, { uPaths: { value: table }, uNoise: { value: noiseTexture() }, uSky: sky, uAxis: { value: new Vector3(sight.axis.x, sight.axis.y, sight.axis.z) }, uTime: time }, false), sight.radius * REACH, 'space-black-hole-light', -12));
  return { group, update: (now) => { time.value = now; }, dispose: () => table.dispose() };
}

// ---------------------------------------------------------------- galaxy

const GALAXY = /* glsl */ `uniform float uSeed;
  vec4 paint(vec2 p) {
    float r = length(p), fade = smoothstep(1., .5, r); vec3 q = vec3(p * 3.2, uSeed), s = warp(q, .8); float a = atan(p.y, p.x) + (fbm(q * 1.4, 5) - .5) * .9, wind = a + log(r + .035) * 3.1; vec3 c = vec3(0.);
    float arm = pow(.5 + .5 * cos(2. * wind), 2.6), lane = pow(.5 + .5 * cos(2. * wind - 1.05), 7.), cloud = fbm(s * 3.4, 7), knots = pow(ridge(s * 4.2 + 9., 6), 2.2), body = exp(-r * 3.1) * fade, core = exp(-r * r * 90.) * 1.6 + exp(-r * 11.) * .9;
    c += vec3(1., .74, .48) * (core + body * .32); c += mix(vec3(.62, .70, 1.), vec3(.34, .52, 1.), smoothstep(.1, .7, r)) * arm * body * (.35 + 2.4 * cloud * cloud) * 1.7 * smoothstep(.03, .16, r);
    c += vec3(1., .24, .42) * arm * knots * body * smoothstep(.62, .86, fbm(q * 5. + 3., 4)) * 2.6; c *= 1. - .72 * lane * smoothstep(.3, .62, cloud) * smoothstep(.04, .14, r) * smoothstep(.85, .5, r);
    vec2 g = p * 300.; float dotty = hash(vec3(floor(g), 5.)); c += step(.985 - .03 * arm, dotty) * smoothstep(.6, .1, length(fract(g) - .5)) * (arm * .8 + .2) * body * 2.2 * mix(vec3(.7, .82, 1.), vec3(1., .8, .6), fract(dotty * 771.));
    return vec4(sqrt(clamp(c * fade, 0., 1.)), 1.); }`;
export function buildGalaxy(sight: Sight): Glow {
  const group = start(sight), map = { value: null as Texture | null }, material = light('varying vec2 vAt; void main() { vAt = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', `uniform sampler2D uMap; varying vec2 vAt; void main() { vec3 c = texture2D(uMap, vAt * .5 + .5).rgb; gl_FragColor = vec4(c * c * 1.5, 1.);\n${OUT}\n}`, { uMap: map });
  const disc = quiet(new Mesh(new PlaneGeometry(2, 2), material), 'space-galaxy-disc', -16), axis = new Vector3(sight.axis.x, sight.axis.y, sight.axis.z), flat = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), axis), spin = new Quaternion(); disc.scale.setScalar(sight.radius); group.add(disc);
  group.add(facing(light(FACING, `${FACING_IN} void main() { float r = length(vAt); if (r > 1.) discard; gl_FragColor = vec4(vec3(1., .76, .5) * (exp(-r * r * 26.) * .8 + exp(-r * 7.) * .22) * (1. - r), 1.);\n${OUT}\n}`, {}), sight.radius * .42, 'space-galaxy-heart', -15));
  let target: WebGLRenderTarget | null = null, painted = -1;
  return { group, update: (now) => { disc.quaternion.setFromAxisAngle(axis, now * .0035).multiply(spin.copy(flat)); }, dispose: () => { target?.dispose(); target = null; painted = -1; },
    prepare: (detail) => { if (painted === detail) return; painted = detail; target?.dispose(); target = paintFlat([512, 1024, 2048][detail], GALAXY, { uSeed: { value: sight.seed } }); map.value = target.texture; } };
}

// ---------------------------------------------------------------- what a supernova leaves

const REMNANT = /* glsl */ `uniform float uSeed;
  // Looks through a hollow, torn ball of gas, layer by layer.
  vec4 paint(vec2 p) { vec3 c = vec3(0.); if (length(p) > 1.) return vec4(0.);
    for (int i = 0; i < 26; i++) {
      vec3 q = vec3(p, (float(i) + .5) / 13. - 1.); float r = length(q); if (r > 1.) continue; vec3 n = q / max(r, .001), w = warp(q * 2.1 + uSeed, .8); float skin = .70 + (fbm(n * 2.1 + uSeed, 4) - .5) * .5, shell = exp(-(r - skin) * (r - skin) * 49.), thread = pow(ridge(w * 1.8, 5), 5.), haze = fbm(w * 1.5, 4);
      vec3 tone = mix(vec3(1., .20, .10), vec3(1., .62, .20), smoothstep(.35, .62, fbm(w + 30., 3))); tone = mix(tone, vec3(.16, .95, .72), smoothstep(.54, .7, fbm(w * 1.3 + 50., 3)) * .8);
      c += tone * (thread * 1.25 + haze * .04) * shell * .2 + vec3(.18, .38, 1.) * exp(-r * r * 5.) * haze * haze * .07 + vec3(.55, .22, .9) * smoothstep(skin, skin * .5, r) * pow(haze, 3.) * .05;
    } return vec4(sqrt(clamp(c * smoothstep(1., .82, length(p)), 0., 1.)), 1.); }`;
export function buildRemnant(sight: Sight): Glow {
  const group = start(sight), map = { value: null as Texture | null }, time = { value: 0 };
  group.add(facing(light(FACING, `uniform sampler2D uMap; uniform float uTime; ${FACING_IN} void main() { float grow = 1. + .02 * sin(uTime * .05), r = length(vAt); vec3 c = texture2D(uMap, vAt / grow * .5 + .5).rgb; vec2 q = abs(vAt); float star = exp(-r * 70.) * 3. + exp(-q.x * 260.) * exp(-q.y * 24.) + exp(-q.y * 260.) * exp(-q.x * 24.); gl_FragColor = vec4(c * c * 1.75 + vec3(.72, .86, 1.) * star * (.9 + .1 * sin(uTime * 5.)), 1.);\n${OUT}\n}`, { uMap: map, uTime: time }), sight.radius, 'space-supernova-remnant', -15));
  let target: WebGLRenderTarget | null = null, painted = -1;
  return { group, update: (now) => { time.value = now; }, dispose: () => { target?.dispose(); target = null; painted = -1; },
    prepare: (detail) => { if (painted === detail) return; painted = detail; target?.dispose(); target = paintFlat([256, 512, 1024][detail], REMNANT, { uSeed: { value: sight.seed } }); map.value = target.texture; } };
}

// ---------------------------------------------------------------- pulsar

/** A flat ribbon that turns around its own length to face whoever looks: beams, tails, flames. */
export function ribbon(rows = 1): BufferGeometry {
  const g = new BufferGeometry(), p: number[] = [], index: number[] = []; for (let i = 0; i <= rows; i++) { p.push(-1, i / rows, 0, 1, i / rows, 0); if (i) { const k = i * 2; index.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
  g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setIndex(index); return g;
}
/** Uses `uWay` (direction times length) and `uWide` (half width at both ends). */
export const RIBBON = /* glsl */ `uniform vec3 uWay; uniform vec2 uWide; varying vec2 vAt;
  void main() { vAt = position.xy; vec3 from = modelMatrix[3].xyz, w = from + uWay * position.y; vec3 side = normalize(cross(uWay, cameraPosition - w)); w += side * position.x * mix(uWide.x, uWide.y, position.y); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`;
export function buildPulsar(sight: Sight): Glow {
  const group = start(sight), time = { value: 0 }, axis = new Vector3(sight.axis.x, sight.axis.y, sight.axis.z), lean = new Vector3(1, 0, 0).cross(axis).normalize(), beam = axis.clone().applyAxisAngle(lean, .62), ways = [new Vector3(), new Vector3()], turn = new Quaternion(), long = sight.radius * 11, ends = { value: [sight.radius * .16, sight.radius * 1.7] };
  const ball = new Mesh(new SphereGeometry(1, 32, 20), new ShaderMaterial({ fog: false, uniforms: { uTime: time, uNoise: { value: noiseTexture() } }, vertexShader: WORLD, fragmentShader: `uniform sampler2D uNoise; uniform float uTime; varying vec3 vWorld, vOwn; ${NOISE_GLSL} void main() { float n = detailNoise(vOwn * 6. + uTime * .6); gl_FragColor = vec4(mix(vec3(.5, 1.1, 2.6), vec3(2.6, 3.3, 4.), n), 1.);\n${OUT}\n}` })); ball.name = 'space-neutron-star'; ball.scale.setScalar(sight.radius * .42); ball.renderOrder = -10; group.add(ball);
  group.add(facing(light(FACING, `uniform float uTime; ${FACING_IN} void main() { float r = length(vAt); if (r > 1.) discard; float ring = exp(-(r - fract(uTime * .22) * .95) * (r - fract(uTime * .22) * .95) * 169.) * (1. - fract(uTime * .22)); gl_FragColor = vec4((vec3(.45, .72, 1.) * (exp(-r * 9.) * 1.5 + .03 / (.03 + r * r) * .35) + vec3(.3, .5, 1.) * ring * .16) * (1. - r), 1.);\n${OUT}\n}`, { uTime: time }), sight.radius * 9, 'space-pulsar-glow', -9));
  ways.forEach((way) => { const m = quiet(new Mesh(ribbon(), light(RIBBON, `varying vec2 vAt; uniform float uTime; void main() { float x = abs(vAt.x), y = vAt.y; float core = exp(-x * x * 22.) * .95 + exp(-x * x * 3.6) * .3 * (1. - x); gl_FragColor = vec4(mix(vec3(.85, .95, 1.), vec3(.35, .55, 1.), y) * core * pow(max(0., 1. - y), 1.4) * (.86 + .14 * sin(y * 46. - uTime * 16.)) * 1.7, 1.);\n${OUT}\n}`, { uWay: { value: way }, uWide: ends, uTime: time })), 'space-pulsar-beam', -8); m.frustumCulled = false; group.add(m); });
  return { group, update: (now) => { time.value = now; turn.setFromAxisAngle(axis, sight.phase + now * 1.15); ways[0].copy(beam).applyQuaternion(turn).multiplyScalar(long); ways[1].copy(ways[0]).negate(); } };
}
