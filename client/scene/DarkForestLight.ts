/**
 * Light and air of the Dark Forest: the canopy overhead, the few rays that get
 * through it, mist, flames, and things that glow.
 *
 * The rays exist twice. On Mid and High the canopy is a real shadow caster with
 * holes in it, so sunlight lands on roots, stones and passing marbles, and High's
 * air scattering turns the same holes into visible shafts. Low casts no shadows,
 * so it gets painted beams and patches of light in the same places.
 */
import { AdditiveBlending, BackSide, BufferAttribute, type BufferGeometry, Color, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix3, Matrix4, Mesh, MeshDepthMaterial, MeshStandardMaterial,
  PlaneGeometry, Quaternion, ShaderMaterial, SphereGeometry, Vector3, Vector4, type IUniform } from 'three';
import { stream } from '@shared/rng.ts';
import { NOISE_GLSL, noiseTexture } from '../render/noiseTexture.ts';
import { worldLight } from '../render/worldLight.ts';
import type { DarkForest, Ray, Spot } from './DarkForestLayout.ts';

const OUT = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n';
export const forestSun = (): Vector3 => new Vector3(...worldLight('selvaoscura', false).direction).normalize();

/** Leaves so thick that the sky is a scatter of bright pinholes. */
export function canopySky(reach: number): { mesh: Mesh; air: { value: Color }; open: { value: number } } {
  const air = { value: new Color() }, open = { value: 0 };
  const mesh = new Mesh(new SphereGeometry(Math.max(reach * 3, 400), 24, 16), new ShaderMaterial({ side: BackSide, depthWrite: false, fog: false,
    uniforms: { uAir: air, uOpen: open, uNoise: { value: noiseTexture() } },
    vertexShader: 'varying vec3 vDir; void main(){vDir=position;gl_Position=(projectionMatrix*modelViewMatrix*vec4(position,1.0)).xyww;}',
    fragmentShader: /* glsl */ `varying vec3 vDir; uniform vec3 uAir; uniform float uOpen; uniform sampler2D uNoise; ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir); float h = max(d.y, 0.); vec2 p = d.xz / (h + .16);
        float leaves = detailNoise(vec3(p.x, 0., p.y) * 13.) * .5 + detailNoise(vec3(p.x, 3., p.y) * 31.) * .5;
        vec3 color = mix(uAir, uAir * (.34 + .5 * leaves), smoothstep(.02, .5, h));
        float gap = smoothstep(.76 - .19 * uOpen, .84 - .14 * uOpen, leaves) * smoothstep(.1, .55, h);
        color += vec3(.95, 1., .72) * gap * (.35 + 1.5 * uOpen);
        // Far trunks, only just darker than the air between them.
        float turn = atan(d.z, d.x); float trunks = smoothstep(.56, .7, detailNoise(vec3(turn * 17., 1., 2.))) * smoothstep(.42, .1, abs(d.y - .1));
        gl_FragColor = vec4(color * (1. - .3 * trunks), 1.); ${OUT}
      }` }));
  mesh.renderOrder = -1; mesh.name = 'dark-canopy-sky'; return { mesh, air, open };
}

const MAX_HOLES = 40;
/** The canopy as the sun sees it: solid, with holes over the rays' landing points. Follows the pack. */
export function canopyMask(rays: readonly Ray[]): { mesh: Mesh; follow: (focus: Vector3) => void } {
  const sun = forestSun(), right = new Vector3().crossVectors(new Vector3(0, 1, 0), sun).normalize(), up = new Vector3().crossVectors(sun, right).normalize(), at = new Vector3();
  // The widest first, in case a long course has more rays than the shader has room for.
  const holes = [...rays].sort((a, b) => Number(b.kind !== 'canopy') - Number(a.kind !== 'canopy') || b.radius - a.radius).slice(0, MAX_HOLES)
    .map((ray) => { at.set(ray.x, ray.y, ray.z); return new Vector4(at.dot(right), at.dot(up), ray.radius, ray.kind === 'canopy' ? .5 : .16); });
  const count = holes.length; while (holes.length < MAX_HOLES) holes.push(new Vector4(0, 0, -1, 0));
  const uniforms: Record<string, IUniform> = { uHoles: { value: holes }, uRight: { value: right }, uUp: { value: up }, uNoise: { value: noiseTexture() } };
  const depth = new MeshDepthMaterial({ side: DoubleSide });
  depth.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'varying vec3 vMask;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvMask = (modelMatrix * vec4(position, 1.)).xyz;');
    shader.fragmentShader = `varying vec3 vMask; uniform vec4 uHoles[${MAX_HOLES}]; uniform vec3 uRight, uUp; uniform sampler2D uNoise; ${NOISE_GLSL}\n` + shader.fragmentShader.replace('#include <clipping_planes_fragment>', /* glsl */ `
      vec2 mask = vec2(dot(vMask, uRight), dot(vMask, uUp));
      for (int i = 0; i < ${Math.max(1, count)}; i++) {
        vec2 off = mask - uHoles[i].xy; float a = atan(off.y, off.x) + uHoles[i].x;
        // Leaves crowd the rim, so no patch of light is a circle.
        float rim = uHoles[i].z * (1. + uHoles[i].w * (sin(a * 5.) * .5 + sin(a * 9. + 2.) * .35 + sin(a * 17.) * .25));
        if (dot(off, off) < rim * rim && (uHoles[i].w < .3 || detailNoise(vec3(mask.x, 0., mask.y) * 2.1) * .65 + detailNoise(vec3(mask.x, 0., mask.y) * 6.7) * .35 > .5)) discard;
      }
      #include <clipping_planes_fragment>`);
  };
  depth.customProgramCacheKey = () => `canopy-mask-v2:${count}`;
  // Never seen: it writes neither colour nor depth. It only has to exist for the shadow pass.
  const mesh = new Mesh(new PlaneGeometry(380, 380), new MeshStandardMaterial({ colorWrite: false, depthWrite: false, side: DoubleSide }));
  mesh.name = 'dark-canopy-mask'; mesh.customDepthMaterial = depth; mesh.quaternion.setFromUnitVectors(new Vector3(0, 0, 1), sun); mesh.frustumCulled = false;
  return { mesh, follow: (focus) => { mesh.position.copy(focus).addScaledVector(sun, 135); } };
}

