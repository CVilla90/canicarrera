/**
 * The podium: a floating stage near the finish where first, second and third
 * drop onto their steps while everybody else hops in front.
 *
 * Every position is worked out from the seconds since the cut, so preview,
 * export and any seek agree. The stage stands where nothing blocks the view of
 * it, which is checked against the real scenery of the race.
 */
import { BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, CircleGeometry, Color, ConeGeometry, CylinderGeometry, DoubleSide, DynamicDrawUsage, Group,
  LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial, Quaternion, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { PODIUM } from '@shared/ceremony.ts';
import type { Palette } from '@shared/palette.ts';
import { COSMETIC, stream } from '@shared/rng.ts';
import { PHYSICS } from '@shared/spec.ts';
import { chequeredBanner, chequers, glowFromColors, joined, painted } from './FinishLine.ts';
import { islandLook, islandPebbles, islandRock } from './FloatingIsland.ts';
import { rivalFor, type Entry } from './RivalRoster.ts';

const R = PHYSICS.marbleRadius, UP = new Vector3(0, 1, 0);
/** Where the stage floats and which way (yaw) it faces. */
export interface PodiumSite { centre: Vector3; turn: number }

/** Steps by place: middle, left, right, seen from the camera. */
const STEPS = [{ x: 0, height: 1.62 }, { x: -1.3, height: 1.2 }, { x: 1.3, height: .88 }] as const;
const STEP_WIDTH = 1.24, STEP_DEPTH = 1.24, FLOOR = 3.35, ROW = 2.72, FOV = 40;

const drop = (height: number, since: number): number => {
  // Falls onto the step at `since` = 0 and bounces three times, lower each time.
  const g = 15;
  if (since < 0) return height + g / 2 * since * since;
  let start = 0, speed = 4.4;
  for (let i = 0; i < 3; i++) { const time = 2 * speed / g; if (since < start + time) { const t = since - start; return height + speed * t - g / 2 * t * t; } start += time; speed *= .46; }
  return height;
};

/** Place 1 to 8, seconds since the cut. Position and turn in the stage's own space, whose front is +Z. */
export function podiumPose(place: number, count: number, age: number, position: Vector3, quaternion: Quaternion): void {
  const winner = PODIUM.landings[0];
  if (place <= 3) {
    const step = STEPS[place - 1], since = age - PODIUM.landings[place - 1];
    position.set(step.x, drop(step.height + R, since), 0);
    // Tumbles down and comes to rest with its emblem to the front, then keeps rocking gently.
    const roll = since < 0 ? since * 5 : 0, sway = since > 1.2 ? Math.sin((since - 1.2) * 1.5) * .42 * Math.min(1, since - 1.2) : 0;
    quaternion.setFromAxisAngle(UP, sway); if (roll) quaternion.multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), roll));
    // The winner jumps for joy now and then.
    if (place === 1 && since > 2.2) position.y += Math.abs(Math.sin((since - 2.2) * 3.4)) * .2;
    return;
  }
  const others = Math.max(1, count - 3), seat = place - 4, side = others === 1 ? 0 : seat / (others - 1) * 2 - 1, joy = Math.max(0, Math.min(1, (age - winner) / .4));
  const beat = age * (5.2 + (seat % 3) * .5) + seat * 1.9;
  position.set(side * Math.min(2.05, others * .5), R + Math.abs(Math.sin(beat)) * (.05 + .26 * joy), ROW - side * side * .62);
  quaternion.setFromAxisAngle(UP, Math.sin(age * 1.1 + seat) * .5 - side * .25);
}

/** Camera for the podium, in the stage's own space, for any screen shape. */
export function podiumCamera(age: number, aspect: number, camera: PerspectiveCamera): void {
  const half = Math.tan(FOV * Math.PI / 360), t = Math.max(0, age), glide = 1 - Math.exp(-t * .42), close = 1 - .1 * Math.max(0, Math.min(1, (t - PODIUM.landings[0]) / 2.4));
  const distance = Math.max(9.6, 3.05 / (half * aspect) + ROW) * close, angle = -.42 + .62 * glide;
  camera.fov = FOV; camera.aspect = aspect; camera.up.copy(UP);
  camera.position.set(Math.sin(angle) * distance, 2.3 + distance * (.19 - .05 * glide), Math.cos(angle) * distance);
  camera.lookAt(0, aspect < 1 ? 1.35 : 1.75, .35);
}

