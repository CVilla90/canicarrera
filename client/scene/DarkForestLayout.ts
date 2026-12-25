/**
 * Where everything in the Dark Forest stands. Pure data, no three.js.
 *
 * The course is the only given: a random descent that may fold over itself. The
 * order below matters, because each step reserves room the next one respects:
 * the cave's rooms, the ground over and under the track, the temple, the river,
 * then trees, creepers and light.
 */
import { stream, type Rng } from '@shared/rng.ts';
import { CAVE, forestPoints, headingAt, planForest, type ForestPlan, type ForestPoint } from '@shared/darkForest.ts';
import type { Sightline } from './GroundCoverLayout.ts';
import { Cavern, lumps, planRooms, STREAM_OFFSET, type CaveMouth, type CaveRoom } from './CavernLayout.ts';
import { withTerrainHeight, TERRAIN_VERTICAL_CLEARANCE, TERRAIN_TRACK_CORRIDOR, TERRAIN_SPINE_SPACING, type TerrainHeightfield } from './TerrainLayout.ts';
import { buildWaterFeatureLayout, carvedWaterHeight, type WaterFeatureLayout } from './WaterFeatureLayout.ts';
import { distanceToTrackPlan, ORDINARY_PROP_TRACK_CLEARANCE, sampleTrackPlan, type PlanPoint, type PropExclusionZone, type SceneryCourse } from './WorldLayout.ts';

export interface Spot { x: number; y: number; z: number }
export interface Placed extends Spot { scale: number; turn: number; variant: number; rank: number }
/** `ground` is where the trunk stands and `crown` how far up the leaves start. */
export interface ForestTree extends Placed { distance: number; crown: number; canopy: boolean }
/** A stepped temple. `half` is half its base, `turn` faces the stairs. */
export interface Temple extends Spot { half: number; height: number; turn: number; tiers: number }
/** A place where daylight gets through: the point it lands on and its radius. */
export interface Ray extends Spot { radius: number; kind: 'temple' | 'gap' | 'canopy' }
export interface Creeper { from: Spot; to: Spot; sag: number; thick: number }
export interface Gem extends Spot { nx: number; ny: number; nz: number; scale: number; tint: number; variant: number }
export interface Standing extends Spot { turn: number; tilt: number; scale: number; variant: number }

export interface CaveFittings {
  gems: Gem[]; spikes: (Placed & { up: boolean })[]; mushrooms: Placed[]; torches: Spot[];
  rails: { pieces: { x: number; y: number; z: number; turn: number; pitch: number; missing: boolean }[] }[];
  carts: (Standing & { full: boolean })[]; frames: { x: number; y: number; z: number; hx: number; hz: number; width: number; height: number }[];
  stream: (Spot & { width: number })[]; temples: Temple[]; rubble: Placed[];
}
export interface DarkForest {
  seed: string; course: SceneryCourse; plan: ForestPlan; points: ForestPoint[];
  terrain: TerrainHeightfield; opens: (x: number, y: number, z: number) => boolean;
  mouth: CaveMouth | null; cavern: Cavern | null; rooms: readonly CaveRoom[]; streamSide: number;
  temple: Temple | null; water: WaterFeatureLayout | null; trees: ForestTree[]; creepers: Creeper[]; strands: (Spot & { length: number; phase: number })[];
  rays: Ray[]; undergrowth: Placed[]; glow: Placed[]; stones: Standing[]; heads: Standing[]; bridge: { from: Spot; to: Spot } | null;
  exclusions: PropExclusionZone[]; cave: CaveFittings | null;
  /** The giant whose bough carries the start. `y` is its foot. */
  starter: { x: number; y: number; z: number; radius: number; height: number } | null;
}

/** How far below the treetop stretch the ground lies. */
const TREETOP_DEPTH = 29, FLOOR_DEPTH = 9.5;
/** Points where the marbles run lower than this over the ground are among the trunks, not the crowns. */
const REACH = 64;
export const TREE = { trunk: 1.15, roots: 3.6, crown: 9, crownHeight: 15 } as const;

const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
const named = (seed: string, part: string): Rng => stream(seed, `cosmetic:dark-forest:${part}:v1`);

/** Points bucketed by 16 m squares, for the many "what runs near here" questions below. */
class Nearby {
  private readonly cells = new Map<string, ForestPoint[]>();
  constructor(points: readonly ForestPoint[]) {
    for (const p of points) { const key = `${Math.floor(p.x / 16)}:${Math.floor(p.z / 16)}`, cell = this.cells.get(key); if (cell) cell.push(p); else this.cells.set(key, [p]); }
  }
  within(x: number, z: number, radius: number, visit: (p: ForestPoint, distance: number) => void): void {
    for (let i = Math.floor((x - radius) / 16); i <= Math.floor((x + radius) / 16); i++) for (let j = Math.floor((z - radius) / 16); j <= Math.floor((z + radius) / 16); j++)
      for (const p of this.cells.get(`${i}:${j}`) ?? []) { const d = Math.hypot(p.x - x, p.z - z); if (d <= radius) visit(p, d); }
  }
}

