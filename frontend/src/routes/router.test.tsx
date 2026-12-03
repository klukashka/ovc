import { act, cleanup, render, screen } from '@testing-library/react';
import { type ReactElement, StrictMode, useEffect } from 'react';
import { flushSync } from 'react-dom';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { Redirect } from './effectNavigation.ts';
import { withSynchronousNavigation } from './router.tsx';

afterEach(() => {
  cleanup();
});

class LeftPage {
  mounted = false;

  mount(): () => void {
    this.mounted = true;
    return (): void => {
      this.mounted = false;
    };
  }
}

function LeavingPage({ page }: { readonly page: LeftPage }): ReactElement {
  useEffect(() => page.mount(), [page]);
  return <p>Today</p>;
}

function routerLeaving(page: LeftPage, initialEntries: string[] = ['/today']): ReturnType<typeof createMemoryRouter> {
  return createMemoryRouter(
    [
      { path: '/today', element: <LeavingPage page={page} /> },
      { path: '/review', element: <p>Review</p> },
    ],
    { initialEntries },
  );
}

function routerLeavingBack(page: LeftPage): ReturnType<typeof createMemoryRouter> {
  return routerLeaving(page, ['/review', '/today']);
}

async function mountedWhenTheAddressChanged(
  router: ReturnType<typeof createMemoryRouter>,
  page: LeftPage,
  leave: () => Promise<void>,
): Promise<boolean | undefined> {
  render(<RouterProvider router={router} flushSync={flushSync} />);
  let mountedAtChange: boolean | undefined;
  router.subscribe((state) => {
    mountedAtChange ??= state.location.pathname === '/today' ? undefined : page.mounted;
  });
  await act(async () => {
    await leave();
  });
  return mountedAtChange;
}

describe('client-side navigation', () => {
  test('unmounts the page it leaves in the same task as the address change', async () => {
    const page = new LeftPage();
    const router = withSynchronousNavigation(routerLeaving(page));

    const mountedAtChange = await mountedWhenTheAddressChanged(router, page, () => router.navigate('/review'));

    expect(mountedAtChange).toBe(false);
  });

  test('guards the reason for synchronous navigation: the router alone keeps the left page mounted at the address change', async () => {
    const page = new LeftPage();
    const router = routerLeaving(page);

    const mountedAtChange = await mountedWhenTheAddressChanged(router, page, () => router.navigate('/review'));

    expect(mountedAtChange).toBe(true);
  });

  test('unmounts the page it leaves in the same task as the address change on Back', async () => {
    const page = new LeftPage();
    const router = withSynchronousNavigation(routerLeavingBack(page));

    const mountedAtChange = await mountedWhenTheAddressChanged(router, page, () => router.navigate(-1));

    expect(mountedAtChange).toBe(false);
  });

  test('guards the reason for synchronous Back: the router alone keeps the left page mounted at the address change', async () => {
    const page = new LeftPage();
    const router = routerLeavingBack(page);

    const mountedAtChange = await mountedWhenTheAddressChanged(router, page, () => router.navigate(-1));

    expect(mountedAtChange).toBe(true);
  });
});

function routerRedirecting(): ReturnType<typeof createMemoryRouter> {
  return createMemoryRouter(
    [
      { path: '/today', element: <Redirect to="/review" /> },
      { path: '/review', element: <h1>Review</h1> },
    ],
    { initialEntries: ['/today'] },
  );
}

async function targetShownWhenTheAddressChanged(
  router: ReturnType<typeof createMemoryRouter>,
): Promise<boolean | undefined> {
  let shownAtChange: boolean | undefined;
  render(<RouterProvider router={router} flushSync={flushSync} />);
  router.subscribe((state) => {
    if (state.location.pathname === '/review') {
      shownAtChange ??= screen.queryByRole('heading', { name: 'Review' }) !== null;
    }
  });
  await act(async () => {
    await Promise.resolve();
  });
  return shownAtChange;
}

describe('redirects', () => {
  test('a redirect commits its target page by the time the router reports the new address', async () => {
    const router = withSynchronousNavigation(routerRedirecting());

    const shownAtChange = await targetShownWhenTheAddressChanged(router);

    expect(shownAtChange).toBe(true);
  });

  test('guards the reason: a redirect without the synchronous wrapper leaves its target unrendered at the address change', async () => {
    const router = routerRedirecting();

    const shownAtChange = await targetShownWhenTheAddressChanged(router);

    expect(shownAtChange).toBe(false);
  });

  test('a redirect reaches its target under StrictMode', async () => {
    const router = withSynchronousNavigation(routerRedirecting());

    await act(async () => {
      render(
        <StrictMode>
          <RouterProvider router={router} flushSync={flushSync} />
        </StrictMode>,
      );
      await Promise.resolve();
    });

    expect(router.state.location.pathname).toBe('/review');
    expect(screen.getByRole('heading', { name: 'Review' })).toBeDefined();
  });

  test('a redirect that unmounts before its microtask does not navigate', async () => {
    const router = withSynchronousNavigation(routerRedirecting());
    const { unmount } = render(<RouterProvider router={router} flushSync={flushSync} />);

    await act(async () => {
      unmount();
      await Promise.resolve();
    });

    expect(router.state.location.pathname).toBe('/today');
  });

  test('a redirect the router refuses shows the route error instead of an unhandled rejection', async () => {
    const router = withSynchronousNavigation(
      createMemoryRouter([{ path: '/today', element: <Redirect to="https://example.org/" /> }], {
        initialEntries: ['/today'],
      }),
    );

    await act(async () => {
      render(<RouterProvider router={router} flushSync={flushSync} />);
      await Promise.resolve();
    });

    expect(router.state.location.pathname).toBe('/today');
    expect(screen.getByText('External navigation is not allowed')).toBeDefined();
  });
});
