/**
 * Where the Dark Forest's spectators sit. Pure numbers, no three.js.
 *
 * The forest floor is nine metres under the track, too far to see a face, so
 * everybody gets a perch at the height of the race: a stump, a broken column, a
 * bough or a liana, whichever would really be there.
 */
import { stream } from '@shared/rng.ts';
import { headingAt } from '@shared/darkForest.ts';
import type { DarkForest, ForestTree, Spot } from './DarkForestLayout.ts';
import { distanceToTrackPlan, sampleTrackPlan } from './WorldLayout.ts';
import { footing, zoneMix } from './DarkTrackLayout.ts';

export type Puppet = 'jaguar' | 'guerrero' | 'boa' | 'perezoso' | 'capibara' | 'idolo';
export type Support = 'stump' | 'column' | 'bough' | 'liana';
export interface Perch extends Spot {
  kind: Puppet; support: Support; s: number;
  /** Faces the track. */
  turn: number; scale: number; phase: number;
  /** Ground under a stump or column. */
  foot: number;
  /** The trunk a bough grows from. */
  root: Spot | null;
}

/** Nothing here may come closer to the middle of any stretch of track. */
export const PERCH_CLEARANCE = 4.9;
const SPACING = 21, SUPPORT: Record<Puppet, Support> = { jaguar: 'stump', guerrero: 'column', boa: 'bough', perezoso: 'liana', capibara: 'stump', idolo: 'column' };
const TURNS: readonly (readonly Puppet[])[] = [['perezoso', 'boa'], ['capibara', 'jaguar', 'boa', 'perezoso'], ['guerrero', 'idolo', 'jaguar', 'guerrero'], ['idolo', 'guerrero', 'jaguar']];

export function planCast(forest: DarkForest): Perch[] {
  const { course, points, mouth, cavern } = forest, rng = stream(forest.seed, 'cosmetic:dark-forest:cast:v1'), flat = sampleTrackPlan(course), finish = course.finishS;
  const cast: Perch[] = [], turn = [0, 0, 0, 0];
  const free = (x: number, y: number, z: number, s: number, radius: number): boolean => {
    if (distanceToTrackPlan(x, z, flat) < PERCH_CLEARANCE || cast.some((c) => Math.hypot(c.x - x, c.z - z) < 7)) return false;
    if (mouth && s > mouth.s) return !!cavern && s > mouth.s + 14 && [-1, 0, 1, 2.6].every((up) => cavern.at(x, y + up, z) < -.9);
    if (mouth && s > mouth.s - 15) return false;
    return forest.exclusions.every((zone) => distanceToTrackPlan(x, z, zone.points) > zone.radius + radius) && forest.trees.every((t) => Math.hypot(t.x - x, t.z - z) > 1.3 * t.scale + radius + .4)
      && [...forest.stones, ...forest.heads].every((t) => Math.hypot(t.x - x, t.z - z) > radius + 1.6);
  };
  /** Nothing grows in the cave, so everyone there stands on what is left of the builders' columns. */
  const seat = (kind: Puppet, s: number, first: number): boolean => {
    for (const shift of [0, 2.5, -2.5, 5, -5, 8]) for (const side of [first, -first]) for (const off of [5.5, 6.3, 7.2, 8.2]) {
      const at = Math.max(6, Math.min(finish, s + shift)), { p } = course.table.frameAt(at), i = points.findIndex((q) => q.s >= at), heading = headingAt(points, Math.max(0, i));
      const x = p.x - heading.z * side * off, z = p.z + heading.x * side * off, under = !!mouth && at > mouth.s, support = under ? 'column' : SUPPORT[kind], y = p.y + (support === 'bough' ? 3.7 : support === 'liana' ? .9 : -.75);
      if (!free(x, y, z, at, 1.1)) continue;
      const foot = footing(forest, at, x, p.y, z) ?? -Infinity, tall = y - foot; let root: ForestTree | null = null;
      if ((support === 'stump' || support === 'column') && (tall < .6 || tall > 17)) continue;
      if (support === 'bough') {
        let nearest = 15;
        for (const t of forest.trees) { const d = Math.hypot(t.x - x, t.z - z); if (d >= nearest || t.y + t.crown < y - 2) continue;
          let open = true; for (let k = 1; k <= 6 && open; k++) open = distanceToTrackPlan(x + (t.x - x) * k / 6, z + (t.z - z) * k / 6, flat) > PERCH_CLEARANCE; if (open) { nearest = d; root = t; } }
        if (!root) continue;
      }
      // Turned a little up the course, to see them come.
      const back = 3.5, face = Math.atan2(p.x - heading.x * back - x, p.z - heading.z * back - z);
      cast.push({ kind, support, s: at, x, y, z, turn: face, scale: rng.range(.92, 1.12), phase: rng.range(0, 6.3), foot, root: root && { x: root.x, y: Math.max(root.y + 3, y + .4 + nearestRise(root, x, z)), z: root.z } });
      return true;
    }
    return false;
  };
  // Two warriors guard the finish, wherever that is.
  for (const side of [1, -1]) seat('guerrero', finish - 4, side);
  for (let s = 16 + rng.range(0, 6); s < finish - 14; s += SPACING * rng.range(.85, 1.15)) {
    const mix = zoneMix(forest, s), zone = mix.indexOf(Math.max(...mix)), order = TURNS[zone], first = rng.chance(.5) ? 1 : -1;
    for (let k = 0; k < order.length; k++) if (seat(order[(turn[zone] + k) % order.length], s, first)) { turn[zone] += k + 1; break; }
  }
  return cast.sort((a, b) => a.s - b.s);
}
/** A bough leaves its trunk a little higher than it ends. */
function nearestRise(tree: ForestTree, x: number, z: number): number { return Math.min(1.6, Math.hypot(tree.x - x, tree.z - z) * .12); }
