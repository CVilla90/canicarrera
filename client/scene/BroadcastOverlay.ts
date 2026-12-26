/** Small camera-attached leaderboard drawn into preview/export pixels. */
import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { COUNTDOWN } from '@shared/sim.ts';
import type { RaceSpec } from '@shared/spec.ts';
import { STRINGS, type Lang } from '../i18n.ts';
import { VIDEO_ATTRIBUTION } from '../branding.ts';
import { rivalFor } from './RivalRoster.ts';
import { drawRivalEmblem } from './RivalEmblem.ts';
interface BroadcastTimeline { summary: { endTime: number; finishOrder: { id: number }[] }; firstFinishTime: number }
interface BroadcastSample { standings: ArrayLike<number> }

/** The brand stays in the corner for the first seconds of the video, then leaves the picture to the race. */
export const LOGO_SECONDS = 10;
const LOGO = [768, 160] as const;

function logoTexture(): CanvasTexture {
  const canvas = document.createElement('canvas'); [canvas.width, canvas.height] = LOGO; const ctx = canvas.getContext('2d')!;
  ctx.shadowColor = 'rgba(0,0,0,.75)'; ctx.shadowBlur = 16; ctx.shadowOffsetY = 3;
  const ball = ctx.createRadialGradient(66, 62, 6, 80, 80, 58); ball.addColorStop(0, '#fff3c4'); ball.addColorStop(.35, '#ffc53d'); ball.addColorStop(1, '#a86a06');
  ctx.fillStyle = ball; ctx.beginPath(); ctx.arc(80, 80, 50, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffffff'; ctx.textBaseline = 'middle'; ctx.font = 'italic 900 84px Arial, sans-serif'; ctx.fillText(VIDEO_ATTRIBUTION.brand, 150, 84, 600);
  const map = new CanvasTexture(canvas); map.colorSpace = SRGBColorSpace; map.minFilter = LinearMipmapLinearFilter; return map;
}

export interface BroadcastOverlay {
  group: Group;
  /** `lead` is the length of the introduction before time zero. */
  update: (time: number, sample: BroadcastSample, timeline: BroadcastTimeline, visible: boolean, caption?: string, lead?: number) => void;
  resize: (aspect: number, fov: number) => void;
  setLanguage: (lang: Lang) => void;
  dispose: () => void;
}

export function buildBroadcastOverlay(spec: Pick<RaceSpec, 'seed' | 'marbles'>): BroadcastOverlay {
  const canvas = document.createElement('canvas'); canvas.width = 1024; canvas.height = 512;
  const context = canvas.getContext('2d');
  if (!context) throw Error('Canvas 2D is unavailable for broadcast overlay');
  const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter; texture.magFilter = LinearFilter;
  const geometry = new PlaneGeometry(1, 1);
  const material = new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false,
    depthWrite: false, toneMapped: false });
  const panel = new Mesh(geometry, material); panel.name = 'broadcast-panel';
  panel.position.z = -2; panel.renderOrder = 9_000; panel.frustumCulled = false;
  const logoMaterial = new MeshBasicMaterial({ map: logoTexture(), transparent: true, depthTest: false, depthWrite: false, toneMapped: false });
  const logo = new Mesh(geometry, logoMaterial); logo.name = 'corner-logo'; logo.renderOrder = 9_000; logo.frustumCulled = false;
  const group = new Group(); group.name = 'broadcast-overlay'; group.add(panel, logo);
  let lang: Lang = 'es', lastTick = -1, lastMode = '';
  const traits = new Map(spec.marbles.map(m => [m.id, rivalFor(spec.seed, m.id)]));
  const label = (key: 'broadcast.start' | 'broadcast.race' | 'broadcast.winner'): string => STRINGS[lang][key];
  const marker = (id: number, x: number, y: number): void => {
    const rival = traits.get(id)!;
    context.fillStyle = rival.base; context.beginPath(); context.arc(x, y, 26, 0, Math.PI * 2); context.fill();
    context.lineWidth = 2; context.strokeStyle = rival.color; context.stroke();
    drawRivalEmblem(context, rival, x, y, 38);
  };
  const draw = (time: number, sample: BroadcastSample, timeline: BroadcastTimeline, caption?: string): void => {
    context.clearRect(0, 0, 1024, 512);
    context.fillStyle = 'rgba(7, 16, 20, 0.95)';
    context.beginPath(); context.roundRect(0, 0, 1024, 512, 44); context.fill();
    context.fillStyle = '#f5bd42'; context.fillRect(0, 0, 1024, 12);
    context.fillStyle = '#fff8e7'; context.textBaseline = 'middle';
    context.font = 'bold 57px Arial, sans-serif';
    const first = timeline.summary.finishOrder[0];
    if (time < COUNTDOWN) {
      context.fillText(label('broadcast.start'), 58, 105);
      const lit = Math.max(0, Math.min(5, Math.floor(time / COUNTDOWN * 5)));
      for (let i = 0; i < 5; i++) {
        context.fillStyle = i < lit ? '#f14437' : '#5a6264';
        context.beginPath(); context.arc(135 + i * 185, 300, 54, 0, Math.PI * 2); context.fill();
      }
    } else if (first && time >= timeline.firstFinishTime) {
      context.fillStyle = '#f5bd42'; context.fillText(label('broadcast.winner'), 58, 100);
      marker(first.id, 96, 306);
      context.fillStyle = '#fff8e7'; context.font = 'bold 77px Arial, sans-serif';
      context.fillText(traits.get(first.id)!.name.slice(0, 17), 150, 306, 815);
    } else {
      context.fillStyle = '#f5bd42'; context.fillText(label('broadcast.race'), 58, 78);
      if (caption) { context.font = 'bold 38px Arial, sans-serif'; context.textAlign = 'right'; context.fillText(caption, 966, 78, 580); context.textAlign = 'left'; }
      for (let rank = 0; rank < Math.min(3, sample.standings.length); rank++) {
        const id = sample.standings[rank], y = 181 + rank * 111;
        context.fillStyle = '#dae3df'; context.font = 'bold 54px Arial, sans-serif';
        context.fillText(String(rank + 1), 64, y);
        marker(id, 170, y);
        context.fillStyle = '#fff8e7'; context.font = 'bold 60px Arial, sans-serif';
        context.fillText(traits.get(id)!.name.slice(0, 18), 224, y, 735);
      }
    }
    texture.needsUpdate = true;
  };
  return {
    group,
    update(time, sample, timeline, visible, caption, lead = 0) {
      // After the introduction's title, if there is one: both want the top of the picture.
      const age = time + Math.min(lead, .8); logoMaterial.opacity = .92 * Math.max(0, Math.min(1, age / .4, (LOGO_SECONDS - age) / .6)); logo.visible = logoMaterial.opacity > 0;
      panel.visible = time >= 0 && time < timeline.summary.endTime;
      group.visible = visible && (panel.visible || logo.visible);
      if (!group.visible || !panel.visible) return;
      const tick = Math.floor(time * 10), mode = (time < COUNTDOWN ? 'start'
        : time >= timeline.firstFinishTime ? 'winner' : 'race') + (caption ?? '');
      if (tick !== lastTick || mode !== lastMode) { draw(time, sample, timeline, caption); lastTick = tick; lastMode = mode; }
    },
    resize(aspect, fov) {
      const height = 4 * Math.tan(fov * Math.PI / 360), width = height * aspect;
      const panelWidth = Math.min(.95, width * .9), panelHeight = panelWidth * .5;
      panel.scale.set(panelWidth, panelHeight, 1);
      panel.position.set(-width * .5 + panelWidth * .5 + width * .05,
        height * .5 - panelHeight * .5 - height * .05, -2);
      // Wide screens have a free corner opposite the panel; on tall ones the panel fills the top, so it goes under it.
      const logoWidth = aspect < 1 ? width * .46 : Math.min(.72, width * .24), logoHeight = logoWidth * LOGO[1] / LOGO[0];
      logo.scale.set(logoWidth, logoHeight, 1);
      logo.position.set(width * .5 - logoWidth * .5 - width * (aspect < 1 ? .05 : .03), aspect < 1
        ? height * .45 - panelHeight - logoHeight * .85 : height * .5 - logoHeight * .5 - height * .05, -2);
    },
    setLanguage(next) { lang = next; lastTick = -1; },
    dispose() { geometry.dispose(); material.dispose(); texture.dispose(); logoMaterial.map!.dispose(); logoMaterial.dispose(); },
  };
}
