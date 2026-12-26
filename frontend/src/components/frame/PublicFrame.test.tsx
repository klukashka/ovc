import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import {
  type MediaQueries,
  MediaQueriesContext,
  PreferencesContext,
  fixedMediaQueries,
  wideLayoutQuery,
} from '../../app/context.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { type FakeAccountSeed, FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { memoryPreferenceStore } from '../../lib/preferences/store.ts';
import { WelcomePage } from '../../features/welcome/WelcomePage.tsx';
import { PublicFrame } from './PublicFrame.tsx';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';

const firstAccount: FakeAccountSeed = {
  id: '00000000-0000-4000-8000-000000000071',
  name: 'Первая',
  email: 'first@example.org',
  password: 'a long password',
  role: 'student',
};

const secondAccount: FakeAccountSeed = {
  id: '00000000-0000-4000-8000-000000000072',
  name: 'Вторая',
  email: 'second@example.org',
  password: 'another long password',
  role: 'student',
};

interface ShownFrame {
  readonly server: FakeAuthServer;
  readonly session: Session;
}

function switchableMediaQueries(matching: readonly string[]): {
  readonly queries: MediaQueries;
  readonly match: (next: readonly string[]) => void;
} {
  let current = matching;
  const listeners = new Set<() => void>();
  return {
    queries: (query) => ({
      subscribe: (onChange) => {
        listeners.add(onChange);
        return (): void => {
          listeners.delete(onChange);
        };
      },
      snapshot: () => current.includes(query),
    }),
    match: (next): void => {
      current = next;
      for (const listener of listeners) listener();
    },
  };
}

async function showPublicFrame(
  account: 'signedIn' | 'signedOut' = 'signedIn',
  queries: MediaQueries = fixedMediaQueries([]),
  welcome = false,
): Promise<ShownFrame> {
  const server = new FakeAuthServer();
  server.addAccount(firstAccount);
  server.addAccount(secondAccount);
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  if (account === 'signedIn') {
    await session.signIn(firstAccount.email, firstAccount.password);
  }
  const i18n = await createI18n('ru');
  const router = createMemoryRouter(
    [
      { path: '/', element: <PublicFrame />, children: [{ index: true, element: <WelcomePage /> }] },
      { path: '/privacy', element: <PublicFrame /> },
    ],
    { initialEntries: [welcome ? '/' : '/privacy'] },
  );
  render(
    <MediaQueriesContext value={queries}>
      <PreferencesContext value={memoryPreferenceStore()}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <I18nextProvider i18n={i18n}>
              <RouterProvider router={router} />
            </I18nextProvider>
          </ApiClientContext>
        </SessionContext>
      </PreferencesContext>
    </MediaQueriesContext>,
  );
  screen.getByRole('button', { name: 'English' });
  return { server, session };
}

async function choose(name: string): Promise<void> {
  act(() => {
    screen.getByRole('button', { name }).click();
  });
  await waitFor(() => {
    expect(screen.getByRole('button', { name }).getAttribute('aria-pressed')).toBe('true');
  });
}

async function queueTwoChoicesWithTheFirstHeld(shown: ShownFrame): Promise<() => void> {
  const writes = shown.server.pauseAccountWrites();
  await choose('English');
  await writes.received;
  await choose('Русский');
  return writes.resume;
}

async function releaseAndAwaitTheAnswer(shown: ShownFrame, releaseFirst: () => void): Promise<void> {
  releaseFirst();
  await waitFor(() => {
    expect(shown.server.accountWritesAnswered).toBe(1);
  });
}

async function chooseAndAwaitTheWrite(shown: ShownFrame, name: string, writes: number): Promise<void> {
  await choose(name);
  await waitFor(() => {
    expect(shown.server.accountWrites).toHaveLength(writes);
  });
}

function signedInAccount(session: Session): string | null {
  const state = session.snapshot();
  return state.kind === 'signedIn' ? state.me.id : null;
}

