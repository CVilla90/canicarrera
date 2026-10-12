/** Volcanic scenery with bounded GPU/particle budgets and absolute-time animation. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, DynamicDrawUsage,
  Group, Mesh, MeshStandardMaterial, Points, ShaderMaterial } from 'three';
import { stream } from '@shared/rng.ts';
import { eruptionParticle, volcanoHeight, type MagmaLayout, type Volcano } from './MagmaLayout.ts';

/** World-coordinate liquid veins and crust rafts. Shared by floor and mountain streams. */
export function magmaMaterial(flow = false) {
  const time = { value: 0 };
  const material = new MeshStandardMaterial({ color: 0x50342b, roughness: .73, metalness: .08,
    emissive: 0xff6414, emissiveIntensity: 1.8, side: DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.uLavaTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLavaPosition;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLavaPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uLavaTime; varying vec3 vLavaPosition;
      float lavaNoise(vec2 p) { return sin(p.x + sin(p.y * 1.17)) * sin(p.y * .73 + cos(p.x * .81)); }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec2 p = vLavaPosition.xz * ${flow ? '.85' : '.21'};
      float n = lavaNoise(p + vec2(uLavaTime * .045, -uLavaTime * .035));
      float small = lavaNoise(p * 3.3 + vec2(-uLavaTime * .11, uLavaTime * .08));
      float molten = ${flow ? '.72 + .28 * smoothstep(-.6, .6, small)' : '1.0 - smoothstep(.12, .45, abs(n + small * .15))'};
      vec3 hot = mix(vec3(1.0, .025, .002), vec3(1.0, .27, .012), molten * molten);
      totalEmissiveRadiance = hot * molten * ${flow ? '1.9' : '1.05'};
      diffuseColor.rgb = mix(vec3(.035, .023, .025), vec3(.18, .052, .008), molten);
      roughnessFactor = mix(.94, .43, molten);`);
  };
  material.customProgramCacheKey = () => `magma-flow-${flow}-v1`;
  return { material, update: (t: number) => { time.value = t; } };
}

function mountainGeometry(v: Volcano) {
  const positions: number[] = [], indices: number[] = [], segments = 48;
  const rings = [0, .08, .12, .17, .19, ...Array.from({ length: 41 }, (_, i) => .2 + i * .02)];
  for (const radius of rings) for (let j = 0; j <= segments; j++) {
    const angle = j * Math.PI * 2 / segments;
    const r = radius * v.radius * .97 * (1 + .025 * Math.sin(angle * 7 + v.rotation));
    positions.push(v.x + Math.cos(angle) * r, volcanoHeight(v, radius, angle), v.z + Math.sin(angle) * r);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segments; j++) {
    const k = i * (segments + 1) + j, b = k + segments + 1;
    indices.push(k, k + 1, b, k + 1, b + 1, b);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(indices); g.computeVertexNormals(); return g;
}

function flowingGeometry(v: Volcano) {
  const positions: number[] = [], indices: number[] = [];
  for (let river = 0; river < v.streams; river++) {
    const baseAngle = v.rotation + river * Math.PI * 2 / v.streams;
    for (let i = 0; i <= 40; i++) {
      const radius = .17 + i / 40 * .8;
      const angle = baseAngle + Math.sin(i * .18 + river) * .06;
      const r = radius * v.radius * .97 * (1 + .025 * Math.sin(angle * 7 + v.rotation));
      const half = .3 + radius * .65;
      const y = volcanoHeight(v, radius, angle) + .16;
      positions.push(v.x + Math.cos(angle) * r - Math.sin(angle) * half, y, v.z + Math.sin(angle) * r + Math.cos(angle) * half,
        v.x + Math.cos(angle) * r + Math.sin(angle) * half, y, v.z + Math.sin(angle) * r - Math.cos(angle) * half);
      if (i) { const k = positions.length / 3 - 2; indices.push(k - 2, k - 1, k, k - 1, k + 1, k); }
    }
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(indices); g.computeVertexNormals(); return g;
}

const PARTICLE_VERTEX = `attribute float aSize; attribute float aAlpha; varying float vAlpha;
  void main(){ vAlpha = aAlpha; vec4 p = modelViewMatrix * vec4(position,1.0);
    gl_PointSize = clamp(aSize * 550.0 / max(1.0,-p.z),1.0,110.0); gl_Position=projectionMatrix*p; }`;
const PARTICLE_FRAGMENT = `uniform vec3 uColor; varying float vAlpha;
  void main(){ float r = length(gl_PointCoord-.5)*2.0; if(r>1.0)discard;
    float soft = pow(1.0-r,1.5); gl_FragColor=vec4(uColor,vAlpha*soft); }`;

function particles(name: string, count: number, hex: number, additive = false) {
  const g = new BufferGeometry();
  for (const [attribute, size] of [['position', 3], ['aSize', 1], ['aAlpha', 1]] as const)
    g.setAttribute(attribute, new BufferAttribute(new Float32Array(count * size), size).setUsage(DynamicDrawUsage));
  const m = new ShaderMaterial({ uniforms: { uColor: { value: new Color(hex) } },
    vertexShader: PARTICLE_VERTEX, fragmentShader: PARTICLE_FRAGMENT,
    transparent: true, depthWrite: false, ...(additive ? { blending: AdditiveBlending } : {}) });
  const points = new Points(g, m); points.name = name; points.frustumCulled = false;
  return points;
}

export function buildMagmaWorld(layout: MagmaLayout, preset: string) {
  const group = new Group(); group.name = 'magma-volcanic-world';
  const rock = new MeshStandardMaterial({ color: 0x686066, roughness: 1, flatShading: true });
  const flow = magmaMaterial(true);
  const sparkCount = 96, smokeCount = 30;
  const sparks = particles('volcano-eruption-sparks', layout.volcanoes.length * sparkCount, 0xffb93a, true);
  const smoke = particles('volcano-smoke-and-ash', layout.volcanoes.length * smokeCount, 0x82777d);
  group.add(sparks, smoke);
  for (const v of layout.volcanoes) {
    const mountain = new Mesh(mountainGeometry(v), rock); mountain.name = `volcano-crater-${v.id}`;
    const streams = new Mesh(flowingGeometry(v), flow.material); streams.name = `volcano-flowing-lava-${v.id}`;
    const pool = new Mesh(new CircleGeometry(v.radius * .095, 32), flow.material);
    pool.name = `volcano-crater-lava-${v.id}`; pool.rotation.x = -Math.PI / 2;
    pool.position.set(v.x, v.y + v.height * .88, v.z);
    group.add(mountain, streams, pool);
  }
  // Prefix ordering preserves each particle's trajectory when quality changes.
  let tier = preset;
  const setPreset = (next: string) => { tier = next; };
  const rng = stream(layout.seed, 'cosmetic:magma:smoke:v1');
  const smokePhases = Array.from({ length: smokeCount }, () => rng.next());
  const update = (time: number) => {
    flow.update(time);
    const sp = sparks.geometry.getAttribute('position') as BufferAttribute,
      ss = sparks.geometry.getAttribute('aSize') as BufferAttribute, sa = sparks.geometry.getAttribute('aAlpha') as BufferAttribute;
    const mp = smoke.geometry.getAttribute('position') as BufferAttribute,
      ms = smoke.geometry.getAttribute('aSize') as BufferAttribute, ma = smoke.geometry.getAttribute('aAlpha') as BufferAttribute;
    const sparkBudget = tier === 'ligero' ? 28 : tier === 'estandar' ? 60 : sparkCount;
    const smokeBudget = tier === 'ligero' ? 10 : tier === 'estandar' ? 20 : smokeCount;
    for (let vIndex = 0; vIndex < layout.volcanoes.length; vIndex++) {
      const v = layout.volcanoes[vIndex];
      for (let i = 0; i < sparkCount; i++) {
        const k = vIndex * sparkCount + i, p = eruptionParticle(v, i, time);
        sp.setXYZ(k, p.x, p.y, p.z); ss.setX(k, .11 + i % 5 * .035);
        sa.setX(k, p.alive && i < sparkBudget ? .9 : 0);
      }
      for (let i = 0; i < smokeCount; i++) {
        const k = vIndex * smokeCount + i, age = ((time * .065 + smokePhases[i] + v.phase) % 1 + 1) % 1;
        const angle = i * 2.39996, drift = age * v.radius * .2;
        mp.setXYZ(k, v.x + Math.cos(angle) * (1 + age * 2) + drift,
          v.y + v.height + age * 29, v.z + Math.sin(angle) * (1 + age * 2));
        ms.setX(k, 2.1 + age * 6); ma.setX(k, i < smokeBudget ? Math.sin(age * Math.PI) * .37 : 0);
      }
    }
    for (const a of [sp, ss, sa, mp, ms, ma]) a.needsUpdate = true;
  };
  update(0); return { group, update, setPreset };
}
