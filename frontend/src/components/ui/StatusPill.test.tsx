import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { CheckIcon } from './icons.tsx';
import { StatusPill } from './StatusPill.tsx';

afterEach(() => {
  cleanup();
});

describe('StatusPill', () => {
  test('a pill with a description shows its word, hides its icon and gives its description to assistive technology', () => {
    const { container } = render(
      <StatusPill tone="success" icon={<CheckIcon />} label="Ready" description="Ready to issue" />,
    );

    const pill = container.querySelector('[data-status-pill="success"]');
    expect(pill?.getAttribute('title')).toBe('Ready to issue');
    expect(pill?.querySelector('svg')?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getByText('Ready').getAttribute('aria-hidden')).toBe('true');
    expect(screen.getByText('Ready to issue').className).toBe('sr-only');
  });
});