/** Painted shafts of light, bright along their middle and gone at their edges. */
export function lightBeams(rays: readonly Ray[]): { group: Group; strength: { value: number }; pools: InstancedMesh; time: { value: number } } {
  const group = new Group(), strength = { value: 1 }, time = { value: 0 }, sun = forestSun(), long = 62; group.name = 'dark-light-beams';
  const geometry = new CylinderGeometry(.8, 1, 1, 18, 1, true); geometry.translate(0, .5, 0);
  const color = new Color(0xffeeb8), noise = { value: noiseTexture() };
  const beam = new InstancedMesh(geometry, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uStrength: strength, uColor: { value: color }, uTime: time, uNoise: noise },
    vertexShader: /* glsl */ `attribute float aPower; varying vec3 vNormalView, vView, vAt; varying float vUp, vPower;
      void main() { vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.); vAt = world.xyz; vUp = position.y; vPower = aPower;
        vec3 n = normalize(vec3(normal.x, 0., normal.z)); vNormalView = normalize(normalMatrix * mat3(instanceMatrix) * n); vec4 view = viewMatrix * world; vView = view.xyz; gl_Position = projectionMatrix * view; }`,
    fragmentShader: /* glsl */ `varying vec3 vNormalView, vView, vAt; varying float vUp, vPower; uniform vec3 uColor; uniform float uStrength, uTime; uniform sampler2D uNoise; ${NOISE_GLSL}
      void main() { float edge = min(1., abs(dot(vNormalView / max(length(vNormalView), .001), normalize(vView)))); float dust = .6 + .8 * detailNoise(vAt * .55 + vec3(uTime * .18, -uTime * .1, 0.));
        float a = pow(edge, 2.6) * smoothstep(0., .05, vUp) * pow(clamp(1. - vUp, 0., 1.), .8) * dust * vPower * uStrength * exp(-max(0., -vView.z - 12.) * .0095) * smoothstep(3., 26., -vView.z);
        gl_FragColor = vec4(uColor * a, 1.); ${OUT} }` }), rays.length);
  const pools = new InstancedMesh(new PlaneGeometry(2.6, 2.6).rotateX(-Math.PI / 2), new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uColor: { value: color }, uNoise: noise },
    vertexShader: 'varying vec2 vUv; varying float vFar; void main() { vUv = uv * 2. - 1.; vec4 view = modelViewMatrix * instanceMatrix * vec4(position, 1.); vFar = -view.z; gl_Position = projectionMatrix * view; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vFar; uniform vec3 uColor; uniform sampler2D uNoise; ${NOISE_GLSL}
      void main() { float d = length(vUv); gl_FragColor = vec4(uColor * .2 * smoothstep(1., .3, d + .35 * (detailNoise(vec3(vUv.x, 0., vUv.y) * 4.) - .5)) * exp(-vFar * .014), 1.); ${OUT} }` }), rays.length);
  const matrix = new Matrix4(), lean = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), sun), flat = new Quaternion(), p = new Vector3(), s = new Vector3(), power = new Float32Array(rays.length);
  rays.forEach((ray, i) => {
    beam.setMatrixAt(i, matrix.compose(p.set(ray.x, ray.y - 1.5, ray.z), lean, s.set(ray.radius, long, ray.radius)));
    pools.setMatrixAt(i, matrix.compose(p.set(ray.x, ray.y + .25, ray.z), flat, s.set(ray.radius, 1, ray.kind === 'gap' ? ray.radius : 0)));
    power[i] = ray.kind === 'temple' ? .34 : ray.kind === 'gap' ? .3 : .13;
  });
  geometry.setAttribute('aPower', new InstancedBufferAttribute(power, 1)); beam.name = 'dark-beams'; pools.name = 'dark-light-pools'; beam.frustumCulled = pools.frustumCulled = false; beam.renderOrder = 3; pools.renderOrder = 2;
  group.add(beam, pools); return { group, strength, pools, time };
}

/** Low mist: wide soft sheets a little above the ground, drifting. */
export function groundMist(forest: DarkForest): { mesh: InstancedMesh; time: { value: number }; color: { value: Color } } {
  const rng = stream(forest.seed, 'cosmetic:dark-forest:mist:v1'), spots: { x: number; y: number; z: number; r: number; p: number }[] = [], end = forest.mouth?.s ?? forest.course.finishS;
  for (const p of forest.points) if (p.s > forest.plan.treetopEnd * .8 && p.s < end - 6 && spots.length < 110 && rng.chance(.62)) {
    const a = rng.range(0, 6.3), off = rng.range(0, 24), x = p.x + Math.cos(a) * off, z = p.z + Math.sin(a) * off; spots.push({ x, y: Math.min(forest.terrain.meshHeightAt(x, z) + rng.range(.9, 2.4), p.y - 3.4), z, r: rng.range(9, 17), p: rng.range(0, 40) }); }
  const time = { value: 0 }, color = { value: new Color() };
  const mesh = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, uniforms: { uTime: time, uColor: color, uNoise: { value: noiseTexture() } },
    vertexShader: 'varying vec2 vUv; varying vec3 vAt; varying float vFar; void main() { vUv = uv * 2. - 1.; vec4 world = modelMatrix * instanceMatrix * vec4(position, 1.); vAt = world.xyz; vec4 view = viewMatrix * world; vFar = -view.z; gl_Position = projectionMatrix * view; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying vec3 vAt; varying float vFar; uniform float uTime; uniform vec3 uColor; uniform sampler2D uNoise; ${NOISE_GLSL}
      void main() { vec3 p = vec3(vAt.x + uTime * .5, 0., vAt.z - uTime * .32) * .16; float wisps = detailNoise(p) * .6 + detailNoise(p * 2.7 + 5.) * .4;
        float a = smoothstep(1., .15, length(vUv)) * smoothstep(.3, .75, wisps) * .5 * smoothstep(3., 14., vFar) * exp(-vFar * .006);
        gl_FragColor = vec4(uColor, a); ${OUT} }` }), spots.length);
  const m = new Matrix4(), q = new Quaternion(), v = new Vector3(), s = new Vector3();
  spots.forEach((spot, i) => mesh.setMatrixAt(i, m.compose(v.set(spot.x, spot.y, spot.z), q.setFromAxisAngle(new Vector3(0, 1, 0), spot.p), s.set(spot.r, 1, spot.r))));
  mesh.name = 'dark-mist'; mesh.renderOrder = 1; mesh.frustumCulled = false; return { mesh, time, color };
}