export function buildDarkForestLayout(course: SceneryCourse, seed: string, options: { earliestCave?: number; reserved?: readonly PropExclusionZone[]; arcs?: readonly { startS: number; endS: number }[]; views?: readonly Sightline[] } = {}): DarkForest {
  const points = forestPoints(course.total, (s) => course.table.frameAt(s)), plan = planForest(points, course.total, course.finishS, options.earliestCave);
  const dug = planRooms(points, plan, course.finishS, seed), mouth = dug?.mouth ?? null, rooms = dug?.rooms ?? [];
  const caveS = mouth?.s ?? Infinity, above = points.filter((p) => p.s <= caveS), rng = named(seed, 'plan'), streamSide = rng.chance(.5) ? 1 : -1;
  const ahead = (x: number, z: number): number => mouth ? (x - mouth.x) * mouth.hx + (z - mouth.z) * mouth.hz : -Infinity;

  // ---- ground
  const fine: ForestPoint[] = [];
  for (let s = 0, count = Math.ceil(course.total / TERRAIN_SPINE_SPACING), i = 0; i <= count; i++) { s = course.total * i / count; if (s <= caveS) { const { p } = course.table.frameAt(s); fine.push({ s, x: p.x, y: p.y, z: p.z }); } }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, low = Infinity;
  for (const p of points) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z); low = Math.min(low, p.y); }
  const centre = { x: (minX + maxX) / 2, y: points[points.length >> 1].y, z: (minZ + maxZ) / 2 };
  const reach = Math.max(maxX - minX, maxZ - minZ) / 2 + 125, size = reach * 2, segments = Math.max(96, Math.min(200, Math.ceil(size / 4.2))), cellSize = size / segments;
  const depth = (s: number): number => FLOOR_DEPTH + (TREETOP_DEPTH - FLOOR_DEPTH) * (1 - smooth(s / (plan.treetopEnd * 1.2)));
  const near = new Nearby(fine), carve = TERRAIN_TRACK_CORRIDOR + cellSize * Math.SQRT2 + TERRAIN_SPINE_SPACING, phase = rng.range(0, 40);
  const roofs = rooms.filter((_, i) => i % 2 === 0 || i > rooms.length - 14);
  const bare = (x: number, z: number): number => {
    let sum = 0, weight = 0;
    for (let i = 0; i < above.length; i += 2) { const p = above[i], d = (p.x - x) ** 2 + (p.z - z) ** 2, w = 1 / (d * d + 9000); sum += (p.y - depth(p.s)) * w; weight += w; }
    let height = sum / weight + lumps(x * .42, 0, z * .42, phase) * 2.1;
    // Rock over the cave: a hill that starts as a cliff at the mouth.
    const past = ahead(x, z);
    for (const r of roofs) {
      const d = Math.hypot(r.x - x, r.z - z) - r.radius - 7; if (d > 60) continue;
      const cover = r.y + r.roof + CAVE.crust + 2.5, start = mouth && r.s - mouth.s < 40 ? Math.min(cover, mouth.y + 11.5 + Math.max(0, past) * .8) - Math.max(0, -past - .5) * 7 : cover;
      height = Math.max(height, start - Math.max(0, d) * 1.05);
    }
    let ceiling = Infinity;
    near.within(x, z, carve, (p) => { if (caveS - p.s < 30 && past > -.5) return; ceiling = Math.min(ceiling, p.y - TERRAIN_VERTICAL_CLEARANCE - TERRAIN_SPINE_SPACING); });
    return Math.min(height, ceiling);
  };
  const cached = new Map<number, number>();
  const raw = (x: number, z: number): number => { const key = Math.round(x * 8) * 1e6 + Math.round(z * 8); let h = cached.get(key); if (h === undefined) cached.set(key, h = bare(x, z)); return h; };
  const flat = sampleTrackPlan(course), underground = (x: number, z: number, margin: number): boolean => rooms.some((r) => Math.hypot(r.x - x, r.z - z) < r.radius + margin);
  const inFront = (x: number, z: number, radius: number): boolean => { if (!mouth) return false; const a = ahead(x, z), side = Math.abs((z - mouth.z) * mouth.hx - (x - mouth.x) * mouth.hz); return a > -34 - radius && a < 12 && side < 15 + radius; };

  // ---- temple, where the track looks at it longest
  const temple = placeTemple(points, plan, flat, raw, (x, z, r) => !underground(x, z, r + 8) && !inFront(x, z, r) && (options.reserved ?? []).every((zone) => distanceToTrackPlan(x, z, zone.points) > zone.radius + r));
  const terraced = (x: number, z: number): number => {
    const h = raw(x, z); if (!temple) return h;
    const d = Math.hypot(x - temple.x, z - temple.z), edge = temple.half * 1.45; return d > edge + 14 ? h : Math.min(h + (temple.y - h) * (1 - smooth((d - edge) / 14)), d < edge ? temple.y : Infinity);
  };

  // ---- river, in the open mud stretch only
  const water = buildWaterFeatureLayout(course, seed, terraced, [{ startS: 0, endS: plan.treetopEnd - 6 }, { startS: plan.stoneStart + 6, endS: course.total }, ...options.arcs ?? []]);
  const heightAt = water ? carvedWaterHeight(terraced, water, cellSize) : terraced;
  const terrain = withTerrainHeight({ centre, reach, size, segments, cellSize, heightAt, meshHeightAt: heightAt }, heightAt), ground = terrain.meshHeightAt;
  // The hillside crosses the track at the mouth. Those triangles are left out, and the wall hides their edge.
  const opens = (x: number, y: number, z: number): boolean => {
    if (!mouth) return false; const a = ahead(x, z), side = (z - mouth.z) * mouth.hx - (x - mouth.x) * mouth.hz;
    return a > -5 && a < cellSize * 2.4 && Math.abs(side) < 9.6 && y - mouth.y > -8.6 && y - mouth.y < 9.4; };

  const exclusions: PropExclusionZone[] = [...options.reserved ?? []];
  if (temple) exclusions.push({ points: [{ x: temple.x, z: temple.z }], radius: temple.half * 1.42 });
  if (water) exclusions.push({ points: water.river.map(({ x, z }) => ({ x, z })), radius: 6 });
  if (mouth) exclusions.push({ points: [-16, 16].map((side) => ({ x: mouth.x - mouth.hz * side, z: mouth.z + mouth.hx * side })), radius: 5 });
  const clear = (x: number, z: number, radius: number): boolean => exclusions.every((zone) => distanceToTrackPlan(x, z, zone.points) > zone.radius + radius);
  const spine = above.map(({ x, z }) => ({ x, z })), everywhere = new Nearby(points.filter((p) => p.s <= caveS));

  const starter = placeStarter(course, flat, ground); if (starter) exclusions.push({ points: [{ x: starter.x, z: starter.z }], radius: starter.radius * 2.2 });

  /** Between the temple and the stretch that looks at it. */
  const lookers = temple ? above.filter((p, i) => i % 3 === 0 && Math.hypot(p.x - temple.x, p.z - temple.z) < 62 && Math.abs(p.s - plan.stoneStart) < 95) : [];
  const viewOfTemple = (x: number, z: number, radius: number): boolean => lookers.some((p) => { const dx = temple!.x - p.x, dz = temple!.z - p.z, l = dx * dx + dz * dz, t = ((x - p.x) * dx + (z - p.z) * dz) / l; return t > 0 && t < 1 && Math.abs((x - p.x) * dz - (z - p.z) * dx) / Math.sqrt(l) < radius + temple!.half * .62 * t; });

  // ---- trees, on a jittered grid so each one depends only on its own cell
  const trees: ForestTree[] = [], grow = named(seed, 'trees'), STEP = 8.2;
  for (let z = minZ - REACH; z < maxZ + REACH; z += STEP) for (let x = minX - REACH; x < maxX + REACH; x += STEP) {
    const jx = grow.next(), jz = grow.next(), pick = grow.next(), scale = .72 + grow.next() * .55, turn = grow.next() * Math.PI * 2, rank = grow.next();
    const px = x + jx * STEP * .85, pz = z + jz * STEP * .85, d = distanceToTrackPlan(px, pz, spine);
    if (d > REACH || pick > (d < 30 ? .8 : .6) || d < ORDINARY_PROP_TRACK_CLEARANCE + TREE.roots * scale * .8 || !clear(px, pz, TREE.roots * scale) || inFront(px, pz, 2)) continue;
    const y = ground(px, pz); let size = scale, crown = (24 + 9 * rank) * scale, canopy = true, blocked = false, lowest = Infinity, highest = 0;
    if (temple && viewOfTemple(px, pz, TREE.roots * .5)) continue;
    everywhere.within(px, pz, TREE.crown * scale + ORDINARY_PROP_TRACK_CLEARANCE, (p) => {
      const over = p.y - y; lowest = Math.min(lowest, over); highest = Math.max(highest, over); if (over > crown - 7 && over < crown + TREE.crownHeight * scale + 3) canopy = false; if (over > crown + TREE.crownHeight * scale) blocked = true; });
    // A crown at the height of the track is in the way: that tree stays young, and its leaves fill the view below.
    if (!canopy && !blocked && lowest > 17) { size = Math.min(scale, (lowest - 5.5) / (24 + 9 * rank + TREE.crownHeight)); crown = (24 + 9 * rank) * size; canopy = true; }
    else if (!canopy && highest + 8.5 < 38 * scale) { crown = Math.max(crown, highest + 8.5); canopy = true; }
    if (blocked) canopy = true;
    if (options.views?.some((view) => cuts(view, px, pz, TREE.trunk * size + 1.2, y, y + 45) || (canopy && cuts(view, px, pz, TREE.crown * size + 1.5, y + crown - 2, y + crown + TREE.crownHeight * size + 1)))) continue;
    trees.push({ x: px, y: y - .5, z: pz, scale: size, turn, rank, variant: Math.floor(jx * 997) % 3, distance: d, crown, canopy });
  }

  // ---- creepers: loops high over the track, strands beside it
  const creepers: Creeper[] = [], strands: DarkForest['strands'] = [], hang = named(seed, 'creepers');
  const tall = trees.filter((t) => t.distance < 26);
  for (let i = 4; i < above.length - 4; i += 3) {
    const p = above[i], heading = headingAt(points, i), sides: [ForestTree[], ForestTree[]] = [[], []];
    for (const t of tall) { const dx = t.x - p.x, dz = t.z - p.z, along = dx * heading.x + dz * heading.z; if (Math.abs(along) < 9 && Math.hypot(dx, dz) < 27) sides[dz * heading.x - dx * heading.z > 0 ? 1 : 0].push(t); }
    const roll = hang.next(), lift = hang.range(12, 18), sag = hang.range(2.5, 4.5), a = sides[0][0], b = sides[1][0];
    if (a && b && roll < .75 && !options.views?.some((view) => cuts(view, p.x, p.z, 15, p.y + 5, p.y + 22))) {
      const top = p.y + lift, from = { x: a.x, y: Math.min(top + hang.range(0, 4), a.y + a.crown), z: a.z }, to = { x: b.x, y: Math.min(top + hang.range(0, 4), b.y + b.crown), z: b.z };
      if (Math.min(from.y, to.y) - sag > p.y + 7.6 && clearOverhead(everywhere, from, to, sag)) creepers.push({ from, to, sag, thick: hang.range(.07, .2) });
    }
    for (let n = 0; n < 2; n++) {
      const side = hang.chance(.5) ? 1 : -1, off = hang.range(6.9, 13), along = hang.range(-4, 4), length = hang.range(7, 17), end = hang.range(-4, 3.5);
      const x = p.x - heading.z * side * off + heading.x * along, z = p.z + heading.x * side * off + heading.z * along;
      if (distanceToTrackPlan(x, z, flat) < 6.7 || underground(x, z, 0) || inFront(x, z, 0)) continue;
      const bottom = Math.max(p.y + end, ground(x, z) + 1); strands.push({ x, y: bottom + length, z, length, phase: hang.range(0, 6.3) });
    }
  }

  // ---- light: one great beam on the temple, few and small elsewhere, many among the treetops
  const rays: Ray[] = [], shine = named(seed, 'light');
  if (temple) rays.push({ x: temple.x, y: temple.y + temple.height * .6, z: temple.z, radius: 8.5, kind: 'temple' });
  for (let i = 3, next = plan.treetopEnd + 22; i < above.length - 5; i++) {
    const p = above[i], heading = headingAt(points, i), side = shine.chance(.5) ? 1 : -1;
    if (p.s < plan.treetopEnd) { if (i % 2) { const off = shine.range(-13, 13); rays.push({ x: p.x - heading.z * off, y: p.y, z: p.z + heading.x * off, radius: shine.range(2.2, 5.2), kind: 'canopy' }); } continue; }
    if (p.s < next) continue;
    next = p.s + shine.range(30, 48);
    // One in three falls on the track itself, so the marbles race through it.
    const off = shine.chance(.34) ? 0 : side * shine.range(9, 17), x = p.x - heading.z * off, z = p.z + heading.x * off;
    rays.push({ x, y: off ? ground(x, z) : p.y, z, radius: shine.range(1.3, 2.6), kind: 'gap' });
  }

  // ---- small growth, glowing fungus and what the builders left
  const undergrowth: Placed[] = [], glow: Placed[] = [], stones: Standing[] = [], heads: Standing[] = [], floor = named(seed, 'floor');
  for (let i = 0; i < 1500 && undergrowth.length < 520; i++) {
    const p = above[floor.int(above.length)], angle = floor.range(0, Math.PI * 2), off = 1.5 + Math.sqrt(floor.next()) * 30, x = p.x + Math.cos(angle) * off, z = p.z + Math.sin(angle) * off;
    const rank = floor.next(), scale = floor.range(.8, 2), turn = floor.range(0, 6.3), variant = floor.int(3);
    if (!clear(x, z, 1.2) || (mouth && ahead(x, z) > -3 && ahead(x, z) < 9)) continue;
    undergrowth.push({ x, y: ground(x, z) - .1, z, scale, turn, variant, rank });
  }
  for (const t of trees) if (t.distance < 24 && t.rank < .42) for (let n = 0; n < 3; n++) {
    const angle = t.turn + n * 2.1, off = 1.6 * t.scale + n * .55, x = t.x + Math.cos(angle) * off, z = t.z + Math.sin(angle) * off;
    glow.push({ x, y: ground(x, z), z, scale: .3 + ((t.rank * 7.3 + n * .37) % 1) * .6, turn: angle, variant: n, rank: t.rank / .42 });
  }
  const ruin = named(seed, 'ruins');
  for (let i = 1; i < above.length - 6; i++) {
    const p = above[i]; if (p.s < plan.stoneStart - 25) continue;
    const heading = headingAt(points, i), big = i % 9 === 4;
    if (!big && i % 3) continue;
    for (const side of [-1, 1]) {
      if (ruin.next() > (big ? .55 : .5)) continue;
      const off = big ? ruin.range(12, 17) : ruin.range(8.6, 11), radius = big ? 3 : 1, x = p.x - heading.z * side * off, z = p.z + heading.x * side * off;
      if (distanceToTrackPlan(x, z, flat) < ORDINARY_PROP_TRACK_CLEARANCE + radius || !clear(x, z, radius) || inFront(x, z, radius) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < TREE.trunk * 2 + radius)) continue;
      const item: Standing = { x, y: ground(x, z), z, turn: Math.atan2(p.x - x, p.z - z) + ruin.range(-.4, .4), tilt: ruin.range(-.16, .16), scale: ruin.range(.8, 1.25), variant: ruin.int(3) };
      if (big && heads.length < 3) heads.push({ ...item, tilt: ruin.range(-.5, .5), y: item.y - .5 }); else if (!big) stones.push(item);
    }
  }
  const bridge = placeBridge(points, plan, tall, everywhere, water);
  const cavern = dug ? new Cavern(dug.rooms, dug.mouth, seed, streamSide) : null;
  const cave = cavern && dug ? furnish(cavern, course, points, dug.chambers, plan, seed, streamSide) : null;
  return { seed, course, plan, points, terrain, opens, mouth, cavern, rooms, streamSide, temple, water, trees, creepers, strands, rays, undergrowth, glow, stones, heads, bridge, exclusions, cave, starter };
}

