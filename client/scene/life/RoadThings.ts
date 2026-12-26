/**
 * What lies on the road and what happens on it: patches, the pit lane and sparks.
 *
 * Everything here is drawn from the race as it was simulated; nothing here can
 * change it. Set `SPARKS.on` to false and hard knocks only sound.
 */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3 } from 'three';
import { isOpen, PIT_STOPS, type Hazard, type PitStop } from '@shared/hazards.ts';
import { stream } from '@shared/rng.ts';
import { COUNTDOWN } from '@shared/sim.ts';
import type { Detail } from '../SceneryModels.ts';
import { rivalFor, type Entry } from '../RivalRoster.ts';
import { EMBLEM_PATHS } from '../RivalEmblem.ts';
import { Clay } from '../Clay.ts';
import { disposeTree } from './Landmarks.ts';
import { burst, part, Puffs, Skins, smooth } from './LifeKit.ts';

/** Knocks harder than `from` (0 to 1) throw sparks. */
export const SPARKS = { on: true, from: .42, least: 5, most: 18 };

/** A point of the running surface: `across` from -1 to 1, `lift` metres above it. */
export interface Spot { p: Vector3; right: Vector3; up: Vector3; forward: Vector3 }
export interface RoadSite {
  race: Entry & { hazards?: readonly Hazard[]; pits?: PitStop | null };
  detail: Detail;
  spot(edge: string | undefined, s: number, across: number, lift: number): Spot;
  /** Same, in metres from the middle, beyond the edge too. */
  beside(s: number, metres: number, lift: number): Spot;
  /** Where every marble is at a moment. */
  at(time: number): readonly { id: number; edge?: string; s: number; across: number; position: Vector3 }[];
  events: readonly { t: number; kind: string; marbleId?: number; intensity?: number }[];
  endTime: number;
}
export interface RoadShow { group: Group; update(time: number): void; dispose(): void }

const SPLASH: Record<string, { color: number; to?: number; up: number; kind: 'smoke' | 'snow'; size: number; alpha: number }> = {
  mud: { color: 0x5b3a20, up: 2.6, kind: 'snow', size: .055, alpha: 1 }, leaf: { color: 0x9be25a, up: 2.4, kind: 'snow', size: .06, alpha: .9 }, quicksand: { color: 0xe0b870, up: 1.8, kind: 'smoke', size: .5, alpha: .5 },
  ice: { color: 0xe8f8ff, up: 1.7, kind: 'snow', size: .035, alpha: .9 }, snow: { color: 0xffffff, up: 2.2, kind: 'smoke', size: .5, alpha: .7 }, ash: { color: 0x6d6663, up: 1.6, kind: 'smoke', size: .55, alpha: .6 }, oil: { color: 0x14151b, up: 1.5, kind: 'snow', size: .04, alpha: 1 },
};

