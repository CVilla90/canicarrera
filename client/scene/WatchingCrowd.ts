/**
 * Makes instanced people watch the race.
 *
 * A grandstand is a few hundred boxes in one draw call. The vertex shader turns
 * each one about its owner's feet towards the marbles, and makes the owner stand
 * up and jump as they come near. Which way everybody looks depends only on the
 * race clock and where the marbles are, so the video matches the preview.
 */
import { InstancedBufferAttribute, MeshDepthMaterial, RGBADepthPacking, Vector3,
  type BufferGeometry, type Material } from 'three';

/** One person: where the feet are, which way the body faces at rest (yaw), and a rhythm of its own. */
export interface Watcher { foot: Vector3; facing: number; phase: number }
/** `still` is for someone holding something that is drawn separately. */
export type WatcherPart = 'body' | 'head' | 'arm' | 'still';
const PART: Record<WatcherPart, number> = { body: 0, head: 1, arm: 2, still: 3 };

const POSE = /* glsl */ `
  attribute vec4 aFoot; attribute vec2 aLive;
  uniform vec3 uPack; uniform float uTime, uParty;
  vec3 gazeTurn(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
  float gazeCheer() { return max(uParty, smoothstep(48., 13., length(uPack.xz - aFoot.xz))); }
  float gazeYaw() {
    if (aLive.y > 2.5) return 0.;
    vec2 look = uPack.xz - aFoot.xz; float c = cos(aFoot.w), s = sin(aFoot.w);
    // abs keeps the turn continuous when the marbles pass behind.
    float yaw = atan(look.x * c - look.y * s, abs(look.x * s + look.y * c) + 1.5);
    return yaw * (aLive.y > .5 && aLive.y < 1.5 ? .95 : .55);
  }
  vec3 gazeWorld(vec3 p) {
    if (aLive.y > 2.5) return p;
    float cheer = gazeCheer(), t = uTime + aLive.x * 3.;
    p = aFoot.xyz + gazeTurn(p - aFoot.xyz, gazeYaw());
    // A small hop of their own every few seconds, all the time.
    float restless = pow(max(0., sin(t * .7)), 12.);
    p.y += (.05 + .17 * abs(sin(t * 4.9))) * cheer + .06 * restless;
    if (aLive.y > 1.5) p.y += .27 * cheer * (.72 + .28 * sin(t * 9.));
    return p;
  }`;
const NORMAL = /* glsl */ `
  mat3 gazeAxes = mat3(instanceMatrix);
  vec3 gazeSize = vec3(dot(gazeAxes[0], gazeAxes[0]), dot(gazeAxes[1], gazeAxes[1]), dot(gazeAxes[2], gazeAxes[2]));
  vec3 objectNormal = transpose(gazeAxes) * gazeTurn(gazeAxes * (normal / gazeSize), gazeYaw());`;
const POINT = /* glsl */ `
  mat3 pointAxes = mat3(instanceMatrix);
  vec3 pointSize = vec3(dot(pointAxes[0], pointAxes[0]), dot(pointAxes[1], pointAxes[1]), dot(pointAxes[2], pointAxes[2]));
  vec3 transformed = transpose(pointAxes) * (gazeWorld((instanceMatrix * vec4(position, 1.)).xyz) - instanceMatrix[3].xyz) / pointSize;`;

export class CrowdGaze {
  private readonly pack = { value: new Vector3() };
  private readonly time = { value: 0 };
  private readonly party = { value: 0 };
  /** Shadows follow the same pose, or a turned body would darken itself. */
  readonly depth: MeshDepthMaterial;

  constructor() { this.depth = this.watch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking })); }

  watch<T extends Material>(material: T): T {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uPack: this.pack, uTime: this.time, uParty: this.party });
      shader.vertexShader = `${POSE}\n${shader.vertexShader}`.replace('#include <beginnormal_vertex>', NORMAL).replace('#include <begin_vertex>', POINT);
    };
    material.customProgramCacheKey = () => 'watching-crowd-v1';
    return material;
  }

  /** Tells every instance of `geometry` whose it is. */
  seat(geometry: BufferGeometry, people: readonly { watcher: Watcher; part: WatcherPart }[]): void {
    const foot = new Float32Array(people.length * 4), live = new Float32Array(people.length * 2);
    people.forEach(({ watcher, part }, i) => { foot.set([watcher.foot.x, watcher.foot.y, watcher.foot.z, watcher.facing], i * 4); live.set([watcher.phase, PART[part]], i * 2); });
    geometry.setAttribute('aFoot', new InstancedBufferAttribute(foot, 4)); geometry.setAttribute('aLive', new InstancedBufferAttribute(live, 2));
  }

  update(time: number, pack: Vector3, party: number): void { this.time.value = time; this.pack.value.copy(pack); this.party.value = party; }
  dispose(): void { this.depth.dispose(); }
}
