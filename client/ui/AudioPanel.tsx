import { useCallback, useRef, useState } from 'react';

import { isMusicGenre, MUSIC_GENRES, type MusicGenre } from '@shared/audio/score.ts';
import type { AudioSettings } from '../audio/director.ts';
import type { Translate } from '../i18n.ts';
import { Icon } from './Icons.tsx';
import { useEscape } from './Panel.tsx';

/**
 * The sound control.
 *
 * Closed, it is one button — because for most people the only question is "on or
 * off", and a race that opens a mixer at you is a race nobody watches. Open, it
 * adds a genre selector and four mix sliders because those layers genuinely
 * want different levels depending on where the video is going: music down for
 * a classroom, crowd up for a highlight reel.
 *
 * The button is also the **gesture** that unlocks the `AudioContext`. Browsers
 * refuse to make noise before a user acts, so nothing is created until this is
 * pressed — which is why sound ships off rather than merely muted.
 *
 * On a phone there is no room for a row per setting, so the same button opens
 * one sheet from the bottom with everything in it: `extra` holds the graphics
 * and language controls, which a larger window shows on their own. There the
 * mixer opens beside the column: below it, a 720p window has no room left.
 */
export function AudioPanel({
  settings,
  waiting,
  onChange,
  extra,
  t,
}: {
  settings: AudioSettings;
  /** On, but the browser has not let any sound out yet. */
  waiting: boolean;
  onChange: (next: AudioSettings) => void;
  extra: React.ReactNode;
  t: Translate;
}): React.ReactElement {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  useEscape(open ? close : null);

  const set = (patch: Partial<AudioSettings>): void => onChange({ ...settings, ...patch });

  // The press that lets the sound out must not also switch it off.
  const waking = useRef(false);
  const press = (): void => { waking.current = waiting; };
  const audible = settings.enabled && !waiting;
  const sound = waiting ? t('audio.waiting') : settings.enabled ? t('audio.off') : t('audio.on');

  return (
    // Two siblings, not one box: a `.slab` blurs what is behind it, and that
    // makes it the frame of any fixed child, so a sheet inside it could not
    // reach the bottom of the screen.
    <>
      <div className="slab slab-quiet flex items-stretch">
        <button
          type="button"
          className={`tap u-label gap-2 px-3 transition-colors hover:text-(--color-bone) ${settings.enabled ? 'text-(--color-bone)' : ''}`}
          onPointerDown={press}
          onKeyDown={press}
          onClick={() => { if (waking.current) waking.current = false; else set({ enabled: !settings.enabled }); }}
          aria-pressed={audible}
          aria-label={sound}
          title={sound}
        >
          <Icon name={audible ? 'sound' : 'mute'} />
          <span className={waiting ? '' : 'compact:hidden'}>{waiting ? sound : t('audio.label')}</span>
        </button>
        <button
          type="button"
          className={`tap border-l border-(--color-rule) px-2.5 transition-colors hover:text-(--color-bone) ${open ? 'text-(--color-bone)' : 'text-(--color-dim)'}`}
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={t('app.settings')}
          title={t('app.settings')}
        >
          <Icon name="settings" />
        </button>
      </div>

      {open && (
        <button type="button" tabIndex={-1} aria-hidden="true" onClick={close}
          className="fixed inset-0 cursor-default roomy:hidden" />
      )}
      {open && (
        <div
          role="group"
          aria-label={t('app.settings')}
          className="slab slab-quiet animate-rise scroll-thin w-[300px] overflow-y-auto px-3 py-3 roomy:absolute roomy:right-full roomy:bottom-0 roomy:mr-2 compact:fixed compact:right-(--safe-r) compact:bottom-(--safe-b) compact:max-h-[calc(100dvh-1.25rem)] compact:w-[min(calc(100vw-1.25rem),420px)] compact:px-4 compact:py-2"
        >
          <div className="mb-1 flex items-center justify-between roomy:hidden">
            <span className="u-label text-(--color-bone)">{t('app.settings')}</span>
            <button type="button" className="tap -mr-2 text-(--color-dim)" onClick={close}
              aria-label={t('action.close')} title={t('action.close')}>
              <Icon name="close" />
            </button>
          </div>
          <div className="mb-2.5 space-y-2.5 roomy:hidden">{extra}</div>
          <label className="mb-2.5 flex items-center gap-2">
            <span className="u-label w-[76px] shrink-0 tracking-[0.1em]">{t('audio.genre')}</span>
            <select
              id="audio-genre"
              value={settings.genre}
              onChange={(event) => {
                if (isMusicGenre(event.target.value)) set({ genre: event.target.value });
              }}
              className="min-h-10 min-w-0 flex-1 border border-(--color-rule) bg-(--color-ink) px-2 text-(--color-bone)"
              style={{ fontSize: '16px' }}
            >
              {MUSIC_GENRES.map((genre) => (
                <option key={genre} value={genre}>
                  {genreLabel(genre, t)}
                </option>
              ))}
            </select>
          </label>
          <Slider
            label={t('audio.master')}
            value={settings.master}
            onChange={(master) => set({ master })}
          />
          <Slider
            label={t('audio.music')}
            value={settings.music}
            onChange={(music) => set({ music })}
          />
          <Slider label={t('audio.sfx')} value={settings.sfx} onChange={(sfx) => set({ sfx })} />
          <Slider
            label={t('audio.crowd')}
            value={settings.crowd}
            onChange={(crowd) => set({ crowd })}
          />
          <p className="mt-1 text-[12px] leading-snug text-(--color-dim)">
            {t('audio.note')}
          </p>
        </div>
      )}
    </>
  );
}

function genreLabel(genre: MusicGenre, t: Translate): string {
  switch (genre) {
    case 'dnb':
      return t('audio.genre.dnb');
    case 'kids':
      return t('audio.genre.kids');
    case 'rock':
      return t('audio.genre.rock');
    case 'arcade':
      return t('audio.genre.arcade');
    case 'electronic':
      return t('audio.genre.electronic');
    case 'orchestral':
      return t('audio.genre.orchestral');
    case 'latin':
      return t('audio.genre.latin');
  }
}

function Slider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}): React.ReactElement {
  return (
    <label className="flex items-center gap-2">
      <span className="u-label w-[76px] shrink-0 tracking-[0.1em]">{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        // 16px is the iOS Safari zoom threshold for form controls, and a range
        // input under it makes the page zoom in and never zoom back out.
        className="h-8 min-w-0 flex-1 accent-(--leader)"
        style={{ fontSize: '16px' }}
      />
    </label>
  );
}
