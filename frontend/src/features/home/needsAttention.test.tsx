import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { type ReactElement, useRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { FollowingQueryClient } from '../../app/queryClient.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { type Me, Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { IssueItem } from '../homework/api.ts';
import type { CalendarItem, LessonDetail } from '../schedule/api.ts';
import { type OpenRoomTab, RoomTabContext } from '../schedule/roomTab.ts';
import { joinRequestTexts as englishJoinRequestTexts } from '../students/joinRequestTexts.en.ts';
import { joinRequestTexts as russianJoinRequestTexts } from '../students/joinRequestTexts.ru.ts';
import type { TutorHome } from './api.ts';
import { LeadLesson, useLeadLesson, useTodayClock } from './LeadLesson.tsx';
import { NeedsAttention } from './NeedsAttention.tsx';
import { homeworkPanelTexts } from './panelTexts.en.ts';
import { RecentUpdates } from './RecentUpdates.tsx';
import { recentUpdateTexts as englishUpdates } from './recentUpdateTexts.en.ts';
import { recentUpdateTexts as russianUpdates } from './recentUpdateTexts.ru.ts';
import { TodayLessons } from './TodayLessons.tsx';

afterEach(cleanup);

const now = Date.parse('2026-11-01T09:00:00Z');
const email = 'tutor@example.org';
const first: CalendarItem = {
  id: '00000000-0000-4000-8000-000000000021',
  title: 'Conversation',
  starts_at: new Date(now).toISOString(),
  ends_at: new Date(now + 3_600_000).toISOString(),
  status: 'scheduled',
  took_place: false,
  moved: false,
  timezone: 'UTC',
  audience: { kind: 'one_to_one', label: 'Anna', label_kind: null, colour: 'moss' },
  tutor: null,
};
const second: CalendarItem = { ...first, id: '00000000-0000-4000-8000-000000000022', title: 'Reading' };
const empty: TutorHome = {
  today_lessons: [],
  today_lessons_count: 0,
  needs_checking: { count: 0, items: [] },
  upcoming_deadlines: { count: 0, items: [] },
  unread_channels: { unread_total: 0, items: [] },
  join_requests: { count: 0, items: [], next_cursor: null },
  recent_updates: [],
  tutor_code: { code: '2222-2222', active: true },
  checklist: { onboarding_dismissed: true, steps: { profile: true, student: true, lesson: true, assignment: true } },
};
const checking: NonNullable<TutorHome['needs_checking']> = {
  count: 4,
  items: ['Anna', 'Anna', 'Boris', 'Clara'].map((name, index) => ({
    submission_id: `submission-${String(index)}`,
    issue_id: 'issue',
    title: 'Assignment',
    student: { display_name: name, relationship_id: `student-${String(index)}` },
    first_submitted_at: '2026-10-30T09:00:00Z',
    submitted_at: '2026-10-31T09:00:00Z',
    late: false,
    has_draft: false,
    issued_before_reclaim: false,
  })),
};
const unread: TutorHome['unread_channels'] = {
  unread_total: 1,
  items: [{ channel_id: 'channel', label: 'Anna', label_kind: null, colour: 'moss', unread_count: 3 }],
};
const request: NonNullable<TutorHome['join_requests']> = {
  count: 1,
  next_cursor: null,
  items: [
    {
      id: 'request',
      created_at: new Date(now).toISOString(),
      expires_at: new Date(now + 86_400_000).toISOString(),
      student: { name: 'Anna', email: 'anna@example.org', avatar_id: null },
    },
  ],
};

function Content({ home, me }: { readonly home: TutorHome; readonly me: Me }): ReactElement {
  const heading = useRef<HTMLHeadingElement>(null);
  const time = useTodayClock(home.today_lessons);
  const lead = useLeadLesson(home.today_lessons, time);
  return (
    <>
      <h1 tabIndex={-1}>Today</h1>
      {lead === undefined ? null : <LeadLesson key={lead.id} lesson={lead} me={me} now={time} />}
      <NeedsAttention
        home={home}
        loadedAt={1}
        heading={heading}
        now={time}
        homeRefetch={{ loadedAt: 1, failedAt: 0, refetch: () => undefined }}
      />
      <TodayLessons lessons={home.today_lessons} me={me} leadId={lead?.id} />
      <RecentUpdates items={home.recent_updates} me={me} now={time} />
    </>
  );
}

interface AttentionSetup {
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
  readonly tabs: readonly { readonly closed: boolean; readonly visited: readonly string[] }[];
  readonly update: (home: TutorHome) => void;
}

function deadline(title: string): IssueItem {
  return {
    id: '00000000-0000-4000-8000-000000000041',
    title,
    audience: { relationship_id: '00000000-0000-4000-8000-000000000031', display_name: 'Anna' },
    lesson_id: null,
    deadline_at: new Date(now + 86_400_000).toISOString(),
    answer_policy: 'after_check',
    status: 'active',
    issued_at: new Date(now).toISOString(),
    withdrawn_at: null,
    has_manual_questions: true,
    max_points: 10,
    version: 1,
    progress: { students: 1, submitted: 0, checked: 0, returned: 0, late: 0, needs_checking: 0 },
  };
}

async function setup(home: TutorHome = empty, preloadJoinRequestTexts = true): Promise<AttentionSetup> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor', email, name: 'Tutor', password: 'a long password', role: 'tutor' });
  for (const item of [first, second]) {
    const detail: LessonDetail = {
      ...item,
      description: null,
      duration_minutes: 60,
      version: 1,
      series_id: null,
      series: null,
      cancelled_at: null,
      private_note: '',
      other_timezone: null,
      audience: { ...item.audience, members: null },
      channel_id: null,
      room_open: false,
      embed_allowed: false,
      materials: [],
    };
    server.addLesson(detail, [email]);
  }
  const scheduler = manualScheduler();
  scheduler.suspend(now);
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler,
  });
  await session.signIn(email, 'a long password');
  const state = session.snapshot();
  if (state.kind !== 'signedIn') {
    throw new Error('the tutor did not sign in');
  }
  const me: Me = { ...state.me, language: 'en', timezone: 'UTC' };
  session.updateAccount(me);
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { homeworkPanels: homeworkPanelTexts }, true, true);
  i18n.addResourceBundle('en', 'translation', { recentUpdates: englishUpdates }, true, true);
  i18n.addResourceBundle('ru', 'translation', { recentUpdates: russianUpdates }, true, true);
  if (preloadJoinRequestTexts) {
    i18n.addResourceBundle('en', 'translation', { joinRequests: englishJoinRequestTexts }, true, true);
    i18n.addResourceBundle('ru', 'translation', { joinRequests: russianJoinRequestTexts }, true, true);
  }
  const queryClient = new FollowingQueryClient();
  const tabs: { closed: boolean; readonly visited: string[] }[] = [];
  const open: OpenRoomTab = () => {
    const tab = { closed: false, visited: [] as string[] };
    tabs.push(tab);
    return {
      close: (): void => {
        tab.closed = true;
      },
      navigate: (url): boolean => {
        tab.visited.push(url);
        return !tab.closed;
      },
    };
  };
  const wrap = (value: TutorHome): ReactElement => (
    <SchedulerContext value={scheduler}>
      <RoomTabContext value={open}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient('https://ovc.example', session.authorizedFetch)}>
            <QueryClientProvider client={queryClient}>
              <I18nextProvider i18n={i18n}>
                <MemoryRouter>
                  <main>
                    <Content home={value} me={me} />
                  </main>
                </MemoryRouter>
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </RoomTabContext>
    </SchedulerContext>
  );
  const view = render(wrap(home));
  return {
    server,
    scheduler,
    tabs,
    update: (value: TutorHome): void => {
      view.rerender(wrap(value));
    },
  };
}

