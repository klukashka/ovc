import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { ConnectionContext, ConnectionState } from '../../app/connectionState.ts';
import {
  MediaQueriesContext,
  PreferencesContext,
  fixedMediaQueries,
  phoneLayoutQuery,
  savedSidebarLayoutQuery,
  wideLayoutQuery,
} from '../../app/context.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { type FakeAccountSeed, FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import type { components } from '../../lib/api/schema.ts';
import { type Me, Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import {
  type PreferenceKey,
  type PreferenceStore,
  availablePreferenceStore,
  memoryPreferenceStore,
} from '../../lib/preferences/store.ts';
import { sharedPages, studentPages } from '../../routes/router.tsx';
import { RouteFocus } from './RouteFocus.tsx';
import { SignedInFrame } from './SignedInFrame.tsx';

async function widthFrame(
  stored: Partial<Record<PreferenceKey, string>> = {},
  store = memoryPreferenceStore(stored),
): Promise<PreferenceStore> {
  await renderFrame(
    account('tutor'),
    '/schedule',
    true,
    'en',
    undefined,
    new ConnectionState(manualScheduler()),
    false,
    0,
    stored,
    store,
  );
  await screen.findByRole('separator', { name: 'Sidebar width' });
  return store;
}

describe('sidebar width', (): void => {
  test('a stored sidebar width of 280 gives the frame a 280 px sidebar width', async (): Promise<void> => {
    await widthFrame({ 'ovc.sidebarWidth': '280' });

    const separator = screen.getByRole('separator', { name: 'Sidebar width' });

    expect(separator.getAttribute('aria-valuenow')).toBe('280');
    expect(separator.closest('[style]')?.getAttribute('style')).toContain('--sidebar-width: 280px');
  });
  test.each(['0232', '321', '232px'])(
    'an invalid stored sidebar width gives the frame the 208 px default: %s',
    async (stored): Promise<void> => {
      const store = await widthFrame({ 'ovc.sidebarWidth': stored });

      const separator = screen.getByRole('separator', { name: 'Sidebar width' });

      expect(separator.getAttribute('aria-valuenow')).toBe('208');
      expect(store.read('ovc.sidebarWidth')).toBe(stored);
    },
  );
  test('with storage unavailable the sidebar width still changes and reads back', async (): Promise<void> => {
    const store = availablePreferenceStore((): Storage => {
      throw new DOMException('blocked', 'SecurityError');
    });
    await widthFrame({}, store);

    fireEvent.keyDown(screen.getByRole('separator', { name: 'Sidebar width' }), { key: 'ArrowRight' });

    expect(store.read('ovc.sidebarWidth')).toBe('224');
  });
  test('the sidebar separator is named, vertical and exposes 200, 320 and its current value', async (): Promise<void> => {
    await widthFrame();

    const separator = screen.getByRole('separator', { name: 'Sidebar width' });

    expect(separator.getAttribute('aria-orientation')).toBe('vertical');
    expect(separator.getAttribute('aria-valuemin')).toBe('200');
    expect(separator.getAttribute('aria-valuemax')).toBe('320');
    expect(separator.getAttribute('aria-valuenow')).toBe('208');
    expect(separator.getAttribute('aria-valuetext')).toBe('208 pixels');
  });
  for (const { name, key, result } of [
    {
      name: 'ArrowRight on the sidebar separator widens it by 16 px, saves the width and keeps focus on it',
      key: 'ArrowRight',
      result: '296',
    },
    { name: 'Home on the sidebar separator selects 200 px', key: 'Home', result: '200' },
    { name: 'End on the sidebar separator selects 320 px', key: 'End', result: '320' },
    { name: 'Enter on the sidebar separator resets it to 208 px and saves the width', key: 'Enter', result: '208' },
  ]) {
    test(name, async (): Promise<void> => {
      const store = await widthFrame({ 'ovc.sidebarWidth': '280' });
      const separator = screen.getByRole('separator', { name: 'Sidebar width' });
      separator.focus();

      fireEvent.keyDown(separator, { key });

      expect(store.read('ovc.sidebarWidth')).toBe(result);
      expect(separator.getAttribute('aria-valuenow')).toBe(result);
      expect(document.activeElement).toBe(separator);
    });
  }
  test('ArrowLeft at 200 px writes nothing', async (): Promise<void> => {
    const store = await widthFrame({ 'ovc.sidebarWidth': '200' });
    store.write('ovc.sidebarWidth', 'unchanged');

    fireEvent.keyDown(screen.getByRole('separator', { name: 'Sidebar width' }), { key: 'ArrowLeft' });

    expect(store.read('ovc.sidebarWidth')).toBe('unchanged');
  });
  test('a click on the sidebar separator opens the width menu and keeps focus on the separator', async (): Promise<void> => {
    await widthFrame();
    const separator = screen.getByRole('separator', { name: 'Sidebar width' });

    fireEvent.click(separator);

    expect(screen.getByRole('group', { name: 'Sidebar width' })).toBeTruthy();
    expect(document.activeElement).toBe(separator);
  });
  test('Wider in the width menu widens by 16 px and keeps focus on Wider', async (): Promise<void> => {
    const store = await widthFrame();
    fireEvent.click(screen.getByRole('separator', { name: 'Sidebar width' }));
    const wider = screen.getByRole('button', { name: 'Wider' });
    wider.focus();

    fireEvent.click(wider);

    expect(store.read('ovc.sidebarWidth')).toBe('224');
    expect(document.activeElement).toBe(wider);
    expect(screen.getByRole('group', { name: 'Sidebar width' })).toBeTruthy();
  });
  test('Default width in the width menu resets the width and returns focus to the separator', async (): Promise<void> => {
    const store = await widthFrame({ 'ovc.sidebarWidth': '300' });
    const separator = screen.getByRole('separator', { name: 'Sidebar width' });
    fireEvent.click(separator);
    const reset = screen.getByRole('button', { name: 'Default width' });
    reset.focus();

    fireEvent.click(reset);

    expect(screen.queryByRole('group', { name: 'Sidebar width' })).toBeNull();
    expect(document.activeElement).toBe(separator);
    expect(store.read('ovc.sidebarWidth')).toBe('208');
  });
  test('Escape in the width menu closes it and returns focus to the separator', async (): Promise<void> => {
    const store = await widthFrame({ 'ovc.sidebarWidth': '300' });
    const separator = screen.getByRole('separator', { name: 'Sidebar width' });
    fireEvent.click(separator);
    const reset = screen.getByRole('button', { name: 'Default width' });
    reset.focus();

    fireEvent.keyDown(reset, { key: 'Escape' });

    expect(screen.queryByRole('group', { name: 'Sidebar width' })).toBeNull();
    expect(document.activeElement).toBe(separator);
    expect(store.read('ovc.sidebarWidth')).toBe('300');
  });
  test('Narrower in the width menu is unavailable at 200 px', async (): Promise<void> => {
    await widthFrame({ 'ovc.sidebarWidth': '200' });

    fireEvent.click(screen.getByRole('separator', { name: 'Sidebar width' }));

    expect(screen.getByRole('button', { name: 'Narrower' }).getAttribute('aria-disabled')).toBe('true');
  });
  test('the rail has no sidebar separator', async (): Promise<void> => {
    await renderFrame(account('tutor'), '/schedule', 'rail', 'en');

    expect(await screen.findByRole('button', { name: 'Expand sidebar' })).toBeDefined();
    expect(screen.queryByRole('separator', { name: 'Sidebar width' })).toBeNull();
  });
});

function account(role: Me['role'], state: Me['state'] = 'active'): FakeAccountSeed {
  return {
    id: '00000000-0000-4000-8000-000000000002',
    name: 'A student of languages',
    email: 'student@example.org',
    password: 'a long password',
    role,
    state,
  };
}

async function signedInSession(seed: FakeAccountSeed): Promise<{ session: Session; me: Me; server: FakeAuthServer }> {
  const server = new FakeAuthServer();
  server.addAccount(seed);
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(seed.email, seed.password);
  const state = session.snapshot();
  if (state.kind !== 'signedIn') {
    throw new Error('the frame test account did not sign in');
  }
  return { session, me: state.me, server };
}

function mediaQueriesFor(wide: boolean | 'phone' | 'rail'): string[] {
  if (wide === 'phone') {
    return [phoneLayoutQuery];
  }
  if (wide === 'rail') {
    return [wideLayoutQuery];
  }
  return wide ? [wideLayoutQuery, savedSidebarLayoutQuery] : [];
}

async function renderFrame(
  { tutor, ...seed }: FakeAccountSeed & { readonly tutor?: components['schemas']['MyTutor'] },
  address: string,
  wide: boolean | 'phone' | 'rail',
  language: Language = 'ru',
  title?: 'page.notFound',
  connection = new ConnectionState(manualScheduler()),
  chatUnread = false,
  joinRequests = 0,
  stored: Partial<Record<PreferenceKey, string>> = {},
  store: PreferenceStore = memoryPreferenceStore(stored),
): Promise<FakeAuthServer> {
  const i18n = await createI18n(language);
  const { session, me, server } = await signedInSession(seed);
  if (tutor !== undefined) server.seedTutors(seed.email, [tutor]);
  if (chatUnread) {
    server.chat.addChannel({
      channel: {
        id: 'chat-a',
        kind: 'direct',
        label: 'A tutor',
        label_kind: null,
        colour: null,
        tutor: null,
        last_message: null,
        unread_count: 0,
        pinned: null,
        peer_read_seq: null,
        writable: true,
        online: null,
        unconfirmed: false,
        user_id: null,
      },
      members: [{ accountId: me.id }],
    });
    server.chat.addMessage('chat-a', {
      id: 'message-a',
      seq: 1,
      body: 'A new message',
      attachments: [],
      created_at: '2026-10-31T10:00:00Z',
      deleted: false,
      erased: false,
      edited_at: null,
      own: false,
      sender_label: 'A tutor',
      sender_label_kind: null,
      sent_before_reclaim: false,
      reply_to: null,
      reactions: [],
      version: 1,
      senderId: 'tutor-a',
    });
  }
  for (let index = 0; index < joinRequests; index += 1) {
    server.addJoinRequest(seed.email, {
      id: `request-${String(index)}`,
      created_at: new Date(server.serverNow()).toISOString(),
      expires_at: new Date(server.serverNow() + 86_400_000).toISOString(),
      student: {
        name: `Student ${String(index)}`,
        email: `student-${String(index)}@example.org`,
        avatar_id: null,
      },
    });
  }
  const router = createMemoryRouter(
    [
      {
        element: <RouteFocus />,
        children: [
          {
            element: <SignedInFrame me={me} {...(title === undefined ? {} : { title })} />,
            children: [...studentPages, ...sharedPages],
          },
        ],
      },
    ],
    { initialEntries: [address] },
  );
  render(
    <ConnectionContext value={connection}>
      <MediaQueriesContext value={fixedMediaQueries(mediaQueriesFor(wide))}>
        <PreferencesContext value={store}>
          <SessionContext value={session}>
            <ApiClientContext value={createApiClient('https://ovc.example', session.authorizedFetch)}>
              <QueryClientProvider client={new QueryClient()}>
                <I18nextProvider i18n={i18n}>
                  <RouterProvider router={router} />
                </I18nextProvider>
              </QueryClientProvider>
            </ApiClientContext>
          </SessionContext>
        </PreferencesContext>
      </MediaQueriesContext>
    </ConnectionContext>,
  );
  return server;
}

async function click(element: HTMLElement): Promise<void> {
  await act(async () => {
    element.click();
    await Promise.resolve();
  });
}

afterEach(() => {
  cleanup();
});

function topBar(): HTMLElement {
  const bar = screen.getAllByRole('banner').find((element) => element.closest('main') === null);
  if (bar === undefined) {
    throw new Error('the frame shows no top bar');
  }
  return bar;
}

for (const layout of [true, 'rail'] as const) {
  const form = layout === 'rail' ? 'rail' : 'expanded sidebar';
  test(`the tutor's ${form} lists sections in order without group headings or rules`, async () => {
    const tutor = account('tutor');

    await renderFrame(tutor, '/schedule', layout);

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });
    const sidebar = within(navigation);
    expect(sidebar.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Сегодня',
      'Расписание',
      'Библиотека',
      'Задания',
      'Ученики',
      'Группы',
      'Сообщения',
      'Финансы',
      'Настройки',
    ]);
    expect(sidebar.getByRole('link', { name: 'Библиотека' }).getAttribute('href')).toBe('/homework/library');
    expect(sidebar.getByRole('link', { name: 'Задания' }).getAttribute('href')).toBe('/homework/issued');
    for (const item of sidebar.getAllByRole('listitem')) {
      expect([...item.children]).toEqual([within(item).getByRole('link')]);
    }
  });
}

