import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import type { RouteHandle } from '../../app/handles.ts';
import { FollowingQueryClient } from '../../app/queryClient.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import type { components } from '../../lib/api/schema.ts';
import { type Me, Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { reachable } from '../../routes/access.ts';
import type { CalendarItem, LessonDetail } from '../schedule/api.ts';
import { type OpenRoomTab, RoomTabContext } from '../schedule/roomTab.ts';
import type { Language } from '../../lib/i18n/languages.ts';
import { studentHomesKey } from './api.ts';
import { HomePage } from './HomePage.tsx';
import { UnconfirmedSections } from './UnconfirmedSections.tsx';

afterEach(() => {
  cleanup();
});

type MyTutor = components['schemas']['MyTutor'];
type StudentAssignmentItem = components['schemas']['StudentAssignmentItem'];

const origin = 'https://ovc.example';
const password = 'a long password';
const studentEmail = 'anna@example.org';
const mariaLink = '00000000-0000-4000-8000-000000000071';
const pavelLink = '00000000-0000-4000-8000-000000000072';
const otherLink = '00000000-0000-4000-8000-000000000079';
const endGraceMilliseconds = 30 * 60_000;
const refetchFailedText = 'The latest data could not be loaded. The page shows what was loaded before.';
const unavailableText = 'This tutor is not available.';
const unconfirmedHeading = 'After you confirm your email';
const withoutLinkText =
  'Schedule, homework and messages appear here after you confirm your email. Until then you can enter a tutor code, see your tutors and change your settings.';
const withLinkText =
  'Your tutor’s lessons, homework and messages appear here after you confirm your email. Until then you can see your tutor under My tutors and change your settings.';

const liveLesson: LessonDetail = {
  id: '00000000-0000-4000-8000-000000000021',
  title: 'Conversation practice',
  description: null,
  starts_at: '2026-10-31T23:50:00Z',
  ends_at: '2026-11-01T00:50:00Z',
  duration_minutes: 60,
  status: 'live',
  took_place: true,
  timezone: 'Europe/Moscow',
  series_id: null,
  series: null,
  version: 1,
  cancelled_at: null,
  private_note: null,
  other_timezone: null,
  audience: { kind: 'one_to_one', label: 'Anna', label_kind: null, colour: 'moss', members: null },
  tutor: { name: 'Maria', colour: 'moss' },
  channel_id: null,
  room_open: true,
  embed_allowed: false,
  materials: [],
};

const liveItem: CalendarItem = {
  id: liveLesson.id,
  title: liveLesson.title,
  starts_at: liveLesson.starts_at,
  ends_at: liveLesson.ends_at,
  status: 'live',
  took_place: true,
  moved: false,
  timezone: liveLesson.timezone,
  audience: { kind: 'one_to_one', label: 'Anna', label_kind: null, colour: 'moss' },
  tutor: { name: 'Maria', colour: 'moss' },
};

const followingItem: CalendarItem = {
  ...liveItem,
  id: '00000000-0000-4000-8000-000000000022',
  title: 'Reading club',
  starts_at: '2026-11-01T10:00:00Z',
  ends_at: '2026-11-01T11:00:00Z',
  status: 'scheduled',
  took_place: false,
  moved: false,
};

class RoomTabs {
  readonly opened: { closed: boolean }[] = [];

  readonly open: OpenRoomTab = () => {
    const tab = { closed: false };
    this.opened.push(tab);
    return {
      navigate: (): boolean => !tab.closed,
      close: (): void => {
        tab.closed = true;
      },
    };
  };
}

function tutor(relationshipId: string, name: string): MyTutor {
  return {
    relationship_id: relationshipId,
    state: 'active',
    colour: 'moss',
    channel_id: null,
    account_closed_until: null,
    ended_at: null,
    ended_by: null,
    tutor: { name, avatar_id: null, subjects: ['English'], bio: '' },
  };
}

function work(
  id: string,
  title: string,
  status: StudentAssignmentItem['status'],
  feedbackNew: boolean,
): StudentAssignmentItem {
  return {
    submission_id: `00000000-0000-4000-8000-${id.padStart(12, '0')}`,
    title,
    tutor: { relationship_id: mariaLink, name: 'Maria', colour: 'moss' },
    status,
    late: false,
    issued_before_reclaim: false,
    deadline_at: null,
    issued_at: '2026-10-28T10:00:00Z',
    submitted_at: status === 'checked' ? '2026-10-29T10:00:00Z' : null,
    checked_at: status === 'checked' ? '2026-10-30T10:00:00Z' : null,
    feedback_excerpt: status === 'checked' ? 'Well done.' : null,
    has_corrected_files: false,
    feedback_new: feedbackNew,
  };
}

interface HomeSetup {
  readonly unconfirmed?: boolean;
  readonly address?: string;
  readonly language?: Language;
  readonly followingLesson?: boolean;
  readonly roomOpen?: boolean;
  readonly assignments?: readonly StudentAssignmentItem[];
}

interface ShownHome {
  readonly server: FakeAuthServer;
  readonly queryClient: FollowingQueryClient;
  readonly navigate: (address: string) => Promise<void>;
  readonly tabs: RoomTabs;
  readonly scheduler: ManualScheduler;
}

async function showHome({
  unconfirmed = false,
  address = '/home',
  language = 'en',
  followingLesson = false,
  roomOpen = true,
  assignments = [work('81', 'Irregular verbs', 'not_started', false)],
}: HomeSetup = {}): Promise<ShownHome> {
  const server = new FakeAuthServer();
  server.addAccount({
    id: 'student-1',
    name: 'Anna',
    email: studentEmail,
    password,
    role: 'student',
    state: unconfirmed ? 'unverified' : 'active',
  });
  const tutors = [tutor(mariaLink, 'Maria'), tutor(pavelLink, 'Pavel')];
  server.seedTutors(
    studentEmail,
    unconfirmed ? tutors.map((item): MyTutor => ({ ...item, state: 'provisional' })) : tutors,
  );
  for (const assignment of assignments) {
    server.addAssignment(studentEmail, assignment);
  }
  server.addAssignment(studentEmail, work('82', 'Past simple', 'checked', true));
  server.addAssignment(studentEmail, work('83', 'Articles', 'checked', false));
  server.addLesson({ ...liveLesson, room_open: roomOpen }, [studentEmail]);
  server.addCalendarItem(studentEmail, liveItem, mariaLink);
  if (followingLesson) {
    server.addCalendarItem(studentEmail, followingItem, mariaLink);
  }
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(studentEmail, password);
  const state = session.snapshot();
  if (state.kind !== 'signedIn') {
    throw new Error('the student did not sign in');
  }
  session.updateAccount({ ...state.me, language });
  const i18n = await createI18n(language);
  const queryClient = new FollowingQueryClient();
  const tabs = new RoomTabs();
  const scheduler = manualScheduler();
  scheduler.suspend(server.serverNow());
  const router = createMemoryRouter(
    [{ path: '/home', element: <HomePage />, handle: { title: 'page.home' } satisfies RouteHandle }],
    { initialEntries: [address] },
  );
  render(
    <SchedulerContext value={scheduler}>
      <RoomTabContext value={tabs.open}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <QueryClientProvider client={queryClient}>
              <I18nextProvider i18n={i18n}>
                <main>
                  <RouterProvider router={router} />
                </main>
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </RoomTabContext>
    </SchedulerContext>,
  );
  await screen.findAllByRole('listitem');
  return {
    server,
    queryClient,
    tabs,
    scheduler,
    navigate: async (to: string): Promise<void> => {
      await act(async () => {
        await router.navigate(to);
      });
    },
  };
}

async function refetchHome(shown: ShownHome): Promise<void> {
  await act(async () => {
    await shown.queryClient.refetchQueries({ queryKey: studentHomesKey, type: 'active' });
  });
  await waitFor(() => {
    expect(shown.queryClient.isFetching()).toBe(0);
  });
}

function nextLessonRegion(): HTMLElement {
  return screen.getByRole('region', { name: 'Next lesson' });
}

describe('Home on GET /home', () => {
  test("a live lead's minutes left drop by one after a minute while a held Join tab stays open and keeps focus", async (): Promise<void> => {
    const shown = await showHome();
    const pressed = await screen.findByRole('button', { name: 'Join' });
    const state = await within(nextLessonRegion()).findByText('50 min left');
    const before = Number.parseInt(state.textContent, 10);
    const paused = shown.server.pauseLessonWrites();
    pressed.focus();
    fireEvent.click(pressed);
    await paused.received;

    act((): void => {
      shown.scheduler.pass(60_000);
    });
    const afterMinute = {
      state: state.textContent,
      closed: shown.tabs.opened.map((tab): boolean => tab.closed),
      focused: document.activeElement,
    };
    paused.resume();

    expect(afterMinute).toEqual({
      state: `${String(before - 1)} min left`,
      closed: [false],
      focused: pressed,
    });
    expect(await screen.findByRole('button', { name: 'Open again' })).toBe(pressed);
  });

  test('the lead clock advancing one minute reads /home and the lesson at most once each and keeps focus', async (): Promise<void> => {
    const shown = await showHome();
    await screen.findByRole('button', { name: 'Join' });
    await within(nextLessonRegion()).findByText('50 min left');
    const link = within(nextLessonRegion()).getByRole('link');
    link.focus();
    const before = shown.server.sentAddresses.length;

    await act(async (): Promise<void> => {
      shown.scheduler.pass(60_000);
      await Promise.resolve();
    });

    await waitFor((): void => {
      expect(shown.queryClient.isFetching()).toBe(0);
    });
    const requests = shown.server.sentAddresses.slice(before);
    expect(requests.filter((url): boolean => url.pathname === '/api/v1/home').length).toBeLessThanOrEqual(1);
    expect(
      requests.filter((url): boolean => url.pathname === `/api/v1/lessons/${liveItem.id}`).length,
    ).toBeLessThanOrEqual(1);
    expect(shown.scheduler.pendingDelays()).not.toContain(0);
    expect(document.activeElement).toBe(link);
  });

  test('a live next lesson with a closed room shows the waiting text and no Join', async (): Promise<void> => {
    const setup: HomeSetup = { roomOpen: false };

    const shown = await showHome(setup);
    await waitFor((): void => {
      expect(shown.queryClient.isFetching()).toBe(0);
    });

    expect(await within(nextLessonRegion()).findByText('The room opens when your tutor joins')).toBeTruthy();
    expect(within(nextLessonRegion()).queryByRole('button', { name: 'Join' })).toBeNull();
  });

  test('To do offers Start, Continue and Fix by status, each named with its title', async (): Promise<void> => {
    const assignments = [
      work('81', 'Irregular verbs', 'not_started', false),
      work('84', 'Reading', 'draft', false),
      work('85', 'Writing', 'returned', false),
    ];

    await showHome({ assignments });
    const todo = within(await screen.findByRole('region', { name: 'To do' }));
    await todo.findByRole('link', { name: 'Fix Writing' });

    for (const [name, id] of [
      ['Start Irregular verbs', '81'],
      ['Continue Reading', '84'],
      ['Fix Writing', '85'],
    ] as const) {
      expect(todo.getByRole('link', { name }).getAttribute('href')).toBe(
        `/homework/00000000-0000-4000-8000-${id.padStart(12, '0')}`,
      );
    }
  });

  test('a To do deadline 44 hours ahead on the next Moscow date reads tomorrow', async (): Promise<void> => {
    const assignment = { ...work('81', 'Irregular verbs', 'not_started', false), deadline_at: '2026-11-02T20:00:00Z' };

    await showHome({ assignments: [assignment] });
    const title = await screen.findByRole('link', { name: 'Irregular verbs' });

    expect(title.closest('li')?.textContent).toContain('(tomorrow)');
    expect(title.closest('li')?.textContent).not.toContain('(in 2 days)');
  });

  test("Home reads /home again when a live next lesson's end grace passes and shows the following lesson", async () => {
    const shown = await showHome({ followingLesson: true });
    const untilRefetch = Date.parse(liveItem.ends_at) + endGraceMilliseconds - shown.server.serverNow() + 1_000;
    const readsBefore = shown.server.homeReads();

    shown.server.advance(untilRefetch / 1_000);
    act(() => {
      shown.scheduler.pass(untilRefetch);
    });
    const following = await within(nextLessonRegion()).findByText(followingItem.title);

    expect(shown.server.homeReads()).toBe(readsBefore + 1);
    expect(following).toBeTruthy();
    expect(within(nextLessonRegion()).queryByText('No lesson scheduled')).toBeNull();
  });

  test('a live next lesson stays shown after its end grace until /home is read again, which shows the following lesson', async () => {
    const shown = await showHome({ followingLesson: true });
    const untilEnd = Date.parse(liveItem.ends_at) + endGraceMilliseconds - shown.server.serverNow();
    shown.server.advance((untilEnd + 500) / 1_000);
    act(() => {
      shown.scheduler.pass(untilEnd + 500);
    });
    shown.server.failNextHomeRead();
    await refetchHome(shown);
    await screen.findByText(refetchFailedText);
    const afterEnd = {
      shown: within(nextLessonRegion()).queryByText(liveItem.title) !== null,
      noLesson: within(nextLessonRegion()).queryByText('No lesson scheduled') !== null,
    };
    const readsBefore = shown.server.homeReads();

    shown.server.advance(1);
    act(() => {
      shown.scheduler.pass(1_000);
    });
    const following = await within(nextLessonRegion()).findByText(followingItem.title);

    expect(afterEnd).toEqual({ shown: true, noLesson: false });
    expect(shown.server.homeReads()).toBe(readsBefore + 1);
    expect(following).toBeTruthy();
    expect(within(nextLessonRegion()).queryByText(liveItem.title)).toBeNull();
  });

  test('a live next lesson past its scheduled end says Live now once, with no state line, and stays without a read of /home', async () => {
    const shown = await showHome({ followingLesson: true });
    await within(nextLessonRegion()).findByText('50 min left');
    const pastEnd = Date.parse(liveItem.ends_at) + 5 * 60_000 - shown.server.serverNow();
    const readsBefore = shown.server.homeReads();

    shown.server.advance(pastEnd / 1_000);
    act(() => {
      shown.scheduler.pass(pastEnd);
    });
    await waitFor(() => {
      if (nextLessonRegion().querySelector('[data-part="lead-state"]') !== null) {
        throw new Error('the state line is still shown');
      }
    });

    expect(nextLessonRegion().querySelector('[data-part="lead-state"]')).toBeNull();
    expect(within(nextLessonRegion()).getAllByText('Live now')).toHaveLength(1);
    expect(within(nextLessonRegion()).getByText(liveItem.title)).toBeTruthy();
    expect(shown.server.homeReads()).toBe(readsBefore);
  });

  test('sends one GET /home on load and none of the reads it replaced', async () => {
    const shown = await showHome();

    const todo = await screen.findByRole('link', { name: 'Irregular verbs' });

    expect(shown.server.homeQueries()).toEqual(['']);
    expect(
      shown.server.sentAddresses
        .map((sent) => sent.pathname)
        .filter((path) => ['/api/v1/calendar', '/api/v1/tutors', '/api/v1/assignments'].includes(path)),
    ).toEqual([]);
    expect(todo).toBeTruthy();
  });

  test('a tutor named by the address goes to /home on the first load', async () => {
    const shown = await showHome({ address: `/home?tutor=${mariaLink}` });

    await screen.findByRole('link', { name: 'Irregular verbs' });

    expect(shown.server.homeQueries()).toEqual([`?tutor=${mariaLink}`]);
  });

  test('a refused tutor value costs one further read without it and is never sent again on a refetch', async () => {
    const shown = await showHome({ address: `/home?tutor=${otherLink}` });
    await screen.findByText('This tutor is not available.');

    await refetchHome(shown);

    expect(shown.server.homeQueries()).toEqual([`?tutor=${otherLink}`, '', '']);
    expect(screen.getByText('This tutor is not available.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All tutors' }).getAttribute('href')).toBe('/home');
    expect(screen.queryByRole('link', { name: 'Irregular verbs' })).toBeNull();
    expect(screen.getAllByText('Maria').length).toBeGreaterThan(0);
  });

  test('a failed refetch keeps every panel and a held Join control with its tab and focus, with one notice above the next lesson', async () => {
    const shown = await showHome();
    const pressed = await screen.findByRole('button', { name: 'Join' });
    const paused = shown.server.pauseLessonWrites();
    pressed.focus();
    fireEvent.click(pressed);
    await paused.received;
    shown.server.failNextHomeRead();

    await refetchHome(shown);
    const notice = await screen.findByText(refetchFailedText);
    const nextLesson = screen.getByRole('heading', { name: 'Next lesson' });
    const afterRefetch = {
      closed: shown.tabs.opened.map((tab) => tab.closed),
      notices: screen.getAllByText(refetchFailedText).length,
      noticeFirst: (notice.compareDocumentPosition(nextLesson) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
      checkedRow: screen.queryByRole('link', { name: 'Past simple' }) !== null,
      focused: document.activeElement,
    };
    paused.resume();

    expect(afterRefetch).toEqual({
      closed: [false],
      notices: 1,
      noticeFirst: true,
      checkedRow: true,
      focused: pressed,
    });
    expect(await screen.findByRole('button', { name: 'Open again' })).toBe(pressed);
  });

  test('a refusal on a later refetch keeps the page, says the tutor is not available and moves lost focus to the page heading', async () => {
    const shown = await showHome({ address: `/home?tutor=${mariaLink}` });
    (await screen.findByRole('link', { name: 'Irregular verbs' })).focus();
    shown.server.seedTutors(studentEmail, [
      { ...tutor(mariaLink, 'Maria'), state: 'ended' },
      tutor(pavelLink, 'Pavel'),
    ]);

    await refetchHome(shown);
    await screen.findByText(unavailableText);

    expect(shown.server.homeQueries()).toEqual([`?tutor=${mariaLink}`, `?tutor=${mariaLink}`, '']);
    expect(screen.queryByRole('link', { name: 'Irregular verbs' })).toBeNull();
    expect(screen.queryByText('Something went wrong.')).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
  });

  test('a failed further read after a later refusal is shown as a failed refetch with the page kept', async () => {
    const shown = await showHome({ address: `/home?tutor=${mariaLink}` });
    shown.server.seedTutors(studentEmail, [
      { ...tutor(mariaLink, 'Maria'), state: 'ended' },
      tutor(pavelLink, 'Pavel'),
    ]);
    const refused = shown.server.pauseHomeReads();
    const refetching = shown.queryClient.refetchQueries({ queryKey: studentHomesKey, type: 'active' });
    await refused.received;

    refused.resume();
    const further = shown.server.pauseHomeReads();
    await act(async () => {
      await refetching;
      await further.received;
    });
    shown.server.failNextHomeRead();
    further.resume();
    await screen.findByText(refetchFailedText);

    expect(screen.getAllByText(refetchFailedText)).toHaveLength(1);
    expect(screen.getByText(unavailableText)).toBeTruthy();
    expect(screen.queryByText('Something went wrong.')).toBeNull();
    expect(screen.getAllByText('Pavel').length).toBeGreaterThan(0);
  });

  test('choosing a tutor keeps the page and focus on the pressed choice while its read is in flight', async () => {
    const shown = await showHome();
    await screen.findByRole('link', { name: 'Irregular verbs' });
    const pavel = screen.getByRole('button', { name: 'Pavel' });
    pavel.focus();
    const held = shown.server.pauseHomeReads();

    fireEvent.click(pavel);
    await held.received;
    const whileLoading = {
      focused: document.activeElement === pavel,
      todo: screen.queryByRole('link', { name: 'Irregular verbs' }) !== null,
    };
    held.resume();
    await waitFor(() => {
      expect(shown.server.homeQueries()).toEqual(['', `?tutor=${pavelLink}`]);
    });

    expect(whileLoading).toEqual({ focused: true, todo: true });
    expect(document.activeElement).toBe(pavel);
  });

  test('a failed first read of a newly chosen tutor shows the load failure in place of the filtered panels and keeps focus on the choice', async () => {
    const shown = await showHome();
    const pavel = screen.getByRole('button', { name: 'Pavel' });
    pavel.focus();
    shown.server.failNextHomeRead();

    fireEvent.click(pavel);
    await screen.findByText('Something went wrong.');

    expect(screen.queryByRole('link', { name: 'Irregular verbs' })).toBeNull();
    expect(screen.queryByRole('heading', { name: 'Next seven days' })).toBeNull();
    expect(screen.queryByText(refetchFailedText)).toBeNull();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.getByRole('list', { name: 'Tutors' }).querySelectorAll('li')).toHaveLength(2);
    expect(screen.queryByText(/lessons? today/)).toBeNull();
    expect(document.activeElement).toBe(pavel);
  });

  test('a tutor value no loaded current tutor holds is refused without a read', async () => {
    const shown = await showHome();
    const readsBefore = shown.server.homeQueries();

    await shown.navigate(`/home?tutor=${otherLink}`);
    await screen.findByText(unavailableText);

    expect(shown.server.homeQueries()).toEqual(readsBefore);
    expect(screen.queryByRole('link', { name: 'Irregular verbs' })).toBeNull();
  });

  test.each([
    ['en', 'New feedback', 'New'],
    ['ru', 'Новый отзыв', 'Новое'],
  ] as const)('in %s marks only new feedback in Recently checked, with no points', async (language, name, text) => {
    await showHome({ language });

    const badges = await screen.findAllByRole('img', { name });

    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toBe(text);
    expect(badges[0]?.closest('li')?.textContent).toContain('Past simple');
    expect(screen.getByRole('main').textContent).not.toMatch(/points|балл/i);
  });
});

