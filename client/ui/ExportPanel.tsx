import { useState } from 'react';
import type { Capability } from '../export/capabilities.ts';
import { estimateSeconds } from '../export/capabilities.ts';
import { QUALITIES, qualityById, type Quality } from '../export/quality.ts';
import type { ExportProgress, ExportResult } from '../export/exportRace.ts';
import { PRESETS, presetById, type PresetId, type RenderPreset } from '../render/presets.ts';
import { BUDGETS, framesFor, requiresPostFX } from '../render/budget.ts';
import type { Lang, Translate } from '../i18n.ts';
import { Icon } from './Icons.tsx';
import { Panel } from './Panel.tsx';
import { formatBytes, formatDuration } from '../lib/format.ts';

export type ExportPhase = 'choose' | 'running' | 'done' | 'error';

/**
 * Choosing and watching an export.
 *
 * Three rules from PLAN §2.4, all visible here:
 *
 *   - **The measured default is the only thing on screen by default.** ~95% of
 *     people never open a settings menu, so the closed state has to be a good
 *     answer on its own, not a prompt to go configure something.
 *   - **Every option stays selectable, with an honest ETA.** Never greyed out.
 *     The downside of picking 4K/High on a weak laptop is a slow export and a
 *     warm device, not a broken one — that is the user's call to make. The one
 *     exception is a preset the GPU genuinely cannot render, which would produce
 *     a black video rather than a slow one.
 *   - **The ETA next to a row is the ETA for picking that row**, computed
 *     against whatever the *other* axis is currently set to. A number that
 *     assumed some other combination would be a lie the moment it mattered.
 */