/** Does something round, standing between two heights, come in the way of a camera's line of sight? */
function cuts(view: Sightline, x: number, z: number, radius: number, bottom: number, top: number): boolean {
  const dx = view.bx - view.ax, dz = view.bz - view.az, l = Math.hypot(dx, dz), t = l > .01 ? Math.max(0, Math.min(1, ((x - view.ax) * dx + (z - view.az) * dz) / (l * l))) : 0;
  if (Math.hypot(view.ax + dx * t - x, view.az + dz * t - z) > radius) return false;
  const half = l > .01 ? radius / l : 1, a = view.ay + (view.by - view.ay) * Math.max(0, t - half), b = view.ay + (view.by - view.ay) * Math.min(1, t + half);
  return Math.min(a, b) < top && Math.max(a, b) > bottom;
}

/** Beside the grid, on the side the opening camera does not look from, wherever nothing else passes. */
function placeStarter(course: SceneryCourse, flat: readonly PlanPoint[], ground: (x: number, z: number) => number): DarkForest['starter'] {
  const { p, t, side } = course.table.frameAt(0), radius = 3.1, lt = Math.hypot(t.x, t.z) || 1, ls = Math.hypot(side.x, side.z) || 1;
  for (const [aside, ahead] of [[8.6, 1], [9.4, 5], [10.5, -2], [12, 7], [13, 1]]) {
    const x = p.x + side.x / ls * aside + t.x / lt * ahead, z = p.z + side.z / ls * aside + t.z / lt * ahead, y = ground(x, z);
    if (distanceToTrackPlan(x, z, flat) > radius + 4.8) return { x, y, z, radius, height: p.y - y + 24 };
  }
  return null;
}