describe('the signed-in frame of a student', () => {
  test('shows the student sections in English and no tutor sections', async () => {
    await renderFrame(account('student'), '/homework', true, 'en');

    const navigation = screen.getByRole('navigation', { name: 'Main navigation' });

    const labels = within(navigation)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels).toEqual(['Home', 'Schedule', 'Homework', 'My programs', 'Messages', 'My tutors', 'Settings']);
    expect(within(navigation).queryByRole('button', { name: 'Notifications' })).toBeNull();
    expect(screen.getByRole('button', { name: 'A student of languages, Account menu' })).toBeDefined();
  });

  test('a shared page opened from the sidebar keeps the student frame and focuses its heading', async () => {
    await renderFrame(account('student'), '/homework', true);

    await click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Расписание' }));

    const heading = screen.getByRole('heading', { level: 1, name: 'Расписание' });
    expect(document.activeElement).toBe(heading);
    expect(within(screen.getByRole('navigation')).getByRole('link', { name: 'Мои репетиторы' })).toBeDefined();
    expect(within(screen.getByRole('navigation')).queryByRole('link', { name: 'Ученики' })).toBeNull();
  });

  test('below 1024 px the frame and overlay have no bell', async () => {
    await renderFrame(account('student'), '/schedule', false);

    const overlay = screen.getByRole('dialog', { hidden: true });

    expect(within(topBar()).queryByRole('button', { name: 'Уведомления' })).toBeNull();
    expect(within(overlay).queryByRole('button', { name: 'Уведомления', hidden: true })).toBeNull();
    expect(within(overlay).getByRole('link', { name: 'Мои репетиторы', hidden: true })).toBeDefined();
  });

  test('below 1024 px a title override replaces the route title in the top bar', async () => {
    await renderFrame(account('student'), '/homework', false, 'ru', 'page.notFound');

    const banner = topBar();

    expect(within(banner).getByText('Страница не найдена')).toBeDefined();
    expect(within(banner).queryByText('Задания')).toBeNull();
  });
});

