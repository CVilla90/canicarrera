/**
 * Planets: an ocean world with clouds and city lights, gas giants with storms,
 * lava, ice, rust and cratered moons, plus rings and air.
 *
 * Their surface is computed once and kept in a cube, so a planet costs the same to
 * draw whether it took six layers of noise or sixty.
 */
import { AdditiveBlending, Color, DoubleSide, Group, Matrix3, Matrix4, Mesh, Quaternion, RingGeometry, ShaderMaterial, SphereGeometry, Vector3, type CubeTexture, type WebGLCubeRenderTarget } from 'three';
import { paintCube } from './SpaceSky.ts';
import type { PlanetKind, Sight } from './SpaceLayout.ts';

const CRATERS = /* glsl */ `
  float craters(vec3 p, float grid) { vec3 q = p * grid, i = floor(q), f = fract(q); float h = 0.;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) { vec3 c = vec3(x, y, z), r = hash3(i + c); float size = .16 + .34 * r.z * r.z, e = length(c + r - f) / size; if (e < 1.7) h += size * ((e < 1. ? (e * e - 1.) * .95 : 0.) + exp(-(e - 1.) * (e - 1.) * 26.) * .42); }
    return h; }`;
/** Each writes the ground (`base`), its height, clouds, light of its own and shine. */
const GROUND: Record<PlanetKind, string> = {
  terran: /* glsl */ `
    vec3 q = warp(p * 1.5 + o, 1.3); float h = fbm(q, 8) - .515, land = smoothstep(0., .012, h), peaks = ridge(p * 5. + o, 7) * smoothstep(.02, .12, h), wet = fbm(p * 3.1 + o + 40., 5), lat = abs(p.y) + (fbm(p * 5. + o, 4) - .5) * .22, ice = smoothstep(.74, .8, lat);
    vec3 sea = mix(vec3(.006, .035, .13), vec3(.02, .30, .36), exp(min(0., h) * 26.)), soil = mix(vec3(.52, .36, .18), vec3(.045, .16, .035), smoothstep(.4, .58, wet + lat * .12)); soil = mix(soil, vec3(.20, .16, .13), smoothstep(.35, .7, peaks)); soil = mix(soil, vec3(.85), smoothstep(.62, .85, peaks + lat * .3));
    base = mix(mix(sea, soil, land), vec3(.86, .92, .97), ice); height = land * (.35 + .6 * peaks) + ice * .1; shine = (1. - land) * (1. - ice);
    float bands = .5 + .5 * sin(p.y * 9. + 2. * fbm(p * 2. + o, 3)); vec3 w = warp(p * vec3(2.2, 3.4, 2.2) + o * 2., 2.2); cloud = smoothstep(.47, .74, fbm(w, 8) + .1 * bands) * .95;
    float town = smoothstep(.5, .72, fbm(p * 7. + o, 4)) * land * (1. - ice) * (1. - smoothstep(.3, .6, peaks)); light = town * (pow(noise(p * 95.), 4.) * 1.4 + step(.86, hash(floor(p * 240.))) * .9);`,
  gas: /* glsl */ `
    vec3 q = p; for (int i = 0; i < 5; i++) { vec3 c = normalize(hash3(vec3(uSeed, float(i), 3.)) * vec3(2., 1.1, 2.) - vec3(1., .55, 1.)); float e = length((p - c) * vec3(1., 2.1, 1.)) / (.10 + .2 * hash(vec3(uSeed, float(i), 9.))), turn = 5.5 * exp(-e * e * 1.6); vec3 a = q - c; float s = sin(turn), k = cos(turn); q = c + a * k + cross(c, a) * s; light = max(light, 0.); height += exp(-e * e * 3.) * .5; }
    float churn = fbm(q * vec3(3., 13., 3.) + o, 7), y = q.y + (churn - .5) * .085 + (fbm(q * vec3(8., 40., 8.) + o, 5) - .5) * .022, wide = fbm(vec3(y * 5.5, o.x, 1.), 3), fine = fbm(vec3(y * 21., o.y, 4.), 4);
    base = mix(mix(uTone, uTone2, smoothstep(.34, .64, wide)), mix(uTone3, vec3(.96, .93, .88), .12), smoothstep(.44, .68, fine) * .85); base *= .52 + .62 * churn; base = mix(base, uTone3 * .8, clamp(height, 0., 1.) * .7); base = mix(base, base * vec3(.55, .62, .8), smoothstep(.7, 1., abs(p.y))); height = churn * .12;`,
  lava: /* glsl */ `
    vec3 q = warp(p * 2.2 + o, .9); float plate = fbm(q, 7), crack = ridge(q * 1.5, 5), vein = ridge(q * 4.7 + 8., 5); base = mix(vec3(.035, .026, .026), vec3(.17, .105, .08), plate); height = plate * .8 - smoothstep(.72, .95, crack) * .5;
    light = smoothstep(.70, .93, crack) + smoothstep(.76, .95, vein) * .45 * smoothstep(.35, .6, plate) + smoothstep(.36, .27, plate) * .9; light = clamp(light, 0., 1.);`,
  ice: /* glsl */ `
    vec3 q = warp(p * 1.8 + o, .7); float sheet = fbm(q, 7), line = smoothstep(.86, .98, ridge(q * 1.5, 3)), hair = smoothstep(.84, .98, ridge(q * 4.4 + 5., 4)); base = mix(vec3(.36, .60, .80), vec3(.86, .94, 1.), smoothstep(.36, .62, sheet)); base = mix(base, vec3(.40, .25, .21), line * .55 + hair * .28); base = mix(base, vec3(.12, .36, .58), smoothstep(.62, .74, fbm(q * 2.3 + 20., 5)) * .6);
    height = sheet * .4 - line * .25 - hair * .12 + craters(p + o, 7.) * .3; shine = .4 * smoothstep(.5, .7, sheet); cloud = smoothstep(.62, .86, fbm(warp(p * 2.4 + o, 1.6), 6)) * .4;`,
  moon: /* glsl */ `
    float sea = smoothstep(.47, .6, fbm(warp(p * 1.4 + o, .6), 5)), pits = craters(p + o, 3.) * .9 + craters(p + o, 7.) * .6 + craters(p + o, 16.) * .4 + craters(p + o, 34.) * .25; base = mix(vec3(.40, .385, .365), vec3(.15, .15, .16), sea) * (.8 + .5 * fbm(p * 9. + o, 5)) * (1. + pits * .55); height = .5 + pits * .8 + fbm(p * 14. + o, 5) * .12;`,
  desert: /* glsl */ `
    vec3 q = warp(p * 1.6 + o, 1.1); float dune = fbm(q, 7), dark = smoothstep(.5, .62, fbm(q * 1.4 + 13., 6)), gorge = smoothstep(.84, .97, ridge(q * 1.1 + 3., 4)); base = mix(vec3(.50, .19, .075), vec3(.78, .43, .21), dune); base = mix(base, vec3(.20, .095, .07), dark * .75 + gorge * .5); float cap = smoothstep(.93, .96, abs(p.y) + (fbm(p * 7. + o, 4) - .5) * .09); base = mix(base, vec3(.9, .9, .93), cap);
    height = dune * .5 - gorge * .7 + craters(p + o, 5.) * .5 + craters(p + o, 13.) * .3; cloud = smoothstep(.66, .86, fbm(warp(p * vec3(2., 4., 2.) + o, 1.4), 6)) * .45;`,
};
/** `uPart` 0 stores colour and height, 1 stores clouds, light and shine. */
const paintGround = (kind: PlanetKind): string => `uniform float uSeed; uniform int uPart; uniform vec3 uTone, uTone2, uTone3; ${CRATERS}
  vec4 paint(vec3 p) { vec3 o = vec3(uSeed * 1.31, uSeed * .77, uSeed * 2.11), base = vec3(0.); float height = 0., cloud = 0., light = 0., shine = 0.; ${GROUND[kind]}
    return uPart == 0 ? vec4(sqrt(clamp(base, 0., 1.)), clamp(height * .5 + .35, 0., 1.)) : vec4(clamp(vec3(cloud, light, shine), 0., 1.), 1.); }`;