/** Camera-facing flames. */
export function flames(at: readonly Spot[]): { mesh: InstancedMesh; time: { value: number } } {
  const time = { value: 0 }, mesh = new InstancedMesh(new PlaneGeometry(1.3, 2.1).translate(0, .8, 0), new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: { uTime: time, uNoise: { value: noiseTexture() } },
    vertexShader: 'varying vec2 vUv; varying float vSeed; void main() { vUv = uv; vec3 c = instanceMatrix[3].xyz; vSeed = c.x + c.z; vec4 view = modelViewMatrix * vec4(c, 1.); vec3 up = mat3(viewMatrix) * vec3(0., 1., 0.); view.xyz += vec3(position.x, 0., 0.) + up * position.y; gl_Position = projectionMatrix * view; }',
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vSeed; uniform float uTime; uniform sampler2D uNoise; ${NOISE_GLSL}
      void main() { vec2 p = vUv; float n = detailNoise(vec3(p.x * 3. + vSeed, 0., p.y * 2.6 - uTime * 3.1)) * .6 + detailNoise(vec3(p.x * 7. + vSeed, 4., p.y * 5. - uTime * 5.3)) * .4;
        float w = abs(p.x - .5 + (n - .5) * .5 * p.y) * 2.; float body = smoothstep(.62 * (1. - p.y) + .06, .0, w) * smoothstep(0., .1, p.y) * smoothstep(1., .35, p.y + (n - .5) * .7);
        gl_FragColor = vec4(mix(vec3(1.5, .32, .04), vec3(2.6, 1.7, .6), body * body) * body, 1.); ${OUT} }` }), at.length);
  const m = new Matrix4(); at.forEach((p, i) => mesh.setMatrixAt(i, m.makeTranslation(p.x, p.y + 2.45, p.z)));
  mesh.name = 'dark-flames'; mesh.frustumCulled = false; mesh.renderOrder = 4; return { mesh, time };
}

/** Clear stones that answer the marbles: dull in the dark, then flashing facet by facet as the pack goes by. */
export function gemMaterial(pack: { value: Vector3 }): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ color: 0x6d7a8c, roughness: .05, metalness: .1, flatShading: true, envMapIntensity: 2.2 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPack = pack;
    shader.vertexShader = 'varying vec3 vGem; varying float vGemId;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vGem = (modelMatrix * instanceMatrix * vec4(position, 1.)).xyz; vGemId = fract(instanceMatrix[3].x * .37 + instanceMatrix[3].z * .73);
      #else
        vGem = (modelMatrix * vec4(position, 1.)).xyz; vGemId = 0.;
      #endif`);
    shader.fragmentShader = 'varying vec3 vGem; varying float vGemId; uniform vec3 uPack;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      float near = smoothstep(30., 5., distance(vGem, uPack)); vec3 eye = normalize(vViewPosition);
      float edge = pow(1. - saturate(abs(dot(normal, eye))), 2.);
      // Each facet lights at its own angle, so a cluster twinkles as the camera moves past.
      float angle = dot(normal, eye) * 31. + dot(normalize(uPack - vGem), vec3(3.1, 5.3, 2.7)) * 6. + vGemId * 43.;
      float flash = pow(max(0., sin(angle)), 26.);
      totalEmissiveRadiance += diffuseColor.rgb * (.04 + .9 * edge + near * (.25 + 2.2 * edge)) + mix(vec3(1.), diffuseColor.rgb, .35) * flash * (.12 + 3.4 * near);`);
  };
  material.customProgramCacheKey = () => 'dark-gem-v1'; return material;
}

/** Light already worked out per vertex, from everything that glows nearby. Costs nothing per frame. */
export function bakedGlow(material: MeshStandardMaterial): MeshStandardMaterial {
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = 'attribute vec3 aGlow; varying vec3 vGlow;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;');
    shader.fragmentShader = 'varying vec3 vGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vGlow;');
  };
  material.customProgramCacheKey = () => 'dark-baked-glow-v1'; return material;
}
export interface GlowSource { x: number; y: number; z: number; r: number; g: number; b: number; reach: number }
/** Adds `aGlow` to a shape whose vertices are already in world space, or placed by `matrix`. */
export function bakeGlow(g: BufferGeometry, sources: readonly GlowSource[], matrix?: Matrix4): void {
  const p = g.getAttribute('position'), n = g.getAttribute('normal'), glow = new Float32Array(p.count * 3), at = new Vector3(), up = new Vector3(), turn = matrix && new Matrix3().getNormalMatrix(matrix);
  const cells = new Map<string, GlowSource[]>(), CELL = 12;
  for (const s of sources) for (let i = Math.floor((s.x - s.reach) / CELL); i <= Math.floor((s.x + s.reach) / CELL); i++) for (let j = Math.floor((s.z - s.reach) / CELL); j <= Math.floor((s.z + s.reach) / CELL); j++) { const key = `${i}:${j}`, cell = cells.get(key); if (cell) cell.push(s); else cells.set(key, [s]); }
  for (let i = 0; i < p.count; i++) {
    at.fromBufferAttribute(p, i); up.fromBufferAttribute(n, i); if (matrix) { at.applyMatrix4(matrix); up.applyMatrix3(turn!).normalize(); } let r = 0, gg = 0, b = 0;
    for (const s of cells.get(`${Math.floor(at.x / CELL)}:${Math.floor(at.z / CELL)}`) ?? []) {
      const dx = s.x - at.x, dy = s.y - at.y, dz = s.z - at.z, d = Math.hypot(dx, dy, dz); if (d >= s.reach) continue;
      const fade = 1 - d / s.reach, facing = .3 + .7 * Math.max(0, (dx * up.x + dy * up.y + dz * up.z) / Math.max(d, .1)), w = fade * fade * facing; r += s.r * w; gg += s.g * w; b += s.b * w;
    }
    glow[i * 3] = r; glow[i * 3 + 1] = gg; glow[i * 3 + 2] = b;
  }
  g.setAttribute('aGlow', new BufferAttribute(glow, 3));
}

/** Fungus lights itself with its own vertex colours. */
export function glowMaterial(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .7, metalness: 0, side: DoubleSide });
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vColor.rgb * .8;'); };
  material.customProgramCacheKey = () => 'dark-glow-v1'; return material;
}