export function ExportPanel({
  phase,
  capability,
  videoDuration,
  qualityId,
  presetId,
  budgetId,
  auto,
  audio,
  audioAvailable,
  onToggleAudio,
  intro,
  onToggleIntro,
  onSelectQuality,
  onSelectPreset,
  onSelectBudget,
  onResetAuto,
  progress,
  result,
  error,
  onStart,
  onCancel,
  onClose,
  onRemeasure,
  onDownloadAgain,
  t,
  lang,
}: {
  phase: ExportPhase;
  capability: Capability | null;
  videoDuration: number;
  qualityId: string;
  presetId: PresetId;
  budgetId: string;
  auto: boolean;
  /** Whether the exported file should carry a soundtrack. */
  audio: boolean;
  /** False when this browser has no `AudioEncoder` and the file will be silent. */
  audioAvailable: boolean;
  onToggleAudio: (value: boolean) => void;
  /** Whether the file opens with "pick your marble". */
  intro: boolean;
  onToggleIntro: (value: boolean) => void;
  onSelectQuality: (id: string) => void;
  onSelectPreset: (id: PresetId) => void;
  onSelectBudget: (id: string) => void;
  onResetAuto: () => void;
  progress: ExportProgress | null;
  result: ExportResult | null;
  error: string | null;
  onStart: () => void;
  onCancel: () => void;
  onClose: () => void;
  onRemeasure: () => void;
  onDownloadAgain: () => void;
  t: Translate;
  lang: Lang;
}): React.ReactElement {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const quality = qualityById(qualityId);
  const preset = presetById(presetId);

  /** Seconds for a hypothetical combination, using current selections for the rest. */
  const eta = (q: Quality, p: RenderPreset): number | null =>
    capability ? estimateSeconds(capability, q, p, framesFor(q, videoDuration)) : null;

  const selectedEta = eta(quality, preset);
  const presetAvailable = (p: RenderPreset): boolean =>
    (capability?.postFX ?? true) || !requiresPostFX(p);

  // The action of each phase. It lives in the footer, outside the scrolling
  // part: with the advanced options open, it used to be off the screen.
  const footer =
    phase === 'choose' ? (
      <>
        <button
          type="button"
          className="btn btn-primary w-full"
          onClick={onStart}
          disabled={!capability?.webCodecs}
        >
          {t('action.export')} · {quality.label} {preset.label[lang]}
        </button>
        <p className="mt-2 text-center text-[12px] leading-snug text-(--color-dim)">{t('export.keepVisible')}</p>
      </>
    ) : phase === 'running' ? (
      <button type="button" className="btn w-full" onClick={onCancel}>
        {t('action.cancel')}
      </button>
    ) : phase === 'done' ? (
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" onClick={onDownloadAgain}>
          {t('action.downloadAgain')}
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={onClose}>
          {t('action.close')}
        </button>
      </div>
    ) : (
      <div className="flex gap-2">
        <button type="button" className="btn flex-1" onClick={onClose}>
          {t('action.close')}
        </button>
        <button type="button" className="btn btn-primary flex-1" onClick={onStart}>
          {t('error.retry')}
        </button>
      </div>
    );

  return (
    <Panel
      title={t('export.title')}
      width={430}
      modal
      onClose={phase === 'running' ? undefined : onClose}
      closeLabel={t('action.close')}
      footer={footer}
    >
      {phase === 'choose' && (
        <>
          {/* The closed state: one row, the plan, the honest number. */}
          <div className="rounded-[3px] border px-3 py-2.5" style={{ borderColor: 'var(--leader)' }}>
            <div className="flex items-baseline gap-2">
              <span className="u-mono text-[15px]">{quality.label}</span>
              <span className="u-mono text-[15px] text-(--color-dim)">·</span>
              <span className="u-mono text-[15px]">{preset.label[lang]}</span>
              <span className="u-mono flex-1 text-right text-[12px] text-(--color-dim)">
                {selectedEta !== null ? `(~${formatDuration(selectedEta, lang)})` : '—'}
              </span>
            </div>
            <p className="mt-1 text-[12px] leading-snug text-(--color-dim)">
              {auto ? t('export.auto') : t('export.manual')} · {preset.blurb[lang]}
            </p>
          </div>

          {/* Sound is a property of the FILE, not of the preview. Someone with
              the tab muted at a desk still wants a soundtrack on the thing they
              are about to upload, so this is its own decision — and it is on by
              default, because a silent race video is a weak upload. */}
          <label className="mt-1 flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              checked={audio && audioAvailable}
              disabled={!audioAvailable}
              onChange={(event) => onToggleAudio(event.target.checked)}
              className="h-5 w-5 shrink-0 accent-(--leader)"
            />
            <span className="text-[13px] leading-snug">
              {t('export.audio')}
            </span>
          </label>
          {!audioAvailable && (
            <p className="mt-1 text-[12px] leading-snug text-(--color-dim)">
              {t('export.audioUnsupported')}
            </p>
          )}
          <label className="flex min-h-11 items-center gap-2.5">
            <input
              type="checkbox"
              checked={intro}
              onChange={(event) => onToggleIntro(event.target.checked)}
              className="h-5 w-5 shrink-0 accent-(--leader)"
            />
            <span className="text-[13px] leading-snug">{t('export.intro')}</span>
          </label>

          <button
            type="button"
            className="tap u-label -ml-1 gap-1.5 px-1 transition-colors hover:text-(--color-bone)"
            onClick={() => setShowAdvanced((value) => !value)}
            aria-expanded={showAdvanced}
          >
            <Icon name={showAdvanced ? 'down' : 'right'} size={15} /> {t('action.advanced')}
          </button>

          {showAdvanced && (
            <div className="mt-1 space-y-4">
              {/* The budget is the primary control: "how long will you wait" is a
                  question a person can answer, unlike "1440p60 or 1080p60+High". */}
              <section>
                <p className="u-label">{t('export.budget')}</p>
                <div className="mt-1.5 flex gap-1.5">
                  {BUDGETS.map((budget) => (
                    <button
                      key={budget.id}
                      type="button"
                      onClick={() => onSelectBudget(budget.id)}
                      className="min-h-11 flex-1 rounded-[3px] border px-2 py-1.5 text-[13px] leading-tight transition-colors"
                      style={{
                        borderColor:
                          auto && budget.id === budgetId ? 'var(--leader)' : 'var(--color-rule)',
                        background:
                          auto && budget.id === budgetId
                            ? 'color-mix(in srgb, var(--leader) 8%, transparent)'
                            : 'transparent',
                      }}
                      aria-pressed={auto && budget.id === budgetId}
                    >
                      {budget.label[lang]}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <p className="u-label">{t('export.resolution')}</p>
                <div className="mt-1.5 space-y-1">
                  {QUALITIES.map((option) => (
                    <OptionRow
                      key={option.id}
                      title={option.label}
                      eta={eta(option, preset)}
                      selected={option.id === quality.id}
                      available={capability?.supported.includes(option.id) ?? false}
                      slowNote={t('export.warmDevice')}
                      onSelect={() => onSelectQuality(option.id)}
                      lang={lang}
                    />
                  ))}
                </div>
              </section>

              <section>
                <p className="u-label">{t('export.visual')}</p>
                <div className="mt-1.5 space-y-1">
                  {PRESETS.map((option) => (
                    <OptionRow
                      key={option.id}
                      title={option.label[lang]}
                      detail={option.blurb[lang]}
                      eta={eta(quality, option)}
                      selected={option.id === preset.id}
                      available={presetAvailable(option)}
                      lockedNote={t('export.presetLocked')}
                      slowNote={t('export.warmDevice')}
                      onSelect={() => onSelectPreset(option.id)}
                      lang={lang}
                    />
                  ))}
                </div>
              </section>

              {!auto && (
                <button
                  type="button"
                  className="tap u-label underline transition-colors hover:text-(--color-bone)"
                  onClick={onResetAuto}
                >
                  {t('export.backToAuto')}
                </button>
              )}
            </div>
          )}

          {/* Always visible, not tucked under the disclosure: when there is no
              measurement the ETAs above are missing, and the user deserves to
              know why rather than wondering where the numbers went. */}
          <p className="mt-1 text-[12px] leading-snug text-(--color-dim)">
            {capability?.benchmark
              ? t('export.measured', { fps: capability.benchmark.pipelineFps.toFixed(1) })
              : t('export.notMeasured')}
            {' · '}
            <button type="button" className="tap min-w-0 underline hover:text-(--color-bone)" onClick={onRemeasure}>
              {t('action.remeasure')}
            </button>
          </p>

          {capability?.note && (
            <p className="mt-3 text-[12px] leading-relaxed text-(--color-dim)">{t(`export.note.${capability.note}`)}</p>
          )}
        </>
      )}

      {phase === 'running' && progress && (
        <div className="mt-1">
          <div className="u-mono flex items-baseline justify-between text-[12px]">
            <span>
              {progress.phase === 'preparing'
                ? t('export.preparing')
                : progress.phase === 'audio'
                  ? t('export.renderingAudio')
                  : progress.phase === 'finishing'
                    ? t('export.finishing')
                    : t('export.frames', { frame: progress.frame, total: progress.totalFrames })}
            </span>
            <span className="text-(--color-dim)">
              {progress.secondsLeft !== null && progress.phase === 'rendering'
                ? t('export.eta', { seconds: formatDuration(progress.secondsLeft, lang) })
                : ''}
            </span>
          </div>

          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/8">
            <div
              className="h-full transition-[width] duration-150"
              style={{
                width: `${(progress.frame / Math.max(progress.totalFrames, 1)) * 100}%`,
                background: 'var(--leader)',
              }}
            />
          </div>

          <p className="u-mono mt-2 text-[12px] text-(--color-dim)">
            {progress.fps > 0 ? t('export.rate', { fps: progress.fps.toFixed(1) }) : '\u00a0'}
            {progress.queuePressure > 0.6 ? ` · ${t('export.buffer')}` : ''}
          </p>
          <p className="mt-2 text-[12px] leading-snug text-(--color-dim)">{t('export.keepVisible')}</p>
        </div>
      )}

      {phase === 'done' && result && (
        <div className="mt-1">
          <p className="u-narrow text-[22px] font-bold uppercase" style={{ color: 'var(--leader)' }}>
            {t('export.done')}
          </p>
          <p className="u-mono mt-1 text-[12px] text-(--color-dim)">
            {t('export.doneDetail', {
              frames: result.frames,
              seconds: formatDuration(result.elapsedMs / 1000, lang),
              size: formatBytes(result.blob.size),
            })}
            {/* Said out loud rather than discovered on playback: asking for
                sound and silently getting none is the kind of surprise that
                gets found after the video is already uploaded. */}
            {audio && !result.hasAudio ? ` · ${t('export.silent')}` : ''}
          </p>
        </div>
      )}

      {phase === 'error' && (
        <div className="mt-1">
          <p className="u-narrow text-[18px] font-bold uppercase">{t('error.title')}</p>
          <p className="mt-1 text-[13px] leading-relaxed text-(--color-dim)">{error}</p>
        </div>
      )}
    </Panel>
  );
}

function OptionRow({
  title,
  detail,
  eta,
  selected,
  available,
  lockedNote,
  slowNote,
  onSelect,
  lang,
}: {
  title: string;
  detail?: string;
  eta: number | null;
  selected: boolean;
  available: boolean;
  lockedNote?: string;
  slowNote: string;
  onSelect: () => void;
  lang: Lang;
}): React.ReactElement {
  // "Slow" is relative to the machine we measured, not to a fixed threshold.
  const slow = eta !== null && eta > 90;
  return (
    <button
      type="button"
      onClick={available ? onSelect : undefined}
      disabled={!available}
      title={available ? undefined : lockedNote}
      className="flex min-h-10 w-full flex-col justify-center rounded-[3px] border px-3 py-1.5 text-left pointer-coarse:min-h-11 transition-colors disabled:opacity-40"
      style={{
        borderColor: selected ? 'var(--leader)' : 'var(--color-rule)',
        background: selected ? 'color-mix(in srgb, var(--leader) 8%, transparent)' : 'transparent',
      }}
      aria-pressed={selected}
    >
      <span className="flex w-full items-baseline gap-2">
        <span className="u-mono text-[13px]">{title}</span>
        <span className="u-mono flex-1 text-[11.5px] text-(--color-dim)">
          {eta !== null ? `(~${formatDuration(eta, lang)})` : available ? '—' : ''}
        </span>
        {slow && <span role="img" aria-label={slowNote} title={slowNote} className="text-(--color-flag)">⚠</span>}
      </span>
      {detail && <span className="mt-0.5 text-[12px] leading-snug text-(--color-dim)">{detail}</span>}
    </button>
  );
}
