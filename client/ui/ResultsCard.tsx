import type { RaceMetrics } from '@shared/spec.ts';
import type { StandingRow } from '../scene/RaceScene.ts';
import { CAST, type RivalName } from '@shared/cast.ts';
import type { Lang, Translate } from '../i18n.ts';
import { formatFinish } from '../lib/format.ts';
import { Panel } from './Panel.tsx';

/**
 * The post-race card.
 *
 * Podium first, because that is what happened. Export is the primary action —
 * this is the moment someone decides the race was worth keeping, and it is also
 * the strongest signal we have that they liked it (PLAN §2b).
 */
export function ResultsCard({
  standings,
  metrics,
  lang,
  t,
  onExport,
  onNewRace,
  onChooseMap,
  onReplay,
  onClose,
  autoNext,
  autoNextRemaining,
  onToggleAutoNext,
  busy,
}: {
  standings: StandingRow[];
  metrics: Pick<RaceMetrics,'duration'|'finishMargin'|'leadChanges'>;
  lang: Lang;
  t: Translate;
  onExport: () => void;
  onNewRace: () => void;
  onChooseMap: () => void;
  onReplay: () => void;
  onClose: () => void;
  autoNext: boolean;
  autoNextRemaining: number | null;
  onToggleAutoNext: () => void;
  busy: boolean;
}): React.ReactElement {
  const podium = standings.slice(0, 3);
  const rest = standings.slice(3);
  const winner = podium[0] && CAST[podium[0].name as RivalName];

  return (
    <Panel
      title={t('results.title')}
      width={460}
      onClose={onClose}
      closeLabel={t('action.close')}
      footer={
        <div className="grid grid-cols-3 gap-2 sideways:grid-cols-[1.7fr_1fr_1fr_1fr]">
          <button type="button" className="btn btn-primary col-span-3 px-2 sideways:col-span-1" onClick={onExport} disabled={busy}>
            {t('action.export')}
          </button>
          <button type="button" className="btn px-2" onClick={onReplay} disabled={busy}>
            {t('action.replay')}
          </button>
          <button type="button" className="btn px-2" onClick={onChooseMap} disabled={busy} title={t('action.chooseMap')}>
            {t('action.mapShort')}
          </button>
          <button type="button" className="btn px-2" onClick={onNewRace} disabled={busy} title={t('action.new')}>
            {t('action.newShort')}
          </button>
        </div>
      }
    >
      <ol className="space-y-1.5">
        {podium.map((row, index) => (
          <li key={row.id} className="flex items-baseline gap-3">
            <span
              className="u-mono w-5 text-[13px]"
              style={{ color: index === 0 ? 'var(--color-flag)' : 'var(--color-dim)' }}
            >
              {index + 1}
            </span>
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ background: row.color, boxShadow: `0 0 10px ${row.color}` }}
            />
            <span
              className={`u-narrow flex-1 uppercase ${index === 0 ? 'text-[26px] leading-tight font-extrabold' : 'text-[19px] leading-tight font-semibold'}`}
              style={index === 0 ? { color: row.color } : undefined}
            >
              {row.name}
            </span>
            <span className="u-mono text-[13px] text-(--color-dim)">
              {row.finished ? formatFinish(row.finishTime) : t('results.dnf')}
            </span>
          </li>
        ))}
      </ol>

      {winner && (
        <p className="mt-3 border-l-2 pl-3 text-[13px] leading-snug text-(--color-dim)" style={{ borderColor: podium[0].color }}>
          <strong className="block text-[14px] text-(--color-ink)">{winner.title[lang]}</strong>
          {winner.story[lang]}
        </p>
      )}

      {rest.length > 0 && (
        <ol start={4} className="mt-3 space-y-1 border-t border-(--color-rule) pt-3">
          {rest.map((row, index) => (
            <li key={row.id} className="flex items-baseline gap-3">
              <span className="u-mono w-5 text-[12px] text-(--color-dim)">{index + 4}</span>
              <span
                className="h-1.5 w-1.5 shrink-0 rounded-full"
                style={{ background: row.color }}
              />
              <span className="u-narrow flex-1 text-[14px] leading-snug uppercase">{row.name}</span>
              <span className="u-mono text-[12px] text-(--color-dim)">
                {row.finished ? formatFinish(row.finishTime) : t('results.dnf')}
              </span>
            </li>
          ))}
        </ol>
      )}

      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-(--color-rule) pt-3">
        <Stat label={t('results.duration')} value={`${metrics.duration.toFixed(1)} s`} />
        <Stat label={t('results.margin')} value={`${metrics.finishMargin.toFixed(2)} s`} />
        <Stat label={t('results.changes')} value={String(metrics.leadChanges)} />
      </dl>

      <button
        type="button"
        className="mt-3 flex min-h-11 w-full items-center justify-between gap-3 border-t border-(--color-rule) pt-2 text-left"
        onClick={onToggleAutoNext}
        aria-pressed={autoNext}
      >
        <span className="u-label">{t('action.autoNext')}</span>
        <span
          className="u-mono text-right text-[12px]"
          style={{ color: autoNext ? 'var(--leader)' : undefined }}
        >
          {autoNextRemaining !== null
            ? t('action.autoNextIn', { seconds: autoNextRemaining })
            : autoNext
              ? t('action.on')
              : t('action.off')}
        </span>
      </button>
    </Panel>
  );
}

function Stat({ label, value }: { label: string; value: string }): React.ReactElement {
  return (
    <div className="flex flex-col justify-between">
      <dt className="u-label leading-snug tracking-[0.08em]">{label}</dt>
      <dd className="u-mono mt-0.5 text-[15px]">{value}</dd>
    </div>
  );
}
