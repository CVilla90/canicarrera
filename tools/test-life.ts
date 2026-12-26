/** The living worlds: the same race always lives the same way, and nothing ever stands on the course. */
import { InstancedMesh, Matrix4, Mesh, Vector3, type BufferAttribute } from 'three';
import { generateSpec } from '../shared/generator.ts';
import { PALETTES } from '../shared/palette.ts';
import { buildTrack } from '../shared/track.ts';
import { buildLife, HAPPENINGS, type Life, type Site } from '../client/scene/life/index.ts';
import { PresentationTimeline, presentationSample } from '../client/scene/PresentationTimeline.ts';
import { rimPosition } from '../client/scene/TrackPresentation.ts';
import { buildWorld } from '../client/scene/World.ts';
import type { Check } from './test-suites.ts';

/** Just enough canvas for the banners; nothing is drawn. */
const pen = new Proxy({}, { get: (_, key) => key === 'measureText' ? () => ({ width: 10 }) : key === 'getImageData' || key === 'createImageData' ? (...a: number[]) => ({ data: new Uint8ClampedArray(4 * a[a.length - 2] * a[a.length - 1]) }) : /Gradient/.test(String(key)) ? () => ({ addColorStop: () => undefined }) : () => undefined, set: () => true });

function siteOf(world: Site['world'], archetype: 'circuito' | 'descenso', seed: string): Site {
  const spec = generateSpec(seed, { palette: world, archetype, generator: 10 }), track = buildTrack(spec.track), timeline = new PresentationTimeline(spec, track), built = buildWorld(PALETTES[world], track, seed), sample = presentationSample(spec.marbles.length);
  return {
    seed, world, course: track, groundAt: built.coverSite!.groundAt, detail: 0, reserved: [...(built.characterReservations ?? [])], endTime: timeline.summary.endTime, firstHome: timeline.firstFinishTime, podiumAt: timeline.podiumAt,
    view: (t) => { timeline.sample(t, 16 / 9, sample); return { position: sample.camera.position.clone(), quaternion: sample.camera.quaternion.clone(), fov: sample.fov, steady: sample.shotId.startsWith('chase') }; },
    leader: (t) => { timeline.sample(t, 16 / 9, sample); return sample.marbles[sample.standings[0]].position.clone(); },
    rim: (s, side, out = new Vector3()) => { const p = rimPosition(PALETTES[world].trackStyle, track.table.frameAt(s), track.tubeRadius, side); return out.set(p.x, p.y, p.z); },
    water: built.water, magma: built.magma, lakes: [], covered: [],
  };
}
/** Everything solid the world would draw at one moment, as numbers. */
function picture(life: Life, time: number, camera: Vector3): number[] {
  life.update(time, camera, 0, camera); life.group.updateMatrixWorld(true); const out: number[] = [];
  life.group.traverseVisible((o) => { if (o instanceof Mesh) out.push(...o.matrixWorld.elements.map((v) => Math.round(v * 1e4))); }); return out;
}
export function testLife(check: Check): void {
  console.log('\nLiving worlds');
  const had = (globalThis as { document?: unknown }).document; (globalThis as { document?: unknown }).document = { createElement: () => ({ width: 0, height: 0, getContext: () => pen }) };
  try {
    for (const world of Object.keys(HAPPENINGS) as Site['world'][]) {
      const names = HAPPENINGS[world]!, seen = new Set<string>(), draws = new Set<string>(); let clear = '', same = true, some = true, apart = true, played = 0;
      ['VIDA1', 'VIDA2', 'VIDA3', 'VIDA4'].forEach((seed, n) => {
        const site = siteOf(world, n % 2 ? 'descenso' : 'circuito', seed), life = buildLife(site)!, plan = life.planned, eye = site.view(12).position; draws.add(plan.map((p) => p.id).join()); some &&= plan.length > 0; played += plan.length; for (const p of plan) seen.add(p.id);
        for (let i = 1; i < plan.length; i++) apart &&= plan[i].from >= plan[i - 1].to; apart &&= plan.every((p) => names.includes(p.id) && p.from > 3 && p.to <= site.firstHome + 1);
        if (n === 0) { const twin = buildLife(site)!; const a = picture(life, 21.3, eye); picture(twin, 40, eye); const b = picture(twin, 21.3, eye); same = a.length === b.length && a.every((v, i) => v === b[i]) && JSON.stringify(plan) === JSON.stringify(twin.planned); twin.dispose(); }
        // Still things: no point of them inside the room the marbles need.
        const point = new Vector3(), one = new Matrix4(), rail: Vector3[] = []; for (let s = 0; s <= site.course.finishS; s += .8) { const f = site.course.table.frameAt(s); rail.push(new Vector3(f.p.x, f.p.y, f.p.z)); }
        life.group.updateMatrixWorld(true); life.group.children.filter((c) => c !== life.moving && c !== life.horizon).forEach((root) => root.traverse((o) => {
          if (!(o instanceof Mesh) || clear || /waterfall|horizon|birds|swallows/.test(o.name)) return; const at = o.geometry.getAttribute('position') as BufferAttribute | undefined; if (!at || o.material.type === 'ShaderMaterial') return;
          const count = o instanceof InstancedMesh ? o.count : 1, step = Math.max(1, Math.floor(at.count / 60));
          for (let k = 0; k < count; k++) { if (o instanceof InstancedMesh) { o.getMatrixAt(k, one); one.premultiply(o.matrixWorld); } else one.copy(o.matrixWorld); for (let i = 0; i < at.count; i += step) { point.fromBufferAttribute(at, i).applyMatrix4(one); for (const p of rail) if (point.distanceToSquared(p) < 1.05) { clear = `${seed} ${o.name || root.name} ${point.toArray().map((v) => v.toFixed(1))}`; return; } } }
        }));
        life.dispose();
      });
      console.log(`       ${world}: ${[...seen].join(', ')}`);
      check(`${world}: the same race always lives the same way, in any order of frames`, same);
      check(`${world}: races differ and none is empty`, some && draws.size >= 3 && played >= 6, [...draws].join(' | '));
      check(`${world}: events take turns and end before the finish`, apart);
      check(`${world}: nothing stands where the marbles roll`, !clear, clear);
    }
  } finally { (globalThis as { document?: unknown }).document = had; }
}