/** Density of a ring system at a distance from the planet's middle, in planet radii. */
const RING = /* glsl */ `
  float ringHash(float x) { return fract(sin(x * 91.7 + uRingSeed) * 4371.5); }
  float ringNoise(float x) { float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(ringHash(i), ringHash(i + 1.), f); }
  float ringAt(float r) { float d = .32 + .42 * ringNoise(r * 14.) + .28 * ringNoise(r * 61.) + .16 * ringNoise(r * 190.); d *= smoothstep(1.32, 1.5, r) * smoothstep(2.42, 2.3, r); d *= 1. - .93 * smoothstep(.035, .012, abs(r - 2.02)); d *= 1. - .7 * smoothstep(.016, .004, abs(r - 2.24)); return clamp(d * mix(.55, 1.15, smoothstep(1.5, 1.72, r)), 0., 1.); }`;

const AIR: Record<PlanetKind, number> = { terran: 0x5aa8ff, gas: 0xffd9a0, lava: 0xff5a1e, ice: 0x9fdcff, moon: 0x000000, desert: 0xffa066 };
const RELIEF: Record<PlanetKind, number> = { terran: .5, gas: .12, lava: .8, ice: .6, moon: 1, desert: .8 };
const GASES = [[0xc9965a, 0xf0dcb4, 0x9a4a2a], [0x2f6fb8, 0xa9dcf2, 0x1d3f86], [0x7a4fb0, 0xe7b6d8, 0x3d2a80], [0x3f9c8c, 0xdff0c8, 0x1f5c66]] as const;

