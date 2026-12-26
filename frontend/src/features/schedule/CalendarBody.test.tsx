import { act, cleanup, render, screen } from '@testing-library/react';
import type { i18n as I18n } from 'i18next';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { MediaQueriesContext, fixedMediaQueries } from '../../app/context.ts';
import { manualScheduler } from '../../lib/api/fakeTransport.ts';
import type { Me } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { Calendar, CalendarItem } from './api.ts';
import { type CalendarView, rangeOf } from './calendarTime.ts';
import { CalendarBody } from './SchedulePage.tsx';
import { schedulePageTexts as englishSchedulePageTexts } from './schedulePageTexts.en.ts';
import { schedulePageTexts as russianSchedulePageTexts } from './schedulePageTexts.ru.ts';

afterEach(() => {
  cleanup();
});

async function russianWithScheduleTexts(): Promise<I18n> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('en', 'translation', { schedulePage: englishSchedulePageTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { schedulePage: russianSchedulePageTexts }, true, true);
  return i18n;
}

const tutor: Me = {
  id: '00000000-0000-4000-8000-000000000001',
  role: 'tutor',
  state: 'active',
  name: 'Мария',
  email: 'maria@example.org',
  email_verified: true,
  language: 'ru',
  timezone: 'Europe/Moscow',
  theme: 'light',
  avatar_id: null,
  reclaim_pending: false,
  web_push: null,
};

const lesson: CalendarItem = {
  id: '00000000-0000-4000-8000-000000000002',
  title: 'Урок',
  starts_at: '2026-11-03T15:00:00Z',
  ends_at: '2026-11-03T16:00:00Z',
  status: 'scheduled',
  took_place: false,
  moved: false,
  timezone: 'Europe/Moscow',
  audience: { kind: 'one_to_one', label: 'Анна', label_kind: null, colour: 'moss' },
  tutor: null,
};

async function showOnPhone(calendar: Calendar): Promise<void> {
  const i18n = await russianWithScheduleTexts();
  const range = rangeOf('month', '2026-11-03', 'Europe/Moscow');
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: <CalendarBody calendar={calendar} range={range} me={tutor} today="2026-11-03" onSlot={null} />,
      },
    ],
    { initialEntries: ['/schedule'] },
  );
  await act(async () => {
    render(
      <MediaQueriesContext value={fixedMediaQueries([])}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </MediaQueriesContext>,
    );
    await Promise.resolve();
  });
}

async function showOnComputer(view: CalendarView): Promise<void> {
  const i18n = await russianWithScheduleTexts();
  const scheduler = manualScheduler();
  scheduler.suspend(Date.parse('2026-11-03T15:30:00Z'));
  const range = rangeOf(view, '2026-11-03', 'Europe/Moscow');
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <CalendarBody
            calendar={{ items: [lesson], truncated: false }}
            range={range}
            me={tutor}
            today="2026-11-03"
            onSlot={null}
          />
        ),
      },
    ],
    { initialEntries: ['/schedule'] },
  );
  await act(async () => {
    render(
      <SchedulerContext value={scheduler}>
        <MediaQueriesContext
          value={fixedMediaQueries(['(min-width: 768px)', '(min-width: 1024px) and (pointer: fine)'])}
        >
          <I18nextProvider i18n={i18n}>
            <RouterProvider router={router} />
          </I18nextProvider>
        </MediaQueriesContext>
      </SchedulerContext>,
    );
    await Promise.resolve();
  });
}

describe('calendar body', () => {
  test('the week of today shows the now-line', async () => {
    await showOnComputer('week');

    expect(document.querySelector('[data-part="now-line"]')).not.toBeNull();
  });

  test('the month of today shows no now-line', async () => {
    await showOnComputer('month');

    expect(screen.getByRole('region', { name: 'Уроки месяца' })).toBeDefined();
    expect(document.querySelector('[data-part="now-line"]')).toBeNull();
  });

  test('List of the week of today shows the lessons by day and no now-line', async () => {
    await showOnComputer('list');

    expect(screen.getByRole('region', { name: 'Уроки по дням' })).toBeDefined();
    expect(screen.queryByRole('region', { name: 'Уроки недели' })).toBeNull();
    expect(document.querySelector('[data-part="now-line"]')).toBeNull();
  });

  test('a truncated response shows the notice above the lessons', async () => {
    const calendar: Calendar = { items: [lesson], truncated: true };

    await showOnPhone(calendar);

    const notice = screen.getByText(
      'Показаны только первые 1 000 уроков этого периода. Откройте неделю, чтобы увидеть остальные.',
    );
    const firstLesson = screen.getByRole('link', { name: /Урок/ });
    expect(notice.compareDocumentPosition(firstLesson) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('a month agenda without lessons in that month says so', async () => {
    const lessonBeforeTheMonth = { ...lesson, starts_at: '2026-10-29T15:00:00Z', ends_at: '2026-10-29T16:00:00Z' };
    const calendar: Calendar = { items: [lessonBeforeTheMonth], truncated: false };

    await showOnPhone(calendar);

    expect(screen.getByText('В этом периоде нет уроков')).toBeDefined();
    expect(screen.queryByText(/Показаны только первые/)).toBeNull();
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });
});
