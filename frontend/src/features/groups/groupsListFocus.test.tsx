import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import type { RouteHandle } from '../../app/handles.ts';
import { type ApiClient, ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { groupsKey } from './api.ts';
import { GroupsPage } from './GroupsPage.tsx';
import { groupsTexts as englishGroupsTexts } from './texts.en.ts';
import { groupsTexts as russianGroupsTexts } from './texts.ru.ts';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const tutorEmail = 'pavel@example.org';
const password = 'a long password';

interface ShownGroups {
  readonly client: ApiClient;
  readonly queries: QueryClient;
  readonly ids: ReadonlyMap<string, string>;
}

async function showGroups(names: readonly string[]): Promise<ShownGroups> {
  const firstName = names[0];
  if (firstName === undefined) {
    throw new Error('showGroups needs at least one group name');
  }
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor-1', name: 'Pavel', email: tutorEmail, password });
  const ids = new Map(names.map((name) => [name, server.seedGroup(tutorEmail, { name, members: [] }).groupId]));
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(tutorEmail, password);
  const client = createApiClient(origin, session.authorizedFetch);
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { groups: englishGroupsTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { groups: russianGroupsTexts }, true, true);
  const queries = new QueryClient();
  const router = createMemoryRouter(
    [{ path: '/groups', element: <GroupsPage />, handle: { title: 'page.groups' } satisfies RouteHandle }],
    { initialEntries: ['/groups'] },
  );
  render(
    <SessionContext value={session}>
      <ApiClientContext value={client}>
        <QueryClientProvider client={queries}>
          <I18nextProvider i18n={i18n}>
            <main>
              <RouterProvider router={router} />
            </main>
          </I18nextProvider>
        </QueryClientProvider>
      </ApiClientContext>
    </SessionContext>,
  );
  await screen.findByRole('link', { name: firstName });
  return { client, queries, ids };
}

function search(text: string): void {
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: text } });
}

async function renameElsewhereAndRefetch(shown: ShownGroups, from: string, to: string): Promise<void> {
  const id = shown.ids.get(from);
  if (id === undefined) {
    throw new Error(`no group named ${from} was seeded`);
  }
  await shown.client.PATCH('/api/v1/groups/{id}', {
    params: { path: { id } },
    body: { name: to },
  });
  await act(async () => {
    await shown.queries.invalidateQueries({ queryKey: groupsKey });
  });
}

describe('the Groups list keeps focus when a live refetch removes the focused row', () => {
  test('focus moves to the row that took the removed row’s place', async () => {
    const shown = await showGroups(['Evening algebra', 'Algebra club', 'Chemistry']);
    search('algebra');
    screen.getByRole('link', { name: 'Evening algebra' }).focus();

    await renameElsewhereAndRefetch(shown, 'Evening algebra', 'Evening chemistry');

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Algebra club' }));
    });
  });

  test('when the last shown row goes, focus moves to the page heading', async () => {
    const shown = await showGroups(['Evening algebra', 'Chemistry']);
    search('algebra');
    screen.getByRole('link', { name: 'Evening algebra' }).focus();

    await renameElsewhereAndRefetch(shown, 'Evening algebra', 'Evening physics');

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
  });
});