describe('PublicFrame theme switch', () => {
  test('only the wide Welcome header links to tour sections', async () => {
    const media = switchableMediaQueries([wideLayoutQuery]);
    await showPublicFrame('signedOut', media.queries, true);
    const nav = await screen.findByRole('navigation', { name: 'Разделы страницы' });
    const banner = nav.closest('header');
    if (banner === null) throw new Error('The section links must be in the public header');
    const header = within(banner);
    const links = [...nav.querySelectorAll('a')].map((link) => link.getAttribute('href'));
    header.getByRole('link', { name: 'Возможности' }).focus();

    act(() => {
      media.match([]);
    });

    expect(links).toEqual(['#example', '#tools', '#start', '#faq']);
    expect(document.activeElement).toBe(header.getByRole('link', { name: 'OVC' }));
    expect(header.queryByRole('navigation', { name: 'Разделы страницы' })).toBeNull();
    expect(header.getByRole('link', { name: 'Создать аккаунт' }).getAttribute('href')).toBe('/signup');
  });

  test('the sign-in link keeps focus when it moves across the switches', async () => {
    const media = switchableMediaQueries([wideLayoutQuery]);
    await showPublicFrame('signedOut', media.queries);
    const signIn = (): HTMLElement => screen.getByRole('link', { name: 'Войти' });
    signIn().focus();
    act(() => {
      media.match([]);
    });
    expect(document.activeElement).toBe(signIn());
    act(() => {
      media.match([wideLayoutQuery]);
    });
    expect(document.activeElement).toBe(signIn());
  });

  test('the theme switch is absent while someone is signed in', async () => {
    await showPublicFrame();

    expect(screen.queryByRole('group', { name: 'Тема' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Язык' })).not.toBeNull();
  });

  test.each([
    ['narrowing below 1024 px', [wideLayoutQuery], []],
    ['widening to 1024 px', [], [wideLayoutQuery]],
  ] as const)('%s keeps focus on the same header control', async (_crossing, before, after) => {
    const media = switchableMediaQueries(before);
    await showPublicFrame('signedOut', media.queries);
    within(screen.getByRole('group', { name: 'Тема' }))
      .getByRole('button')
      .focus();

    act(() => {
      media.match(after);
    });

    expect(document.activeElement).toBe(within(screen.getByRole('group', { name: 'Тема' })).getByRole('button'));
  });

  test('a crossing after focus left the header for the page leaves focus on the page', async () => {
    const media = switchableMediaQueries([wideLayoutQuery]);
    await showPublicFrame('signedOut', media.queries);
    const theme = within(screen.getByRole('group', { name: 'Тема' })).getByRole('button');
    theme.focus();
    theme.blur();

    act(() => {
      media.match([]);
    });

    expect(document.activeElement).toBe(document.body);
  });
});

describe('PublicFrame language saves', () => {
  test('a choice queued before another account is adopted is never saved for either account', async () => {
    const shown = await showPublicFrame();
    const releaseFirst = await queueTwoChoicesWithTheFirstHeld(shown);
    const secondToken: unknown = await (
      await shown.server.transport().login(secondAccount.email, secondAccount.password)
    ).json();

    await act(async () => {
      await shown.session.adopt(secondToken);
    });
    await releaseAndAwaitTheAnswer(shown, releaseFirst);
    await chooseAndAwaitTheWrite(shown, 'English', 2);

    expect(shown.server.accountWrites).toEqual([
      { accountId: firstAccount.id, language: 'en' },
      { accountId: secondAccount.id, language: 'en' },
    ]);
    expect(signedInAccount(shown.session)).toBe(secondAccount.id);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a choice queued before a sign-out is never saved, even after the next sign-in', async () => {
    const shown = await showPublicFrame();
    const releaseFirst = await queueTwoChoicesWithTheFirstHeld(shown);

    await act(async () => {
      await shown.session.signOut();
      await shown.session.signIn(secondAccount.email, secondAccount.password);
    });
    await releaseAndAwaitTheAnswer(shown, releaseFirst);
    await chooseAndAwaitTheWrite(shown, 'English', 2);

    expect(shown.server.accountWrites).toEqual([
      { accountId: firstAccount.id, language: 'en' },
      { accountId: secondAccount.id, language: 'en' },
    ]);
    expect(signedInAccount(shown.session)).toBe(secondAccount.id);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
