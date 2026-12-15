import { type ReactElement, type ReactNode, useEffect } from 'react';

import { useScheduler } from '../../app/clock.ts';
import type { Scheduler } from '../../lib/api/session.ts';

export const hintDelay = 700;

function control(target: EventTarget | null): HTMLElement | null {
  return target instanceof Element ? target.closest<HTMLElement>('[data-hint]') : null;
}

function hintText(anchor: HTMLElement): string {
  const hint = anchor.dataset.hint;
  return hint === undefined || hint === '' ? (anchor.getAttribute('aria-label') ?? '') : hint;
}

function display(anchor: HTMLElement): HTMLSpanElement {
  const tip = document.createElement('span');
  tip.dataset.tooltip = '';
  tip.setAttribute('aria-hidden', 'true');
  tip.popover = 'manual';
  tip.className =
    'fixed inset-auto z-50 m-0 w-max max-w-[min(20rem,calc(100vw-2rem))] overflow-visible border-0 bg-transparent p-0 text-small text-bg [overflow-wrap:anywhere]';
  const label = document.createElement('span');
  label.className = 'block rounded-sm bg-text px-2 py-1';
  label.dir = 'auto';
  label.textContent = hintText(anchor);
  tip.append(label);
  const wrapped = anchor.hasAttribute('data-hint-wrapper');
  const host = wrapped ? anchor : (anchor.closest('dialog') ?? document.body);
  host.append(tip);
  if (typeof tip.showPopover === 'function') tip.showPopover();
  position(anchor, tip);
  return tip;
}

function position(anchor: HTMLElement, tip: HTMLElement): void {
  tip.style.paddingBlock = '0';
  const box = anchor.getBoundingClientRect();
  const { width, height } = tip.getBoundingClientRect();
  const above = box.bottom + height + 12 > window.innerHeight && box.top > height + 12;
  tip.style.left = String(Math.max(8, Math.min(box.left, document.documentElement.clientWidth - width - 8))) + 'px';
  tip.style.paddingBlock = above ? '0 4px' : '4px 0';
  tip.style.top = String(above ? box.top - height - 4 : box.bottom) + 'px';
}

function listen(scheduler: Scheduler): () => void {
  let anchor: HTMLElement | null = null;
  let tip: HTMLSpanElement | null = null;
  let timer: (() => void) | undefined;
  let pressed = false;
  let keyboardFocus = false;
  let releaseTimer: (() => void) | undefined;
  const observer = new MutationObserver(() => {
    if (
      anchor !== null &&
      (!anchor.isConnected || anchor.getClientRects().length === 0 || hintText(anchor) !== tip?.textContent)
    )
      hide();
  });
  function hide(): void {
    timer?.();
    observer.disconnect();
    tip?.remove();
    tip = null;
    anchor = null;
    keyboardFocus = false;
  }
  function show(): void {
    if (anchor === null || !anchor.isConnected || !hintText(anchor)) return;
    tip = display(anchor);
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(anchor, { attributes: true, attributeFilter: ['data-hint', 'aria-label', 'hidden'] });
  }
  function enter(event: PointerEvent): void {
    if (
      event.pointerType !== 'mouse' ||
      event.buttons !== 0 ||
      (event.target instanceof Node && tip?.contains(event.target))
    )
      return;
    const next = control(event.target);
    if (next === null || next === anchor || next === control(event.relatedTarget)) return;
    hide();
    anchor = next;
    timer = scheduler.schedule(hintDelay, show);
  }
  function leave(event: PointerEvent): void {
    if (
      anchor === null ||
      !(event.target instanceof Node) ||
      !(anchor.contains(event.target) || tip?.contains(event.target))
    )
      return;
    if (keyboardFocus) return;
    const to = event.relatedTarget;
    if (to instanceof Node && (anchor.contains(to) || tip?.contains(to))) return;
    hide();
  }
  function focus(event: FocusEvent): void {
    const next = control(event.target);
    hide();
    if (next !== null && !pressed) {
      anchor = next;
      keyboardFocus = true;
      show();
    }
  }
  function release(): void {
    releaseTimer?.();
    releaseTimer = scheduler.schedule(0, () => {
      pressed = false;
    });
  }
  function press(): void {
    releaseTimer?.();
    pressed = true;
    hide();
  }
  function key(event: KeyboardEvent): void {
    pressed = false;
    if (event.key !== 'Escape' || anchor === null) return;
    if (tip !== null) {
      event.preventDefault();
      event.stopPropagation();
    }
    hide();
  }
  const controller = new AbortController();
  const options = { capture: true, signal: controller.signal };
  document.addEventListener('pointerover', enter, options);
  document.addEventListener('pointerout', leave, options);
  document.addEventListener('pointerdown', press, options);
  document.addEventListener('pointerup', release, options);
  document.addEventListener('pointercancel', release, options);
  document.addEventListener('click', hide, options);
  document.addEventListener('focusin', focus, options);
  document.addEventListener('focusout', hide, options);
  document.addEventListener('keydown', key, options);
  document.addEventListener(
    'scroll',
    () => {
      if (keyboardFocus && anchor !== null && tip !== null && anchor.contains(document.activeElement)) {
        const box = anchor.getBoundingClientRect();
        if (box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth) {
          position(anchor, tip);
          return;
        }
      }
      if (tip !== null || !anchor?.matches(':hover')) hide();
    },
    options,
  );
  window.addEventListener('resize', hide, options);
  window.addEventListener('blur', hide, { signal: controller.signal });
  return () => {
    controller.abort();
    releaseTimer?.();
    hide();
  };
}

let users = 0;
let stop: (() => void) | undefined;

function useHints(): void {
  const scheduler = useScheduler();
  useEffect(() => {
    stop ??= listen(scheduler);
    users++;
    return (): void => {
      if (--users === 0) {
        stop?.();
        stop = undefined;
      }
    };
  }, [scheduler]);
}

export function ActionHints(): null {
  useHints();
  return null;
}

export function Tooltip({ text, children }: { readonly text: string; readonly children: ReactNode }): ReactElement {
  useHints();
  return (
    <span data-hint-wrapper="" data-hint={text} className="relative inline-flex shrink-0">
      {children}
    </span>
  );
}
