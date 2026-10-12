/**
 * Copy rendered inside the Three.js scene and therefore into exported videos.
 *
 * Keep this deliberately small and boring: changing the public name, credit,
 * or destination later should be a one-file edit rather than a hunt through
 * canvas drawing and renderer code. Trackside copy is user-configurable and
 * lives in `client/billboard.ts`; this object owns the outro card only.
 */
export const VIDEO_ATTRIBUTION = {
  brand: 'CANICARRERA',
  credit: 'Rolling Rivals',
  url: 'canicarrera.replit.app',
} as const;
