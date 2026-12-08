import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, render, screen } from '@testing-library/react';
import { type ReactElement, useEffect, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { StudentCardDetail, StudentCardSummary } from './api.ts';
import { CardTiles } from './CardTiles.tsx';
import { studentCardTexts } from './cardTexts.ru.ts';
import { studentInvitationTexts } from './invitationTexts.ru.ts';
import { studentListTexts } from './listTexts.ru.ts';
import { StudentRow } from './StudentsPage.tsx';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';

const liveLesson = {
  id: '00000000-0000-4000-8000-000000000040',
  title: 'Урок',
  starts_at: '2026-11-03T15:00:00Z',
  ends_at: '2026-11-03T16:00:00Z',
  status: 'live' as const,
  took_place: true,
  moved: false,
  timezone: 'Europe/Moscow',
  audience: { kind: 'one_to_one' as const, label: 'Анна', label_kind: null, colour: 'moss' as const },
  tutor: null,
};

const account = { name: 'Анна Петрова', email: 'anna@example.org', avatar_id: null, email_confirmed: true };

const endedCard: StudentCardDetail = {
  id: '00000000-0000-4000-8000-000000000010',
  state: 'active',
  display_name: 'Анна',
  email: 'anna@example.org',
  email_erased: false,
  account,
  groups: [],
  notes: '',
  invitation: null,
  linked_at: '2026-10-25T15:00:00Z',
  ended_at: null,
  ended_by: null,
  created_at: '2026-10-24T15:00:00Z',
  next_lessons: [],
  channel_id: '00000000-0000-4000-8000-000000000030',
  open_assignments: 0,
  awaiting_review: 0,
};

const liveCard: StudentCardDetail = { ...endedCard, current_lesson: liveLesson };

const endedSummary: StudentCardSummary = {
  id: '00000000-0000-4000-8000-000000000011',
  state: 'active',
  display_name: 'Борис',
  email: 'boris@example.org',
  email_erased: false,
  account: { ...account, name: 'Борис', email: 'boris@example.org' },
  groups: [],
  linked_at: '2026-10-25T15:00:00Z',
  ended_at: null,
  ended_by: null,
  created_at: '2026-10-24T15:00:00Z',
  next_lesson: null,
  open_assignments: 0,
};

const liveSummary: StudentCardSummary = { ...endedSummary, current_lesson: liveLesson };

interface LiveChange {
  readonly register: (end: () => void) => void;
  readonly end: () => void;
}

function liveChange(): LiveChange {
  let ending = (): void => undefined;
  return {
    register: (end): void => {
      ending = end;
    },
    end: (): void => {
      ending();
    },
  };
}

function EndingLesson({
  change,
  live,
  ended,
}: {
  readonly change: LiveChange;
  readonly live: ReactElement;
  readonly ended: ReactElement;
}): ReactElement {
  const [isLive, setLive] = useState(true);
  useEffect(() => {
    change.register(() => {
      setLive(false);
    });
  }, [change]);
  return (
    <main>
      <h1 tabIndex={-1}>Ученик</h1>
      {isLive ? live : ended}
    </main>
  );
}

async function show(element: ReactElement): Promise<void> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor-1', name: 'Мария', email: 'maria@example.org', password: 'a long password' });
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn('maria@example.org', 'a long password');
  const i18n = await createI18n('ru');
  i18n.addResourceBundle(
    'ru',
    'translation',
    { studentCard: studentCardTexts, studentList: studentListTexts, studentInvitation: studentInvitationTexts },
    true,
    true,
  );
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: ['/students'] });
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

async function endLesson(change: LiveChange): Promise<void> {
  await act(async () => {
    change.end();
    await Promise.resolve();
  });
}

function rowTable(card: StudentCardSummary): ReactElement {
  return (
    <table>
      <tbody>
        <StudentRow card={card} />
      </tbody>
    </table>
  );
}

describe('focus after a live refetch removes a focused Open lesson', () => {
  test('in a Students row that stays, focus moves to the row’s name link', async () => {
    const change = liveChange();
    await show(<EndingLesson change={change} live={rowTable(liveSummary)} ended={rowTable(endedSummary)} />);
    screen.getByRole('link', { name: 'Открыть урок' }).focus();

    await endLesson(change);

    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Борис' }));
  });

  test('on the student card’s lesson tile, focus moves to the card’s heading', async () => {
    const change = liveChange();
    await show(
      <EndingLesson change={change} live={<CardTiles card={liveCard} />} ended={<CardTiles card={endedCard} />} />,
    );
    screen.getByRole('link', { name: 'Открыть урок' }).focus();

    await endLesson(change);

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Ученик' }));
  });

  test('an Open lesson that loses focus before it is removed leaves focus where it went', async () => {
    const change = liveChange();
    await show(<EndingLesson change={change} live={rowTable(liveSummary)} ended={rowTable(endedSummary)} />);
    screen.getByRole('link', { name: 'Открыть урок' }).focus();
    screen.getByRole('heading', { level: 1, name: 'Ученик' }).focus();

    await endLesson(change);

    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Ученик' }));
  });
});
