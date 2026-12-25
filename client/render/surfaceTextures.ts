/**
 * Photo-scanned surfaces for High, downloaded only when that tier draws a world
 * that needs them (about 0.5-2 MB per world, 6.5 MB for all of them).
 *
 * Source: Poly Haven, CC0. See `client/public/textures/CREDITS.md`.
 *
 * Each surface is two images. `color` is the photo. `relief` packs the normal
 * map's X and Y with roughness, so a surface costs two texture reads, not three.
 * If a download fails the world keeps Mid's procedural surfaces: a race is never
 * held up or broken by a missing picture.
 */
import { ImageBitmapLoader, NoColorSpace, RepeatWrapping, SRGBColorSpace, Texture, type ColorSpace } from 'three';

export type SurfaceName = 'forest' | 'grass' | 'sand' | 'snow' | 'rock' | 'bark' | 'wood' | 'asphalt' | 'gravel';

/** Average linear colour and roughness, so a photo can be used as variation around a palette colour. */
export const SURFACE_MEAN: Record<SurfaceName, readonly [number, number, number, number]> = {
  forest: [.2918, .2482, .1198, .936], grass: [.3198, .2357, .1061, .685], sand: [.2827, .2372, .1961, .61],
  snow: [.379, .3786, .3886, .801], rock: [.2323, .1455, .0838, .818], bark: [.2462, .1941, .1514, .694],
  wood: [.1529, .1284, .1009, .51], asphalt: [.0172, .0136, .0126, .831], gravel: [.4237, .4023, .3473, .473],
};

export interface SurfaceMaps { color: Texture; relief: Texture }
const ready = new Map<SurfaceName, SurfaceMaps>();
const pending = new Map<SurfaceName, Promise<SurfaceMaps | null>>();

async function image(file: string, colorSpace: ColorSpace): Promise<Texture> {
  const loader = new ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const texture = new Texture(await loader.loadAsync(`/textures/${file}`));
  texture.flipY = false; // Already flipped while decoding.
  texture.colorSpace = colorSpace; texture.wrapS = texture.wrapT = RepeatWrapping;
  texture.anisotropy = 8; texture.needsUpdate = true;
  return texture;
}

/** Resolves to null, never rejects: a failed download may be tried again by the next race. */
export function loadSurface(name: SurfaceName): Promise<SurfaceMaps | null> {
  let job = pending.get(name);
  if (!job) {
    job = Promise.all([image(`${name}-color.webp`, SRGBColorSpace), image(`${name}-relief.jpg`, NoColorSpace)])
      .then(([color, relief]) => { const maps = { color, relief }; ready.set(name, maps); return maps; })
      .catch(() => { pending.delete(name); return null; });
    pending.set(name, job);
  }
  return job;
}

export const surfaceIfReady = (name: SurfaceName): SurfaceMaps | null => ready.get(name) ?? null;

export function disposeSurfaceTextures(): void {
  for (const { color, relief } of ready.values()) { color.dispose(); relief.dispose(); }
  ready.clear(); pending.clear();
}
