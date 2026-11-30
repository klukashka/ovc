import { cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { DeadlineHint } from './parts.tsx';

afterEach((): void => {
  cleanup();
});

test('a deadline 44 hours ahead on the next Moscow date reads tomorrow', async (): Promise<void> => {
  const server = new FakeAuthServer();
  const account = { id: 'student-1', name: 'Anna', email: 'anna@example.org', password: 'a long password' };
  server.addAccount({ ...account, role: 'student' });
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(account.email, account.password);
  const state = session.snapshot();
  if (state.kind !== 'signedIn') {
    throw new Error('the student did not sign in');
  }
  session.updateAccount({ ...state.me, language: 'en' });
  const i18n = await createI18n('en');
  const router = createMemoryRouter(
    [{ path: '/homework', element: <DeadlineHint deadline="2026-11-02T20:00:00Z" now={server.serverNow()} /> }],
    { initialEntries: ['/homework'] },
  );

  render(
    <SessionContext value={session}>
      <I18nextProvider i18n={i18n}>
        <RouterProvider router={router} />
      </I18nextProvider>
    </SessionContext>,
  );

  expect(await screen.findByText('(tomorrow)')).toBeTruthy();
  expect(screen.queryByText('(in 2 days)')).toBeNull();
});
