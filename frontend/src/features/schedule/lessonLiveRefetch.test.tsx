import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { MediaQueriesContext, fixedMediaQueries } from '../../app/context.ts';
import { liveRefetch } from '../../app/liveRefetch.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { RealtimeEvent } from '../../lib/realtime/client.ts';
import { type LessonView, fetchLesson } from './api.ts';
import { LessonPage } from './LessonPage.tsx';
import { lessonPageTexts as englishLessonPageTexts } from './lessonPageTexts.en.ts';
import { lessonPageTexts as russianLessonPageTexts } from './lessonPageTexts.ru.ts';
import { RoomTabContext } from './roomTab.ts';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const password = 'a long password';
const tutorEmail = 'maria@example.org';
const otherLesson = '00000000-0000-4000-8000-000000000099';

const lessonDetail: LessonView = {
  id: '00000000-0000-4000-8000-000000000021',
  title: 'Разговорная практика',
  description: null,
  starts_at: '2026-11-09T15:00:00Z',
  ends_at: '2026-11-09T16:00:00Z',
  duration_minutes: 60,
  status: 'scheduled',
  took_place: false,
  timezone: 'Europe/Moscow',
  series_id: null,
  series: null,
  version: 1,
  cancelled_at: null,
  private_note: '',
  other_timezone: null,
  audience: { kind: 'one_to_one', label: 'Анна', label_kind: null, colour: 'moss', members: [] },
  tutor: null,
  channel_id: null,
  room_open: false,
  embed_allowed: false,
  materials: [],
  issues: [],
};

interface ShownLesson {
  readonly router: ReturnType<typeof createMemoryRouter>;
  readonly session: Session;
  readonly client: ReturnType<typeof createApiClient>;
  readonly unmount: () => void;
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
  readonly queryClient: QueryClient;
  readonly deliver: (event: RealtimeEvent) => Promise<void>;
}

async function showLesson(changes: Partial<LessonView> = {}): Promise<ShownLesson> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor-1', name: 'Мария', email: tutorEmail, password, role: 'tutor' });
  server.addLesson({ ...lessonDetail, ...changes }, [tutorEmail]);
  const scheduler = manualScheduler();
  scheduler.suspend(Date.parse(lessonDetail.starts_at) - 86_400_000);
  const session = new Session({ origin, transport: server.transport(), locks: memoryLocks(), scheduler });
  await session.signIn(tutorEmail, password);
  const client = createApiClient(origin, session.authorizedFetch);
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('en', 'translation', { lessonPage: englishLessonPageTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { lessonPage: russianLessonPageTexts }, true, true);
  const queryClient = new QueryClient();
  const refetch = liveRefetch(queryClient, scheduler);
  const router = createMemoryRouter(
    [
      {
        path: '/away',
        element: <main>Other page</main>,
      },
      {
        path: '/lessons/:lessonId',
        element: (
          <main>
            <LessonPage />
          </main>
        ),
      },
    ],
    { initialEntries: [`/lessons/${lessonDetail.id}`] },
  );
  const { unmount } = render(
    <MediaQueriesContext value={fixedMediaQueries(['(min-width: 768px)'])}>
      <SchedulerContext value={scheduler}>
        <RoomTabContext value={() => null}>
          <SessionContext value={session}>
            <ApiClientContext value={client}>
              <QueryClientProvider client={queryClient}>
                <I18nextProvider i18n={i18n}>
                  <RouterProvider router={router} />
                </I18nextProvider>
              </QueryClientProvider>
            </ApiClientContext>
          </SessionContext>
        </RoomTabContext>
      </SchedulerContext>
    </MediaQueriesContext>,
  );
  await screen.findByRole('heading', { level: 1, name: 'Разговорная практика' });
  return {
    router,
    session,
    client,
    unmount,
    server,
    scheduler,
    queryClient,
    deliver: async (event): Promise<void> => {
      act(() => {
        refetch(event);
      });
      await waitFor(() => {
        expect(queryClient.isFetching()).toBe(0);
      });
    },
  };
}