describe('the signed-in frame of an unconfirmed student', () => {
  test('lists only Home, My tutors and Settings in the sidebar', async () => {
    await renderFrame(account('student', 'unverified'), '/homework', true);

    const navigation = screen.getByRole('navigation', { name: 'Основная навигация' });

    const labels = within(navigation)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(labels).toEqual(['Главная', 'Мои репетиторы', 'Настройки']);
  });

  test('below 1024 px the top bar has no notifications bell', async () => {
    await renderFrame(account('student', 'unverified'), '/homework', false);

    const banner = topBar();

    expect(within(banner).queryByRole('button', { name: /Уведомления/ })).toBeNull();
    expect(within(banner).queryByRole('link', { name: /Уведомления/ })).toBeNull();
  });

  test('below 1024 px the sidebar overlay offers no notifications panel', async () => {
    await renderFrame(account('student', 'unverified'), '/homework', false);

    const overlay = screen.getByRole('dialog', { hidden: true });

    expect(within(overlay).getByRole('link', { name: 'Мои репетиторы', hidden: true })).toBeDefined();
    expect(within(overlay).queryByRole('button', { name: /Уведомления/, hidden: true })).toBeNull();
    expect(within(overlay).queryByRole('link', { name: /Уведомления/, hidden: true })).toBeNull();
  });

  test('the confirmation banner asks to confirm to keep studying and offers to send the link again', async () => {
    await renderFrame(account('student', 'unverified'), '/homework', true);

    const banner = screen.getByRole('region', { name: 'Подтверждение email' });

    expect(banner.textContent).toContain('Подтвердите email, чтобы продолжить занятия с репетитором.');
    expect(banner.textContent).toContain('student@example.org');
    expect(within(banner).getByRole('button', { name: 'Отправить ссылку ещё раз' })).toBeDefined();
  });
});

