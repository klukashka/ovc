import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

import { focusIsLost } from './LoadState.tsx';

export const rowKeyAttribute = 'data-row';

interface FocusedRow {
  readonly key: string;
  readonly keys: readonly string[];
  readonly element: Element;
  readonly target: Element | null;
  readonly inDialog: boolean;
}

const replacementsOfRemovedRows = new WeakMap<Element, () => HTMLElement | null>();

export function replacementOfRemovedRow(target: HTMLElement): HTMLElement | null {
  const row = target.closest(`[${rowKeyAttribute}]`);
  if (row === null || row.isConnected) {
    return null;
  }
  return replacementsOfRemovedRows.get(row)?.() ?? null;
}

function inDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog[open]') !== null;
}

export function pageHeading(): HTMLElement | null {
  return document.querySelector<HTMLElement>('main h1');
}

function rowOf(target: EventTarget | null, list: HTMLElement | null): Element | null {
  if (!(target instanceof Element) || list?.contains(target) !== true) {
    return null;
  }
  return target.closest(`[${rowKeyAttribute}]`);
}

export function nameLinkOfRow(control: HTMLElement, rowLinkSelector: string): HTMLElement | null {
  return control.closest(`[${rowKeyAttribute}]`)?.querySelector<HTMLElement>(rowLinkSelector) ?? null;
}

export function useFocusAfterRemovedControl<T extends HTMLElement>(
  target: (removed: T) => HTMLElement | null,
): RefObject<T | null> {
  const control = useRef<T | null>(null);
  const latestTarget = useRef(target);

  useEffect(() => {
    latestTarget.current = target;
  });

  useLayoutEffect(
    () => (): void => {
      const removed = control.current;
      if (removed === null || document.activeElement !== removed) {
        return;
      }
      const next = latestTarget.current(removed);
      queueMicrotask(() => {
        if (next?.isConnected === true && focusIsLost()) {
          next.focus();
        }
      });
    },
    [],
  );

  return control;
}

function renderedWithin(element: HTMLElement, row: HTMLElement): boolean {
  for (let node: HTMLElement | null = element; node !== null && node !== row; node = node.parentElement) {
    if (getComputedStyle(node).display === 'none') {
      return false;
    }
  }
  return true;
}

function firstRenderedIn(row: HTMLElement | null, selector: string): HTMLElement | null {
  if (row === null) {
    return null;
  }
  return (
    Array.from(row.querySelectorAll<HTMLElement>(selector)).find((element) => renderedWithin(element, row)) ?? null
  );
}

export function useFocusAfterRemovedRow(
  listRef: RefObject<HTMLElement | null>,
  keys: readonly string[],
  focusSelector: string | null,
  heading: RefObject<HTMLElement | null> | null = null,
  paused = false,
  keepPlainRowFocus = false,
  afterLastRemoved?: () => HTMLElement | null,
): void {
  const focused = useRef<FocusedRow | null>(null);
  const currentKeys = useRef<readonly string[]>([]);
  const joinedKeys = keys.join('\n');

  useLayoutEffect(() => {
    const track = (target: EventTarget | null): boolean => {
      const row = rowOf(target, listRef.current);
      const key = row?.getAttribute(rowKeyAttribute) ?? null;
      if (row === null || key === null) {
        return false;
      }
      focused.current = {
        key,
        keys: currentKeys.current,
        element: row,
        target: target instanceof Element ? target : null,
        inDialog: false,
      };
      return true;
    };
    const follow = (event: FocusEvent): void => {
      if (track(event.target)) {
        return;
      }
      const origin = focused.current;
      focused.current = origin !== null && inDialog(event.target) ? { ...origin, inDialog: true } : null;
    };
    document.addEventListener('focusin', follow);
    track(document.activeElement);
    return (): void => {
      document.removeEventListener('focusin', follow);
    };
  }, [listRef]);

  useEffect(
    () => (): void => {
      if (focused.current === null) {
        return;
      }
      focused.current = null;
      queueMicrotask(() => {
        if (focusIsLost()) {
          pageHeading()?.focus();
        }
      });
    },
    [],
  );

  useLayoutEffect(() => {
    const row = focused.current;
    const present = joinedKeys.split('\n');
    currentKeys.current = present;
    if (row === null) {
      return;
    }
    if (present.includes(row.key)) {
      focused.current = { ...row, keys: present };
      if (keepPlainRowFocus && !paused && row.target?.isConnected === false && focusIsLost()) {
        const rows = listRef.current?.querySelectorAll<HTMLElement>(`:scope > [${rowKeyAttribute}]`);
        rows?.[present.indexOf(row.key)]?.focus();
      }
      return;
    }
    focused.current = null;
    if (paused) {
      return;
    }
    const before = row.keys.slice(0, row.keys.indexOf(row.key)).filter((key) => present.includes(key)).length;
    const replacementInList = (): HTMLElement | null => {
      const rows = listRef.current?.querySelectorAll<HTMLElement>(`:scope > [${rowKeyAttribute}]`);
      const replacement = rows?.[before] ?? rows?.[before - 1] ?? null;
      const inRow = focusSelector === null ? replacement : firstRenderedIn(replacement, focusSelector);
      return inRow ?? (keepPlainRowFocus ? replacement : null) ?? afterLastRemoved?.() ?? heading?.current ?? null;
    };
    if (row.inDialog && document.querySelector('dialog[open]') !== null) {
      replacementsOfRemovedRows.set(row.element, replacementInList);
      return;
    }
    if (!focusIsLost()) {
      return;
    }
    const target = replacementInList() ?? pageHeading();
    target?.focus();
  });
}
