/** Which worlds are alive, and with what. */
import type { Life, Site } from './LifeKit.ts';
import { buildCircuitLife } from './CircuitLife.ts';
import { buildDesertLife } from './DesertLife.ts';
import { buildIceLife } from './IceLife.ts';
import { buildJungleLife } from './JungleLife.ts';
import { buildMagmaLife } from './MagmaLife.ts';

export type { Life, Site, View, Weather } from './LifeKit.ts';
type Builder = (site: Site, wanted?: readonly string[]) => Life;
const BUILDERS: Partial<Record<Site['world'], Builder>> = { magma: buildMagmaLife, jungla: buildJungleLife, desierto: buildDesertLife, glaciar: buildIceLife, grandprix: buildCircuitLife };
/** Everything that can happen in a world, for the menus, the tests and the filming studio. */
export const HAPPENINGS: Partial<Record<Site['world'], readonly string[]>> = {
  jungla: ['cascade', 'rain', 'monkeys', 'macaws', 'butterflies', 'elephants', 'monkeyrun'],
  desierto: ['train', 'sandstorm', 'tumbleweeds', 'worm', 'colossus', 'twister'],
  glaciar: ['aurora', 'whale', 'penguins', 'avalanche', 'blizzard', 'yeti', 'mammoths'],
  magma: ['eruption', 'dragon', 'rocks', 'golem', 'jets', 'salamanders'],
  grandprix: ['safetycar', 'jets', 'rain', 'fireworks', 'helicopter', 'balloons', 'confetti'],
};
/**
 * `wanted` names the events to show; without it the race's own seed draws them.
 * Worlds keep a list of taken places while they build, so each gets its own copy.
 */
export function buildLife(site: Site, wanted?: readonly string[]): Life | null { return BUILDERS[site.world]?.({ ...site, reserved: [...site.reserved] }, wanted) ?? null; }