/** Lowest point of a hanging loop against every stretch of track it crosses. */
function clearOverhead(near: Nearby, from: Spot, to: Spot, sag: number): boolean {
  let ok = true;
  for (let i = 1; i < 12 && ok; i++) {
    const t = i / 12, x = from.x + (to.x - from.x) * t, z = from.z + (to.z - from.z) * t, y = from.y + (to.y - from.y) * t - sag * 4 * t * (1 - t);
    near.within(x, z, 4.5, (p) => { if (y - p.y < 7.4 && y - p.y > -3) ok = false; });
  }
  return ok;
}

function placeTemple(points: readonly ForestPoint[], plan: ForestPlan, flat: readonly PlanPoint[], heightAt: (x: number, z: number) => number, free: (x: number, z: number, radius: number) => boolean): Temple | null {
  const end = plan.cave?.mouthS ?? plan.zones[plan.zones.length - 1].to;
  for (const half of [14.5, 11.5, 9]) {
    const radius = half * 1.42; let best: (Temple & { score: number }) | null = null;
    for (let i = 2; i < points.length - 2; i += 2) {
      const p = points[i]; if (p.s < plan.stoneStart - 12 || p.s > end - 18) continue;
      const heading = headingAt(points, i);
      for (const side of [-1, 1]) for (const extra of [0, 6, 13]) {
        const off = radius + ORDINARY_PROP_TRACK_CLEARANCE + 1 + extra, x = p.x - heading.z * side * off, z = p.z + heading.x * side * off;
        if (distanceToTrackPlan(x, z, flat) < radius + ORDINARY_PROP_TRACK_CLEARANCE || !free(x, z, radius)) continue;
        let score = 0, lx = 0, lz = 0;
        for (let j = Math.max(0, i - 28); j < Math.min(points.length - 1, i + 6); j++) {
          const q = points[j], h = headingAt(points, j), dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), facing = (dx * h.x + dz * h.z) / d;
          if (d > 85 || facing < .72) continue; const seen = (facing - .72) * (1 - d / 110); score += seen; lx -= dx * seen; lz -= dz * seen;
        }
        score -= extra * .008;
        if (!best || score > best.score) {
          const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0]].map(([u, v]) => heightAt(x + u * half, z + v * half));
          best = { x, z, y: Math.min(...corners) + .4, half, height: half * 1.28, tiers: 7, turn: score > .01 ? Math.atan2(lx, lz) : Math.atan2(p.x - x, p.z - z), score };
        }
      }
    }
    if (best) { const { score: _, ...temple } = best; return temple; }
  }
  return null;
}

