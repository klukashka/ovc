import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { type ReactElement, useSyncExternalStore } from 'react';
import { I18nextProvider } from 'react-i18next';
import { Outlet, RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import type { RouteHandle } from '../../app/handles.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { RouteFocus } from '../frame/RouteFocus.tsx';
import { TextsLoadingPage } from './LoadState.tsx';
import { Page } from './Page.tsx';

interface TextsState {
  readonly subscribe: (listener: () => void) => () => void;
  readonly ready: () => boolean;
  readonly arrive: () => void;
}

function textsState(): TextsState {
  let ready = false;
  const listeners = new Set<() => void>();
  return {
    subscribe: (listener): (() => void) => {
      listeners.add(listener);
      return (): void => {
        listeners.delete(listener);
      };
    },
    ready: () => ready,
    arrive: (): void => {
      ready = true;
      listeners.forEach((listener) => {
        listener();
      });
    },
  };
}

function Frame(): ReactElement {
  return (
    <main>
      <Outlet />
    </main>
  );
}

function LoadedGroups(): ReactElement {
  return (
    <Page>
      <p>Loaded groups</p>
    </Page>
  );
}

function GroupsRoute({ texts }: { readonly texts: TextsState }): ReactElement {
  const ready = useSyncExternalStore(texts.subscribe, texts.ready);
  if (!ready) {
    return <TextsLoadingPage texts={{ failed: false, retry: () => undefined }} />;
  }
  return <LoadedGroups />;
}

async function showAt(texts: TextsState, address: string): Promise<ReturnType<typeof createMemoryRouter>> {
  const router = createMemoryRouter(
    [
      {
        element: <RouteFocus />,
        children: [
          {
            element: <Frame />,
            children: [
              { path: '/today', element: <Page />, handle: { title: 'page.today' } satisfies RouteHandle },
              {
                path: '/groups',
                element: <GroupsRoute texts={texts} />,
                handle: { title: 'page.groups' } satisfies RouteHandle,
              },
            ],
          },
        ],
      },
    ],
    { initialEntries: [address] },
  );
  const i18n = await createI18n('en');
  await act(async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>,
    );
    await Promise.resolve();
  });
  return router;
}

afterEach(() => {
  cleanup();
});

describe('the page shown while feature texts load', () => {
  test('its heading hands focus to the loaded page heading when the texts arrive', async () => {
    const texts = textsState();
    const router = await showAt(texts, '/today');
    await act(async () => {
      await router.navigate('/groups');
    });
    const loadingHeading = screen.getByRole('heading', { level: 1, name: 'Groups' });
    await waitFor(() => {
      if (document.activeElement !== loadingHeading) {
        throw new Error('the loading heading has no focus yet');
      }
    });

    await act(async () => {
      texts.arrive();
      await Promise.resolve();
    });

    expect(screen.getByText('Loaded groups')).toBeDefined();
    expect(loadingHeading.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Groups' }));
  });

  test('it leaves focus on the document body on a first visit, when its heading did not have focus', async () => {
    const texts = textsState();
    await showAt(texts, '/groups');

    await act(async () => {
      texts.arrive();
      await Promise.resolve();
    });

    expect(screen.getByText('Loaded groups')).toBeDefined();
    expect(document.activeElement).toBe(document.body);
  });
});