function lead(): HTMLElement {
  return screen.getByRole('region', { name: /^(Lesson now|Next lesson)$/ });
}

function attention(): HTMLElement {
  return screen.getByRole('region', { name: 'In queue' });
}

test('the lead panel falls back to the next lesson of today and shows Room opens at outside the window', async () => {
  await setup({
    ...empty,
    today_lessons: [
      {
        ...first,
        starts_at: new Date(now + 3_600_000).toISOString(),
        ends_at: new Date(now + 7_200_000).toISOString(),
      },
    ],
  });

  const panel = lead();

  expect(panel.textContent).toContain('Room opens at');
  expect(panel.textContent).not.toContain('Starts at 10:00');
  expect(panel.textContent).toContain('10:00');
  expect(within(panel).queryByRole('button')).toBeNull();
});

test('the minutes-left line updates on the scheduler clock', async () => {
  const shown = await setup({ ...empty, today_lessons: [{ ...first, status: 'live' }] });

  act(() => {
    shown.scheduler.pass(60_000);
  });

  expect(lead().textContent).toContain('59 min left');
});

test('the minute update leaves focus where it was', async () => {
  const shown = await setup({ ...empty, today_lessons: [{ ...first, status: 'live' }] });
  const button = within(lead()).getByRole('button');
  button.focus();

  act(() => {
    shown.scheduler.pass(60_000);
  });

  expect(document.activeElement).toBe(button);
  expect(lead().querySelector('[data-part="lesson-status"]')?.textContent).toBe('');
});