export function buildRoadThings(site: RoadSite): RoadShow | null {
  const { race, detail } = site, hazards = race.hazards ?? [], hits = SPARKS.on ? site.events.filter((e) => e.kind === 'collide' && (e.intensity ?? 0) >= SPARKS.from) : [];
  if (!hazards.length && !race.pits && !hits.length) return null;
  const group = new Group(), skins = new Skins(), rng = stream(race.seed, 'cosmetic:road-things:v1'), updates: ((time: number) => void)[] = []; group.name = 'road-things';
  const drops = new Puffs('road-drops', 'snow'), dust = new Puffs('road-dust', 'smoke', [.3, .1, .2]), fire = new Puffs('road-sparks', 'fire'); dust.light.value.setRGB(1, 1, 1); drops.light.value.setRGB(1, 1, 1);

  for (const [index, h] of hazards.entries()) {
    const span = h.to - h.from, middle = (h.from + h.to) / 2;
    /** A flat shape lying on the road; `edge(angle)` is its outline, `tone(u, v, r)` its colour. */
    const lay = (name: string, material: MeshStandardMaterial, lift: number, tone: (u: number, v: number, r: number, c: Color) => void, rough = .16, square = false, bump?: (u: number, v: number, r: number) => number): Mesh => {
      const rings = [5, 9, 14][detail], turns = [16, 28, 44][detail], position: number[] = [], color: number[] = [], index: number[] = [], c = new Color(), phase = rng.range(0, 9);
      for (let i = 0; i <= rings; i++) for (let j = 0; j <= turns; j++) {
        const a = j / turns * Math.PI * 2, r = i / rings, wave = 1 - rough * (.5 + .5 * Math.sin(a * 3 + phase)) - rough * .6 * (.5 + .5 * Math.sin(a * 7 + phase * 2)), box = square ? 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) : 1, u = Math.cos(a) * r * wave * box, v = Math.sin(a) * r * wave * box;
        const q = site.spot(h.edge, middle + v * span / 2, Math.max(-.99, Math.min(.99, h.at + u * h.half)), lift + (bump?.(u, v, r) ?? 0)); position.push(q.p.x, q.p.y, q.p.z); tone(u, v, r, c); color.push(c.r, c.g, c.b);
        if (i && j) { const k = i * (turns + 1) + j, d = k - turns - 1; index.push(d - 1, d, k - 1, d, k, k - 1); }
      }
      const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index); g.computeVertexNormals();
      const mesh = part(group, g, material, `road-${name}`); material.side = 2; mesh.userData.castsShadow = false; mesh.receiveShadow = true; return mesh;
    };
    const cover = (name: string, make: () => MeshStandardMaterial): MeshStandardMaterial => skins.own(`road-${name}`, () => { const m = make(); m.vertexColors = true; m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2; return m; }) as MeshStandardMaterial;
    const here = (u: number, v: number, lift = .03): Spot => site.spot(h.edge, middle + v * span / 2, Math.max(-.99, Math.min(.99, h.at + u * h.half)), lift), blows = (t: number): boolean => isOpen(h, t - COUNTDOWN);
    if (h.kind === 'mud') lay('mud', cover('mud', () => new MeshPhysicalMaterial({ roughness: .3, clearcoat: .8, clearcoatRoughness: .2 })), .014, (u, v, r, c) => { c.setHex(0x3e2412).lerp(new Color(0x6b4526), .5 + .5 * Math.sin(u * 9 + v * 14) * Math.sin(v * 9)); if (r > .86) c.setHex(0x7a5530); }, .22, false, (u, v, r) => r > .8 && r < .98 ? .018 : .006 * Math.sin(u * 14 + v * 9));
    if (h.kind === 'quicksand') { lay('quicksand', cover('quicksand', () => new MeshStandardMaterial({ roughness: .95 })), .014, (_u, _v, r, c) => { c.setHex(0xd9ab63).lerp(new Color(0x8d5f2c), .5 + .5 * Math.sin(r * 22)); if (r < .16) c.setHex(0x5e3d1c); }, .1, false, (_u, _v, r) => .02 * Math.sin(r * 22) * (1 - r)); }
    if (h.kind === 'ice') lay('ice', cover('ice', () => new MeshPhysicalMaterial({ roughness: .06, clearcoat: 1, clearcoatRoughness: .02, transparent: true, opacity: .82, emissive: 0x16639a, emissiveIntensity: .22 })), .012, (u, v, r, c) => { c.setHex(0x7fd0f2).lerp(new Color(0xe9fbff), Math.abs(Math.sin(u * 5 + v * 11)) > .96 || r > .93 ? .9 : .12); }, .14);
    if (h.kind === 'snow') lay('snow', cover('snow', () => new MeshStandardMaterial({ roughness: .9, emissive: 0x8fb4d8, emissiveIntensity: .12 })), .01, (_u, _v, r, c) => { c.setHex(0xffffff).lerp(new Color(0xbfd9ee), r * r * .6); }, .2, false, (u, v, r) => (1 - r * r) * (.07 + .025 * Math.sin(u * 7) * Math.sin(v * 9)));
    if (h.kind === 'ash') lay('ash', cover('ash', () => new MeshStandardMaterial({ roughness: 1 })), .01, (u, v, r, c) => { c.setHex(0x4b4644).lerp(new Color(0x8a827d), .5 + .5 * Math.sin(u * 8 + 3 * Math.sin(v * 7))); if (Math.sin(u * 31 + v * 47) > .985 && r < .8) c.setHex(0xff7a2a); }, .2, false, (_u, _v, r) => (1 - r * r) * .045);
    if (h.kind === 'oil') lay('oil', cover('oil', () => new MeshPhysicalMaterial({ roughness: .05, metalness: .4, clearcoat: 1, iridescence: 1, iridescenceIOR: 1.9, iridescenceThicknessRange: [180, 620] })), .012, (_u, _v, r, c) => { c.setHex(0x0a0b10).lerp(new Color(0x2b2340), r); }, .24);
    if (h.kind === 'leaf') {
      lay('leaf', cover('leaf', () => new MeshStandardMaterial({ roughness: .5, emissive: 0x2f7a18, emissiveIntensity: .25 })), .02, (u, v, r, c) => { c.setHex(0x3f9e2c).lerp(new Color(0xa6ec5e), Math.abs(u) < .06 || Math.abs(Math.sin((v - Math.abs(u) * .6) * 14)) > .95 ? .8 : r * .3); }, .05, false, (u, v) => .05 * (1 - v * v) + .05 * u * u);
      for (let i = 0; i < [4, 8, 14][detail]; i++) { const q = here(rng.range(-.8, .8), rng.range(-.8, .8), .1); drops.add({ p: q.p, v: [q.up.x * .5 + rng.range(-.2, .2), .5, q.up.z * .5 + rng.range(-.2, .2)], born: rng.range(-2, 0), every: 2, life: 1.6, size: [.05, .02], color: 0xeaffb0, alpha: .8 }); }
    }
    if (h.kind === 'turbo') { // three arrows that light up one after another
      lay('turbo', cover('turbo', () => new MeshStandardMaterial({ roughness: .35, metalness: .4 })), .012, (_u, _v, r, c) => c.setHex(r > .9 ? 0xf4f6f8 : 0x10233a), 0, true);
      for (let k = 0; k < 3; k++) { const v0 = -.62 + k * .5, position: number[] = [], color: number[] = [], index: number[] = []; for (const [u, v] of [[-.7, v0 - .28], [0, v0 + .12], [.7, v0 - .28], [.7, v0], [0, v0 + .4], [-.7, v0]]) { const q = here(u, v, .02); position.push(q.p.x, q.p.y, q.p.z); color.push(.05, .75, 1); } index.push(0, 1, 5, 1, 4, 5, 1, 2, 4, 2, 3, 4); const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index); g.computeVertexNormals();
        const m = skins.glow(2).clone() as MeshStandardMaterial; m.onBeforeCompile = skins.glow(2).onBeforeCompile; m.customProgramCacheKey = skins.glow(2).customProgramCacheKey; m.side = 2; m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -3; skins.own(`turbo${index}${k}${h.from}`, () => m); part(group, g, m, 'road-turbo-arrow').userData.castsShadow = false; updates.push((t) => { const a = ((t * 1.8 - k / 3) % 1 + 1) % 1; m.emissiveIntensity = .5 + 2.6 * Math.pow(1 - a, 3); }); }
    }
    if (h.kind === 'vent') {
      const glow = skins.glow(2.2).clone() as MeshStandardMaterial; glow.onBeforeCompile = skins.glow(2.2).onBeforeCompile; glow.customProgramCacheKey = skins.glow(2.2).customProgramCacheKey; glow.polygonOffset = true; glow.polygonOffsetFactor = -3; glow.polygonOffsetUnits = -3; skins.own(`vent${index}`, () => glow);
      lay('vent', cover('vent', () => new MeshStandardMaterial({ roughness: .85 })), .012, (u, v, r, c) => c.setHex(r > .84 ? 0x5a4a44 : 0x1d1513).multiplyScalar(.9 + .1 * Math.sin(u * 20 + v * 30)), .12); lay('vent-fire', glow, .018, (_u, _v, r, c) => { c.setHex(r > .5 ? 0x8a1c04 : 0xff5a12); if (Math.sin(r * 26) < -.1) c.multiplyScalar(.1); }, .3);
      updates.push((t) => { const rest = .5 + .5 * Math.sin(((t - COUNTDOWN) / h.every! + h.phase!) * Math.PI * 2); glow.emissiveIntensity = blows(t) ? 3.4 : .5 + rest * .5; });
      for (let t = 0; t < site.endTime; t += h.every!) { const from = COUNTDOWN + (Math.ceil(t / h.every!) - h.phase!) * h.every!, n = [8, 18, 34][detail]; for (let i = 0; i < n; i++) { const q = here(rng.range(-.55, .55), rng.range(-.55, .55), .03), s = rng.range(1.6, 4.2); fire.add({ p: q.p, v: [q.forward.x * s * .8 + rng.range(-.3, .3), s, q.forward.z * s * .8 + rng.range(-.3, .3)], born: from + rng.range(0, h.every! * h.open!), life: rng.range(.25, .6), size: [.34, .08], color: 0xffb04a, to: 0xff3c08, alpha: .55, drag: 1.5 }); } }
    }
    if (h.kind === 'gust') { // sand running across the road, always towards the side it pushes to
      const way = Math.sign(h.drift ?? 1), every = h.every!; for (let i = 0; i < [26, 70, 140][detail]; i++) { const q = site.spot(h.edge, h.from + rng.next() * span, -way * .98, rng.range(.05, .9)), s = rng.range(5, 9), from = COUNTDOWN + (Math.ceil(rng.next() * 3) - 3 - h.phase!) * every + rng.next() * every * h.open! - .25; dust.add({ p: q.p.clone().addScaledVector(q.right, -way * rng.range(.6, 1.8)), v: [q.right.x * way * s, rng.range(-.2, .5), q.right.z * way * s], born: from - every * 4, every, life: rng.range(.5, .9), size: [.25, .95], color: 0xf0cf92, alpha: rng.range(.2, .42), drag: .4 }); }
    }
  }

  // ---- what flies up when a marble goes over a patch, and sparks between two that clash
  const splashes = hazards.filter((h) => SPLASH[h.kind]), was = new Map<string, boolean>();
  if (splashes.length) for (let t = COUNTDOWN; t < site.endTime; t += 1 / 12) for (const m of site.at(t)) splashes.forEach((h, k) => {
    const inside = h.edge === m.edge && m.s > h.from && m.s < h.to && Math.abs(m.across - h.at) < h.half, key = `${k}:${m.id}`, before = was.get(key); was.set(key, inside); if (!inside) return; const look = SPLASH[h.kind], n = Math.ceil((before ? .5 : 1.4) * [2, 4, 7][detail]), q = site.spot(h.edge, m.s, m.across, .04);
    (look.kind === 'smoke' ? dust : drops).add(...burst(rng, q.p, t, n, [.7, look.up], .8, { life: look.kind === 'smoke' ? [.5, 1] : [.3, .6], size: look.kind === 'smoke' ? [look.size * .4, look.size * 1.5] : [look.size, look.size * .6], color: look.color, gravity: look.kind === 'smoke' ? .4 : 8, drag: 1, alpha: look.alpha, over: .08 }, q.up.clone().addScaledVector(q.forward, .5)));
  });
  for (const e of hits) {
    const all = site.at(e.t), one = all.find((m) => m.id === e.marbleId); if (!one) continue; let other = one, best = 1.2; for (const m of all) { const d = m.position.distanceTo(one.position); if (m !== one && d < best) { best = d; other = m; } } if (other === one) continue;
    const force = Math.min(1, ((e.intensity ?? 0) - SPARKS.from) / (1 - SPARKS.from)), where = one.position.clone().lerp(other.position, .5), away = where.clone().sub(one.position).normalize(), n = Math.round((SPARKS.least + (SPARKS.most - SPARKS.least) * force) * [.5, 1, 1.5][detail]);
    for (const [m, turn] of [[one, -1], [other, 1]] as const) { const r = rivalFor(race, m.id); fire.add(...burst(rng, where, e.t, Math.ceil(n / 2), [1.4, 2.6 + 2.6 * force], 1.15, { life: [.18, .42 + .2 * force], size: [.13, .03], color: new Color(r.color).lerp(new Color(0xffffff), .35).getHex(), to: new Color(r.color).getHex(), gravity: 7, drag: 1.2, alpha: 1 }, away.clone().multiplyScalar(turn * .5).add(new Vector3(0, .8, 0)))); }
    fire.add({ p: where, born: e.t, life: .12 + .08 * force, size: [.5 + .5 * force, .1], color: 0xfff2d0, alpha: .5 + .4 * force });
  }
  if (race.pits) buildPits(site, race.pits, group, skins, updates, fire, dust);
  drops.build(group); dust.build(group); fire.build(group);
  return { group, update: (time) => { drops.update(time); dust.update(time); fire.update(time); for (const u of updates) u(time); }, dispose: () => { drops.dispose(); dust.dispose(); fire.dispose(); disposeTree(group); skins.dispose(); } };
}

