import type { PaletteName } from '@shared/spec.ts';
import type { StringKey } from '../i18n.ts';

/** Every world, in the order the menus offer them. */
export const WORLDS: readonly { id: PaletteName; name: StringKey }[] = [
  { id: 'space', name: 'setup.world.space' },
  { id: 'selvaoscura', name: 'setup.world.selvaoscura' },
  { id: 'jungla', name: 'setup.world.jungla' },
  { id: 'desierto', name: 'setup.world.desierto' },
  { id: 'glaciar', name: 'setup.world.glaciar' },
  { id: 'magma', name: 'setup.world.magma' },
  { id: 'grandprix', name: 'setup.world.grandPrix' },
];
