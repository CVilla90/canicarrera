/** Which worlds are alive, and with what. */
import type { Life, Site } from './LifeKit.ts';
import { buildMagmaLife } from './MagmaLife.ts';

export type { Life, Site, View, Weather } from './LifeKit.ts';
type Builder = (site: Site, wanted?: readonly string[]) => Life;
const BUILDERS: Partial<Record<Site['world'], Builder>> = { magma: buildMagmaLife };
/** Everything that can happen in a world, for the menus, the tests and the filming studio. */
export const HAPPENINGS: Partial<Record<Site['world'], readonly string[]>> = {
  magma: ['eruption', 'dragon', 'rocks', 'golem', 'jets', 'salamanders'],
};
/** `wanted` names the events to show; without it the race's own seed draws them. */
export function buildLife(site: Site, wanted?: readonly string[]): Life | null { return BUILDERS[site.world]?.(site, wanted) ?? null; }
