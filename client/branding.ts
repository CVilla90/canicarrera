/**
 * Copy drawn inside the scene, and therefore inside exported videos. It all comes
 * from `shared/brand.ts`: change the name there, not here. Trackside copy is the
 * user's own and lives in `client/billboard.ts`.
 */
import { BRAND } from '@shared/brand.ts';

export const VIDEO_ATTRIBUTION = {
  brand: BRAND.logo.join(''),
  credit: BRAND.credit,
  url: BRAND.url,
} as const;
