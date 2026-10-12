/** Small camera-attached leaderboard drawn into preview/export pixels. */
import { CanvasTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace } from 'three';
import { COUNTDOWN } from '@shared/sim.ts';
import type { RaceSpec } from '@shared/spec.ts';
import { hslToHex } from '@shared/palette.ts';
import { STRINGS, type Lang } from '../i18n.ts';
import { marblePattern } from './MarbleAppearance.ts';
interface BroadcastTimeline { summary: { endTime: number; finishOrder: { id: number }[] }; firstFinishTime: number }
interface BroadcastSample { standings: ArrayLike<number> }

export interface BroadcastOverlay {
  group: Group;
  update: (time: number, sample: BroadcastSample, timeline: BroadcastTimeline, visible: boolean, caption?: string) => void;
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
  const group = new Group(); group.name = 'broadcast-overlay'; group.add(panel);
  let lang: Lang = 'es', lastTick = -1, lastMode = '';
  const traits = new Map(spec.marbles.map(m => [m.id, m]));
  const label = (key: 'broadcast.start' | 'broadcast.race' | 'broadcast.winner'): string => STRINGS[lang][key];
  const marker = (id: number, x: number, y: number): void => {
    const marble = traits.get(id)!, color = hslToHex(marble.hue, marble.sat, marble.light);
    const pattern = marblePattern(spec.seed, id).family;
    context.fillStyle = color; context.beginPath(); context.arc(x, y, 26, 0, Math.PI * 2); context.fill();
    context.lineWidth = 5; context.strokeStyle = '#f2f0e3';
    if (pattern === 'eye') { context.beginPath(); context.arc(x, y, 9, 0, Math.PI * 2); context.stroke(); }
    else if (pattern === 'bands') for (const offset of [-10, 6]) {
      context.beginPath(); context.moveTo(x + offset - 8, y - 17); context.lineTo(x + offset + 8, y + 17); context.stroke();
    }
    else { context.beginPath(); context.moveTo(x - 20, y + 10); context.lineTo(x + 20, y - 10); context.stroke(); }
  };
  const draw = (time: number, sample: BroadcastSample, timeline: BroadcastTimeline, caption?: string): void => {
    context.clearRect(0, 0, 1024, 512);
    context.fillStyle = 'rgba(7, 16, 20, 0.84)';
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
    update(time, sample, timeline, visible, caption) {
      group.visible = visible && time < timeline.summary.endTime;
      if (!group.visible) return;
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
    },
    setLanguage(next) { lang = next; lastTick = -1; },
    dispose() { geometry.dispose(); material.dispose(); texture.dispose(); },
  };
}