/** An old rope bridge between two trees, high over the mud stretch. */
function placeBridge(points: readonly ForestPoint[], plan: ForestPlan, trees: readonly ForestTree[], near: Nearby, water: WaterFeatureLayout | null): DarkForest['bridge'] {
  let best: { from: Spot; to: Spot; cost: number } | null = null;
  points.forEach((p, i) => {
    if (p.s < plan.treetopEnd + 18 || p.s > plan.stoneStart || (water && Math.abs(p.s - water.crossingS) < 24)) return;
    const h = headingAt(points, i), close = trees.filter((t) => Math.hypot(t.x - p.x, t.z - p.z) < 24);
    for (const a of close) for (const b of close) {
      const sa = (a.z - p.z) * h.x - (a.x - p.x) * h.z, sb = (b.z - p.z) * h.x - (b.x - p.x) * h.z; if (sa > -4 || sb < 4) continue;
      const span = Math.hypot(a.x - b.x, a.z - b.z), skew = Math.abs((b.x - a.x) * h.x + (b.z - a.z) * h.z) / span, y = p.y + 12.5; if (span < 16 || span > 36 || skew > .55) continue;
      const from = { x: a.x, y, z: a.z }, to = { x: b.x, y, z: b.z }, cost = skew + span * .02;
      if ((!best || cost < best.cost) && clearOverhead(near, from, to, 3)) best = { from, to, cost };
    }
  });
  return best;
}

