import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { eventually } from '../../lib/eventually.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { AccountSettingsPage } from './AccountSettingsPage.tsx';
import { settingsTexts as englishSettingsTexts } from './settingsTexts.en.ts';
import { settingsTexts as russianSettingsTexts } from './settingsTexts.ru.ts';

const origin = 'https://ovc.example';

afterEach(() => {
  cleanup();
});

test('a refused Account save focuses its alert and keeps the chosen values', async () => {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'account-1', name: 'A person', email: 'person@example.org', password: 'a long password' });
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn('person@example.org', 'a long password');
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('en', 'translation', { settings: englishSettingsTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { settings: russianSettingsTexts }, true, true);
  const router = createMemoryRouter([{ path: '*', element: <AccountSettingsPage /> }], {
    initialEntries: ['/settings/account'],
  });
  await act(async () => {
    render(
      <SessionContext value={session}>
        <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
          <QueryClientProvider client={new QueryClient()}>
            <I18nextProvider i18n={i18n}>
              <RouterProvider router={router} />
            </I18nextProvider>
          </QueryClientProvider>
        </ApiClientContext>
      </SessionContext>,
    );
    await Promise.resolve();
  });
  const theme = await screen.findByRole('combobox', { name: 'Тема' });
  const timezone = screen.getByRole('combobox', { name: 'Часовой пояс' });
  await act(async () => {
    fireEvent.change(theme, { target: { value: 'dark' } });
    fireEvent.change(timezone, { target: { value: 'Asia/Tokyo' } });
    await Promise.resolve();
  });
  server.failNextAccountRead();

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));
    await Promise.resolve();
  });

  const alert = await screen.findByRole('alert');
  await eventually(() => {
    expect(document.activeElement).toBe(alert);
  });
  expect(theme instanceof HTMLSelectElement && theme.value).toBe('dark');
  expect(timezone instanceof HTMLSelectElement && timezone.value).toBe('Asia/Tokyo');
  const stored = await createApiClient(origin, session.authorizedFetch).GET('/api/v1/users/me');
  expect(stored.data?.theme).toBe('system');
  expect(stored.data?.timezone).toBe('Europe/Moscow');
});