export interface Planet { group: Group; prepare: (detail: number) => void; setDetail: (detail: number) => void; update: (time: number) => void; dispose: () => void }
const SEGMENTS = [40, 72, 112] as const, HOST_SEGMENTS = [72, 128, 200] as const;

export function buildPlanet(sight: Sight, sun: Vector3): Planet {
  const host = sight.role === 'host', ringed = sight.kind === 'ringed', kind = (ringed ? 'gas' : sight.kind) as PlanetKind, group = new Group(); group.name = `space-${sight.kind}`; group.position.set(sight.x, sight.y, sight.z);
  const tones = GASES[ringed ? 0 : Math.floor(sight.hue * 4) % 4], map = { value: null as CubeTexture | null }, aux = { value: null as CubeTexture | null }, spin = { value: new Matrix3() }, drift = { value: 0 }, time = { value: 0 }, step = { value: .004 }, axis = new Vector3(sight.axis.x, sight.axis.y, sight.axis.z), stand = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), axis);
  const shared = { uSun: { value: sun }, uCentre: { value: group.position }, uRadius: { value: sight.radius }, uAxis: { value: axis }, uRingSeed: { value: sight.seed }, uAir: { value: new Color(kind === 'gas' ? tones[1] : AIR[kind]) } };
  const ground = new ShaderMaterial({ fog: false, defines: { RINGED: ringed ? 1 : 0, LAVA: kind === 'lava' ? 1 : 0, FINE: 1 }, uniforms: { ...shared, uMap: map, uAux: aux, uSpin: spin, uDrift: drift, uTime: time, uStep: step, uRelief: { value: RELIEF[kind] * (host ? .016 : .03) } },
    vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `
      uniform vec3 uSun, uCentre, uAxis, uAir; uniform float uRadius, uRingSeed, uDrift, uTime, uStep, uRelief; uniform samplerCube uMap, uAux; uniform mat3 uSpin; varying vec3 vWorld; ${RING}
      void main() {
        vec3 n = normalize(vWorld - uCentre), v = normalize(cameraPosition - vWorld), l = normalize(uSun - uCentre), d = uSpin * n; vec4 a = textureCube(uMap, d); vec3 base = a.rgb * a.rgb, own = textureCube(uAux, d).rgb, bent = n;
        #if FINE == 1
          vec3 t = normalize(cross(d, vec3(.02, 1., .01))), b = cross(d, t); vec2 slope = vec2(textureCube(uMap, d + t * uStep).a - a.a, textureCube(uMap, d + b * uStep).a - a.a) / uStep;
          bent = normalize((d - (t * slope.x + b * slope.y) * uRelief) * uSpin);
        #endif
        float high = dot(n, l), day = max(0., dot(bent, l)) * smoothstep(-.02, .16, high), shade = 1.;
        float c = cos(uDrift), s = sin(uDrift); vec3 e = vec3(d.x * c - d.z * s, d.y, d.x * s + d.z * c), sunward = uSpin * l; vec3 g = vec3(sunward.x * c - sunward.z * s, sunward.y, sunward.x * s + sunward.z * c);
        float cloud = textureCube(uAux, e).r, under = textureCube(uAux, e + g * .014).r; shade *= 1. - .55 * under * (1. - cloud);
        #if RINGED == 1
          // Shadow of the rings: where the way to the sun goes through their plane.
          float k = -dot(n, uAxis) / dot(l, uAxis); if (k > 0.) shade *= 1. - .82 * ringAt(length(n + l * k));
        #endif
        vec3 warm = mix(vec3(1., .42, .2), vec3(1., .96, .9), smoothstep(-.02, .32, high)), color = base * warm * day * shade * 1.5;
        color += vec3(1., .9, .72) * own.b * pow(clamp(dot(reflect(-l, n), v), 0., 1.), 48.) * smoothstep(0., .2, high) * (1. - cloud) * 1.5;
        color = mix(color, warm * vec3(1.25) * max(0., high * .92 + .08) * smoothstep(-.08, .2, high), cloud * .92);
        #if LAVA == 1
          color += mix(vec3(1.5, .12, .01), vec3(3.2, 1.3, .22), own.g) * own.g * (1.15 + .35 * sin(uTime * .7 + a.a * 30.));
        #else
          color += vec3(1.5, .92, .42) * own.g * smoothstep(.1, -.12, high) * (1. - cloud * .8) * 1.5;
        #endif
        color += base * .022; float rim = pow(clamp(1. - dot(n, v), 0., 1.), 3.2); color += uAir * rim * smoothstep(-.3, .45, high) * .7;
        gl_FragColor = vec4(color, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const ball = new Mesh(new SphereGeometry(1, 40, 24), ground); ball.name = `space-planet-${kind}`; ball.scale.setScalar(sight.radius); ball.renderOrder = -10; group.add(ball); const extras: Mesh[] = [];
  if (kind !== 'moon') {
    const deep = host ? .035 : .075, air = new Mesh(ball.geometry, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false, uniforms: { ...shared, uDeep: { value: deep } },
      vertexShader: 'varying vec3 vWorld; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uCentre, uAir; uniform float uRadius, uDeep; varying vec3 vWorld;
        // How close the line of sight passes to the ground decides how much air it goes through.
        void main() { vec3 way = normalize(vWorld - cameraPosition), to = uCentre - cameraPosition; float along = dot(to, way); vec3 p = way * along - to; float h = length(p) / uRadius - 1.; if (h < -.002) discard;
          float high = dot(normalize(p), normalize(uSun - uCentre)), glow = exp(-max(h, 0.) / uDeep * 3.4) * smoothstep(uDeep * 1.7, uDeep * .6, h) * smoothstep(-.42, .4, high);
          gl_FragColor = vec4(mix(vec3(1., .35, .12), uAir, smoothstep(-.2, .3, high)) * glow * 1.05, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); air.name = 'space-air'; air.scale.setScalar(sight.radius * (1 + deep * 2)); air.renderOrder = -9; air.raycast = () => {}; group.add(air); extras.push(air);
  }
  if (ringed) {
    const rings = new Mesh(new RingGeometry(1.32, 2.42, 160, 1), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, uniforms: { ...shared },
      vertexShader: 'varying vec3 vWorld; varying vec2 vAt; void main() { vAt = position.xy; vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uCentre, uAxis; uniform float uRadius, uRingSeed; varying vec3 vWorld; varying vec2 vAt; ${RING}
        void main() { float r = length(vAt), thick = ringAt(r); vec3 p = (vWorld - uCentre) / uRadius, l = normalize(uSun - uCentre), v = normalize(cameraPosition - vWorld); float along = dot(p, l), away = length(p - l * along), dark = along < 0. ? smoothstep(1.03, .96, away) : 0.;
          float front = sign(dot(l, uAxis)) * sign(dot(v, uAxis)), lit = mix(.42, 1., step(0., front)); vec3 tone = mix(vec3(.72, .57, .41), vec3(.98, .92, .82), ringNoise(r * 23. + 7.));
          gl_FragColor = vec4(tone * lit * (1. - .94 * dark) * 1.05, thick * .93);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` })); rings.name = 'space-rings'; rings.scale.setScalar(sight.radius); rings.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), axis); rings.renderOrder = -8; rings.userData.hollow = true; group.add(rings); extras.push(rings);
  }
  let targets: WebGLCubeRenderTarget[] = [], painted = -1; const turn = new Matrix4(), q = new Quaternion();
  return { group,
    prepare: (detail) => { if (painted === detail) return; painted = detail; targets.forEach((t) => t.dispose()); const size = (host ? [512, 1024, 1536] : [128, 256, 512])[detail], uniforms = { uSeed: { value: sight.seed }, uPart: { value: 0 }, uTone: { value: new Color(tones[0]) }, uTone2: { value: new Color(tones[1]) }, uTone3: { value: new Color(tones[2]) } }, paint = paintGround(kind);
      const first = paintCube(size, paint, uniforms); uniforms.uPart.value = 1; const second = paintCube(Math.max(128, size * .75), paint, uniforms); targets = [first, second]; map.value = first.texture; aux.value = second.texture; step.value = 2.2 / size; },
    setDetail: (detail) => { const old = ball.geometry, n = (host ? HOST_SEGMENTS : SEGMENTS)[detail]; ball.geometry = new SphereGeometry(1, n, n >> 1); extras.forEach((m) => { if (m.name === 'space-air') m.geometry = ball.geometry; }); old.dispose(); const fine = detail > 0 ? 1 : 0; if (ground.defines.FINE !== fine) { ground.defines.FINE = fine; ground.needsUpdate = true; } },
    update: (now) => { time.value = now; drift.value = now * (host ? .0016 : .006); q.setFromAxisAngle(axis, sight.phase + now * (host ? .0022 : .014)).multiply(stand).invert(); spin.value.setFromMatrix4(turn.makeRotationFromQuaternion(q)); },
    dispose: () => { targets.forEach((t) => t.dispose()); targets = []; painted = -1; map.value = aux.value = null; } };
}
