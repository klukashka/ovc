import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { Tooltip } from './Tooltip.tsx';

function renderTooltip(): HTMLButtonElement {
  render(
    <Tooltip text="All students">
      <button type="button" aria-label="All students">
        ←
      </button>
    </Tooltip>,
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
