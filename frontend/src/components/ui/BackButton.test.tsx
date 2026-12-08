import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { BackButton } from './BackButton.tsx';

function renderBackButton(onLeave?: () => void): ReturnType<typeof createMemoryRouter> {
  const router = createMemoryRouter(
    [
      {
        path: '/form',
        element: (
          <main>
            <BackButton to="/schedule" label="Back to the schedule" {...(onLeave === undefined ? {} : { onLeave })} />
          </main>
        ),
      },
      { path: '/schedule', element: <h1>Schedule</h1> },
    ],
    { initialEntries: ['/form'] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

afterEach(() => {
  cleanup();
});

describe('BackButton', () => {
  test('renders a link named by its label with a hidden arrow icon', () => {
    renderBackButton();

    const link = screen.getByRole('link', { name: 'Back to the schedule' });

    expect(link.getAttribute('href')).toBe('/schedule');
    expect(link.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });

  test('runs its leave handler instead of navigating when one is given', async () => {
    const leaves: string[] = [];
    const router = renderBackButton(() => {
      leaves.push('left');
    });

    await act(async () => {
      fireEvent.click(screen.getByRole('link', { name: 'Back to the schedule' }));
      await Promise.resolve();
    });

    expect(leaves).toEqual(['left']);
    expect(router.state.location.pathname).toBe('/form');
  });
});