describe('the confirmation banner', () => {
  test('an unverified account sees the confirmation banner on every page', async () => {
    await renderFrame(account('tutor', 'unverified'), '/schedule', true);

    const banner = screen.getByRole('region', { name: 'Подтверждение email' });

    expect(banner.textContent).toContain('student@example.org');
    expect(within(banner).getByRole('link', { name: 'Подтвердить email' }).getAttribute('href')).toBe('/verify-email');
  });

  test('an active account sees no confirmation banner', async () => {
    await renderFrame(account('student'), '/schedule', true);

    const banner = screen.queryByRole('region', { name: 'Подтверждение email' });

    expect(banner).toBeNull();
  });
});

test('navigation retains the offline live region without repeating its announcement', async () => {
  const clock = manualScheduler();
  const connection = new ConnectionState(clock);
  connection.account(1);
  await renderFrame(account('student'), '/homework', true, 'en', undefined, connection);
  act(() => {
    clock.pass(5000);
  });
  const banner = screen.getByText('No connection — reconnecting…');
  let changes = 0;
  const observer = new MutationObserver((records) => {
    changes += records.length;
  });
  observer.observe(banner, { childList: true, characterData: true, subtree: true });

  await click(within(screen.getByRole('navigation')).getByRole('link', { name: 'Schedule' }));
  observer.disconnect();

  expect(screen.getByText('No connection — reconnecting…')).toBe(banner);
  expect(changes).toBe(0);
  expect(banner.closest('main')).toBeNull();
  expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1, name: 'Schedule' }));
});