describe('the lesson page under homework frames', () => {
  test('refetches for a frame that names its lesson', async () => {
    const shown = await showLesson();
    const readsBefore = shown.server.lessonReads(lessonDetail.id);

    await shown.deliver({ kind: 'entity', entity: 'issue', id: 'issue-1', lessonIds: [otherLesson, lessonDetail.id] });

    expect(shown.server.lessonReads(lessonDetail.id)).toBe(readsBefore + 1);
  });

  test('ignores homework frames that name another lesson or none', async () => {
    const shown = await showLesson();
    const readsBefore = shown.server.lessonReads(lessonDetail.id);

    await shown.deliver({ kind: 'entity', entity: 'issue', id: 'issue-1', lessonIds: [otherLesson] });
    await shown.deliver({ kind: 'entity', entity: 'submission', id: 'submission-1', issueId: 'issue-1' });
    await shown.deliver({ kind: 'entity', entity: 'submission', id: 'submission-2' });

    expect(shown.server.lessonReads(lessonDetail.id)).toBe(readsBefore);
  });
});

const noteField = { name: 'Заметки и план' };

describe('private lesson notes', () => {
  test('returning while the first request is pending keeps only the latest edit', async () => {
    const shown = await showLesson();
    const held = shown.server.pauseLessonWrites();
    const field = screen.getByRole('textbox', noteField);
    fireEvent.change(field, { target: { value: 'First' } });
    fireEvent.blur(field);
    await held.received;
    fireEvent.change(field, { target: { value: 'Second' } });
    fireEvent.blur(field);
    await act(async () => {
      await shown.router.navigate('/away');
    });
    await act(async () => {
      await shown.router.navigate('/lessons/' + lessonDetail.id);
    });
    const reopened = await screen.findByDisplayValue('Second');
    fireEvent.change(reopened, { target: { value: 'Final' } });
    fireEvent.blur(reopened);

    held.resume();

    await screen.findByText('Сохранено.');
    expect((await fetchLesson(shown.client, lessonDetail.id)).private_note).toBe('Final');
  });

  test('returning after a failed write restores the draft and allows retry', async () => {
    const shown = await showLesson();
    const field = screen.getByRole('textbox', noteField);
    const held = shown.server.pauseLessonWrites();
    shown.server.refuseNextLessonWrite(429, 'rate_limited', 60);
    fireEvent.change(field, { target: { value: 'Retry draft' } });
    fireEvent.blur(field);
    await held.received;
    await act(async () => {
      await shown.router.navigate('/away');
    });
    held.resume();
    await act(async () => {
      await shown.router.navigate('/lessons/' + lessonDetail.id);
    });
    const retry = await screen.findByRole('button', { name: 'Повторить' });

    fireEvent.click(retry);

    await screen.findByText('Сохранено.');
    expect((await fetchLesson(shown.client, lessonDetail.id)).private_note).toBe('Retry draft');
  });

  test.each([true, false])(
    'a queued blur save survives navigation only within the same session (%s)',
    async (endSession) => {
      const shown = await showLesson();
      const field = screen.getByRole('textbox', noteField);
      const held = shown.server.pauseLessonWrites();
      fireEvent.change(field, { target: { value: 'First' } });
      fireEvent.blur(field);
      await held.received;
      fireEvent.change(field, { target: { value: 'Last' } });
      fireEvent.blur(field);
      shown.unmount();
      if (endSession) shown.session.endRevoked('signedOut');

      if (endSession) await shown.session.signIn(tutorEmail, password);
      await act(async () => {
        held.resume();
        await Promise.resolve();
      });
      await waitFor(async () => {
        const saved = await fetchLesson(shown.client, lessonDetail.id);
        expect(saved.private_note).toBe(endSession ? 'First' : 'Last');
      });
    },
  );

  test.each(['removed_student', 'former_student'] as const)('a past lesson of a %s has no editor', async (kind) => {
    const audience = { ...lessonDetail.audience, label: null, label_kind: kind };

    await showLesson({ status: 'ended', audience, private_note: 'Stale note' });
    expect(screen.queryByText('Stale note')).toBeNull();

    expect(screen.getByRole('heading', noteField)).toBeTruthy();
    expect(screen.queryByRole('textbox', noteField)).toBeNull();
  });

  test('a saved note on a cancelled lesson appears as literal text', async () => {
    const note = '<b>x</b>';

    await showLesson({ private_note: note, status: 'cancelled' });

    expect(screen.getByDisplayValue(note)).toBe(screen.getByRole('textbox', noteField));
    expect(screen.getByRole('region', noteField).querySelector('b')).toBeNull();
  });

  test('discarding the card removes the focused editor and moves focus to the lesson heading', async () => {
    const shown = await showLesson();
    screen.getByRole('textbox', noteField).focus();
    shown.server.changeLesson(lessonDetail.id, {
      audience: { ...lessonDetail.audience, label: null, label_kind: 'removed_student' },
    });

    await shown.deliver({ kind: 'entity', entity: 'lesson', id: lessonDetail.id });

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
    expect(screen.queryByRole('textbox', noteField)).toBeNull();
  });

  test('a late write response cannot repopulate a discarded card', async () => {
    const shown = await showLesson();
    const held = shown.server.pauseLessonWrites();
    const field = screen.getByRole('textbox', noteField);
    fireEvent.change(field, { target: { value: 'Old text' } });
    fireEvent.blur(field);
    await held.received;
    const key = ['lesson', lessonDetail.id];
    const discarded: LessonView = {
      ...lessonDetail,
      audience: { ...lessonDetail.audience, label: null, label_kind: 'former_student' },
    };
    act(() => {
      shown.queryClient.setQueryData(key, discarded);
    });
    await waitFor(() => {
      expect(screen.queryByRole('textbox', noteField)).toBeNull();
    });
    const reads = shown.server.lessonReads(lessonDetail.id);
    const observed: string[] = [];
    const unsubscribe = shown.queryClient.getQueryCache().subscribe(() => {
      const item = shown.queryClient.getQueryData<LessonView>(key);
      if (item?.audience.label_kind === 'former_student' && item.private_note) observed.push(item.private_note);
    });

    held.resume();

    await waitFor(() => {
      expect(shown.server.lessonReads(lessonDetail.id)).toBeGreaterThan(reads);
    });
    unsubscribe();
    expect(observed).toEqual([]);
  });

  test('typing schedules a save after one second', async () => {
    const { scheduler } = await showLesson();
    const field = screen.getByRole('textbox', noteField);

    fireEvent.change(field, { target: { value: 'Черновик' } });

    expect(scheduler.pendingDelays()).toContain(1000);
  });

  test('blur saves without advancing the scheduler', async () => {
    await showLesson();
    const field = screen.getByRole('textbox', noteField);
    fireEvent.change(field, { target: { value: 'План' } });

    fireEvent.blur(field);

    expect(await screen.findByText('Сохранено.')).toBeTruthy();
  });

  test.each(['editing', 'saving', 'failed'] as const)(
    'an independent refetch preserves the note while %s',
    async (state) => {
      const shown = await showLesson();
      const field = screen.getByRole('textbox', noteField);
      const held = state === 'saving' ? shown.server.pauseLessonWrites() : null;
      if (state === 'failed') shown.server.refuseNextLessonWrite(429, 'rate_limited', 60);
      fireEvent.change(field, { target: { value: 'Черновик' } });
      if (state !== 'editing') fireEvent.blur(field);
      if (held !== null) await held.received;
      if (state === 'failed') await screen.findByText('Не сохранено.');
      shown.server.changeLesson(lessonDetail.id, { private_note: 'Другая версия', title: 'Новая тема' });

      await shown.deliver({ kind: 'entity', entity: 'lesson', id: lessonDetail.id });

      try {
        await screen.findByRole('heading', { name: 'Новая тема' });
        expect(screen.getByDisplayValue('Черновик')).toBe(field);
      } finally {
        held?.resume();
        if (held !== null) await screen.findByText('Сохранено.');
      }
    },
  );
});
