/**
 * The track of Space: a running floor of dark glass lit from inside, bright rails, a
 * thin tube around it and hoops whose light runs ahead of the marbles.
 *
 * The old tube was a dark tint over a dark sky and the marbles got lost in it. The
 * floor is what they are now seen against.
 */
import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, Mesh, Quaternion, ShaderMaterial, TorusGeometry, TubeGeometry, Vector3 } from 'three';
import type { Track } from '@shared/track.ts';
import { SharedCurve } from './SharedCurve.ts';

const OUT = '#include <tonemapping_fragment>\n#include <colorspace_fragment>';
/** Colour changes on the way: cyan, violet, rose, gold. */
export const COURSE_TONE = /* glsl */ `vec3 courseTone(float s, float total) { float t = clamp(s / total, 0., 1.) * 3.; vec3 a = vec3(.10, .78, 1.), b = vec3(.46, .34, 1.), c = vec3(1., .30, .66), d = vec3(1., .68, .20); return t < 1. ? mix(a, b, t) : t < 2. ? mix(b, c, t - 1.) : mix(c, d, t - 2.); }`;
export interface SpaceTrack { group: Group; update: (time: number) => void; setPreset: (preset: string) => void }

/** Needs `uv` in metres: along this piece of course, which starts `from` metres in, and across it from the middle. */
export function spaceFloorMaterial(total: number, halfWidth: number, time: { value: number }, from = 0): ShaderMaterial {
  return new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, fog: false, uniforms: { uTime: time, uTotal: { value: total }, uHalf: { value: halfWidth }, uFrom: { value: from } },
    vertexShader: 'uniform float uFrom; varying vec2 vAt; varying float vFar; void main() { vAt = uv + vec2(uFrom, 0.); vec4 v = modelViewMatrix * vec4(position, 1.); vFar = -v.z; gl_Position = projectionMatrix * v; }',
    fragmentShader: /* glsl */ `
      uniform float uTime, uTotal, uHalf; varying vec2 vAt; varying float vFar; ${COURSE_TONE}
      // A drawn line never gets thinner than a pixel; far away it fades instead of flickering.
      float line(float d, float wide, float px) { float w = max(wide, px); return smoothstep(w + px, w, abs(d)) * wide / w; }
      void main() {
        vec3 tone = courseTone(vAt.x, uTotal); float side = abs(vAt.y), px = fwidth(vAt.x) * .75, py = fwidth(vAt.y) * .75, near = smoothstep(70., 18., vFar);
        float rail = line(side - uHalf + .07, .05, py), cross_ = line(fract(vAt.x / 2.75 + .5) * 2.75 - 1.375, .014, px), lane = line(side - uHalf * .5, .010, py) + line(side, .010, py);
        float v = vAt.x - side * .55, arrow = line(fract(v / 11. + .5) * 11. - 5.5, .075, px) * smoothstep(uHalf * .82, uHalf * .7, side), run = exp(-fract((vAt.x - uTime * 34.) / 66.) * 7.);
        vec3 glow = tone * (rail * (1.7 + 2.2 * run) + (cross_ * .30 + lane * .22) * near + arrow * (.55 + 1.6 * run)) + vec3(1.) * rail * run * .7; float lit = clamp(max(rail, max(arrow * .9, (cross_ + lane) * .3 * near)), 0., 1.);
        vec3 base = mix(vec3(.006, .009, .024), tone * .055, .35 + .4 * smoothstep(.2, 1., side / uHalf)); gl_FragColor = vec4(base + glow, mix(.86, .99, lit)); ${'\n'}${OUT}
      }` });
}

