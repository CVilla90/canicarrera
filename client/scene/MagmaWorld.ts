/** Volcanic scenery with bounded GPU/particle budgets and absolute-time animation. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CircleGeometry, Color, DoubleSide, DynamicDrawUsage,
  Group, Mesh, MeshStandardMaterial, Points, ShaderMaterial } from 'three';
import { stream } from '@shared/rng.ts';
import { eruptionParticle, volcanoHeight, type MagmaLayout, type Volcano } from './MagmaLayout.ts';
import type { GroundHeightAt } from './WorldLayout.ts';
import { lavaLakePositions, type LavaLake } from './LavaLakeLayout.ts';
import type { TerrainHeightfield } from './TerrainLayout.ts';
import { buildLavaLife } from './LavaLife.ts';

// Keep the complete formation inside the existing reserved radius. The smaller
// rock cone leaves room for lava to reach the surrounding ground.
const CONE_RADIUS = .72;

export function buildLavaLakeMesh(lake: LavaLake, terrain: TerrainHeightfield, ponds: readonly LavaLake[] = [], seed='', preset='estandar') {
  const flow=lakeMaterial(),geometry=new BufferGeometry();
  // One material and draw for the lake and all scattered ponds, including Light.
  const parts=[lake,...ponds].map(basin=>lavaLakePositions(basin,terrain));
  const positions=new Float32Array(parts.reduce((sum,p)=>sum+p.length,0));
  let offset=0;for(const part of parts){positions.set(part,offset);offset+=part.length;}
  geometry.setAttribute('position',new BufferAttribute(positions,3));geometry.computeVertexNormals();
  const mesh=new Mesh(geometry,flow.material);mesh.name='magma-bottom-lava-lake';
  const life=buildLavaLife(seed,[lake,...ponds],terrain,preset),group=new Group();group.name='magma-lava-basins';group.add(mesh,life.group);
  return {mesh,group,update:(time:number)=>{flow.update(time);life.update(time);},setPreset:life.setPreset};
}

/** Broad slow convection and cooled islands; no periodic river pattern on a lake. */
function lakeMaterial() {
  const time={value:0};
  const material=new MeshStandardMaterial({color:0x42170c,roughness:.78,metalness:.02,
    emissive:0xdb3c12,emissiveIntensity:.8,side:DoubleSide,envMapIntensity:.18});
  material.onBeforeCompile=shader=>{
    shader.uniforms.uLakeTime=time;
    shader.vertexShader='varying vec3 vLakePosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      `#include <begin_vertex>
       vLakePosition=position;
       transformed.y+=.012*sin(position.x*.25+uLakeTime*.35)*sin(position.z*.19-uLakeTime*.25);`);
    shader.vertexShader='uniform float uLakeTime;\n'+shader.vertexShader;
    shader.fragmentShader=/* glsl */ `
      varying vec3 vLakePosition; uniform float uLakeTime;
      float lakeHash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
      float lakeNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(lakeHash(i),lakeHash(i+vec2(1,0)),f.x),mix(lakeHash(i+vec2(0,1)),lakeHash(i+vec2(1,1)),f.x),f.y);}
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <emissivemap_fragment>',/* glsl */ `
      #include <emissivemap_fragment>
      vec2 lakeP=vLakePosition.xz*.19;
      vec2 drift=vec2(uLakeTime*.014,-uLakeTime*.009);
      vec2 warp=vec2(lakeNoise(lakeP*.3+drift),lakeNoise(lakeP*.3+vec2(19.7,34.2)-drift));
      float crustField=lakeNoise(lakeP*.85+warp*2.)*.68+lakeNoise(lakeP*2.1-warp)*.32;
      float molten=1.-smoothstep(.47,.66,crustField);
      float heat=lakeNoise(lakeP*.4+warp+drift);
      // Bright veins where the crust is splitting, dull red where it is closing.
      float vein=1.-smoothstep(.0,.075,abs(lakeNoise(lakeP*1.7+warp*2.6+drift*2.)-.5));
      vec3 orange=mix(vec3(.40,.018,.002),vec3(.95,.15,.012),heat);
      totalEmissiveRadiance=(orange+vec3(1.5,.52,.09)*vein*heat)*molten;
      diffuseColor.rgb=mix(vec3(.018,.012,.014),vec3(.16,.027,.004),molten);
      roughnessFactor=mix(.98,.58,molten);
    `);
  };
  material.customProgramCacheKey=()=>'magma-contained-lake-v2';
  return {material,update:(t:number)=>{time.value=t;}};
}

/** Cooled rock for terrain, split here and there down to what still burns; bright orange is confined to authored flows. */
export function magmaMaterial(flow = false) {
  if (!flow) {
    const clock = { value: 0 };
    const material = new MeshStandardMaterial({ color: 0x49434a, roughness: .97, metalness: 0, side: DoubleSide });
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRockPosition;')
        .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvRockPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRockPosition;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 p = vRockPosition.xz;
          float broad = sin(p.x * .047 + sin(p.y * .061)) * sin(p.y * .039 + cos(p.x * .033));
          float grain = sin(p.x * .61 + sin(p.y * .37)) * sin(p.y * .49);
          diffuseColor.rgb *= .88 + broad * .09 + grain * .025;`)
        .replace('void main() {', `uniform float uGroundTime;
          vec2 crackCell(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
          float crackNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(crackCell(i).x, crackCell(i + vec2(1, 0)).x, f.x), mix(crackCell(i + vec2(0, 1)).x, crackCell(i + vec2(1, 1)).x, f.x), f.y); }
          // Distance to the border between two plates of crust.
          float crackEdge(vec2 p) {
            vec2 n = floor(p), f = fract(p), best = vec2(0.); float near = 8.;
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + crackCell(n + g) - f; float d = dot(r, r); if (d < near) { near = d; best = r; } }
            near = 8.; for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec2 g = vec2(float(i), float(j)), r = g + crackCell(n + g) - f; if (dot(best - r, best - r) > .0001) near = min(near, dot(.5 * (best + r), normalize(r - best))); }
            return near;
          }
          void main() {`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          // Height moves the pattern too, or it would run down every cliff in stripes.
          vec2 q = vRockPosition.xz + vRockPosition.y * vec2(.68, -.61), bend = vec2(crackNoise(q * .16), crackNoise(q * .16 + 31.)) * 2.6;
          float open = smoothstep(.5, .74, crackNoise(q * .021 + 5.) * .7 + crackNoise(q * .063) * .3) * (1. - smoothstep(.35, 1.5, length(fwidth(q))) * .75);
          if (open > .001) {
            float wide = crackEdge(q * .125 + bend * .28), thin = crackEdge(q * .43 + bend * .5), pulse = .78 + .22 * sin(uGroundTime * .9 + q.x * .07 + q.y * .05);
            float vein = (1. - smoothstep(.0, .055 * open + .012, wide)) + .5 * (1. - smoothstep(.0, .05 * open + .01, thin)) * smoothstep(.3, .9, open), aura = exp(-wide * 9.) * .16 * open;
            totalEmissiveRadiance += (mix(vec3(.75, .07, .01), vec3(1.7, .52, .08), clamp(vein * vein, 0., 1.)) * vein + vec3(.5, .06, .012) * aura) * open * pulse;
            diffuseColor.rgb *= 1. - .45 * open * (1. - clamp(vein, 0., 1.)) * exp(-wide * 5.);
          }`);
      shader.uniforms.uGroundTime = clock;
    };
    material.customProgramCacheKey = () => 'magma-cracked-rock-v3';
    return { material, update: (t: number) => { clock.value = t; } };
  }
  const time = { value: 0 };
  const material = new MeshStandardMaterial({ color: 0x622d1b, roughness: .73, metalness: .02,
    emissive: 0xe65c20, emissiveIntensity: .8, side: DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.uLavaTime = time;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vLavaPosition;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLavaPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      uniform float uLavaTime; varying vec3 vLavaPosition;
      float lavaNoise(vec2 p) { return sin(p.x + sin(p.y * 1.17)) * sin(p.y * .73 + cos(p.x * .81)); }`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      vec2 p = vLavaPosition.xz * .85;
      float n = lavaNoise(p + vec2(uLavaTime * .045, -uLavaTime * .035));
      float small = lavaNoise(p * 3.3 + vec2(-uLavaTime * .11, uLavaTime * .08));
      float molten = .5 + .5 * smoothstep(-.5, .6, small + n * .2);
      vec3 hot = mix(vec3(.62, .055, .008), vec3(.9, .16, .012), molten * molten);
      totalEmissiveRadiance = hot * molten * .95;
      diffuseColor.rgb = mix(vec3(.035, .023, .025), vec3(.18, .052, .008), molten);
      roughnessFactor = mix(.94, .43, molten);`);
  };
  material.customProgramCacheKey = () => 'magma-orange-flow-v2';
  return { material, update: (t: number) => { time.value = t; } };
}

function mountainGeometry(v: Volcano) {
  const positions: number[] = [], indices: number[] = [], segments = 48;
  const rings = [0, .08, .12, .17, .19, ...Array.from({ length: 41 }, (_, i) => .2 + i * .02)];
  for (const radius of rings) for (let j = 0; j <= segments; j++) {
    const angle = j * Math.PI * 2 / segments;
    const r = radius * v.radius * CONE_RADIUS * .97 * (1 + .025 * Math.sin(angle * 7 + v.rotation));
    positions.push(v.x + Math.cos(angle) * r, volcanoHeight(v, radius, angle), v.z + Math.sin(angle) * r);
  }
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < segments; j++) {
    const k = i * (segments + 1) + j, b = k + segments + 1;
    indices.push(k, k + 1, b, k + 1, b + 1, b);
  }
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  g.setIndex(indices); g.computeVertexNormals(); return g;
}

function flowingGeometry(v: Volcano, groundAt: GroundHeightAt) {
  const positions: number[] = [], indices: number[] = [];
  for (let river = 0; river < v.streams; river++) {
    const baseAngle = v.rotation + river * Math.PI * 2 / v.streams;
    for (let i = 0; i <= 40; i++) {
      const radius = .17 + i / 40 * 1.18;
      const angle = baseAngle + Math.sin(i * .18 + river) * .06;
      const r = radius * v.radius * CONE_RADIUS * .97 * (1 + .025 * Math.sin(angle * 7 + v.rotation));
      const half = .3 + radius * .65;
      for (const side of [1, -1]) {
        const x = v.x + Math.cos(angle) * r - Math.sin(angle) * half * side;
        const z = v.z + Math.sin(angle) * r + Math.cos(angle) * half * side;
        const y = Math.max(volcanoHeight(v, radius, angle), groundAt(x, z)) + .16;
        positions.push(x, y, z);
      }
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
    float soft = pow(1.0-r,1.5); gl_FragColor=vec4(uColor,vAlpha*soft);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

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

export function buildMagmaWorld(layout: MagmaLayout, preset: string, groundAt?: GroundHeightAt) {
  const group = new Group(); group.name = 'magma-volcanic-world';
  const rock = new MeshStandardMaterial({ color: 0x686066, roughness: 1, flatShading: true });
  const flow = magmaMaterial(true);
  const sparkCount = 96, smokeCount = 30;
  const sparks = particles('volcano-eruption-sparks', layout.volcanoes.length * sparkCount, 0xff7833, true);
  const smoke = particles('volcano-smoke-and-ash', layout.volcanoes.length * smokeCount, 0x82777d);
  group.add(sparks, smoke);
  for (const v of layout.volcanoes) {
    const mountain = new Mesh(mountainGeometry(v), rock); mountain.name = `volcano-crater-${v.id}`;
    group.add(mountain);
    // Alternate quiet, cooled craters with active ones rather than repeating
    // glowing streams and smoke on every mountain.
    if (v.id % 3 !== 1) {
      const streams = new Mesh(flowingGeometry(v, groundAt ?? (() => v.y)), flow.material); streams.name = `volcano-flowing-lava-${v.id}`;
      const pool = new Mesh(new CircleGeometry(v.radius * CONE_RADIUS * .095, 32), flow.material);
      pool.name = `volcano-crater-lava-${v.id}`; pool.rotation.x = -Math.PI / 2;
      pool.position.set(v.x, v.y + v.height * .88, v.z);
      group.add(streams, pool);
    }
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
        sa.setX(k, v.id % 3 !== 1 && p.alive && i < sparkBudget ? .5 : 0);
      }
      for (let i = 0; i < smokeCount; i++) {
        const k = vIndex * smokeCount + i, age = ((time * .065 + smokePhases[i] + v.phase) % 1 + 1) % 1;
        const angle = i * 2.39996, drift = age * v.radius * .2;
        mp.setXYZ(k, v.x + Math.cos(angle) * (1 + age * 2) + drift,
          v.y + v.height + age * 29, v.z + Math.sin(angle) * (1 + age * 2));
        ms.setX(k, 2.1 + age * 6); ma.setX(k, v.id % 3 !== 1 && i < smokeBudget ? Math.sin(age * Math.PI) * .2 : 0);
      }
    }
    for (const a of [sp, ss, sa, mp, ms, ma]) a.needsUpdate = true;
  };
  update(0); return { group, update, setPreset };
}