test('the Messages unread channel count also marks the hidden sidebar', async () => {
  await renderFrame(
    account('student'),
    '/homework',
    false,
    'en',
    undefined,
    new ConnectionState(manualScheduler()),
    true,
  );

  const showSidebar = await screen.findByRole('button', { name: /Show sidebar.*new items/i });

  expect(showSidebar.querySelector('[aria-hidden="true"]')).not.toBeNull();
  const messages = screen.getByRole('link', { name: /Messages.*1/i, hidden: true });
  expect(messages.getAttribute('href')).toBe('/messages');
  expect(within(messages).getByText('1')).toBeDefined();
});

function frameRail(): HTMLElement | null {
  return document.querySelector<HTMLElement>('aside[data-frame-rail]');
}

test('the Messages unread channel count shows as a badge on the rail', async () => {
  await renderFrame(
    account('student'),
    '/homework',
    true,
    'en',
    undefined,
    new ConnectionState(manualScheduler()),
    true,
    0,
    { 'ovc.sidebar': 'hidden' },
  );

  const messages = await screen.findByRole('link', { name: /Messages, 1 unread/i });

  expect(messages.closest('aside[data-frame-rail]')).not.toBeNull();
  expect(within(messages).getByText('1')).toBeDefined();
});

test('an unknown stored sidebar value shows the expanded sidebar', async () => {
  await renderFrame(account('student'), '/homework', true, 'en', undefined, undefined, false, 0, {
    'ovc.sidebar': 'sideways',
  });

  const collapse = await screen.findByRole('button', { name: 'Collapse sidebar' });

  expect(collapse.closest('aside')).not.toBeNull();
  expect(frameRail()).toBeNull();
});

test('a stored hidden value shows the rail at 1280 px and above', async () => {
  await renderFrame(account('student'), '/homework', true, 'en', undefined, undefined, false, 0, {
    'ovc.sidebar': 'hidden',
  });

  const expand = await screen.findByRole('button', { name: 'Expand sidebar' });

  expect(expand.closest('aside[data-frame-rail]')).not.toBeNull();
  expect(screen.queryByRole('button', { name: 'Collapse sidebar' })).toBeNull();
});

