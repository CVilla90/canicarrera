/**
 * Puts the Dark Forest's spectators on their perches and keeps them watching.
 *
 * Every pose is worked out from the race clock and where the marbles are, never
 * from the previous frame, so an exported video shows exactly what the preview did.
 */
import { Color, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Vector3, type BufferGeometry, type Material } from 'three';
import { stream } from '@shared/rng.ts';
import { planCast, type Perch, type Puppet } from './DarkForestCastLayout.ts';
import type { DarkForest } from './DarkForestLayout.ts';
import { Mason } from './DarkForestModels.ts';
import { PUPPETS, type Slot } from './DarkForestPuppets.ts';
import { Mould, type Detail } from './SceneryModels.ts';

export interface DarkCast {
  group: Group; perches: readonly Perch[];
  setDetail: (detail: Detail) => void;
  /** `party` (0-1) makes everybody cheer at once. */
  follow: (time: number, s: number, pack: Vector3, party?: number) => void;
  dispose: () => void;
}
interface Actor { perch: Perch; root: Group; slots: Partial<Record<Slot, Mesh>>; glow: MeshBasicMaterial | null }

const smooth = (t: number): number => { const u = Math.max(0, Math.min(1, t)); return u * u * (3 - 2 * u); };
/** How far ahead of the leader a spectator starts to cheer, in metres of track. */
const CHEER = 30;