/** Eight bays in a row, each with the colours, the name and the crew of its marble. */
function buildPits(site: RoadSite, pits: PitStop, group: Group, skins: Skins, updates: ((time: number) => void)[], fire: Puffs, dust: Puffs): void {
  const { race, detail } = site, side = pits.side, n = race.marbles.length, first = pits.first - PIT_STOPS.lead, last = pits.first + pits.step * (n - 1) + PIT_STOPS.lead, near = 1.32, far = 6.5, rng = stream(race.seed, 'cosmetic:pit-crew');
  // The deck: level with the road, with a solid foot, narrowing at both ends.
  { const position: number[] = [], color: number[] = [], index: number[] = [], c = new Color(), rows = Math.ceil((last - first) / .5), across = [near, 1.5, 2.2, 3.05, 3.9, 4.05, far, far]; for (let i = 0; i <= rows; i++) { const s = first + (last - first) * i / rows, wide = smooth(first, first + 6, s) * (1 - smooth(last - 6, last, s)); across.forEach((x, k) => { const q = site.beside(s, side * (near + (x - near) * Math.max(.02, wide)), k === across.length - 1 ? -2.6 : .004); position.push(q.p.x, q.p.y, q.p.z); c.setHex(k === 0 ? 0xf1f1ee : k >= 5 ? 0x8d9296 : 0x4a4e54); if (k === across.length - 1) c.setHex(0x6e7276); color.push(c.r, c.g, c.b); if (i && k) { const a = i * across.length + k, d = a - across.length; if (side > 0) index.push(d - 1, d, a - 1, d, a, a - 1); else index.push(d - 1, a - 1, d, d, a - 1, a); } }); } const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(position), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(color), 3)); g.setIndex(index); g.computeVertexNormals(); const deck = part(group, g, skins.own('pit-deck', () => new MeshStandardMaterial({ vertexColors: true, roughness: .85, side: 2 })), 'pit-deck'); deck.receiveShadow = true; }
  const stops = new Map(site.events.filter((e) => e.kind === 'pit').map((e) => [e.marbleId!, e.t]));
  for (const m of race.marbles) {
    const rival = rivalFor(race, m.id), s = pits.first + pits.step * m.id, tone = new Color(rival.color).getHex(), deep = new Color(rival.base).getHex(), stop = stops.get(m.id) ?? 1e6, go = stop + pits.hold[m.id], q = site.beside(s, side * 5.2, 0), box = new Group();
    // Local axes: +x away from the road, +z the way the race goes.
    box.matrixAutoUpdate = false; box.matrix.makeBasis(q.right.clone().multiplyScalar(side), q.up, q.forward.clone().multiplyScalar(1)).setPosition(q.p); group.add(box); const w = pits.step;
    part(box, new Clay(detail, true).box([.95, 1.15, 0], [.12, 2.3, w * .98], 0xe9ebec).box([.05, 1.1, w * .49], [1.9, 2.2, .06], tone).box([.05, 2.34, 0], [2.1, .12, w], deep).box([-1.02, 2.12, 0], [.1, .52, w * .99], deep).box([.84, .75, 0], [.08, 1, w * .6], tone).box([.62, .3, -.45], [.4, .6, .45], tone).box([.62, .64, -.45], [.44, .06, .5], 0x22262c).build(), skins.clay(.55, .1), 'pit-box');
    // A plate with the emblem and the name, facing the race.
    { const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 80; const pen = canvas.getContext('2d')!; pen.fillStyle = rival.base; pen.fillRect(0, 0, 256, 80); pen.fillStyle = rival.name === 'Bolt' ? '#14151a' : rival.color; pen.save(); pen.translate(10, 10); pen.scale(.6, .6); pen.fill(new Path2D(EMBLEM_PATHS[rival.emblem]), 'evenodd'); pen.restore(); pen.fillStyle = '#ffffff'; pen.font = '900 italic 44px Arial, sans-serif'; pen.textBaseline = 'middle'; pen.fillText(rival.name.toUpperCase(), 82, 43, 164); const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.anisotropy = 4; const plate = new Mesh(new PlaneGeometry(w * .96, .5), skins.own(`plate${m.id}`, () => { const p = new MeshBasicMaterial({ map, side: 2 }); p.addEventListener('dispose', () => map.dispose()); return p; })); plate.name = 'pit-plate'; plate.position.set(-1.08, 2.12, 0); plate.rotation.y = -Math.PI / 2; if (box.matrix.determinant() < 0) plate.scale.x = -1; box.add(plate); }
    // The box painted on the ground where it stops.
    { const g = new Clay(0, true), x = PIT_STOPS.out - 5.2; for (const k of [-1, 1]) g.box([x, .012, k * w * .44], [1.5, .01, .06], tone); g.box([x + .72, .012, 0], [.06, .01, w * .88], tone).box([x - .72, .012, 0], [.06, .01, w * .88], 0xffffff); part(box, g.build(), skins.clay(.6), 'pit-lines').userData.castsShadow = false; }
    // Two in the crew: they lean in, jump back and wave it off.
    for (const k of [-1, 1]) { const man = new Group(), c = new Clay(Math.min(1, detail) as 0 | 1), skin = [0xf2c9a0, 0xc98f63, 0x8a5a3a][rng.int(3)]; c.limb([[0, .34, 0], [0, .5, 0], [0, .72, 0]], [.1, .13, .1], tone).orb([0, .88, 0], [.1, .11, .1], skin).orb([0, .92, -.01], [.115, .1, .115], deep).limb([[-.05, .34, 0], [-.06, .17, 0], [-.06, 0, 0]], [.055, .05, .045], 0x23272e).limb([[.05, .34, 0], [.06, .17, 0], [.06, 0, 0]], [.055, .05, .045], 0x23272e); for (const a of [-1, 1]) c.limb([[a * .11, .68, 0], [a * .17, .58, .12], [a * .12, .52, .26]], [.04, .035, .03], tone).orb([a * .12, .52, .28], .035, skin); part(man, c.build(), skins.clay(.8), 'pit-crew'); box.add(man); const home = new Vector3(PIT_STOPS.out - 5.2 + .95, 0, k * .52), phase = rng.next() * 6; updates.push((t) => { const busy = smooth(stop - .15, stop + .1, t) * (1 - smooth(go - .18, go, t)), glad = smooth(go, go + .15, t) * (1 - smooth(go + 1.4, go + 1.8, t)); man.position.set(home.x - .3 * busy, .02 + glad * .16 * Math.abs(Math.sin(t * 9 + phase)), home.z * (1 - .12 * busy)); man.rotation.set(0, Math.atan2(-1, -k * .55), 0); man.rotateX(.5 * busy + .06 * Math.sin(t * (busy > .5 ? 26 : 2) + phase)); }); }
    // A lamp: red while it stands, green when it may go.
    { const red = part(box, new Clay(detail).orb([-1.08, 1.68, w * .36], .09, 0xff2a1a).build(), skins.glow(3.2), 'pit-lamp'), green = part(box, new Clay(detail).orb([-1.08, 1.68, w * .36], .09, 0x2cff6a).build(), skins.glow(3.2), 'pit-lamp'); updates.push((t) => { red.visible = t < go; green.visible = !red.visible; }); }
    const place = site.beside(s, side * PIT_STOPS.out, .1); for (let j = 0; j < [4, 9, 16][detail]; j++) fire.add({ p: place.p.clone().addScaledVector(place.right, side * .3 * (j % 2 ? 1 : -1)), v: [rng.range(-2, 2), rng.range(.5, 2.4), rng.range(-2, 2)], born: stop + .12 + rng.range(0, pits.hold[m.id] - .3), life: rng.range(.15, .35), size: [.08, .02], color: 0xffe9b8, to: 0xffa030, gravity: 8, alpha: .9 });
    dust.add(...burst(rng, place.p.clone().addScaledVector(place.forward, -.3), go, [2, 5, 9][detail], [.6, 1.6], .5, { life: [.4, .9], size: [.2, .9], color: 0xdadfe3, alpha: .45, drag: 1.5 }, place.forward.clone().negate().add(new Vector3(0, .5, 0))));
  }
}
