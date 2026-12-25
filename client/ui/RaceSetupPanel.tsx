import { useEffect, useState } from 'react';

import type { MusicGenre } from '@shared/audio/score.ts';
import type { PaletteName } from '@shared/spec.ts';
import type { PublicArchetypeName } from '@shared/publicRace.ts';
import {
  BILLBOARD_TEXT_MAX_LENGTH,
  DEFAULT_BILLBOARD,
  limitBillboardText,
  normaliseBillboard,
  type BillboardConfig,
} from '../billboard.ts';
import type { Translate } from '../i18n.ts';

export interface RaceSetupSelection {
  palette?: PaletteName;
  archetype?: PublicArchetypeName;
  music: MusicChoice;
  billboard: BillboardConfig | null;
}

export type MusicChoice = MusicGenre | 'random';

/**
 * Manual race setup stays deliberately small: these are constraints the
 * curator already understands, not a second track editor hidden in a modal.
 * Every selector entry is implemented. Future work stays out of the controls
 * so the setup never promises behavior that generation cannot deliver.
 */
export function RaceSetupPanel({
  currentGenre,
  onStart,
  onClose,
  t,
}: {
  currentGenre: MusicGenre;
  onStart: (selection: RaceSetupSelection) => void;
  onClose: () => void;
  t: Translate;
}): React.ReactElement {
  const [palette, setPalette] = useState<PaletteName | ''>('');
  const [archetype, setArchetype] = useState<PublicArchetypeName | ''>('');
  const [trackChosen, setTrackChosen] = useState(false);
  const [music, setMusic] = useState<MusicChoice>(currentGenre);
  const [billboardEnabled, setBillboardEnabled] = useState(false);
  const [billboardText, setBillboardText] = useState<string>(DEFAULT_BILLBOARD.text);
  const [frameColor, setFrameColor] = useState<string>(DEFAULT_BILLBOARD.frameColor);
  const [boardColor, setBoardColor] = useState<string>(DEFAULT_BILLBOARD.boardColor);
  const [fontColor, setFontColor] = useState<string>(DEFAULT_BILLBOARD.fontColor);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <section
      className="slab scroll-thin max-h-[calc(100dvh-2rem)] w-[min(92vw,460px)] overflow-y-auto px-4 py-4 sm:px-5 sm:py-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="race-setup-title"
    >
      <h2 id="race-setup-title" className="u-narrow text-[22px] font-extrabold uppercase">
        {t('setup.title')}
      </h2>
      <p className="mt-1.5 text-[12px] leading-relaxed text-(--color-dim)">
        {t('setup.note')}
      </p>

      <div className="mt-5 space-y-4">
        <SetupSelect
          id="race-world"
          label={t('setup.world')}
          value={palette}
          onChange={(value) => {
            setPalette(value as PaletteName | '');
            if (!trackChosen) setArchetype(value === 'grandprix' || value === 'desierto' ? 'circuito' : '');
          }}
        >
          <option value="">{t('setup.random')}</option>
            <option value="space">{t('setup.world.space')}</option>
            <option value="jungla">{t('setup.world.jungla')}</option>
            <option value="selvaoscura">{t('setup.world.selvaoscura')}</option>
            <option value="desierto">{t('setup.world.desierto')}</option>
            <option value="glaciar">{t('setup.world.glaciar')}</option>
            <option value="magma">{t('setup.world.magma')}</option>
            <option value="grandprix">{t('setup.world.grandPrix')}</option>
        </SetupSelect>

        <SetupSelect
          id="race-track"
          label={t('setup.track')}
          value={archetype}
          onChange={(value) => { setArchetype(value as PublicArchetypeName | ''); setTrackChosen(true); }}
        >
          <option value="">{t('setup.random')}</option>
          <option value="circuito">{t('setup.track.circuito')}</option>
          <option value="descenso">{t('setup.track.descenso')}</option>
          <option value="helice">{t('setup.track.helice')}</option>
          <option value="guantelete">{t('setup.track.guantelete')}</option>
          <option value="acantilado">{t('setup.track.acantilado')}</option>
          <option value="serpiente">{t('setup.track.serpiente')}</option>
          <option value="bifurcacion">{t('setup.track.bifurcacion')}</option>
        </SetupSelect>

        <SetupSelect
          id="race-music"
          label={t('setup.music')}
          value={music}
          onChange={(value) => setMusic(value as MusicChoice)}
        >
          <option value="random">{t('setup.random')}</option>
          <optgroup label={t('setup.available')}>
            <option value="dnb">{t('audio.genre.dnb')}</option>
            <option value="rock">{t('audio.genre.rock')}</option>
            <option value="kids">{t('audio.genre.kids')}</option>
            <option value="arcade">{t('audio.genre.arcade')}</option>
            <option value="electronic">{t('audio.genre.electronic')}</option>
            <option value="orchestral">{t('audio.genre.orchestral')}</option>
            <option value="latin">{t('audio.genre.latin')}</option>
          </optgroup>
        </SetupSelect>

        <section className="border border-(--color-rule) bg-black/15 px-3 py-3">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="u-label text-(--color-bone)">{t('setup.billboard')}</h3>
              <p className="mt-1 text-[11px] leading-relaxed text-(--color-dim)">
                {t('setup.billboard.note')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={billboardEnabled}
              aria-label={t('setup.billboard.toggle')}
              onClick={() => setBillboardEnabled((enabled) => !enabled)}
              className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors ${
                billboardEnabled
                  ? 'border-(--leader) bg-(--leader)'
                  : 'border-(--color-rule) bg-(--color-ink)'
              }`}
            >
              <span
                aria-hidden="true"
                className={`absolute top-1 left-0 h-[18px] w-[18px] rounded-full bg-(--color-bone) transition-transform ${
                  billboardEnabled ? 'translate-x-[24px]' : 'translate-x-1'
                }`}
              />
            </button>
          </div>

          {billboardEnabled && (
            <div className="mt-4 border-t border-(--color-rule) pt-4">
              <label htmlFor="race-billboard-text" className="block">
                <span className="flex items-center justify-between gap-3">
                  <span className="u-label">{t('setup.billboard.text')}</span>
                  <span className="u-mono text-[10px] text-(--color-dim)">
                    {t('setup.billboard.characters', {
                      count: Array.from(billboardText).length,
                      limit: BILLBOARD_TEXT_MAX_LENGTH,
                    })}
                  </span>
                </span>
                <input
                  id="race-billboard-text"
                  type="text"
                  value={billboardText}
                  maxLength={BILLBOARD_TEXT_MAX_LENGTH}
                  required
                  onChange={(event) => setBillboardText(limitBillboardText(event.target.value))}
                  placeholder={t('setup.billboard.placeholder')}
                  className="mt-1.5 w-full rounded-[3px] border border-(--color-rule) bg-(--color-ink) px-3 py-3 text-(--color-bone)"
                  style={{ fontSize: '16px' }}
                />
              </label>

              <div className="mt-4 grid grid-cols-3 gap-2">
                <ColorChoice
                  id="race-billboard-frame"
                  label={t('setup.billboard.frameColor')}
                  value={frameColor}
                  onChange={setFrameColor}
                />
                <ColorChoice
                  id="race-billboard-board"
                  label={t('setup.billboard.boardColor')}
                  value={boardColor}
                  onChange={setBoardColor}
                />
                <ColorChoice
                  id="race-billboard-font"
                  label={t('setup.billboard.fontColor')}
                  value={fontColor}
                  onChange={setFontColor}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      <div className="mt-6 flex gap-2">
        <button type="button" className="btn flex-1" onClick={onClose}>
          {t('action.cancel')}
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          onClick={() =>
            onStart({
              palette: palette || undefined,
              archetype: archetype || undefined,
              music,
              billboard: billboardEnabled
                ? normaliseBillboard({
                    text: billboardText,
                    frameColor,
                    boardColor,
                    fontColor,
                  })
                : null,
            })
          }
          disabled={billboardEnabled && billboardText.trim().length === 0}
        >
          {t('setup.start')}
        </button>
      </div>
    </section>
  );
}

function ColorChoice({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}): React.ReactElement {
  return (
    <label htmlFor={id} className="min-w-0 text-center">
      <span className="u-label block min-h-7 leading-[1.35]">{label}</span>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 h-10 w-full cursor-pointer rounded-[3px] border border-(--color-rule) bg-(--color-ink) p-1"
      />
      <span className="u-mono mt-1 block truncate text-[9px] text-(--color-dim)">
        {value.toUpperCase()}
      </span>
    </label>
  );
}

function SetupSelect({
  id,
  label,
  value,
  onChange,
  children,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <label htmlFor={id} className="block">
      <span className="u-label block">{label}</span>
      <select
        id={id}
        autoFocus={id === 'race-world'}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 w-full rounded-[3px] border border-(--color-rule) bg-(--color-ink) px-3 py-3 text-(--color-bone)"
        style={{ fontSize: '16px' }}
      >
        {children}
      </select>
    </label>
  );
}
