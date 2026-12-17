import { type ReactElement, type ReactNode, useEffect } from 'react';

import { useScheduler } from '../../app/clock.ts';
import type { Scheduler } from '../../lib/api/session.ts';

import { lastInputWasKeyboard } from '../frame/inputModality.ts';

const hintDelay = 700;

function rail(anchor: HTMLElement): boolean {
  return anchor.closest('[data-frame-rail]') !== null;
}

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
  if (rail(anchor)) tip.dataset.railTip = '';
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
  if (rail(anchor)) {
    tip.style.left = String(box.right + 1) + 'px';
    tip.style.paddingLeft = '16px';
    tip.classList.add('before:absolute', 'before:inset-y-0', 'before:-left-1', 'before:w-2');
    tip.style.maxWidth = 'min(20rem, ' + String(window.innerWidth - box.right - 9) + 'px)';
    const { height } = tip.getBoundingClientRect();
    tip.style.top =
      String(Math.max(4, Math.min(box.top + (box.height - height) / 2, window.innerHeight - height - 4))) + 'px';
    return;
  }
  const { width, height } = tip.getBoundingClientRect();
  const above = box.bottom + height + 12 > window.innerHeight && box.top > height + 12;
  tip.style.left = String(Math.max(8, Math.min(box.left, document.documentElement.clientWidth - width - 8))) + 'px';
  tip.style.paddingBlock = above ? '0 4px' : '4px 0';
  tip.style.top = String(above ? box.top - height - 4 : box.bottom) + 'px';
}

function listen(scheduler: Scheduler, initial?: { target: Element; started: number; focus: boolean }): () => void {
  let anchor: HTMLElement | null = null;
  let tip: HTMLSpanElement | null = null;
  let timer: (() => void) | undefined;
  let pressed = false;
  let keyboardFocus = false;
  let releaseTimer: (() => void) | undefined;
  let cancelPosition: (() => void) | undefined;
  const observer = new MutationObserver(() => {
    if (
      anchor !== null &&
      (!anchor.isConnected || anchor.getClientRects().length === 0 || hintText(anchor) !== tip?.textContent)
    )
      hide();
  });
  function hide(): void {
    cancelPosition?.();
    timer?.();
    timer = undefined;
    observer.disconnect();
    tip?.remove();
    tip = null;
    anchor = null;
    keyboardFocus = false;
  }
  function show(): void {
    timer = undefined;
    if (anchor === null || !anchor.isConnected || !hintText(anchor)) {
      hide();
      return;
    }
    tip = display(anchor);
    observer.observe(document.body, { childList: true, subtree: true });
    observer.observe(anchor, { attributes: true, attributeFilter: ['data-hint', 'aria-label', 'hidden'] });
  }
  let scrolled = false;
  function enter(event: PointerEvent): void {
    if (
      scrolled ||
      event.pointerType !== 'mouse' ||
      event.buttons !== 0 ||
      (event.target instanceof Node && tip?.contains(event.target))
    )
      return;
    const next = control(event.target);
    if (next && rail(next) && next.getAttribute('aria-expanded') === 'true') return;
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
    if (next !== null && !pressed && (!rail(next) || lastInputWasKeyboard())) {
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
  document.addEventListener(
    'pointermove',
    (event) => {
      if (!scrolled) return;
      scrolled = false;
      if (anchor === null) enter(event);
    },
    options,
  );
  document.addEventListener('pointerover', enter, options);
  document.addEventListener('pointerout', leave, options);
  document.addEventListener('pointerdown', press, options);
  document.addEventListener('pointerup', release, options);
  document.addEventListener('pointercancel', release, options);
  document.addEventListener(
    'click',
    (event) => {
      hide();
      if (event.detail > 0) {
        pressed = true;
        release();
      }
    },
    options,
  );
  document.addEventListener('focusin', focus, options);
  document.addEventListener('focusout', hide, options);
  document.addEventListener('keydown', key, options);
  document.addEventListener(
    'scroll',
    (event) => {
      const scroller = event.target;
      if (anchor && rail(anchor) && scroller !== anchor.closest('[data-frame-scroll]')) return;
      scrolled = scroller instanceof Element && scroller.matches('[data-frame-rail] [data-frame-scroll]:hover');
      if (keyboardFocus && anchor !== null && tip !== null && anchor.contains(document.activeElement)) {
        cancelPosition?.();
        cancelPosition = scheduler.schedule(0, () => {
          if (!anchor || !tip) return;
          const box = anchor.getBoundingClientRect();
          if (box.bottom > 0 && box.top < window.innerHeight && box.right > 0 && box.left < window.innerWidth) {
            position(anchor, tip);
          } else hide();
        });
        return;
      }
      if (scrolled || tip !== null || !anchor?.matches(':hover')) hide();
    },
    options,
  );
  window.addEventListener('resize', hide, options);
  window.addEventListener('blur', hide, { signal: controller.signal });
  const focused = control(document.activeElement);
  if (initial?.focus && focused && focused === initial.target && lastInputWasKeyboard()) {
    keyboardFocus = true;
    anchor = focused;
    show();
  } else if (initial && !initial.focus && initial.target.matches(':hover')) {
    anchor = control(initial.target);
    if (anchor) timer = scheduler.schedule(Math.max(0, hintDelay - (scheduler.wallClock() - initial.started)), show);
  }
  return () => {
    controller.abort();
    releaseTimer?.();
    hide();
  };
}

let users = 0;
let stop: (() => void) | undefined;

export function subscribe(
  scheduler: Scheduler,
  initial?: { target: Element; started: number; focus: boolean },
): () => void {
  stop ??= listen(scheduler, initial);
  users++;
  return (): void => {
    if (--users === 0) {
      stop?.();
      stop = undefined;
    }
  };
}

export function Tooltip({ text, children }: { readonly text: string; readonly children: ReactNode }): ReactElement {
  const scheduler = useScheduler();
  useEffect(() => subscribe(scheduler), [scheduler]);
  return (
    <span data-hint-wrapper="" data-hint={text} className="relative inline-flex shrink-0">
      {children}
    </span>
  );
}
