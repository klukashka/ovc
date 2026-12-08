import { type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef } from 'react';

export const liftedItemClass =
  'data-lifted:relative data-lifted:z-20 data-lifted:rounded-lg data-lifted:bg-surface data-lifted:shadow-raised data-lifted:ring-1 data-lifted:ring-border-strong';

export const dropPlaceholderClass =
  'pointer-events-none absolute inset-x-0 rounded-lg border-2 border-dashed border-border-strong';

const liftDistance = 4;
const scrollEdge = 64;
const fastestScrollStep = 24;
const stuckToBottom = 32;
const slideTransition = 'transform 150ms ease';

interface Slot {
  readonly top: number;
  readonly height: number;
}

interface Lift {
  readonly items: readonly HTMLElement[];
  readonly slots: readonly Slot[];
  readonly dragged: HTMLElement;
  readonly draggedSlot: Slot;
  readonly placeholder: HTMLElement;
  readonly from: number;
  readonly shift: number;
  target: number;
}

interface ScrollArea {
  readonly element: HTMLElement | null;
  readonly cover: number;
}

interface Drag {
  readonly list: HTMLElement;
  readonly focused: Element | null;
  readonly handle: HTMLElement;
  readonly pointer: number;
  readonly from: number;
  readonly startClientY: number;
  readonly grabOffset: number;
  clientY: number;
  lift: Lift | null;
  area: ScrollArea | null;
  frame: number | null;
  readonly release: () => void;
}

export interface ReorderDrag {
  readonly listRef: RefObject<HTMLDivElement | null>;
  readonly placeholderRef: RefObject<HTMLDivElement | null>;
  readonly startDrag: (event: ReactPointerEvent<HTMLElement>, index: number) => void;
}

function itemsOf(list: HTMLElement): HTMLElement[] {
  return Array.from(list.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && child.hasAttribute('data-reorder-item'),
  );
}

function scrolls(element: HTMLElement): boolean {
  const overflow = getComputedStyle(element).overflowY;
  return (overflow === 'auto' || overflow === 'scroll') && element.scrollHeight > element.clientHeight;
}

function scrollerOf(list: HTMLElement): HTMLElement | null {
  for (let parent = list.parentElement; parent !== null && parent !== document.body; parent = parent.parentElement) {
    if (scrolls(parent)) {
      return parent;
    }
  }
  return null;
}

function bounds(element: HTMLElement | null): { readonly top: number; readonly bottom: number } {
  if (element === null) {
    return { top: 0, bottom: window.innerHeight };
  }
  const rect = element.getBoundingClientRect();
  return { top: Math.max(0, rect.top), bottom: Math.min(window.innerHeight, rect.bottom) };
}

function pinned(element: Element): boolean {
  const position = getComputedStyle(element).position;
  return position === 'fixed' || position === 'sticky';
}

function coverAt(list: HTMLElement, bottom: number, clientY: number): number {
  const rect = list.getBoundingClientRect();
  let element = document.elementFromPoint(rect.left + rect.width / 2, clientY);
  while (element !== null && element !== document.body) {
    if (!list.contains(element) && pinned(element)) {
      const cover = element.getBoundingClientRect();
      return cover.bottom >= bottom - stuckToBottom ? Math.max(0, bottom - cover.top) : 0;
    }
    element = element.parentElement;
  }
  return 0;
}

function coverAtBottom(list: HTMLElement, bottom: number): number {
  return Math.max(...[1, stuckToBottom / 2, stuckToBottom].map((above) => coverAt(list, bottom, bottom - above)));
}

function scrollAreaOf(list: HTMLElement): ScrollArea {
  const element = scrollerOf(list);
  return { element, cover: coverAtBottom(list, bounds(element).bottom) };
}

function scrollStep(area: ScrollArea, clientY: number): number {
  const { top, bottom } = bounds(area.element);
  const upper = top + scrollEdge - clientY;
  const lower = clientY - (bottom - area.cover - scrollEdge);
  const depth = upper > 0 ? -upper : lower > 0 ? lower : 0;
  if (depth === 0) {
    return 0;
  }
  const speed = Math.ceil((fastestScrollStep * Math.min(Math.abs(depth), scrollEdge)) / scrollEdge);
  return depth < 0 ? -speed : speed;
}

