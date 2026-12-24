import { type DOMAttributes, type PointerEvent, useEffect, useRef, useState } from 'react';

import { type LocalDate, daysBetween } from '../../lib/time/localDates.ts';
import { dayMinutes } from './calendarTime.ts';
import { atMinute, draggedSlot, type RangeGesture, type SelectedSlot } from './lessonRange.ts';
import { defaultDurationMinutes } from './lessonCreate.ts';
import { lessonDurationLimits } from './api.ts';

interface Drag {
  readonly pointer: number;
  readonly gesture: RangeGesture;
  readonly origin: LocalDate;
  readonly anchor: number;
  readonly slot: SelectedSlot;
  readonly element: HTMLElement;
  readonly x: number;
  readonly y: number;
  moved: boolean;
  clientX: number;
  clientY: number;
  frame: number;
  edgeSince: number | null;
}

export type SlotChosen = (slot: SelectedSlot, element: HTMLElement) => void;

function minuteAt(grid: HTMLElement, x: number, y: number): number {
  const columns = Array.from(grid.querySelectorAll<HTMLElement>('[data-day]'));
  const column = columns.find((item) => x < item.getBoundingClientRect().right) ?? columns.at(-1);
  const bounds = grid.getBoundingClientRect();
  const step = lessonDurationLimits.step;
  const fraction = Math.min(1, Math.max(0, (y - bounds.top) / bounds.height));
  const index = column === undefined ? 0 : columns.indexOf(column);
  return index * dayMinutes + Math.round((fraction * dayMinutes) / step) * step;
}

export function useRangeDrag(
  origin: LocalDate | undefined,
  selected: SelectedSlot | undefined,
  onSlot: SlotChosen | null,
  zone: string,
): { preview: SelectedSlot | null; handlers: DOMAttributes<HTMLDivElement> } {
  const drag = useRef<Drag | null>(null);
  const [preview, setPreview] = useState<SelectedSlot | null>(null);
  useEffect(
    () => () => {
      if (drag.current !== null) cancelAnimationFrame(drag.current.frame);
      drag.current = null;
    },
    [],
  );

  function begin(event: PointerEvent<HTMLDivElement>): void {
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      !onSlot ||
      !origin ||
      drag.current ||
      !(event.target instanceof HTMLElement)
    )
      return;
    const element = event.target.closest<HTMLElement>('[data-slot],[data-part="selected-slot"]');
    if (!element) return;
    const panel = document.querySelector('dialog[data-lesson-draft][open]');
    if (panel?.getAttribute('aria-busy') === 'true' || (selected && element.hasAttribute('data-slot'))) return;
    const grid = event.currentTarget;
    const gesture = element.hasAttribute('data-slot')
      ? 'select'
      : event.target.dataset.edge === 'start'
        ? 'start'
        : event.target.dataset.edge === 'end'
          ? 'end'
          : 'move';
    const anchor = minuteAt(grid, event.clientX, event.clientY);
    const slot =
      gesture === 'select' || !selected
        ? { ...atMinute(origin, anchor), durationMinutes: defaultDurationMinutes }
        : selected;
    drag.current = {
      pointer: event.pointerId,
      origin,
      gesture,
      slot,
      anchor,
      element,
      x: event.clientX,
      y: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      moved: false,
      frame: 0,
      edgeSince: null,
    };
    grid.setPointerCapture(event.pointerId);
  }

  function value(grid: HTMLElement, state: Drag): SelectedSlot {
    return draggedSlot(
      state.origin,
      state.slot,
      state.gesture,
      state.anchor,
      minuteAt(grid, state.clientX, state.clientY),
      zone,
    );
  }

  function pan(grid: HTMLElement, state: Drag): void {
    const scroller = grid.parentElement;
    if (!scroller || drag.current !== state) return;
    const box = scroller.getBoundingClientRect();
    const before = scroller.scrollTop;
    const direction = state.clientY < box.top + 18 ? -1 : state.clientY > box.bottom - 18 ? 1 : 0;
    if (direction === 0) state.edgeSince = null;
    else if (state.edgeSince === null) state.edgeSince = performance.now();
    else if (performance.now() - state.edgeSince >= 250) scroller.scrollTop += direction * 6;
    if (scroller.scrollTop !== before) setPreview(value(grid, state));
    state.frame = requestAnimationFrame(() => {
      pan(grid, state);
    });
  }

  function move(event: PointerEvent<HTMLDivElement>): void {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointer) return;
    state.clientX = event.clientX;
    state.clientY = event.clientY;
    if (!state.moved) {
      if (Math.hypot(state.x - event.clientX, state.y - event.clientY) < 4) return;
      state.moved = true;
      pan(event.currentTarget, state);
    }
    setPreview(value(event.currentTarget, state));
  }

  function finish(event: PointerEvent<HTMLDivElement>): void {
    const state = drag.current;
    if (!state || event.pointerId !== state.pointer) return;
    cancelAnimationFrame(state.frame);
    drag.current = null;
    setPreview(null);
    if (event.type !== 'pointerup' || origin !== state.origin || !onSlot) return;
    const next = state.moved ? value(event.currentTarget, state) : state.slot;
    const column = event.currentTarget.querySelectorAll<HTMLElement>('[data-day]')[daysBetween(origin, next.date)];
    const anchor = column?.querySelector<HTMLElement>(
      '[data-slot="' +
        next.date +
        'T' +
        next.start.slice(0, 3) +
        (Number(next.start.slice(3)) < 30 ? '00' : '30') +
        '"]',
    );
    onSlot(next, anchor ?? state.element);
  }

  return {
    preview,
    handlers: {
      onPointerDown: begin,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}
