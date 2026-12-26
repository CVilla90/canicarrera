/**
 * Words over the introduction: the title and a name under every marble. The
 * marbles themselves are the real ones, posed by `Ceremony.ts`.
 */
import { CanvasTexture, Group, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { INTRO } from '@shared/ceremony.ts';
import { STRINGS, type Lang } from '../i18n.ts';
import { introLayout } from './Ceremony.ts';
import { rivalFor, type Entry } from './RivalRoster.ts';

export interface IntroCard { group: Group; update: (age: number, visible: boolean) => void; resize: (aspect: number, fov: number) => void; setLanguage: (lang: Lang) => void; dispose: () => void }
const TITLE = [1600, 256] as const, NAME = [512, 128] as const;
const fade = (t: number): number => Math.max(0, Math.min(1, t));

function board(width: number, height: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; map: CanvasTexture } {
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Canvas 2D is unavailable for the introduction');
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.minFilter = LinearMipmapLinearFilter; return { canvas, ctx, map };
}

export function buildIntroCard(race: Entry, ids: readonly number[]): IntroCard {
  const group = new Group(), plane = new PlaneGeometry(1, 1); group.name = 'intro-card'; group.visible = false;
  const layer = (map: CanvasTexture, name: string): Mesh<PlaneGeometry, MeshBasicMaterial> => { const mesh = new Mesh(plane, new MeshBasicMaterial({ map, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false })); mesh.name = name; mesh.renderOrder = 9_100; mesh.frustumCulled = false; group.add(mesh); return mesh; };
  const heading = board(...TITLE), title = layer(heading.map, 'intro-title'); let lang: Lang = 'es';
  const write = (): void => {
    const { ctx } = heading, [w, h] = TITLE; ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(7,16,20,.86)'; ctx.beginPath(); ctx.roundRect(8, 8, w - 16, h - 16, 60); ctx.fill(); ctx.fillStyle = '#f5bd42'; ctx.fillRect(120, h - 34, w - 240, 9);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff8e7'; const text = STRINGS[lang]['intro.title']; let size = 150; do { ctx.font = `italic 900 ${size}px Arial, sans-serif`; size -= 4; } while (size > 60 && ctx.measureText(text).width > w - 150);
    ctx.fillText(text, w / 2, h * .47); heading.map.needsUpdate = true;
  }; write();
  const names = ids.map((id) => {
    const rival = rivalFor(race, id), { ctx, map } = board(...NAME), [w, h] = NAME; ctx.fillStyle = 'rgba(7,16,20,.88)'; ctx.beginPath(); ctx.roundRect(6, 6, w - 12, h - 12, 56); ctx.fill(); ctx.lineWidth = 8; ctx.strokeStyle = rival.color; ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#fff8e7'; ctx.font = '800 74px Arial, sans-serif'; ctx.fillText(rival.name, w / 2, h * .54, w - 70); map.needsUpdate = true; return layer(map, `intro-name-${id}`);
  });
  return {
    group,
    update(age, visible) {
      group.visible = visible; if (!visible) return;
      const gone = fade((INTRO.seconds - 1.25 - age) / .3); title.material.opacity = gone; // from the very first frame: it is what a video site shows as the cover
      names.forEach((mesh, i) => { mesh.material.opacity = fade((age - INTRO.arrive - i * INTRO.arriveEach - INTRO.arriveTime * .7) / .25) * gone; });
    },
    resize(aspect, fov) {
      const layout = introLayout(ids.length, aspect, fov); title.position.copy(layout.title); title.scale.set(layout.titleWidth, layout.titleWidth * TITLE[1] / TITLE[0], 1);
      names.forEach((mesh, i) => { const wide = Math.min(layout.nameWidth, 1.16); mesh.position.copy(layout.seats[i]); mesh.position.y -= layout.nameDrop; mesh.scale.set(wide, wide * NAME[1] / NAME[0], 1); });
    },
    setLanguage(next) { if (next === lang) return; lang = next; write(); },
    dispose() { plane.dispose(); for (const mesh of [title, ...names]) { mesh.material.map!.dispose(); mesh.material.dispose(); } group.clear(); },
  };
}