test('the checking row aggregates the count, two distinct names and the oldest time', async () => {
  await setup({ ...empty, needs_checking: checking });

  const row = within(attention()).getByRole('link');

  expect(row.textContent).toContain('4 works await checking');
  expect(row.textContent).toContain('from Anna, Boris, …');
  expect(row.textContent).toContain('oldest 2 days ago');
  expect(row.querySelectorAll('bdi')).toHaveLength(2);
});

test('the unread row links to Messages and shows no message preview', async () => {
  await setup({ ...empty, unread_channels: unread });

  const row = within(attention()).getByRole('link');

  expect(row.getAttribute('href')).toBe('/messages');
  expect(row.textContent).toBe('1 unread chatfrom Anna');
});

test('an empty queue has no heading or panel', async () => {
  await setup();

  const block = screen.queryByRole('region', { name: 'In queue' });

  expect(block).toBeNull();
});

test('unavailable sources do not create a queue', async () => {
  await setup({ ...empty, join_requests: null, needs_checking: null, upcoming_deadlines: null });

  const block = screen.queryByRole('region', { name: 'In queue' });

  expect(block).toBeNull();
});

test('the last request leaving moves focus to the first aggregate', async () => {
  const shown = await setup({ ...empty, join_requests: request, unread_channels: unread });
  within(attention()).getByRole('button', { name: 'Accept Anna' }).focus();

  shown.update({ ...empty, unread_channels: unread });

  expect(document.activeElement).toBe(within(attention()).getByRole('link'));
});

test('the last aggregate leaving moves focus to the last request', async () => {
  const shown = await setup({ ...empty, join_requests: request, unread_channels: unread });
  within(attention()).getByRole('link').focus();

  shown.update({ ...empty, join_requests: request });

  expect(document.activeElement).toBe(within(attention()).getByRole('button', { name: 'Accept Anna' }));
});

test('a refetch that removes the last focused attention row moves focus to the heading', async () => {
  const shown = await setup({ ...empty, unread_channels: unread });
  within(attention()).getByRole('link').focus();

  shown.update(empty);

  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
});

test('Needs attention shows its join requests once the join-request texts load, and the rest of the page renders before them', async () => {
  await setup({ ...empty, join_requests: request, unread_channels: unread }, false);
  const pageHeading = screen.getByRole('heading', { level: 1 });
  pageHeading.focus();
  const unreadBefore = within(attention()).queryByRole('link', { name: /1 unread chat/ });
  const acceptBefore = within(attention()).queryByRole('button', { name: 'Accept Anna' });
  const loadingBefore = attention().querySelector('section[aria-busy="true"] [role="status"]');
  const updatesBefore = screen.queryByRole('region', { name: 'Recent updates' });

  const accept = await within(attention()).findByRole('button', { name: 'Accept Anna' });

  expect(unreadBefore).not.toBeNull();
  expect(updatesBefore).not.toBeNull();
  expect(acceptBefore).toBeNull();
  expect(loadingBefore).not.toBeNull();
  expect(accept).toBeTruthy();
  expect(attention().querySelector('section[aria-busy="true"]')).toBeNull();
  expect(document.activeElement).toBe(pageHeading);
});

test('the schedule link keeps focus within the same column when the first lesson appears', async () => {
  const view = await setup(empty);
  const schedule = within(screen.getByRole('region', { name: 'Lessons today' })).getByRole('link', {
    name: 'Open the schedule',
  });
  schedule.focus();

  view.update({ ...empty, today_lessons: [first] });

  expect(document.activeElement).toBe(schedule);
});

test('the agenda shows Moved and Cancelled marks and no second Join for the lead lesson', async () => {
  await setup({
    ...empty,
    today_lessons: [
      { ...first, moved: true },
      { ...second, status: 'cancelled' },
    ],
  });

  const agenda = screen.getByRole('region', { name: 'Lessons today' });

  expect(lead().textContent).toContain('Moved');
  expect(agenda.textContent).toContain('Cancelled');
  expect(within(agenda).queryByRole('button')).toBeNull();
});

