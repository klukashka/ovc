import { type ReactElement, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

import { focusHeadingIfLost, focusIsLost } from './LoadState.tsx';
import { replacementOfRemovedRow } from './liveRows.ts';

const phoneDialogClass =
  'max-tablet:h-dvh max-tablet:max-h-none max-tablet:w-full max-tablet:max-w-none max-tablet:rounded-none max-tablet:border-0 max-tablet:p-4';

export const dialogClass = `m-auto w-full max-w-md rounded-lg border border-border bg-surface p-6 text-text shadow-raised backdrop:bg-scrim dark:border-border-strong dark:shadow-none ${phoneDialogClass}`;

const wideDialogClass = `m-auto w-full max-w-5xl rounded-lg border border-border bg-surface p-6 text-text shadow-raised backdrop:bg-scrim dark:border-border-strong dark:shadow-none ${phoneDialogClass}`;

const sideDialogClass =
  'fixed my-0 me-0 ms-auto h-dvh max-h-none w-[520px] max-w-full overflow-hidden border-s border-border bg-surface p-0 text-text shadow-raised backdrop:bg-scrim dark:border-border-strong dark:shadow-none max-tablet:w-full max-tablet:border-0';

const anchoredDialogClass = `fixed m-auto max-h-[calc(100dvh-2rem)] w-quick-create max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border bg-surface p-4 text-text shadow-raised backdrop:bg-scrim data-anchored:backdrop:bg-transparent dark:border-border-strong dark:shadow-none ${phoneDialogClass}`;

function outside(element: HTMLDialogElement, x: number, y: number): boolean {
  const box = element.getBoundingClientRect();
  return x < box.left || x > box.right || y < box.top || y > box.bottom;
}

function positionDialog(element: HTMLDialogElement, anchor: HTMLElement): void {
  if (!anchor.isConnected) {
    element.removeAttribute('data-anchored');
    element.style.removeProperty('left');
    element.style.removeProperty('top');
    element.style.removeProperty('margin');
    return;
  }
  const margin = 16;
  const slot = anchor.getBoundingClientRect();
  const box = element.getBoundingClientRect();
  const beside = slot.right + margin;
  const left = beside + box.width <= window.innerWidth - margin ? beside : slot.left - box.width - margin;
  element.setAttribute('data-anchored', '');
  element.style.margin = '0';
  element.style.left = `${String(Math.max(margin, Math.min(left, window.innerWidth - box.width - margin)))}px`;
  element.style.top = `${String(Math.max(margin, Math.min(slot.top, window.innerHeight - box.height - margin)))}px`;
}

function dialogClassFor(anchored: boolean, side: boolean, wide: boolean): string {
  if (anchored) {
    return anchoredDialogClass;
  }
  if (side) {
    return sideDialogClass;
  }
  return wide ? wideDialogClass : dialogClass;
}

export function returnFocusTo(target: HTMLElement | null): void {
  if (target?.isConnected === true) {
    target.focus();
    return;
  }
  const replacement = target === null ? null : replacementOfRemovedRow(target);
  if (replacement !== null && focusIsLost()) {
    replacement.focus();
    return;
  }
  focusHeadingIfLost();
}

export function ModalDialog({
  open,
  busy,
  labelledBy,
  describedBy,
  returnFocus,
  initialFocus,
  wide = false,
  side = false,
  anchor,
  closeOnOutsideClick = false,
  onClose,
  children,
}: {
  readonly open: boolean;
  readonly busy: boolean;
  readonly labelledBy: string;
  readonly describedBy?: string;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly initialFocus?: RefObject<HTMLElement | null>;
  readonly wide?: boolean;
  readonly side?: boolean;
  readonly anchor?: HTMLElement;
  readonly closeOnOutsideClick?: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
}): ReactElement {
  const dialog = useRef<HTMLDialogElement>(null);
  const focusReturnedOnClose = useRef(false);

  useLayoutEffect(() => {
    const element = dialog.current;
    return (): void => {
      if (element?.open === true) {
        element.close();
      }
    };
  }, []);

  useEffect(() => {
    const element = dialog.current;
    if (element === null) {
      return;
    }
    if (open && !element.open) {
      focusReturnedOnClose.current = false;
      element.showModal();
      initialFocus?.current?.focus();
    }
    if (!open && element.open) {
      focusReturnedOnClose.current = true;
      element.close();
      returnFocusTo(returnFocus.current);
    }
  }, [open, returnFocus, initialFocus]);

  useEffect((): (() => void) | undefined => {
    const element = dialog.current;
    if (!open || element === null || anchor === undefined) {
      return undefined;
    }
    const reposition = (): void => {
      positionDialog(element, anchor);
    };
    reposition();
    const observer = new ResizeObserver(reposition);
    observer.observe(element);
    observer.observe(anchor);
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);
    return (): void => {
      observer.disconnect();
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open, anchor]);

  useEffect((): (() => void) | undefined => {
    const element = dialog.current;
    if (!closeOnOutsideClick || element === null) {
      return undefined;
    }
    let startedOutside = false;
    const pressed = (event: PointerEvent): void => {
      startedOutside = event.isPrimary && event.button === 0 && outside(element, event.clientX, event.clientY);
    };
    const cancelled = (): void => {
      startedOutside = false;
    };
    const clicked = (event: MouseEvent): void => {
      const dismiss = startedOutside && event.detail !== 0 && outside(element, event.clientX, event.clientY);
      startedOutside = false;
      if (dismiss && !busy) {
        element.close();
      }
    };
    element.addEventListener('pointerdown', pressed);
    element.addEventListener('pointercancel', cancelled);
    element.addEventListener('click', clicked);
    return (): void => {
      element.removeEventListener('pointerdown', pressed);
      element.removeEventListener('pointercancel', cancelled);
      element.removeEventListener('click', clicked);
    };
  }, [closeOnOutsideClick, busy]);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
        }
      }}
      onClose={() => {
        if (dialog.current?.open === true) {
          return;
        }
        if (busy) {
          dialog.current?.showModal();
          return;
        }
        onClose();
        if (focusReturnedOnClose.current) {
          focusReturnedOnClose.current = false;
          return;
        }
        returnFocusTo(returnFocus.current);
      }}
      className={dialogClassFor(anchor !== undefined, side, wide)}
    >
      {open ? children : null}
    </dialog>
  );
}