/** Everything inside the cave, each piece resting on rock the grid says is there. */
function furnish(cavern: Cavern, course: SceneryCourse, points: readonly ForestPoint[], chambers: readonly CaveRoom[], plan: ForestPlan, seed: string, streamSide: number): CaveFittings {
  const mouthS = plan.cave!.mouthS, rng = named(seed, 'cave-things'), inside = points.filter((p) => p.s > mouthS), near = new Nearby(inside), finish = course.finishS;
  /** Distance to the track counting height, so a low rail may pass beside a high track. */
  const toTrack = (x: number, y: number, z: number): number => { let best = Infinity; near.within(x, z, 16, (p, d) => { best = Math.min(best, Math.hypot(d, Math.max(0, Math.abs(y - p.y) - 1))); }); return best; };
  const frame = (s: number): { x: number; y: number; z: number; hx: number; hz: number } => { const f = course.table.frameAt(s), l = Math.hypot(f.t.x, f.t.z) || 1; return { x: f.p.x, y: f.p.y, z: f.p.z, hx: f.t.x / l, hz: f.t.z / l }; };
  const temples: Temple[] = [];
  // The last temple faces the finish line across the hall.
  const last = points[points.length - 1], end = headingAt(points, points.length - 1, 4), base = cavern.floorAt(last.x + end.x * 21, last.y - 1, last.z + end.z * 21);
  if (base !== null) temples.push({ x: last.x + end.x * 21, y: base - .8, z: last.z + end.z * 21, half: 8.6, height: 13, tiers: 6, turn: Math.atan2(-end.x, -end.z) });
  for (const c of chambers) {
    const from = frame(c.s), dx = c.x - from.x, dz = c.z - from.z, l = Math.hypot(dx, dz) || 1, half = rng.range(3, 3.9), off = 12.5 + half * .5, x = from.x + dx / l * off, z = from.z + dz / l * off, y = cavern.floorAt(x, c.y - 2, z);
    if (y !== null && toTrack(x, y + 4, z) > half + 5) temples.push({ x, y: y - .7, z, half, height: half * 1.55, tiers: 4, turn: Math.atan2(-dx, -dz) + rng.range(-.35, .35) });
  }
  const free = (x: number, z: number, radius: number): boolean => temples.every((t) => Math.hypot(t.x - x, t.z - z) > t.half * 1.42 + radius);

  const { positions, normals } = cavern, gems: Gem[] = [], spikes: CaveFittings['spikes'] = [], rubble: Placed[] = [], count = positions.length / 3;
  const gemTarget = Math.min(150, Math.round(inside.length * 2.1)), spikeTarget = Math.min(170, inside.length * 2);
  for (let i = 0; i < 9000 && (gems.length < gemTarget || spikes.length < spikeTarget); i++) {
    const v = rng.int(count) * 3, x = positions[v], y = positions[v + 1], z = positions[v + 2], nx = normals[v], ny = normals[v + 1], nz = normals[v + 2], roll = rng.next(), size = rng.next();
    if ((x - cavern.mouth.x) * cavern.mouth.hx + (z - cavern.mouth.z) * cavern.mouth.hz < 5 && Math.hypot(x - cavern.mouth.x, z - cavern.mouth.z) < 22) continue;
    const d = toTrack(x, y, z); if (!free(x, z, 1)) continue;
    if (Math.abs(ny) > .82) {
      const up = ny > 0, long = up ? 1 + size * size * 3.4 : 1.4 + size * size * 5; if (spikes.length >= spikeTarget || roll > .5) continue;
      // Nothing may hang or stand where a camera could pass.
      if (toTrack(x, y + (up ? long : -long), z) < (up ? 6.8 : 7.4)) { if (up && d > 4.5 && rubble.length < 130) rubble.push({ x, y, z, scale: .25 + size * .8, turn: roll * 12, variant: i % 3, rank: rng.next() }); continue; }
      if (spikes.some((q) => Math.hypot(q.x - x, q.z - z) < 1.7 && Math.abs(q.y - y) < 4)) continue;
      spikes.push({ x, y: y - (up ? .3 : -.3), z, scale: long, turn: roll * 12, variant: i % 3, rank: rng.next(), up });
    } else if (gems.length < gemTarget && d > 6.4 && d < 15 && !gems.some((g) => Math.hypot(g.x - x, g.y - y, g.z - z) < 2.3))
      gems.push({ x, y, z, nx, ny, nz, scale: .5 + size * size * 1.2, tint: roll < .62 ? 0 : roll < .84 ? 1 : 2, variant: i % 3 });
  }

  // ---- what the miners left: short broken lengths of rail, a few carts, props holding the roof
  const rails: CaveFittings['rails'] = [], carts: CaveFittings['carts'] = [], frames: CaveFittings['frames'] = [], railSide = -streamSide;
  for (const [from, long] of [[mouthS + rng.range(16, 24), rng.range(24, 32)], [(mouthS + finish) / 2 + rng.range(-6, 14), rng.range(16, 26)]] as const) {
    const pieces: CaveFittings['rails'][number]['pieces'] = [];
    for (let s = from; s < Math.min(from + long, finish - 26); s += .8) {
      const f = frame(s), off = 7.1 + Math.sin(s * .09) * .7, x = f.x - f.hz * railSide * off, z = f.z + f.hx * railSide * off, y = cavern.floorAt(x, f.y - 2.5, z);
      if (y === null || f.y - y > 13 || !free(x, z, 1.4) || toTrack(x, y, z) < 4.6) continue;
      const previous = pieces[pieces.length - 1];
      pieces.push({ x, y: y + .12, z, turn: Math.atan2(f.hx, f.hz), pitch: previous ? Math.max(-.5, Math.min(.5, Math.atan2(previous.y - y - .12, .8))) : 0, missing: rng.next() < .13 });
    }
    if (pieces.length < 12) continue;
    rails.push({ pieces });
    const stop = pieces[Math.floor(pieces.length * rng.range(.45, .8))]; carts.push({ x: stop.x, y: stop.y, z: stop.z, turn: stop.turn, tilt: 0, scale: 1, variant: carts.length, full: true });
    if (carts.length === 1) { const off = pieces[pieces.length - 1], h = { x: Math.sin(off.turn), z: Math.cos(off.turn) }, x = off.x + h.x * 2.6, z = off.z + h.z * 2.6, y = cavern.floorAt(x, off.y + 4, z); if (y !== null && free(x, z, 1.5)) carts.push({ x, y: y + .45, z, turn: off.turn + 1.1, tilt: 1.35, scale: 1, variant: 9, full: false }); }
  }
  for (let s = mouthS + 13; s < finish - 34 && frames.length < 6; s += rng.range(13, 22)) {
    const f = frame(s), left = cavern.reach(f.x, f.y, f.z, f.hz, 0, -f.hx, 18), right = cavern.reach(f.x, f.y, f.z, -f.hz, 0, f.hx, 18), top = cavern.reach(f.x, f.y, f.z, 0, 1, 0, 20), foot = cavern.floorAt(f.x, f.y - 2, f.z);
    if (left === null || right === null || top === null || foot === null || Math.max(left, right) > 13.5 || Math.min(left, right, top) < 7.6) continue;
    frames.push({ x: f.x, y: foot, z: f.z, hx: f.hx, hz: f.hz, width: Math.min(left, right) - .3, height: Math.min(f.y - foot + Math.min(top, 10) - .4, 19) });
  }

  const mushrooms: Placed[] = [];
  for (let i = 0; i < 900 && mushrooms.length < 90; i++) {
    const f = frame(rng.range(mouthS + 8, finish - 12)), side = rng.chance(.5) ? 1 : -1, off = rng.range(4, 11.5), cx = f.x - f.hz * side * off, cz = f.z + f.hx * side * off, cluster = 2 + rng.int(4);
    for (let n = 0; n < cluster; n++) {
      const x = cx + rng.range(-1.1, 1.1), z = cz + rng.range(-1.1, 1.1), y = cavern.floorAt(x, f.y - 2.5, z), scale = rng.range(.4, 1.5), turn = rng.range(0, 6.3), rank = rng.next();
      if (y === null || !free(x, z, .4) || toTrack(x, y + scale, z) < 4.8 || cavern.normalAt(x, y, z)[1] < .7) continue;
      mushrooms.push({ x, y: y - .06, z, scale, turn, variant: n % 3, rank });
    }
  }

  const stream: CaveFittings['stream'] = []; let level = Infinity;
  for (let s = mouthS + 9; s < finish - 9; s += 2) {
    const f = frame(s), x = f.x - f.hz * streamSide * STREAM_OFFSET, z = f.z + f.hx * streamSide * STREAM_OFFSET, y = cavern.floorAt(x, f.y - 2.5, z); if (y === null || f.y - y > 14) continue;
    level = Math.min(level, y + .42); const taper = Math.min(1, (s - mouthS - 9) / 7, (finish - 9 - s) / 9); stream.push({ x, y: level, z, width: 1 + 4 * taper });
  }

  const torches: Spot[] = [], plaza = temples[0];
  if (base !== null) for (const [along, aside] of [[-1.5, 1], [-1.5, -1], [6, 1], [6, -1]] as const) {
    const x = last.x + end.x * (along + 1) - end.z * aside * 10.5, z = last.z + end.z * (along + 1) + end.x * aside * 10.5, y = cavern.floorAt(x, last.y - 1, z); if (y !== null) torches.push({ x, y, z });
  }
  if (plaza && base !== null) for (const aside of [-1, 1]) torches.push({ x: plaza.x - end.x * (plaza.half + .6) - end.z * aside * 3.6, y: base, z: plaza.z - end.z * (plaza.half + .6) + end.x * aside * 3.6 });
  return { gems, spikes, mushrooms, torches, rails, carts, frames, stream, temples, rubble };
}