/** Turns stage space into world space. */
export function stagePoint(site: PodiumSite, point: Vector3): Vector3 { return point.applyAxisAngle(UP, site.turn).add(site.centre); }

/** A place near the finish from which the whole stage can be seen, for wide and tall screens alike. */
export function choosePodiumSite(finish: { p: { x: number; y: number; z: number }; t: { x: number; z: number } }, blocked: (from: Vector3, to: Vector3) => boolean, sun?: { x: number; z: number }): PodiumSite {
  const ahead = new Vector3(finish.t.x, 0, finish.t.z); if (ahead.lengthSq() < 1e-6) ahead.set(0, 0, 1); ahead.normalize();
  const right = new Vector3(-ahead.z, 0, ahead.x), yaw = Math.atan2(ahead.x, ahead.z), camera = new PerspectiveCamera(), targets: Vector3[] = [], hull: Vector3[] = [], q = new Quaternion();
  for (let place = 1; place <= 8; place++) { const p = new Vector3(); podiumPose(place, 8, 99, p, q); targets.push(p); }
  for (const x of [-1, 1]) targets.push(new Vector3(x * 2.6, 4.4, -1.15), new Vector3(x * FLOOR, -.1, 0), new Vector3(x * 1.3, 6, 0));
  for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; for (const [reach, y] of [[4.1, 0], [3.4, 3.6], [3, -2]] as const) hull.push(new Vector3(Math.cos(a) * reach, y, Math.sin(a) * reach)); }
  hull.push(new Vector3(0, 7, 0), new Vector3(0, -4, 0));
  // The camera stands on the sunny side when it can: faces in the light, not in their own shadow.
  const light = sun ? Math.atan2(sun.x, sun.z) - yaw : 0, looks = [0, .8, -.8, 1.7, -1.7, 2.6, Math.PI].sort((a, b) => (sun ? Math.cos(b - light) - Math.cos(a - light) : 0));
  let best: PodiumSite | null = null, fewest = Infinity;
  // Beyond the end of the track first, looking back at it; then higher, then to the sides.
  for (const up of [5.5, 8, 11, 15, 20, 27]) for (const [forward, sideways] of [[21, 0], [26, 0], [17, 9], [17, -9], [6, 14], [6, -14], [0, 0]] as const) for (const look of looks) {
    const site = { centre: new Vector3(finish.p.x, finish.p.y + up, finish.p.z).addScaledVector(ahead, forward).addScaledVector(right, sideways), turn: yaw + look };
    let problems = 0; const heart = stagePoint(site, new Vector3(0, 1.4, 0));
    for (const point of hull) if (blocked(heart, stagePoint(site, point.clone()))) problems++;
    if (problems < fewest) for (const aspect of [16 / 9, 9 / 16]) for (const age of [0, 2.5, 12]) {
      podiumCamera(age, aspect, camera); const eye = stagePoint(site, camera.position.clone());
      for (const target of targets) if (blocked(eye, stagePoint(site, target.clone()))) problems++;
      // Room around the lens, or a leaf could fill the picture.
      for (const near of [[1.2, 0, 0], [-1.2, 0, 0], [0, 1.2, 0], [0, -1.2, 0], [0, 0, 1.2]] as const) if (blocked(eye, stagePoint(site, camera.position.clone().add(new Vector3(...near))))) problems++;
    }
    if (problems < fewest) { fewest = problems; best = site; }
    if (!problems) return site;
  }
  return best!;
}

function nameTexture(names: readonly string[]): CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = 1536; canvas.height = 560; const ctx = canvas.getContext('2d')!;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const [i, [color, light]] of ([['#f3b32c', '#ffd976'], ['#c3ccd4', '#eef3f6'], ['#c98145', '#eeb27b']] as const).entries()) {
    const x = i * 512, shade = ctx.createLinearGradient(0, 0, 0, 560); shade.addColorStop(0, light); shade.addColorStop(.5, color); shade.addColorStop(1, color);
    ctx.fillStyle = shade; ctx.fillRect(x, 0, 512, 560); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(x, 0, 512, 10);
    ctx.fillStyle = '#1b130a'; let size = 104; do { ctx.font = `900 ${size}px Arial, sans-serif`; size -= 4; } while (size > 50 && ctx.measureText(names[i]).width > 462);
    ctx.fillText(names[i], x + 256, 76); ctx.font = '900 150px Arial, sans-serif'; ctx.fillStyle = 'rgba(27,19,10,.82)'; ctx.fillText(String(i + 1), x + 256, 196);
  }
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.minFilter = LinearMipmapLinearFilter; map.anisotropy = 8; return map;
}

