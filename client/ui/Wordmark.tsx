import { BRAND } from '@shared/brand.ts';
import type { SceneSnapshot } from '../scene/RaceScene.ts';
import type { Translate } from '../i18n.ts';
import { formatClock } from '../lib/format.ts';

/**
 * Wordmark, clock, and the section the leader is currently in.
 *
 * The section label is the one piece of the generator's grammar that surfaces
 * during the race — "Espiral", "Horquilla" — so the track reads as designed
 * rather than as noise.
 */
export function Wordmark({
  snapshot,
  archetype,
  t,
  onToggleLang,
}: {
  snapshot: SceneSnapshot | null;
  archetype: string | null;
  t: Translate;
  onToggleLang: () => void;
}): React.ReactElement {
  const clock = formatClock(Math.max(0, snapshot?.raceTime ?? 0));
  return (
    <div className="slab flex items-stretch">
      <div className="px-3 py-2.5 roomy:px-4 roomy:py-3">
        {/* Smaller on a phone. This and the timing tower share the top row, and
            at 390 px the full-size wordmark does not leave room for both. */}
        <h1 className="u-wide text-[15px] leading-none font-extrabold italic tracking-[0.06em] roomy:text-[19px] roomy:tracking-[0.14em]">
          {BRAND.logo[0]}<span style={{ color: 'var(--leader)' }}>{BRAND.logo[1]}</span>
        </h1>
        <p className="u-label mt-1.5">
          {/* A phone has room for one of the two, and the section is the one
              that changes. */}
          <span className={snapshot?.section ? 'compact:hidden' : ''}>{archetype ?? t('app.tagline')}</span>
          {snapshot?.section && (
            <>
              <span className="compact:hidden"> · </span>
              {snapshot.section}
            </>
          )}
        </p>
        <div className="u-mono mt-1.5 text-[15px] leading-none text-(--color-flag) roomy:mt-2 roomy:text-[17px]">
          {clock}
          {/* Only seconds get a unit. "1:03.0 s" is not a thing. */}
          {!clock.includes(':') && <span className="ml-1 text-[11px] text-(--color-dim)">s</span>}
        </div>
      </div>
      <button
        type="button"
        onClick={onToggleLang}
        className="u-label min-w-11 border-l border-(--color-rule) px-3 transition-colors hover:text-(--color-bone) compact:hidden"
        aria-label={t('app.switchLanguage')}
        title={t('app.switchLanguage')}
      >
        {t('app.langToggle')}
      </button>
    </div>
  );
}
