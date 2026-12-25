import { PRESETS, presetById, type PresetId } from '../render/presets.ts';
import type { LiveChoice } from '../render/liveQuality.ts';
import type { Lang, Translate } from '../i18n.ts';

/**
 * Live graphics quality: one line, one choice.
 *
 * A native select on purpose. It is the only list control that a phone already
 * knows how to show large, and this one sits in a corner of a busy screen.
 */
export function GraphicsPanel({ choice, active, supported, onChange, lang, t }: {
  choice: LiveChoice;
  /** The tier on screen now, which is what `auto` settled on. */
  active: PresetId;
  supported: boolean;
  onChange: (next: LiveChoice) => void;
  lang: Lang;
  t: Translate;
}): React.ReactElement {
  return (
    <label className="slab slab-quiet flex items-center gap-2 px-3 py-1.5">
      <span className="u-label">{t('graphics.label')}</span>
      <select
        value={choice}
        onChange={(event) => onChange(event.target.value as LiveChoice)}
        className="border border-(--color-rule) bg-(--color-ink) px-1.5 py-0.5 text-(--color-bone)"
        style={{ fontSize: '16px' }}
        title={presetById(active).blurb[lang]}
      >
        <option value="auto">{t('graphics.auto')} ({presetById(active).label[lang]})</option>
        {PRESETS.map((preset) => (
          <option key={preset.id} value={preset.id} disabled={!supported && preset.bloom}>
            {preset.label[lang]}
          </option>
        ))}
      </select>
    </label>
  );
}