/** `scale` turns the first `uv` value into metres. */
export function spaceGlassMaterial(total: number, time: { value: number }, gain: { value: number }, from = 0, scale = 1): ShaderMaterial {
  return new ShaderMaterial({ transparent: true, depthWrite: false, side: DoubleSide, blending: AdditiveBlending, fog: false, uniforms: { uTotal: { value: total }, uTime: time, uGain: gain, uFrom: { value: from }, uScale: { value: scale } },
    vertexShader: 'uniform float uFrom, uScale; varying vec3 vWorld, vOut; varying float vS; void main() { vec4 w = modelMatrix * vec4(position, 1.); vWorld = w.xyz; vOut = normal; vS = uFrom + uv.x * uScale; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: /* glsl */ `uniform float uTotal, uTime, uGain; varying vec3 vWorld, vOut; varying float vS; ${COURSE_TONE}
      void main() { vec3 v = cameraPosition - vWorld; float far = length(v), rim = pow(clamp(1. - abs(dot(normalize(vOut), v / far)), 0., 1.), 3.4), s = vS, run = exp(-fract((s - uTime * 34.) / 66.) * 7.); gl_FragColor = vec4(mix(courseTone(s, uTotal), vec3(.75, .88, 1.), .35) * (rim * (.26 + .2 * run) + .010) * smoothstep(1.5, 6., far) * uGain, 1.); ${'\n'}${OUT}
      }` });
}

const FLOOR = .98;
export function buildSpaceTrack(track: Track, segments: number): SpaceTrack {
  const group = new Group(), time = { value: 0 }, gain = { value: 1 }, r = track.tubeRadius; group.name = 'space-track';
  // ---- the floor: the part of the tube's wall the marbles roll on
  const across = 14, floor = new BufferGeometry(), position = new Float32Array((segments + 1) * (across + 1) * 3), uv = new Float32Array((segments + 1) * (across + 1) * 2), index: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const s = i / segments * track.total, f = track.table.frameAt(s);
    for (let j = 0; j <= across; j++) {
      const a = (j / across * 2 - 1) * FLOOR, k = i * (across + 1) + j, c = Math.cos(a) * (r + .012), x = Math.sin(a) * (r + .012); position.set([f.p.x + f.d.x * c + f.side.x * x, f.p.y + f.d.y * c + f.side.y * x, f.p.z + f.d.z * c + f.side.z * x], k * 3); uv.set([s, a * r], k * 2);
      if (i && j) index.push(k - across - 2, k - across - 1, k - 1, k - across - 1, k, k - 1);
    }
  }
  floor.setAttribute('position', new BufferAttribute(position, 3)); floor.setAttribute('uv', new BufferAttribute(uv, 2)); floor.setIndex(index);
  const lane = new Mesh(floor, spaceFloorMaterial(track.total, FLOOR * r, time)); lane.name = 'space-floor'; lane.renderOrder = 1; group.add(lane);

  // ---- the glass: only its outline shows, so nothing hides the marbles or the view
  const glass = new Mesh(new TubeGeometry(new SharedCurve(track.spline), segments, r + .03, 20, false), spaceGlassMaterial(track.total, time, gain, 0, track.total)); glass.name = 'space-glass'; glass.renderOrder = 2; group.add(glass);

  // ---- hoops
  const count = Math.max(12, Math.min(220, Math.floor(track.total / 5.5))), where = new Float32Array(count), hoops = new InstancedMesh(new TorusGeometry(r + .05, .03, 6, 36), new ShaderMaterial({ transparent: true, depthWrite: false, fog: false, uniforms: { uTotal: { value: track.total }, uTime: time },
    vertexShader: 'attribute float aS; varying float vS; void main() { vS = aS; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTotal, uTime; varying float vS; ${COURSE_TONE} void main() { float run = exp(-fract((vS - uTime * 34.) / 66.) * 7.); gl_FragColor = vec4(mix(courseTone(vS, uTotal), vec3(1.), .25) * (.55 + 2.6 * run), .5 + .45 * run);\n${OUT}\n}` }), count), m = new Matrix4(), q = new Quaternion(), one = new Vector3(1, 1, 1), z = new Vector3(0, 0, 1);
  for (let i = 0; i < count; i++) { const s = (i + .5) / count * track.total, f = track.table.frameAt(s); where[i] = s; q.setFromUnitVectors(z, new Vector3(f.t.x, f.t.y, f.t.z).normalize()); hoops.setMatrixAt(i, m.compose(new Vector3(f.p.x, f.p.y, f.p.z), q, one)); }
  hoops.geometry.setAttribute('aS', new InstancedBufferAttribute(where, 1)); hoops.name = 'space-hoops'; hoops.renderOrder = 3; group.add(hoops);
  // Low draws straight to the screen, where layers of light add up to white sooner.
  return { group, update: (now) => { time.value = now; }, setPreset: (preset) => { gain.value = preset === 'ligero' ? .5 : 1; } };
}