function headOf(element: HTMLElement): Element | null {
  return element.closest('[data-section-head]');
}

describe('section heads on Home', () => {
  test('the To do, Next seven days and My tutors actions stand in their section heads beside the heading', async () => {
    await showHome();

    const todo = await screen.findByRole('link', { name: 'All homework, 1 to do' });
    const placed = [
      { action: todo, heading: 'To do' },
      { action: screen.getByRole('link', { name: 'Open the schedule' }), heading: 'Next seven days' },
      { action: screen.getByRole('link', { name: 'Add a tutor' }), heading: 'My tutors' },
    ].map(({ action, heading }) => ({
      heading,
      inHead:
        headOf(action) !== null && headOf(action) === headOf(screen.getByRole('heading', { level: 2, name: heading })),
    }));

    expect(placed).toEqual([
      { heading: 'To do', inHead: true },
      { heading: 'Next seven days', inHead: true },
      { heading: 'My tutors', inHead: true },
    ]);
  });
});

function unconfirmedStudent(): Me {
  return {
    id: '00000000-0000-4000-8000-000000000001',
    name: 'Anna',
    email: studentEmail,
    email_verified: false,
    timezone: 'Europe/Moscow',
    avatar_id: null,
    reclaim_pending: false,
    web_push: null,
    role: 'student',
    state: 'unverified',
    language: 'en',
    theme: 'system',
  };
}

