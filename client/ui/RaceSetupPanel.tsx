import { useState } from 'react';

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
import type { StringKey, Translate } from '../i18n.ts';
import { Icon } from './Icons.tsx';
import { Panel } from './Panel.tsx';

export interface RaceSetupSelection {
  palette?: PaletteName;
  archetype?: PublicArchetypeName;
  music: MusicChoice;
  billboard: BillboardConfig | null;
}

export type MusicChoice = MusicGenre | 'random';

/** Every world the setup offers. The pictures are frames of the real maps. */
const WORLDS: readonly { id: PaletteName; name: StringKey }[] = [
  { id: 'space', name: 'setup.world.space' },
  { id: 'selvaoscura', name: 'setup.world.selvaoscura' },
  { id: 'jungla', name: 'setup.world.jungla' },
  { id: 'desierto', name: 'setup.world.desierto' },
  { id: 'glaciar', name: 'setup.world.glaciar' },
  { id: 'magma', name: 'setup.world.magma' },
  { id: 'grandprix', name: 'setup.world.grandPrix' },
];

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

  const chooseWorld = (value: PaletteName | ''): void => {
    setPalette(value);
    if (!trackChosen) setArchetype(value === 'grandprix' || value === 'desierto' ? 'circuito' : '');
  };

  const start = (): void =>
    onStart({
      palette: palette || undefined,
      archetype: archetype || undefined,
      music,
      billboard: billboardEnabled
        ? normaliseBillboard({ text: billboardText, frameColor, boardColor, fontColor })
        : null,
    });

  return (
    <Panel
      title={t('setup.title')}
      big
      modal
      width={600}
      onClose={onClose}
      closeLabel={t('action.close')}
      footer={
        <div className="flex gap-2">
          <button type="button" className="btn flex-1" onClick={onClose}>
            {t('action.cancel')}
          </button>
          <button
            type="button"
            className="btn btn-primary flex-[1.6]"
            onClick={start}
            disabled={billboardEnabled && billboardText.trim().length === 0}
          >
            {t('setup.start')}
          </button>
        </div>
      }
    >
      <fieldset id="race-world">
        <legend className="u-label">{t('setup.world')}</legend>
        <div className="mt-2 grid grid-cols-4 gap-1.5 roomy:gap-2 sideways:grid-cols-8">
          <WorldCard id="" name={t('setup.random')} selected={palette === ''} onSelect={chooseWorld} />
          {WORLDS.map((world) => (
            <WorldCard key={world.id} id={world.id} name={t(world.name)}
              selected={palette === world.id} onSelect={chooseWorld} />
          ))}
        </div>
      </fieldset>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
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

        <section className="border border-(--color-rule) bg-black/15 px-3 py-3 sm:col-span-2">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h3 className="u-label text-(--color-bone)">{t('setup.billboard')}</h3>
              <p className="mt-1 text-[12px] leading-snug text-(--color-dim)">
                {t('setup.billboard.note')}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={billboardEnabled}
              aria-label={t('setup.billboard.toggle')}
              onClick={() => setBillboardEnabled((enabled) => !enabled)}
              className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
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
                  <span className="u-mono text-[11px] text-(--color-dim)">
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

      <p className="mt-4 text-[12px] leading-snug text-(--color-dim)">{t('setup.note')}</p>
    </Panel>
  );
}

/**
 * One world, as a picture to press.
 *
 * Real radio buttons underneath: arrow keys, screen readers and "one of these"
 * come with them. A list of names asked people to guess what "Magma" looks like.
 */
function WorldCard({ id, name, selected, onSelect }: {
  id: PaletteName | '';
  name: string;
  selected: boolean;
  onSelect: (id: PaletteName | '') => void;
}): React.ReactElement {
  return (
    <label
      className={`relative cursor-pointer overflow-hidden rounded-[3px] border bg-(--color-ink) transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-(--leader) ${
        selected ? 'border-(--leader)' : 'border-(--color-rule) hover:border-(--color-dim)'
      }`}
    >
      <input type="radio" name="race-world" value={id} checked={selected}
        onChange={() => onSelect(id)} className="sr-only" />
      {id ? (
        <img src={`/worlds/${id}.webp`} alt="" width={320} height={180} draggable={false}
          className={`aspect-[4/3] w-full object-cover transition-opacity roomy:aspect-video ${selected ? '' : 'opacity-75'}`} />
      ) : (
        <span className={`flex aspect-[4/3] w-full items-center justify-center roomy:aspect-video ${selected ? 'text-(--leader)' : 'text-(--color-dim)'}`}>
          <Icon name="dice" size={30} />
        </span>
      )}
      <span
        className="u-narrow flex min-h-8 items-center justify-center px-1 py-1 text-center text-[13px] leading-[1.1] font-semibold"
        style={selected ? { background: 'var(--leader)', color: 'var(--color-ink)' } : undefined}
      >
        {name}
      </span>
    </label>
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
      <span className="u-label block">{label}</span>
      <input
        id={id}
        type="color"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="mt-1.5 h-10 w-full cursor-pointer rounded-[3px] border border-(--color-rule) bg-(--color-ink) p-1"
      />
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
