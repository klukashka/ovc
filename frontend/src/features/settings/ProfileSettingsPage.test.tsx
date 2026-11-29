import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { type Me, Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { eventually } from '../../lib/eventually.ts';
import { ProfileSettingsPage } from './ProfileSettingsPage.tsx';
import { settingsTexts as englishSettingsTexts } from './settingsTexts.en.ts';
import { settingsTexts as russianSettingsTexts } from './settingsTexts.ru.ts';

const origin = 'https://ovc.example';

async function signedInAs(role: Me['role'], server = new FakeAuthServer(), avatarId?: string): Promise<Session> {
  server.addAccount({
    id: 'account-1',
    name: 'A person',
    email: 'person@example.org',
    password: 'a long password',
    role,
    ...(avatarId === undefined ? {} : { avatarId }),
  });
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn('person@example.org', 'a long password');
  return session;
}

async function show(session: Session): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('en', 'translation', { settings: englishSettingsTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { settings: russianSettingsTexts }, true, true);
  const router = createMemoryRouter([{ path: '*', element: <ProfileSettingsPage /> }], {
    initialEntries: ['/settings/profile'],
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
}

afterEach(() => {
  for (const dialog of document.querySelectorAll('dialog[open]')) {
    dialog.removeAttribute('open');
  }
  cleanup();
});

describe('the profile settings', () => {
  test('a refused photo removal shows its alert inside the dialog with focus and keeps the avatar', async () => {
    const server = new FakeAuthServer();
    const session = await signedInAs('tutor', server, 'avatar-1');
    await show(session);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Действия с фото' }));
      await Promise.resolve();
    });
    const dialog = document.querySelector('dialog');
    if (dialog === null) {
      throw new Error('the photo dialog is missing');
    }
    dialog.setAttribute('open', '');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Удалить фото' }));
      await Promise.resolve();
    });
    server.failNextAccountRead();

    await act(async () => {
      fireEvent.click(within(dialog).getByRole('button', { name: 'Удалить фото' }));
      await Promise.resolve();
    });

    const alert = await within(dialog).findByRole('alert');
    await eventually(() => {
      expect(document.activeElement).toBe(alert);
    });
    expect(within(dialog).getByRole('heading', { name: 'Удалить фото?' })).toBeDefined();
    expect(screen.getByRole('img', { name: 'Фото: A person' }).getAttribute('src')).toBe('/api/v1/avatars/avatar-1');
    const stored = await createApiClient(origin, session.authorizedFetch).GET('/api/v1/users/me');
    expect(stored.data?.avatar_id).toBe('avatar-1');
  });
  test('a tutor edits the name, the bio and the subjects', async () => {
    const session = await signedInAs('tutor');

    await show(session);

    expect(screen.getByLabelText('Имя')).toBeDefined();
    expect(screen.getByLabelText('О себе')).toBeDefined();
    expect(screen.getByLabelText('Предметы')).toBeDefined();
  });

  test('a student edits only the name', async () => {
    const session = await signedInAs('student');

    await show(session);

    expect(screen.getByLabelText('Имя')).toBeDefined();
    expect(screen.queryByLabelText('О себе')).toBeNull();
    expect(screen.queryByLabelText('Предметы')).toBeNull();
  });
});