test('a scheduled lesson after its start shows Started at its start time', async () => {
  await setup({
    ...empty,
    today_lessons: [{ ...first, starts_at: new Date(now - 60_000).toISOString() }],
  });

  const panel = lead();

  expect(panel.textContent).toContain('Started at 08:59');
});

test('a live lesson after its scheduled end shows Live now without minutes', async () => {
  await setup({
    ...empty,
    today_lessons: [{ ...first, status: 'live', ends_at: new Date(now - 60_000).toISOString() }],
  });

  const panel = lead();

  expect(panel.textContent).toContain('Live now');
  expect(panel.textContent).not.toContain('min left');
});

test('the lead lesson going live is announced once and the minutes are not', async () => {
  const shown = await setup({ ...empty, today_lessons: [first] });

  shown.update({ ...empty, today_lessons: [{ ...first, status: 'live' }] });

  expect(lead().querySelector('[data-part="lesson-status"]')?.textContent).toBe('Live now');
  expect(lead().querySelector('[data-part="lesson-status"]')?.textContent).not.toContain('min');
});

test('a deleted or removed party shows its resolved label and the person glyph, never initials of another field', async () => {
  await setup({
    ...empty,
    today_lessons: [{ ...first, audience: { ...first.audience, label: null, label_kind: 'removed_student' } }],
  });

  const panel = lead();

  expect(panel.textContent).toContain('Removed student');
  expect(panel.querySelector('svg circle')).not.toBeNull();
  expect(panel.textContent).not.toContain('Anna');
});

test('attention rows render markup and a right-to-left override in names and titles as isolated text', async () => {
  const markup = '<b>name</b><img onerror=alert(1)>\u202e';
  const item = checking.items[0];
  if (item === undefined) {
    throw new Error('no checking fixture');
  }
  await setup({
    ...empty,
    today_lessons: [
      { ...first, title: markup, audience: { ...first.audience, label: markup } },
      { ...second, title: markup, audience: { ...second.audience, label: markup } },
    ],
    unread_channels: { ...unread, items: unread.items.map((entry) => ({ ...entry, label: markup })) },
    recent_updates: [
      {
        id: 'update',
        event: 'invitation.accepted',
        created_at: new Date(now).toISOString(),
        label: markup,
        label_deleted: false,
        label_kind: null,
        colour: 'moss',
        link: null,
      },
    ],
    upcoming_deadlines: { count: 1, items: [deadline(markup)] },
    needs_checking: {
      count: 1,
      items: [{ ...item, title: markup, student: { ...item.student, display_name: markup } }],
    },
    join_requests: {
      ...request,
      items: request.items.map((entry) => ({ ...entry, student: { ...entry.student, name: markup } })),
    },
  });

  const block = attention();

  expect(document.querySelectorAll('main b, main img')).toHaveLength(0);
  expect([...block.querySelectorAll('bdi')].filter((element) => element.textContent === markup)).toHaveLength(4);
  for (const panel of [lead(), screen.getByRole('region', { name: 'Recent updates' })]) {
    const isolated = [...panel.querySelectorAll('bdi')].filter((element) => element.textContent === markup);
    expect(isolated).toHaveLength(panel === lead() ? 2 : 1);
  }
  const agenda = screen.getByRole('link', { name: /60 min/ });
  expect([...agenda.querySelectorAll('bdi')].filter((element) => element.textContent === markup)).toHaveLength(2);
  expect(
    within(block)
      .getByRole('link', { name: /1 unread chat/ })
      .querySelector('bdi')?.textContent,
  ).toBe(markup);
  expect(block.textContent).toContain(`1 work awaits checkingfrom ${markup}`);
  expect(
    within(block)
      .getByRole('link', { name: /Due tomorrow:/ })
      .querySelector('bdi')?.textContent,
  ).toBe(markup);
});

for (const inFlight of [true, false]) {
  const title = inFlight
    ? 'a lesson moving into the lead panel closes its held tab and moves focus to the page heading'
    : 'a lesson moving into the lead panel keeps its open room tab and resets Join on the page heading';
  test(title, async () => {
    const shown = await setup({ ...empty, today_lessons: [first, second] });
    const paused = inFlight ? shown.server.pauseLessonWrites() : null;
    const button = within(screen.getByRole('region', { name: 'Lessons today' })).getByRole('button', {
      name: 'Join lesson',
    });
    button.focus();
    fireEvent.click(button);
    if (paused !== null) {
      await paused.received;
    } else {
      await screen.findByRole('button', { name: 'Open again' });
    }

    shown.update({ ...empty, today_lessons: [{ ...first, status: 'ended' }, second] });
    paused?.resume();

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
    expect(shown.tabs[0]?.closed).toBe(inFlight);
    expect(within(lead()).getByRole('button', { name: 'Join lesson' })).toBeTruthy();
  });
}