function scrollBy(area: ScrollArea, step: number): boolean {
  const target = area.element ?? document.scrollingElement;
  if (target === null) {
    return false;
  }
  const before = target.scrollTop;
  target.scrollTop = before + step;
  return target.scrollTop !== before;
}

function keepFocus(focused: Element | null): void {
  if (!(focused instanceof HTMLElement) || focused === document.body) {
    return;
  }
  window.requestAnimationFrame(() => {
    if (focused.isConnected && document.activeElement !== focused) {
      focused.focus({ preventScroll: true });
    }
  });
}

function landingIndex(slots: readonly Slot[], from: number, pointer: number): number {
  return slots.filter((slot, index) => index !== from && slot.top + slot.height / 2 < pointer).length;
}

function slotAt(slots: readonly Slot[], index: number): Slot {
  const slot = slots[index];
  if (slot === undefined) {
    throw new Error('a reorder slot index is outside the list');
  }
  return slot;
}

function landingTop(lift: Lift, target: number): number {
  const landing = slotAt(lift.slots, target);
  return target > lift.from ? landing.top + landing.height - lift.draggedSlot.height : landing.top;
}

function offsetOf(index: number, from: number, target: number, shift: number): number {
  if (target > from && index > from && index <= target) {
    return -shift;
  }
  if (target < from && index >= target && index < from) {
    return shift;
  }
  return 0;
}