const PIECES = 420;
export interface PodiumShow { group: Group; site: PodiumSite; update: (age: number) => void; dispose: () => void }

/** `order` holds the marble ids by place. */
export function buildPodium(race: Entry, order: readonly number[], palette: Palette, site: PodiumSite): PodiumShow {
  const group = new Group(), look = islandLook(palette), names = order.slice(0, 3).map((id) => rivalFor(race, id).name); group.name = 'podium'; group.position.copy(site.centre); group.rotation.y = site.turn; group.visible = false;
  const add = (g: BufferGeometry, material: MeshStandardMaterial | MeshBasicMaterial, name: string): Mesh => { const mesh = new Mesh(g, material); mesh.name = name; group.add(mesh); return mesh; };
  const solid = glowFromColors(new MeshStandardMaterial({ vertexColors: true, roughness: .62, metalness: .04 }), .2), stone = new MeshStandardMaterial({ color: look.body, roughness: .92, emissive: new Color(look.body), emissiveIntensity: look.glow + .04 });
  const gold = new MeshStandardMaterial({ color: 0xffc83a, roughness: .28, metalness: .55, emissive: 0xffa800, emissiveIntensity: .22 });

  // Floor, a chequered edge all around, and the rock it stands on.
  const edge = (u: number, v: number): Vector3 => new Vector3(Math.sin(u * Math.PI * 2) * (FLOOR + .02), -.34 + v * .3, Math.cos(u * Math.PI * 2) * (FLOOR + .02));
  add(joined([painted(new CylinderGeometry(FLOOR, FLOOR - .06, .34, 56).translate(0, -.17, 0), look.rim), painted(new CircleGeometry(FLOOR - .16, 56).rotateX(-Math.PI / 2).translate(0, .004, 0), look.top),
    painted(new CircleGeometry(2.62, 48).scale(1, .62, 1).rotateX(-Math.PI / 2).translate(0, .009, .78), 0xb3202f), chequers(44, 2, edge)]), solid, 'podium-floor');
  add(islandRock(17, 6).scale(FLOOR * 1.02, 3.3, FLOOR * 1.02).translate(0, -.32, 0), stone, 'podium-rock');
  const pebbles = add(islandPebbles(9).scale(FLOOR * 1.12, FLOOR * .9, FLOOR * 1.12), stone, 'podium-pebbles');
  add(joined(STEPS.map(({ x, height }, i) => painted(new BoxGeometry(STEP_WIDTH, height, STEP_DEPTH).translate(x, height / 2, 0), [0xd99a1f, 0xa9b3bc, 0xa96a37][i]))), solid, 'podium-steps');
  const map = nameTexture(names);
  if (map) for (const [i, { x, height }] of STEPS.entries()) {
    const plate = new PlaneGeometry(STEP_WIDTH - .06, height - .05), uv = plate.getAttribute('uv') as BufferAttribute, deep = Math.min(1, height / STEP_WIDTH * 512 / 560);
    for (let k = 0; k < uv.count; k++) uv.setXY(k, (i + uv.getX(k)) / 3, 1 - (1 - uv.getY(k)) * deep);
    add(plate.translate(x, height / 2, STEP_DEPTH / 2 + .008), new MeshBasicMaterial({ map }), `podium-name-${i + 1}`);
  }

  // The banner behind, on two posts.
  const banner = chequeredBanner(5.2, .92); banner.position.set(0, 3.82, -1.2); group.add(banner);
  add(joined([-2.45, 2.45].flatMap((x) => [painted(new CylinderGeometry(.07, .07, 4.42, 10).translate(x, 2.21, -1.2), 0xe8e4da), painted(new SphereGeometry(.15, 14, 10).translate(x, 4.5, -1.2), 0xf5bd42)])), solid, 'podium-posts');

  const crown = add(joined([painted(new TorusGeometry(.2, .035, 8, 28).rotateX(Math.PI / 2), 0xffffff), painted(new CylinderGeometry(.215, .19, .1, 28, 1, true).translate(0, .04, 0), 0xffffff),
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2; return painted(new ConeGeometry(.062, .19, 5).translate(Math.sin(a) * .2, .17, Math.cos(a) * .2), 0xffffff); }),
    ...Array.from({ length: 6 }, (_, i) => { const a = i / 6 * Math.PI * 2; return painted(new SphereGeometry(.034, 8, 6).translate(Math.sin(a) * .2, .28, Math.cos(a) * .2), 0xffffff); })]), gold, 'podium-crown'); gold.side = DoubleSide;
  const shade = new MeshBasicMaterial({ color: 0, transparent: true, opacity: .34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), disc = new CircleGeometry(R * .92, 20).rotateX(-Math.PI / 2);
  const shadows = order.map((_, i) => { const mesh = add(disc, shade as MeshBasicMaterial, 'podium-contact-shadows'); mesh.renderOrder = 1; return { mesh, floor: i < 3 ? STEPS[i].height : 0 }; });

  // Confetti: two cannons when the winner lands, then a light rain.
  const rng = stream(race.seed, `${COSMETIC.confetti}:podium`), position = new Float32Array(PIECES * 3), color = new Float32Array(PIECES * 3), c = new Color();
  const pieces = Array.from({ length: PIECES }, (_, i) => {
    c.setHSL(rng.next(), .9, .6); color.set([c.r, c.g, c.b], i * 3); const side = i % 2 ? 1 : -1, burst = i < PIECES * .62;
    return { burst, at: burst ? rng.range(0, .22) : rng.range(.2, 7), x: burst ? side * 2.9 : rng.range(-3.6, 3.6), y: burst ? .1 : rng.range(5.6, 7.4), z: burst ? .9 : rng.range(-2.2, 3), vx: burst ? -side * rng.range(.4, 3.4) : 0, vy: burst ? rng.range(5.4, 9.6) : 0, vz: burst ? rng.range(-1.5, 1.8) : 0, fall: rng.range(1.1, 1.9), sway: rng.range(.2, .55), phase: rng.range(0, 6.3) };
  });
  const paper = new BufferGeometry(); paper.setAttribute('position', new BufferAttribute(position, 3).setUsage(DynamicDrawUsage)); paper.setAttribute('color', new BufferAttribute(color, 3));
  const confetti = new Points(paper, new PointsMaterial({ size: .13, vertexColors: true })); confetti.name = 'podium-confetti'; confetti.frustumCulled = false; group.add(confetti);

  const at = new Vector3(), q = new Quaternion();
  const update = (age: number): void => {
    group.visible = age >= 0; if (age < 0) return;
    pebbles.rotation.y = age * .14;
    shadows.forEach(({ mesh, floor }, i) => { podiumPose(i + 1, order.length, age, at, q); const high = Math.max(0, at.y - R - floor), size = Math.max(0, 1 - high * .55); mesh.visible = size > .02; mesh.position.set(at.x, floor + .012, at.z); mesh.scale.setScalar(Math.max(.01, size)); });
    podiumPose(1, order.length, age, at, q); const land = age - PODIUM.landings[0] - PODIUM.crown; crown.visible = land > -.6; crown.position.set(at.x, drop(at.y + R * .8, land), at.z); crown.rotation.set(0, age * .5, land < 0 ? land * .8 : .1);
    const since = age - PODIUM.landings[0];
    pieces.forEach((p, i) => {
      const t = since - p.at; if (t < 0) { position.set([0, -900, 0], i * 3); return; }
      // Air soon stops the shot; after that paper only flutters down.
      const drag = 1 - Math.exp(-t * 1.5), x = p.x + p.vx * drag / 1.5 + Math.sin(t * 2.4 + p.phase) * p.sway * Math.min(1, t), z = p.z + p.vz * drag / 1.5 + Math.cos(t * 1.9 + p.phase) * p.sway * Math.min(1, t), y = p.y + (p.vy + p.fall) * drag / 1.5 * 1.25 - p.fall * t;
      position.set([x, y < .02 && Math.hypot(x, z) < FLOOR ? .02 : y, z], i * 3);
    });
    paper.attributes.position.needsUpdate = true;
  };
  const dispose = (): void => {
    const geometries = new Set<BufferGeometry>(), materials = new Set<MeshStandardMaterial | MeshBasicMaterial | PointsMaterial>();
    group.traverse((o) => { if (o instanceof Mesh || o instanceof Points) { geometries.add(o.geometry); materials.add(o.material); } });
    geometries.forEach((g) => g.dispose()); materials.forEach((m) => { m.map?.dispose(); m.dispose(); }); group.clear();
  };
  return { group, site, update, dispose };
}