test('a lesson joined from the agenda stays there while the lead is current and its join completes', async () => {
  const shown = await setup({ ...empty, today_lessons: [first, second] });
  const button = within(screen.getByRole('region', { name: 'Lessons today' })).getByRole('button', {
    name: 'Join lesson',
  });
  const paused = shown.server.pauseLessonWrites();
  button.focus();
  fireEvent.click(button);
  await paused.received;

  shown.update({ ...empty, today_lessons: [first, { ...second, status: 'live' }] });
  paused.resume();

  expect(lead().textContent).toContain('Conversation');
  expect(await screen.findByRole('button', { name: 'Open again' })).toBe(button);
  expect(shown.tabs[0]?.closed).toBe(false);
  expect(document.activeElement).toBe(button);
});

test('when the lead lesson is cancelled while its join is in flight, the next lead starts idle and the old tab is closed', async () => {
  const shown = await setup({ ...empty, today_lessons: [first, second] });
  const paused = shown.server.pauseLessonWrites();
  const button = within(lead()).getByRole('button', { name: 'Join lesson' });
  button.focus();
  fireEvent.click(button);
  await paused.received;

  shown.update({ ...empty, today_lessons: [{ ...first, status: 'cancelled' }, second] });
  paused.resume();

  expect(shown.tabs[0]?.closed).toBe(true);
  expect(within(lead()).getByRole('button', { name: 'Join lesson' })).toBeTruthy();
  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

test('a refetch that ends the lead lesson moves focus from its Join to the page heading', async () => {
  const shown = await setup({ ...empty, today_lessons: [first] });
  within(lead()).getByRole('button', { name: 'Join lesson' }).focus();

  shown.update({ ...empty, today_lessons: [{ ...first, status: 'ended' }] });

  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
  expect(screen.queryByRole('region', { name: 'Next lesson' })).toBeNull();
});

test('a not_found Join refusal removes the control and focuses the page heading', async () => {
  const shown = await setup({ ...empty, today_lessons: [first] });
  shown.server.refuseNextLessonWrite(404, 'not_found');
  const button = within(lead()).getByRole('button', { name: 'Join lesson' });
  button.focus();

  fireEvent.click(button);

  expect(await screen.findByRole('alert')).toHaveProperty('textContent', "You can't join this lesson");
  expect(within(lead()).queryByRole('button')).toBeNull();
  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

test('replacing a focused lesson summary returns focus to Today', async () => {
  const shown = await setup({ ...empty, today_lessons: [first, second] });
  within(lead()).getByRole('link').focus();

  shown.update({ ...empty, today_lessons: [second] });

  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
  });
});

test('the lead Join appearing is announced without moving focus', async () => {
  const shown = await setup({
    ...empty,
    today_lessons: [{ ...first, starts_at: new Date(now + 660_000).toISOString() }],
  });
  const heading = screen.getByRole('heading', { level: 1 });
  heading.focus();

  act(() => {
    shown.scheduler.pass(60_000);
  });

  expect(lead().querySelector('[data-part="lesson-status"]')?.textContent).toBe('Join lesson');
  expect(document.activeElement).toBe(heading);
});

test('a minute update does not repeat the lead live announcement', async () => {
  const shown = await setup({ ...empty, today_lessons: [first] });
  shown.update({ ...empty, today_lessons: [{ ...first, status: 'live' }] });
  const status = lead().querySelector('[data-part="lesson-status"]');
  if (status === null) {
    throw new Error('the lead has no status region');
  }
  const mutations: MutationRecord[] = [];
  const observer = new MutationObserver((records) => mutations.push(...records));
  observer.observe(status, { childList: true, characterData: true, subtree: true });

  act(() => {
    shown.scheduler.pass(60_000);
  });

  mutations.push(...observer.takeRecords());
  observer.disconnect();
  expect(mutations).toHaveLength(0);
  expect(status.textContent).toBe('Live now');
  expect(lead().textContent).toContain('59 min left');
});