async function showUnconfirmedSections(linked: boolean): Promise<void> {
  const i18n = await createI18n('en');
  render(
    <I18nextProvider i18n={i18n}>
      <UnconfirmedSections linked={linked} />
    </I18nextProvider>,
  );
}

describe('the busy mark of the unconfirmed sections while their texts load', () => {
  test('a busy status shows until the texts load, and the section then takes its place', async () => {
    await showUnconfirmedSections(false);
    const busyBefore = screen.queryByRole('status')?.getAttribute('aria-busy') ?? null;

    const section = await screen.findByRole('region', { name: unconfirmedHeading });

    expect(busyBefore).toBe('true');
    expect(within(section).getByText(withoutLinkText)).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe("an unconfirmed student's Home says which sections arrive after confirming", () => {
  test.each([
    { linked: false, shown: withoutLinkText, other: withLinkText },
    { linked: true, shown: withLinkText, other: withoutLinkText },
  ])('a known link state, linked $linked, shows only its own sentence', async ({ linked, shown, other }) => {
    await showUnconfirmedSections(linked);

    const section = await screen.findByRole('region', { name: unconfirmedHeading });

    expect(within(section).getByText(shown)).toBeTruthy();
    expect(screen.queryByText(other)).toBeNull();
  });

  test('two provisional tutors appear in the main column without a filter or content panels', async () => {
    const shown = await showHome({ unconfirmed: true, address: '/home?tutor=' + mariaLink });

    const tutors = await screen.findByRole('region', { name: 'My tutors' });
    const updates = await screen.findByRole('region', { name: 'Recent updates' });
    await screen.findByText(withLinkText);

    expect(shown.server.homeQueries()).toEqual(['']);
    expect(tutors.closest('[data-column]')?.getAttribute('data-column')).toBe('main');
    expect(updates.closest('[data-column]')?.getAttribute('data-column')).toBe('aside');
    expect(within(tutors).getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByRole('group', { name: 'Tutor' })).toBeNull();
    expect(screen.queryByRole('combobox', { name: 'Tutor' })).toBeNull();
    expect(
      screen.queryByRole('heading', { name: /^(Next lesson|Next seven days|To do|Recently checked)$/ }),
    ).toBeNull();
    expect(screen.queryByRole('link', { name: 'Open the schedule' })).toBeNull();
  });

  test('every section the sentence without a link names is unreachable and every section it offers is reachable', () => {
    const me = unconfirmedStudent();

    const named = ['/schedule', '/homework', '/messages'].map((path) => reachable(me, path));
    const offered = ['/tutors', '/settings'].map((path) => reachable(me, path));

    expect(named).toEqual([false, false, false]);
    expect(offered).toEqual([true, true]);
  });
});
