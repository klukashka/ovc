import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { manualScheduler } from '../../lib/api/fakeTransport.ts';
import { Tooltip } from './Tooltip.tsx';

function renderTooltip(clock = manualScheduler()): HTMLButtonElement {
  render(
    <SchedulerContext value={clock}>
      <Tooltip text="All students">
        <button type="button" aria-label="All students">
          ←
        </button>
      </Tooltip>
    </SchedulerContext>,
  );
  return screen.getByRole('button', { name: 'All students' });
}

function shownTooltip(): Element | null {
  return document.querySelector('[data-tooltip]');
}

afterEach(() => {
  cleanup();
});

describe('Tooltip', () => {
  test('waits for sustained mouse hover and dismisses on activation', () => {
    const clock = manualScheduler();
    const control = renderTooltip(clock);

    fireEvent.pointerOver(control, { pointerType: 'mouse' });
    clock.pass(699);
    const early = shownTooltip();
    clock.pass(1);
    const label = shownTooltip()?.textContent;
    fireEvent.click(control);

    expect(early).toBeNull();
    expect(label).toBe('All students');
    expect(shownTooltip()).toBeNull();
  });

  test('hover starts again when the same anchor returns after the pending hint was skipped', () => {
    const clock = manualScheduler();
    const control = renderTooltip(clock);
    const anchor = control.closest('[data-hint]');
    const host = anchor?.parentElement;
    if (!anchor || !host) throw new Error('Missing tooltip wrapper');
    const focused = document.activeElement;

    fireEvent.pointerOver(control, { pointerType: 'mouse' });
    clock.pass(699);
    anchor.remove();
    clock.pass(1);
    host.append(anchor);
    fireEvent.pointerOver(control, { pointerType: 'mouse' });
    clock.pass(699);
    const early = shownTooltip();
    clock.pass(1);

    expect(early).toBeNull();
    expect(shownTooltip()?.textContent).toBe('All students');
    expect(document.activeElement).toBe(focused);
    expect(clock.pendingDelays()).toEqual([]);
  });

  test('a quick pass does not leave a pending hint', () => {
    const clock = manualScheduler();
    const control = renderTooltip(clock);

    fireEvent.pointerOver(control, { pointerType: 'mouse' });
    fireEvent.pointerOut(control, { pointerType: 'mouse' });
    clock.pass(700);

    expect(shownTooltip()).toBeNull();
    expect(clock.pendingDelays()).toEqual([]);
  });

  test.each([false, true])(
    'pointer activation can move focus without a hint (release timer elapsed: %s)',
    (elapsed) => {
      const clock = manualScheduler();
      const control = renderTooltip(clock);
      render(
        <button type="button" data-hint="Next">
          Next
        </button>,
      );
      const next = screen.getByRole('button', { name: 'Next' });

      fireEvent.pointerDown(control, { pointerType: 'mouse' });
      control.focus();
      fireEvent.pointerUp(control, { pointerType: 'mouse' });
      if (elapsed) clock.pass(0);
      fireEvent.click(control, { detail: 1 });
      next.focus();

      expect(shownTooltip()).toBeNull();
    },
  );

  test('shows its text when its control takes keyboard focus', () => {
    const control = renderTooltip();

    act(() => {
      control.focus();
    });

    expect(shownTooltip()?.textContent).toBe('All students');
  });

  test('stays hidden when a pointer press focuses its control', () => {
    const control = renderTooltip();

    act(() => {
      fireEvent.pointerDown(control, { pointerType: 'touch' });
      control.focus();
    });

    expect(shownTooltip()).toBeNull();
  });

  test('hides on Escape and leaves focus on its control', () => {
    const control = renderTooltip();
    act(() => {
      control.focus();
    });

    fireEvent.keyDown(control, { key: 'Escape' });

    expect(shownTooltip()).toBeNull();
    expect(document.activeElement).toBe(control);
  });

  test('hides when its control loses focus', () => {
    const control = renderTooltip();
    act(() => {
      control.focus();
    });

    act(() => {
      control.blur();
    });

    expect(shownTooltip()).toBeNull();
  });
});
