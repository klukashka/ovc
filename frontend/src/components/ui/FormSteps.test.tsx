import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { FormStep } from './FormSteps.tsx';

afterEach(() => {
  cleanup();
});

function stepMark(region: HTMLElement): Element | null {
  return region.querySelector('[data-step-mark]');
}

describe('FormStep', () => {
  test('an open step names its region by its heading and shows its number', () => {
    render(
      <FormStep number={2} title="Who" complete={false} doneText=", done">
        <p>Fields</p>
      </FormStep>,
    );

    const region = screen.getByRole('region', { name: 'Who' });
    expect(stepMark(region)?.getAttribute('data-step-mark')).toBe('open');
    expect(stepMark(region)?.textContent).toBe('2');
  });

  test('a complete step shows the check instead of its number and its name ends with the done text', () => {
    render(
      <FormStep number={2} title="Who" complete doneText=", done">
        <p>Fields</p>
      </FormStep>,
    );

    const region = screen.getByRole('region', { name: 'Who, done' });
    expect(stepMark(region)?.getAttribute('data-step-mark')).toBe('complete');
    expect(stepMark(region)?.querySelector('svg')).not.toBeNull();
    expect(stepMark(region)?.textContent).toBe('');
  });
});