/** Skin, fur and paint that keep a little light of their own and a bright edge, or they vanish in the dark. */
function softLight(): MeshStandardMaterial {
  const material = new MeshStandardMaterial({ vertexColors: true, roughness: .74, metalness: 0 });
  material.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
    float puppetEdge = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 2.6);
    totalEmissiveRadiance += diffuseColor.rgb * (.1 + .42 * puppetEdge) + vec3(.05, .1, .08) * puppetEdge;`); };
  material.customProgramCacheKey = () => 'dark-puppet-v1'; return material;
}

export function buildDarkCast(forest: DarkForest, stone: Material): DarkCast {
  const group = new Group(), perches = planCast(forest), shapes = new Map<string, BufferGeometry>(), soft = softLight(), bright = new MeshBasicMaterial({ vertexColors: true }), actors: Actor[] = []; group.name = 'dark-cast';
  for (const perch of perches) {
    const root = new Group(), slots: Actor['slots'] = {}, idol = perch.kind === 'idolo', glow = idol ? new MeshBasicMaterial({ color: 0 }) : null; root.name = `mascot-${perch.kind}`; root.userData.kind = perch.kind;
    root.position.set(perch.x, perch.y, perch.z); root.rotation.y = perch.turn; root.scale.setScalar(perch.scale);
    for (const part of PUPPETS[perch.kind]) {
      const mesh = new Mesh<BufferGeometry, Material>(undefined, part.slot === 'eyes' ? glow ?? bright : idol ? stone : soft); mesh.name = idol && part.slot === 'body' ? 'dark-stone-idol' : `dark-cast-${perch.kind}-${part.slot}`;
      mesh.position.set(...part.pivot); mesh.userData.castsShadow = part.slot !== 'eyes'; (part.parent ? slots[part.parent]! : root).add(mesh); slots[part.slot] = mesh;
    }
    actors.push({ perch, root, slots, glow }); group.add(root);
  }
  let shown = -1;
  const shape = (kind: Puppet, slot: Slot, detail: Detail): BufferGeometry => { const key = `${kind}:${slot}:${detail}`; let g = shapes.get(key); if (!g) shapes.set(key, g = PUPPETS[kind].find((p) => p.slot === slot)!.shape(detail)); return g; };
  const setDetail = (detail: Detail): void => { if (shown === detail) return; shown = detail; for (const { perch, slots } of actors) for (const slot of Object.keys(slots) as Slot[]) slots[slot]!.geometry = shape(perch.kind, slot, detail); };
  setDetail(0);

  const target = new Vector3(), ember = new Color(0xffa030);
  const follow = (time: number, s: number, pack: Vector3, party = 0): void => {
    for (const { perch, root, slots, glow } of actors) {
      const near = Math.max(party, smooth(1.15 - Math.abs(s - perch.s) / CHEER)), { kind, phase } = perch, { head, eyes, arm, spear, tail } = slots, t = time + phase * 3;
      let lift = 0, tilt = 0, sway = 0;
      if (head) {
        // Always on the marbles. `abs` keeps the turn continuous when they pass behind.
        target.copy(pack).sub(root.position); const c = Math.cos(perch.turn), n = Math.sin(perch.turn), x = target.x * c - target.z * n, z = target.x * n + target.z * c, far = Math.hypot(x, z);
        head.rotation.set(Math.max(-.5, Math.min(.5, -Math.atan2(target.y - head.position.y, far + 4) * .7)), Math.max(-1.25, Math.min(1.25, Math.atan2(x, Math.abs(z) + 1.5))), Math.sin(t * .8) * .05);
      }
      // A blink every few seconds, each to its own rhythm. The sloth and the capybara are never fully awake.
      if (eyes && !glow) { const beat = (t * .27 + phase) % 1, sleepy = kind === 'perezoso' ? .72 : kind === 'capibara' ? .62 : 1; eyes.scale.y = Math.max(.08, beat < .035 ? Math.abs(beat / .0175 - 1) : 1) * (sleepy + (1 - sleepy) * near * .6); eyes.position.y = (1 - eyes.scale.y) * (kind === 'boa' ? .2 : .1); }
      if (kind === 'jaguar') { lift = Math.abs(Math.sin(t * 4.2)) * .1 * near; if (tail) tail.rotation.set(0, Math.sin(t * (1.3 + near)) * .35, Math.sin(t * 1.7) * .12); tilt = Math.sin(t * 2.1) * .03 * near; }
      else if (kind === 'guerrero') {
        // Lifts the spear and brings it down on the beat.
        const beat = (t * 1.15) % 1, raise = beat < .62 ? smooth(beat / .62) : 1 - smooth((beat - .62) / .1); if (spear) { spear.position.y = 1.5 + (.06 + .3 * near) * raise; spear.rotation.x = -.08 * raise * near; }
        lift = near * .1 * (beat > .72 ? Math.sin((beat - .72) / .28 * Math.PI) : 0); sway = Math.sin(t * 1.3) * .06;
      } else if (kind === 'boa') { tilt = Math.sin(t * .9) * (.07 + .1 * near); if (slots.body) { slots.body.rotation.x = Math.sin(t * .63) * .06; } }
      else if (kind === 'perezoso') { sway = Math.sin(t * .5) * .16; tilt = Math.sin(t * .7) * .04; if (arm) arm.rotation.set(0, 0, -.1 + (.12 + .34 * near) * Math.sin(t * (.9 + .5 * near))); }
      else if (kind === 'capibara') { if (tail) { tail.position.y = .4 + Math.abs(Math.sin(t * 6)) * .26 * near; tail.rotation.y = Math.sin(t * 1.4) * .7; } if (head) head.rotation.x += Math.sin(t * 5) * .018; }
      root.position.y = perch.y + lift; root.rotation.set(0, perch.turn + sway + (kind === 'capibara' ? .85 : 0), tilt); if (kind === 'capibara' && head) head.rotation.y = Math.max(-1.35, Math.min(1.1, head.rotation.y - .85));
      if (kind === 'boa' && head) { head.position.set(.06, -2.42, 1.1); }
      // The idol wakes when the leader is close.
      glow?.color.copy(ember).multiplyScalar(.1 + 4.2 * near * (.88 + .12 * Math.sin(time * 7 + phase)));
    }
  };
  return { group, perches, setDetail, follow, dispose: () => { shapes.forEach((g) => g.dispose()); soft.dispose(); bright.dispose(); actors.forEach((a) => a.glow?.dispose()); } };
}

// ---------------------------------------------------------------- what they sit on

const BARK = new Color(0x6b5a47), HEART = new Color(0xa98a5c), VINE = new Color(0x6f6b45);
/** Stumps, boughs and lianas, already in world space. */
export function perchWood(perches: readonly Perch[], detail: Detail): BufferGeometry {
  const m = new Mould(), sides = [8, 14, 24][detail], v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
  for (const p of perches) {
    if (p.support === 'stump') {
      const tall = p.y - p.foot + .6, rows = detail ? 7 : 4, path = Array.from({ length: rows + 1 }, (_, i) => v(p.x + Math.sin(p.phase + i * .7) * .12 * (1 - i / rows), p.foot - .6 + tall * i / rows, p.z + Math.cos(p.phase + i * .9) * .12 * (1 - i / rows)));
      m.tube(path, path.map((_, i) => 1.32 + 1.2 * (1 - i / rows) ** 3), sides, BARK, undefined, (angle, row) => 1 + .09 * Math.sin(angle * 5 + p.phase) * (row === rows ? .4 : 1) + .22 * Math.max(0, Math.sin(angle * 4 + p.phase)) * (1 - row / rows) ** 2);
      // A cut top with a lighter heart, and one splinter left standing.
      m.tube([v(p.x, p.y - .03, p.z), v(p.x, p.y + .015, p.z), v(p.x, p.y + .02, p.z)], [1.36, 1.28, .01], sides, HEART);
      const back = v(p.x - Math.sin(p.turn) * 1.15, p.y - .3, p.z - Math.cos(p.turn) * 1.15); m.tube([back, back.clone().add(v(0, .7, 0)), back.clone().add(v(.05, 1.15, .04))], [.3, .2, .02], 6, BARK);
    } else if (p.support === 'bough' && p.root) {
      const a = v(p.root.x, p.root.y, p.root.z), b = v(p.x, p.y, p.z), way = b.clone().sub(a), n = Math.max(5, Math.round(way.length() * (detail ? 1.2 : .6))), out = way.clone().normalize(), end = b.clone().addScaledVector(out, 1.3);
      const path = Array.from({ length: n + 1 }, (_, i) => { const t = i / n; return a.clone().lerp(end, t).add(v(0, Math.sin(t * Math.PI) * .9 + Math.sin(t * 9 + p.phase) * .08, 0)); }); path[n - 1].y = Math.max(path[n - 1].y, p.y); m.tube(path, path.map((_, i) => .52 - .34 * i / n), Math.max(6, sides >> 1), BARK);
      if (detail) for (const t of [.55, .8]) { const i = Math.round(n * t), from = path[i], side = v(-out.z, .5, out.x).multiplyScalar(t > .6 ? 1 : -1); m.tube([from, from.clone().addScaledVector(side, .8), from.clone().addScaledVector(side, 1.7).add(v(0, .5, 0))], [.15, .1, .02], 6, BARK); }
    } else if (p.support === 'liana') {
      const path = Array.from({ length: 13 }, (_, i) => { const y = p.y - 4.5 + i * 1.6, bend = Math.max(0, Math.abs(y - p.y - .8) - 1.2) * .05; return v(p.x + Math.sin(i * .9 + p.phase) * bend, y, p.z + Math.cos(i * .7 + p.phase) * bend); }); m.tube(path, path.map(() => .1), Math.max(5, sides >> 2), VINE);
    }
  }
  return m.build();
}
/** Broken columns. */
export function perchStone(perches: readonly Perch[], detail: Detail): BufferGeometry {
  const m = new Mason(stream('PERCH', 'cosmetic:dark-forest:perch:v1')), rough = detail ? .06 : 0;
  for (const p of perches) if (p.support === 'column') {
    const tall = p.y - p.foot + .4, n = Math.max(1, Math.round(tall / 1.15)), h = tall / n;
    for (let i = 0; i < n; i++) { const wide = i === n - 1 ? 2.05 : i === n - 2 ? 1.75 : 1.5 + .5 * (1 - i / n), off = Math.sin(p.phase + i * 2.3) * .07; m.block(p.x + off, p.foot - .4 + h * (i + .5), p.z - off, wide, h * .97, wide, { turn: p.turn + Math.sin(i * 1.7 + p.phase) * .07, rough, moss: i > n - 3 ? 1 : .5 }); }
  }
  return m.build();
}
