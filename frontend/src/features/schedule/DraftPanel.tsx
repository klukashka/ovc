import { type ReactElement, type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

interface Props {
  readonly children: ReactNode;
  readonly labelledBy: string;
  readonly describedBy: string;
  readonly anchor: HTMLElement;
  readonly folded: boolean;
  readonly busy: boolean;
  readonly onFold: () => void;
  readonly onClose: () => void;
  readonly fallbackFocus: RefObject<HTMLButtonElement | null>;
  readonly initialFocus: RefObject<HTMLInputElement | null>;
  readonly returnFocus: RefObject<HTMLElement | null>;
}

function place(panel: HTMLDialogElement, anchor: HTMLElement): void {
  const box = anchor.getBoundingClientRect();
  const gap = 16;
  if (!anchor.isConnected || window.innerWidth < 1024) {
    panel.style.removeProperty('top');
    panel.style.removeProperty('left');
    panel.style.margin = window.innerWidth < 768 ? 'auto 0 0' : 'auto';
    return;
  }
  panel.style.margin = '0';
  const width = panel.offsetWidth;
  const left = box.right + gap + width <= window.innerWidth - gap ? box.right + gap : box.left - gap - width;
  panel.style.left = String(Math.max(gap, Math.min(left, window.innerWidth - width - gap))) + 'px';
  panel.style.top = String(Math.max(gap, Math.min(box.top, window.innerHeight - panel.offsetHeight - gap))) + 'px';
}

export function DraftPanel({
  children,
  labelledBy,
  describedBy,
  anchor,
  folded,
  busy,
  onFold,
  onClose,
  initialFocus,
  fallbackFocus,
  returnFocus,
}: Props): ReactElement {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || folded) return;
    const position = (): void => {
      place(panel, anchor);
    };
    position();
    const observer = new ResizeObserver(position);
    observer.observe(panel);
    window.addEventListener('resize', position);
    return (): void => {
      observer.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [anchor, folded]);
  useLayoutEffect(() => {
    const panel = ref.current;
    if (!panel || folded) return;
    panel.scrollTop = 0;
    (initialFocus.current ?? fallbackFocus.current)?.focus({ preventScroll: true });
  }, [folded, initialFocus, fallbackFocus]);
  useLayoutEffect(() => {
    const key = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && !event.defaultPrevented && !busy && !document.querySelector('dialog:modal')) {
        event.preventDefault();
        onClose();
        returnFocus.current?.focus();
      }
    };
    const outside = (event: PointerEvent): void => {
      if (
        busy ||
        folded ||
        event.button !== 0 ||
        !(event.target instanceof Element) ||
        ref.current?.contains(event.target) ||
        event.target.closest('dialog,[data-part="selected-slot"]')
      )
        return;
      if (!event.target.closest('button:not([data-slot]),a,input,select,textarea,[tabindex]:not([tabindex="-1"])'))
        event.preventDefault();
      onFold();
      returnFocus.current?.focus({ preventScroll: true });
    };
    document.addEventListener('keydown', key);
    document.addEventListener('pointerdown', outside);
    return (): void => {
      document.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', outside);
    };
  }, [folded, busy, onFold, onClose, returnFocus]);
  return createPortal(
    <dialog
      ref={ref}
      open={!folded}
      data-lesson-draft=""
      aria-busy={busy}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      className="fixed inset-y-0 z-50 m-0 max-h-[calc(100dvh-2rem)] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border bg-surface p-4 text-text shadow-raised max-tablet:inset-x-0! max-tablet:top-auto! max-tablet:max-h-[88dvh] max-tablet:w-full max-tablet:max-w-full dark:border-border-strong"
    >
      {children}
    </dialog>,
    document.body,
  );
}
