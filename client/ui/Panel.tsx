import { useEffect, useId, useRef } from 'react';

import { Icon } from './Icons.tsx';

/** Escape closes the thing in front, unless a field inside it used the key. */
export function useEscape(onEscape: (() => void) | null): void {
  useEffect(() => {
    if (!onEscape) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented) onEscape();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onEscape]);
}

/**
 * The shell of every menu: a title that stays, a body that scrolls, and the
 * buttons always in sight.
 *
 * The buttons used to be the last thing in the scrolling part. On a short
 * window that put "start" and "export" below the edge, with nothing to say so.
 */
export function Panel({
  title,
  big = false,
  width,
  modal = false,
  onClose,
  closeLabel,
  footer,
  children,
}: {
  title: string;
  /** Headline type for a menu, label type for a data card. */
  big?: boolean;
  width: number;
  /** A modal takes the keyboard focus; the page behind it is inert. */
  modal?: boolean;
  /** Leave out while closing makes no sense, such as during an export. */
  onClose?: () => void;
  closeLabel: string;
  footer?: React.ReactNode;
  children: React.ReactNode;
}): React.ReactElement {
  const titleId = useId();
  const rootRef = useRef<HTMLElement>(null);
  useEscape(onClose ?? null);

  useEffect(() => {
    if (!modal) return;
    const before = document.activeElement;
    rootRef.current?.focus({ preventScroll: true });
    // The page stops being inert in the same commit that removes this panel.
    return () => {
      if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true });
    };
  }, [modal]);

  return (
    <section
      ref={rootRef}
      role="dialog"
      aria-modal={modal}
      aria-labelledby={titleId}
      tabIndex={-1}
      className="slab animate-rise flex max-h-[calc(100dvh-1rem)] flex-col outline-none roomy:max-h-[calc(100dvh-2rem)]"
      style={{ width: `min(calc(100vw - 1.25rem), ${width}px)` }}
    >
      <header className="flex items-center justify-between gap-3 pt-2 pr-2 pl-4 roomy:pl-5">
        <h2 id={titleId} className={big ? 'u-narrow text-[21px] leading-none font-extrabold tracking-[0.02em] uppercase [word-spacing:0.12em]' : 'u-label'}>
          {title}
        </h2>
        {/* Keeps its height while hidden, so the title does not jump. */}
        <button
          type="button"
          className={`tap text-(--color-dim) transition-colors hover:text-(--color-bone) ${onClose ? '' : 'invisible'}`}
          onClick={onClose}
          title={closeLabel}
          aria-label={closeLabel}
        >
          <Icon name="close" />
        </button>
      </header>
      <div className="scroll-thin min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pt-1 pb-4 roomy:px-5">
        {children}
      </div>
      {footer && (
        <footer className="border-t border-(--color-rule) px-4 py-3 roomy:px-5">{footer}</footer>
      )}
    </section>
  );
}