export function useReorderDrag({
  enabled,
  itemKeys,
  onMove,
}: {
  readonly enabled: boolean;
  readonly itemKeys: readonly string[];
  readonly onMove: (from: number, to: number) => void;
}): ReorderDrag {
  const listRef = useRef<HTMLDivElement | null>(null);
  const placeholderRef = useRef<HTMLDivElement | null>(null);
  const active = useRef<Drag | null>(null);
  const latestMove = useRef(onMove);
  useEffect(() => {
    latestMove.current = onMove;
  });

  useEffect(
    () => (): void => {
      active.current?.release();
    },
    [],
  );

  const keys = itemKeys.join(' ');
  useEffect(() => {
    const drag = active.current;
    if (drag !== null) {
      active.current = null;
      drag.release();
    }
  }, [keys]);

  function restore(lift: Lift): void {
    for (const item of lift.items) {
      item.style.transition = '';
      item.style.transform = '';
      item.removeAttribute('data-lifted');
    }
    lift.placeholder.hidden = true;
  }

  function liftItems(drag: Drag): Lift {
    const placeholder = placeholderRef.current;
    if (placeholder === null) {
      throw new Error('a reorderable list renders no drop placeholder');
    }
    const items = itemsOf(drag.list);
    const top = drag.list.getBoundingClientRect().top;
    const slots = items.map((item) => {
      const rect = item.getBoundingClientRect();
      return { top: rect.top - top, height: rect.height };
    });
    const dragged = items[drag.from];
    if (dragged === undefined) {
      throw new Error('the dragged item left the list before it lifted');
    }
    const draggedSlot = slotAt(slots, drag.from);
    const first = slotAt(slots, 0);
    const second = slots[1];
    const gap = second === undefined ? 0 : Math.max(0, second.top - first.top - first.height);
    dragged.setAttribute('data-lifted', '');
    for (const item of items) {
      item.style.transition = item === dragged ? 'none' : slideTransition;
    }
    placeholder.style.top = `${String(draggedSlot.top)}px`;
    placeholder.style.height = `${String(draggedSlot.height)}px`;
    placeholder.hidden = false;
    return {
      items,
      slots,
      dragged,
      draggedSlot,
      placeholder,
      from: drag.from,
      shift: draggedSlot.height + gap,
      target: drag.from,
    };
  }

  function follow(drag: Drag): void {
    const lift = drag.lift;
    if (lift === null) {
      return;
    }
    const pointer = drag.clientY - drag.list.getBoundingClientRect().top;
    lift.dragged.style.transform = `translateY(${String(pointer - drag.grabOffset - lift.draggedSlot.top)}px)`;
    const target = landingIndex(lift.slots, lift.from, pointer);
    if (target === lift.target) {
      return;
    }
    lift.target = target;
    lift.items.forEach((item, index) => {
      if (index !== lift.from) {
        const offset = offsetOf(index, lift.from, target, lift.shift);
        item.style.transform = offset === 0 ? '' : `translateY(${String(offset)}px)`;
      }
    });
    lift.placeholder.style.top = `${String(landingTop(lift, target))}px`;
  }

  function scrollNearEdges(drag: Drag): void {
    drag.frame = null;
    const area = drag.area;
    if (active.current !== drag || drag.lift === null || area === null) {
      return;
    }
    const step = scrollStep(area, drag.clientY);
    if (step === 0 || !scrollBy(area, step)) {
      return;
    }
    follow(drag);
    drag.frame = window.requestAnimationFrame(() => {
      scrollNearEdges(drag);
    });
  }

  function finish(drag: Drag, commit: boolean): void {
    if (active.current !== drag) {
      return;
    }
    active.current = null;
    drag.release();
    const lift = drag.lift;
    if (lift === null) {
      return;
    }
    restore(lift);
    if (commit && lift.target !== lift.from) {
      latestMove.current(lift.from, lift.target);
      keepFocus(drag.focused);
    }
  }

  function startDrag(event: ReactPointerEvent<HTMLElement>, index: number): void {
    event.preventDefault();
    if (
      !enabled ||
      active.current !== null ||
      !event.isPrimary ||
      (event.pointerType === 'mouse' && event.button !== 0)
    ) {
      return;
    }
    const handle = event.currentTarget;
    const list = listRef.current;
    const item = list === null ? undefined : itemsOf(list)[index];
    if (list === null || item === undefined) {
      throw new Error('a drag started on an item outside its reorderable list');
    }
    const pointer = event.pointerId;
    const grabOffset = event.clientY - item.getBoundingClientRect().top;

    function move(moved: PointerEvent): void {
      if (moved.pointerId !== pointer || active.current !== drag) {
        return;
      }
      drag.clientY = moved.clientY;
      if (drag.lift === null) {
        if (Math.abs(moved.clientY - drag.startClientY) < liftDistance) {
          return;
        }
        drag.area = scrollAreaOf(drag.list);
        drag.lift = liftItems(drag);
        (drag.area.element ?? window).addEventListener('scroll', scrolled, { passive: true });
      }
      follow(drag);
      if (drag.frame === null) {
        drag.frame = window.requestAnimationFrame(() => {
          scrollNearEdges(drag);
        });
      }
    }
    function scrolled(): void {
      if (active.current === drag) {
        follow(drag);
      }
    }
    function up(ended: PointerEvent): void {
      if (ended.pointerId === pointer) {
        finish(drag, true);
      }
    }
    function cancel(cancelled: PointerEvent): void {
      if (cancelled.pointerId === pointer) {
        finish(drag, false);
      }
    }
    function escape(pressed: KeyboardEvent): void {
      if (pressed.key === 'Escape') {
        pressed.preventDefault();
        pressed.stopPropagation();
        finish(drag, false);
      }
    }

    const drag: Drag = {
      list,
      focused: document.activeElement,
      handle,
      pointer,
      from: index,
      startClientY: event.clientY,
      grabOffset,
      clientY: event.clientY,
      lift: null,
      area: null,
      frame: null,
      release: () => {
        handle.removeEventListener('pointermove', move);
        handle.removeEventListener('pointerup', up);
        handle.removeEventListener('pointercancel', cancel);
        handle.removeEventListener('lostpointercapture', cancel);
        document.removeEventListener('keydown', escape, true);
        if (drag.area !== null) {
          (drag.area.element ?? window).removeEventListener('scroll', scrolled);
        }
        if (drag.frame !== null) {
          window.cancelAnimationFrame(drag.frame);
          drag.frame = null;
        }
        if (handle.hasPointerCapture(pointer)) {
          handle.releasePointerCapture(pointer);
        }
        if (drag.lift !== null) {
          restore(drag.lift);
        }
      },
    };
    active.current = drag;
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', cancel);
    handle.addEventListener('lostpointercapture', cancel);
    document.addEventListener('keydown', escape, true);
    handle.setPointerCapture(pointer);
  }

  return { listRef, placeholderRef, startDrag };
}
