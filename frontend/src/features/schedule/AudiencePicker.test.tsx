import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { AudiencePicker, searchDelayMilliseconds } from './AudiencePicker.tsx';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';

function studentSearches(server: FakeAuthServer, start: number): (string | null)[] {
  return server.sentAddresses
    .slice(start)
    .filter((address) => address.pathname === '/api/v1/students')
    .map((address) => address.searchParams.get('q'));
}

async function showPicker(
  server: FakeAuthServer,
  scheduler: ManualScheduler,
  purpose: 'lesson' | 'assignment' = 'lesson',
): Promise<number> {
  server.addAccount({ id: 'tutor-1', name: 'Мария', email: 'maria@example.org', password: 'a long password' });
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn('maria@example.org', 'a long password');
  const client = createApiClient(origin, session.authorizedFetch);
  await client.POST('/api/v1/students', { body: { display_name: 'Вера' } });
  const start = server.sentAddresses.length;
  const i18n = await createI18n('ru');
  render(
    <SchedulerContext value={scheduler}>
      <SessionContext value={session}>
        <ApiClientContext value={client}>
          <QueryClientProvider client={new QueryClient()}>
            <I18nextProvider i18n={i18n}>
              <AudiencePicker
                purpose={purpose}
                chosen={null}
                preselected={null}
                searchField={createRef<HTMLInputElement>()}
                changeButton={createRef<HTMLButtonElement>()}
                error={undefined}
                onChoose={() => undefined}
                onClear={() => undefined}
              />
            </I18nextProvider>
          </QueryClientProvider>
        </ApiClientContext>
      </SessionContext>
    </SchedulerContext>,
  );
  await waitFor(() => {
    expect(studentSearches(server, start)).toEqual([null]);
  });
  return start;
}

describe('the audience picker search', () => {
  test('the lesson picker explains who sees an invitation-only lesson', async () => {
    const server = new FakeAuthServer();

    await showPicker(server, manualScheduler(), 'lesson');

    const row = await screen.findByRole('button', { name: 'Вера' });
    expect(row.getAttribute('aria-describedby')).toBe(screen.getByText('Аккаунта ещё нет: урок видите только вы').id);
  });

  test('the assignment picker excludes invited cards', async () => {
    const server = new FakeAuthServer();

    await showPicker(server, manualScheduler(), 'assignment');

    expect(await screen.findByText('Ничего не найдено')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Вера' })).toBeNull();
  });

  test('a burst of typing sends one search for the settled text', async () => {
    const server = new FakeAuthServer();
    const scheduler = manualScheduler();
    const start = await showPicker(server, scheduler);
    const search = screen.getByLabelText('Поиск ученика или группы');

    for (const typed of ['А', 'Ан', 'Анн', 'Анна']) {
      act(() => {
        fireEvent.change(search, { target: { value: typed } });
      });
    }
    act(() => {
      scheduler.pass(searchDelayMilliseconds);
    });

    await waitFor(() => {
      expect(studentSearches(server, start)).toContain('Анна');
    });
    expect(studentSearches(server, start)).toEqual([null, 'Анна']);
  });
});