test('below 1280 px the sidebar is a rail whatever is stored', async () => {
  await renderFrame(account('student'), '/homework', 'rail', 'en', undefined, undefined, false, 0, {
    'ovc.sidebar': 'shown',
  });

  const expand = await screen.findByRole('button', { name: 'Expand sidebar' });

  expect(expand.closest('aside[data-frame-rail]')).not.toBeNull();
});

function bottomBar(): HTMLElement {
  return screen.getByRole('navigation', { name: /Main navigation|Основная навигация/ });
}

function sheet(): HTMLElement {
  const dialog = document.querySelector<HTMLElement>('dialog[aria-label="More"], dialog[aria-label="Ещё"]');
  if (dialog === null) {
    throw new Error('the frame shows no More sheet');
  }
  return dialog;
}

function linkLabels(container: HTMLElement): (string | null)[] {
  return within(container)
    .queryAllByRole('link', { hidden: true })
    .map((link) => link.textContent);
}

describe('the phone frame', () => {
  test('a student’s bottom bar holds Home, Schedule, Homework, Chats and More, and names the Chats count from its label', async () => {
    await renderFrame(account('student'), '/homework', 'phone', 'en', undefined, undefined, true);

    const chats = await within(bottomBar()).findByRole('link', { name: 'Chats, 1 unread' });

    expect(linkLabels(bottomBar())).toEqual(['Home', 'Schedule', 'Homework', '1Chats']);
    expect(chats.getAttribute('href')).toBe('/messages');
    expect(within(bottomBar()).getByRole('button', { name: 'More' }).getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('button', { name: /Show sidebar/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Account menu/ })).toBeNull();
  });

  test('an unconfirmed student’s bar shows Home and More, and the sheet lists My tutors, Settings and Sign out only', async () => {
    await renderFrame(account('student', 'unverified'), '/home', 'phone');

    const bar = bottomBar();

    expect(linkLabels(bar)).toEqual(['Главная']);
    expect(within(bar).getByRole('button', { name: 'Ещё' })).toBeDefined();
    expect(linkLabels(sheet())).toEqual(['Мои репетиторы', 'Настройки']);
    expect(within(sheet()).getByRole('button', { name: 'Выйти', hidden: true })).toBeDefined();
    expect(within(topBar()).queryByRole('button', { name: /Уведомления/ })).toBeNull();
  });

  test('an unconfirmed tutor sees the full bar without a Homework count', async () => {
    await renderFrame(account('tutor', 'unverified'), '/schedule', 'phone', 'en');

    const bar = bottomBar();

    expect(linkLabels(bar)).toEqual(['Today', 'Schedule', 'Homework', 'Chats']);
    expect(within(bar).getByRole('link', { name: 'Homework' }).getAttribute('aria-label')).toBeNull();
    expect(linkLabels(sheet())).toEqual(['Library', 'Students', 'Groups', 'Finances', 'Settings']);
  });

  test('a page the sheet lists marks its sheet row current and no bar link', async () => {
    await renderFrame(account('student'), '/tutors', 'phone', 'en');

    const current = within(sheet()).getByRole('link', { name: 'My tutors', hidden: true });

    expect(current.getAttribute('aria-current')).toBe('page');
    expect(bottomBar().querySelector('[aria-current]')).toBeNull();
    expect(within(bottomBar()).getByRole('button', { name: 'More' }).hasAttribute('aria-current')).toBe(false);
  });

  test('a sign-out that fails while the sheet is closed shows an alert above the page and focuses More', async () => {
    const tutor: components['schemas']['MyTutor'] = {
      relationship_id: '00000000-0000-4000-8000-000000000003',
      state: 'active',
      colour: 'moss',
      channel_id: null,
      account_closed_until: null,
      ended_at: null,
      ended_by: null,
      tutor: { name: 'Maria', avatar_id: null, subjects: ['English'], bio: '' },
    };
    const server = await renderFrame({ ...account('student'), tutor }, '/home', 'phone', 'en');
    const main = screen.getByRole('main');
    await within(main).findByText(tutor.tutor.name);
    expect(screen.queryByRole('alert')).toBeNull();
    server.failNextSignOut();
    const signOut = within(sheet()).getByRole('button', { name: 'Sign out', hidden: true });

    await click(signOut);

    const alert = await screen.findByRole('alert');
    expect(sheet().contains(alert)).toBe(false);
    expect(main.contains(alert)).toBe(false);
    expect(server.signOuts).toBe(1);
    expect(alert.textContent).toBe('Could not sign out. Check your connection and try again.');
    expect(document.activeElement).toBe(within(bottomBar()).getByRole('button', { name: 'More' }));
  });
});

