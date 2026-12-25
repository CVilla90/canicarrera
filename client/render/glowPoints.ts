/** Round, soft, additive points measured in metres: fireflies, sparks, stars. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial, Vector2 } from 'three';

export interface GlowPoint { x: number; y: number; z: number; size: number; color: readonly [number, number, number]; phase: number }
export interface GlowPoints { points: Points; time: { value: number }; strength: { value: number } }
const buffer = new Vector2();

/** `drift` is how far a point wanders, in metres; `blink` 0 keeps it lit, 1 lets it go fully dark. */
export function glowPoints(list: readonly GlowPoint[], drift: number, blink: number): GlowPoints {
  const g = new BufferGeometry(), n = list.length, position = new Float32Array(n * 3), color = new Float32Array(n * 3), look = new Float32Array(n * 2);
  list.forEach((p, i) => { position.set([p.x, p.y, p.z], i * 3); color.set(p.color, i * 3); look.set([p.size, p.phase], i * 2); });
  g.setAttribute('position', new BufferAttribute(position, 3)); g.setAttribute('color', new BufferAttribute(color, 3)); g.setAttribute('aLook', new BufferAttribute(look, 2));
  const time = { value: 0 }, strength = { value: 1 }, height = { value: 1080 };
  const material = new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: time, uHeight: height, uStrength: strength },
    vertexShader: /* glsl */ `
      attribute vec3 color; attribute vec2 aLook; uniform float uTime, uHeight, uStrength; varying vec3 vGlow;
      void main() {
        float t = uTime * .55 + aLook.y * 7.; vec3 p = position + ${drift.toFixed(3)} * vec3(sin(t) + .5 * sin(t * 2.3 + 1.), sin(t * 1.31 + aLook.y), cos(t * .87) + .5 * cos(t * 1.9));
        vec4 view = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * view;
        float px = aLook.x * projectionMatrix[1][1] * uHeight * .5 / max(-view.z, .1);
        // Under two pixels a point flickers as it moves, so it stays that big and fades instead.
        gl_PointSize = min(max(px, 2.), 120.);
        float lit = mix(1., smoothstep(-.2, .7, sin(uTime * (1.1 + fract(aLook.y * 3.7)) + aLook.y * 40.)), ${blink.toFixed(3)});
        vGlow = color * lit * uStrength * min(1., px * px * .25) * smoothstep(.4, 1.6, -view.z);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vGlow;
      void main() {
        float d = length(gl_PointCoord - .5) * 2.; if (d > 1.) discard;
        gl_FragColor = vec4(vGlow * (pow(max(0., 1. - d), 2.4) + smoothstep(.34, .12, d) * 1.6), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const points = new Points(g, material); points.frustumCulled = false;
  points.onBeforeRender = (renderer) => { height.value = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(buffer).y; };
  return { points, time, strength };
}
