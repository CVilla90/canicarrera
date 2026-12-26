import type { Translate } from '../i18n.ts';
import { WORLDS } from './worlds.ts';

/** The music there is: each world's own, or the theme of one world everywhere. */
export function ThemeOptions({ t }: { t: Translate }): React.ReactElement {
  return (
    <>
      <option value="mapa">{t('audio.theme.map')}</option>
      {WORLDS.map(({ id, name }) => <option key={id} value={id}>{t(name)}</option>)}
    </>
  );
}
