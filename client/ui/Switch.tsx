/** An on/off switch with a press area of at least 44 pixels. */
export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }): React.ReactElement {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full border transition-colors before:absolute before:-inset-2.5 before:content-[''] ${
        on ? 'border-(--leader) bg-(--leader)' : 'border-(--color-rule) bg-(--color-ink)'
      }`}
    >
      <span
        aria-hidden="true"
        className={`absolute top-1 left-0 h-[18px] w-[18px] rounded-full bg-(--color-bone) transition-transform ${
          on ? 'translate-x-[24px]' : 'translate-x-1'
        }`}
      />
    </button>
  );
}
