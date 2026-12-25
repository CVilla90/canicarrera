/**
 * Tiling smooth noise, read by every surface shader instead of being computed.
 *
 * Hashing eight lattice corners per noise call, five calls per pixel, was the
 * largest single cost of Mid on an integrated GPU. One texture read replaces it.
 */
import { DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RepeatWrapping, RGBAFormat, UnsignedByteType } from 'three';
import { stream } from '@shared/rng.ts';

/** Lattice cells across one tile; the shader divides by it so one unit is still one cell. */
export const NOISE_CELLS = 32;
const TEXELS = 128;

function build(): DataTexture {
  const rng = stream('NOISE', 'cosmetic:noise-tile:v1'), data = new Uint8Array(TEXELS * TEXELS * 4);
  const lattice = Array.from({ length: NOISE_CELLS * NOISE_CELLS }, () => rng.next());
  const at = (x: number, y: number): number => lattice[(y % NOISE_CELLS) * NOISE_CELLS + x % NOISE_CELLS];
  const step = NOISE_CELLS / TEXELS, ease = (t: number): number => t * t * (3 - 2 * t);
  for (let j = 0; j < TEXELS; j++) for (let i = 0; i < TEXELS; i++) {
    const x = i * step, y = j * step, xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
    const value = (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
    data.fill(Math.round(value * 255), (j * TEXELS + i) * 4, (j * TEXELS + i) * 4 + 4);
  }
  const texture = new DataTexture(data, TEXELS, TEXELS, RGBAFormat, UnsignedByteType);
  texture.colorSpace = NoColorSpace; texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.magFilter = LinearFilter; texture.minFilter = LinearMipmapLinearFilter; texture.generateMipmaps = true; texture.needsUpdate = true;
  return texture;
}
let shared: DataTexture | null = null;
export const noiseTexture = (): DataTexture => shared ??= build();
export function disposeNoiseTexture(): void { shared?.dispose(); shared = null; }

/** `detailNoise(vec3)`: 0-1, one cell per unit. Needs `uniform sampler2D uNoise`. */
export const NOISE_GLSL = /* glsl */ `
  float detailNoise(vec3 p) { return texture2D(uNoise, (p.xz + p.y * vec2(.73, .51)) / ${NOISE_CELLS.toFixed(1)}).r; }
`;
