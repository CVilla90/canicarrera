/**
 * One painted sheet for every plant on Mid and High.
 *
 * Drawn once in the browser instead of downloaded. Colours are pale on purpose:
 * each plant's own tint multiplies them, so one sheet serves a jungle palm, a dry
 * desert bush and a trackside oak.
 *
 *     top row     leaf cluster | feather frond
 *     bottom row  single leaf  | bark, then dense foliage
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, SRGBColorSpace, UnsignedByteType, type Texture } from 'three';
import { stream } from '@shared/rng.ts';

export interface AtlasRegion { u0: number; v0: number; u1: number; v1: number }
const region = (x: number, y: number, w: number, h: number): AtlasRegion => {
  const inset = .006;
  return { u0: x + inset, v0: y + inset, u1: x + w - inset, v1: y + h - inset };
};
export const ATLAS = {
  cluster: region(0, .5, .5, .5),
  frond: region(.5, .5, .5, .5),
  leaf: region(0, 0, .5, .5),
  bark: region(.5, 0, .25, .5),
  mass: region(.75, 0, .25, .5),
} as const;

const SIZE = 1024, HALF = SIZE / 2;
let shared: Texture | null = null;

function paint(): Uint8ClampedArray {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!, rng = stream('LEAF-ATLAS', 'cosmetic:leaf-atlas:v1');
  const tone = (light: number, warm = 0): string =>
    `rgb(${Math.round((205 + warm * 50) * light)},${Math.round(240 * light)},${Math.round((178 - warm * 40) * light)})`;
  const leaf = (x: number, y: number, length: number, width: number, angle: number, light: number, warm = 0): void => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
    const outline = (): void => {
      ctx.beginPath(); ctx.moveTo(0, 0);
      ctx.bezierCurveTo(width * .62, -length * .18, width * .6, -length * .66, 0, -length);
      ctx.bezierCurveTo(-width * .6, -length * .66, -width * .62, -length * .18, 0, 0); ctx.closePath();
    };
    outline(); ctx.fillStyle = tone(light, warm); ctx.fill();
    // One half catches less light, which is what makes a flat card read as folded.
    ctx.save(); outline(); ctx.clip(); ctx.fillStyle = 'rgba(20,45,15,.2)'; ctx.fillRect(0, -length, width, length);
    ctx.strokeStyle = 'rgba(245,255,215,.5)'; ctx.lineWidth = Math.max(1, width * .045);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -length); ctx.stroke();
    ctx.lineWidth = Math.max(.7, width * .018); ctx.strokeStyle = 'rgba(240,255,210,.34)';
    for (let i = 1; i < 8; i++) for (const side of [-1, 1]) {
      const at = -length * i / 8; ctx.beginPath(); ctx.moveTo(0, at); ctx.lineTo(side * width * .5, at - length * .13); ctx.stroke();
    }
    ctx.restore(); ctx.restore();
  };

  // Leaf cluster: dark leaves behind, bright ones in front.
  for (let i = 0; i < 46; i++) {
    const layer = i / 46, angle = rng.range(0, Math.PI * 2), out = Math.sqrt(rng.next()) * 148 * (1 - layer * .25);
    const x = HALF / 2 + Math.cos(angle) * out, y = HALF / 2 + Math.sin(angle) * out, length = rng.range(72, 108);
    leaf(x - Math.cos(angle) * length * .3, y - Math.sin(angle) * length * .3, length, length * rng.range(.4, .54),
      angle + Math.PI / 2 + rng.range(-.7, .7), .5 + layer * .5, rng.next() * .3);
  }
  // Feather frond, stem along the middle, growing upward.
  ctx.save(); ctx.translate(HALF * 1.5, HALF - 6);
  for (let i = 0; i < 30; i++) {
    const t = i / 29, y = -t * 470, reach = Math.sin(Math.PI * Math.min(1, .16 + t * .86)) * 215 + 16;
    for (const side of [-1, 1]) leaf(0, y, reach, 27 - t * 9, side * (1.28 - t * .72), .7 + rng.next() * .3, rng.next() * .2);
  }
  ctx.strokeStyle = tone(.86, .5); ctx.lineWidth = 7; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -480); ctx.stroke();
  ctx.restore();
  // One broad jungle leaf, split along the edge as wind does.
  leaf(HALF / 2, SIZE - 8, 492, 330, 0, .95);
  ctx.save(); ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9; i++) for (const side of [-1, 1]) {
    const y = SIZE - 90 - i * 42 + rng.range(-10, 10), depth = rng.range(46, 92);
    ctx.beginPath(); ctx.moveTo(HALF / 2 + side * 190, y - 34); ctx.lineTo(HALF / 2 + side * (190 - depth - 30), y + 8);
    ctx.lineTo(HALF / 2 + side * 190, y - 20); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  // Bark: long broken ridges.
  ctx.save(); ctx.beginPath(); ctx.rect(HALF, HALF, HALF / 2, HALF); ctx.clip();
  ctx.fillStyle = 'rgb(176,164,146)'; ctx.fillRect(HALF, HALF, HALF / 2, HALF);
  for (let i = 0; i < 420; i++) {
    const x = HALF + rng.next() * HALF / 2, y = HALF + rng.next() * HALF, dark = rng.next() < .58;
    ctx.strokeStyle = dark ? `rgba(48,38,28,${rng.range(.2, .6)})` : `rgba(240,230,208,${rng.range(.1, .34)})`;
    ctx.lineWidth = rng.range(1, 5); ctx.beginPath(); ctx.moveTo(x, y);
    ctx.quadraticCurveTo(x + rng.range(-9, 9), y + 34, x + rng.range(-7, 7), y + rng.range(46, 120)); ctx.stroke();
  }
  ctx.restore();
  // Foliage too dense to see through, for the inside of a crown.
  ctx.save(); ctx.beginPath(); ctx.rect(HALF * 1.5, HALF, HALF / 2, HALF); ctx.clip();
  ctx.fillStyle = tone(.42); ctx.fillRect(HALF * 1.5, HALF, HALF / 2, HALF);
  for (let i = 0; i < 620; i++) leaf(HALF * 1.5 + rng.next() * HALF / 2, HALF + rng.next() * HALF * 1.05,
    rng.range(20, 42), rng.range(10, 19), rng.range(0, Math.PI * 2), .38 + .58 * (i / 620), rng.next() * .3);
  ctx.restore();
  return ctx.getImageData(0, 0, SIZE, SIZE).data;
}

/** Shared by every world; released with the renderer, not with a race. */
export function leafAtlas(): Texture {
  if (shared) return shared;
  // Node builds worlds to test their layout and has no canvas to paint on.
  const source = typeof document === 'undefined' ? null : paint();
  const size = source ? SIZE : 1, data = new Uint8Array(size * size * 4).fill(255);
  if (source) for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const from = ((size - 1 - y) * size + x) * 4, to = (y * size + x) * 4, a = source[from + 3];
    // Empty texels keep leaf green: smaller mips average them in, and black would edge every leaf.
    if (a < 8) { data[to] = 150; data[to + 1] = 178; data[to + 2] = 126; data[to + 3] = 0; }
    else { data[to] = source[from]; data[to + 1] = source[from + 1]; data[to + 2] = source[from + 2]; data[to + 3] = a; }
  }
  shared = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  shared.colorSpace = SRGBColorSpace; shared.magFilter = LinearFilter; shared.minFilter = LinearMipmapLinearFilter;
  shared.generateMipmaps = true; shared.anisotropy = 4; shared.needsUpdate = true;
  return shared;
}

export function disposeLeafAtlas(): void { shared?.dispose(); shared = null; }