for (const layout of [true, 'rail', 'phone'] as const) {
  for (const count of [1, 100]) {
    test(`Students shows ${String(count)} pending requests in the ${String(layout)} frame`, async () => {
      const seed = account('tutor');

      await renderFrame(seed, '/schedule', layout, 'en', undefined, undefined, false, count);

      const label = count === 1 ? 'Students, 1 pending request' : 'Students, more than 99 pending requests';
      const students = await screen.findByRole('link', { name: label, hidden: layout === 'phone' });
      expect(within(students).getByText(count === 1 ? '1' : '99+')).toBeDefined();
      expect(students.getAttribute('href')).toBe('/students');
    });
  }
}

test('an unconfirmed tutor does not request the Students count', async () => {
  const reads: string[] = [];
  const seed = account('tutor', 'unverified');

  const server = await renderFrame(seed, '/schedule', true, 'en', undefined, undefined, false, 1);
  reads.push(...server.sentAddresses.map((address) => address.pathname));

  expect(screen.getByRole('link', { name: 'Students' }).getAttribute('aria-label')).toBeNull();
  expect(reads).not.toContain('/api/v1/join-requests/count');
});

describe('the sidebar toggle', (): void => {
  async function savedFrame(stored: 'shown' | 'hidden'): Promise<void> {
    await renderFrame(account('tutor'), '/schedule', true, 'en', undefined, undefined, false, 0, {
      'ovc.sidebar': stored,
    });
  }

  function firstControl(): Element | null {
    return document.querySelector('aside')?.querySelector('a[href], button') ?? null;
  }

  test('collapsing keeps the same toggle element focused, named Expand sidebar, with aria-expanded false', async (): Promise<void> => {
    await savedFrame('shown');
    const toggle = await screen.findByRole('button', { name: 'Collapse sidebar' });
    toggle.focus();

    await click(toggle);

    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-label')).toBe('Expand sidebar');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(frameRail()).not.toBeNull();
  });

  test('expanding the rail keeps the same toggle element focused, named Collapse sidebar, with aria-expanded true', async (): Promise<void> => {
    await savedFrame('hidden');
    const toggle = await screen.findByRole('button', { name: 'Expand sidebar' });
    toggle.focus();

    await click(toggle);

    expect(document.activeElement).toBe(toggle);
    expect(toggle.getAttribute('aria-label')).toBe('Collapse sidebar');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(frameRail()).toBeNull();
  });

  for (const { stored, name } of [
    { stored: 'shown', name: 'Collapse sidebar' },
    { stored: 'hidden', name: 'Expand sidebar' },
  ] as const) {
    test(`the toggle is the first control of the ${stored === 'shown' ? 'sidebar' : 'rail'}`, async (): Promise<void> => {
      await savedFrame(stored);

      const toggle = await screen.findByRole('button', { name });

      expect(firstControl()).toBe(toggle);
    });
  }

  for (const { stored, name, row, children } of [
    { stored: 'shown', name: 'Collapse sidebar', row: 'OVC', children: 2 },
    { stored: 'hidden', name: 'Expand sidebar', row: '', children: 1 },
  ] as const) {
    test(`the toggle's row in the ${stored === 'shown' ? 'expanded sidebar shows OVC beside it' : 'rail shows only the toggle'}`, async (): Promise<void> => {
      await savedFrame(stored);

      const toggle = await screen.findByRole('button', { name });

      expect(toggle.parentElement?.textContent).toBe(row);
      expect(toggle.parentElement?.children.length).toBe(children);
    });
  }
});
