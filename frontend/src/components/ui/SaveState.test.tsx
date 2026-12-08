import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { SaveState } from './SaveState.tsx';

afterEach(() => {
  cleanup();
});

describe('SaveState', () => {
  test('a saved state announces Saved in a hidden status and shows the cloud icon with Saved as its tooltip', async () => {
    const { container } = render(<SaveState kind="saved" text="Saved" />);

    expect((await screen.findByText('Saved', { selector: '[role="status"]' })).className).toBe('sr-only');
    expect(container.querySelector('[data-save-state="saved"]')?.getAttribute('title')).toBe('Saved');
    expect(container.querySelector('[data-save-state="saved"] svg')).not.toBeNull();
  });

  test('a failed state shows its word in a danger pill with the retry beside it', async () => {
    const { container } = render(
      <SaveState kind="failed" text="Not saved" retry={<button type="button">Retry</button>} />,
    );

    expect(await screen.findByText('Not saved', { selector: '[role="status"]' })).not.toBeNull();
    expect(container.querySelector('[data-status-pill="danger"]')?.textContent).toBe('Not saved');
    expect(screen.getByRole('button', { name: 'Retry' })).not.toBeNull();
  });
});
