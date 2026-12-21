import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { type Me, Session } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { CalendarItem } from '../schedule/api.ts';
import { NextSevenDays } from './HomeLessons.tsx';
import { type RecentUpdate, RecentUpdates } from './RecentUpdates.tsx';
import { recentUpdateTexts as english } from './recentUpdateTexts.en.ts';
import { recentUpdateTexts as russian } from './recentUpdateTexts.ru.ts';

afterEach(cleanup);

function update(id: string, linked = true): RecentUpdate {
  return {
    id,
    event: 'relationship.ended',
    created_at: '2026-11-01T12:00:00Z',
    label: `Tutor ${id}`,
    label_deleted: false,
    label_kind: null,
    colour: 'moss',
    link: linked ? { kind: 'my_tutors', id } : null,
  };
}

async function setup(): Promise<{
  readonly me: Me;
  readonly wrap: (children: ReactElement) => ReactElement;
}> {
  const server = new FakeAuthServer();
  server.addAccount({
    id: 'student',
    email: 'student@example.org',
    name: 'Student',
    password: 'a long password',
    role: 'student',
  });
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn('student@example.org', 'a long password');
  const state = session.snapshot();
  if (state.kind !== 'signedIn') {
    throw new Error('the student did not sign in');
  }
  const translations = await createI18n('en');
  translations.addResourceBundle('en', 'translation', { recentUpdates: english }, true, true);
  translations.addResourceBundle('ru', 'translation', { recentUpdates: russian }, true, true);
  const clock = manualScheduler();
  clock.suspend(Date.parse('2026-11-01T12:00:00Z'));
  return {
    me: { ...state.me, language: 'en', timezone: 'America/New_York' },
    wrap: (children) => (
      <SchedulerContext value={clock}>
        <I18nextProvider i18n={translations}>
          <MemoryRouter>
            <main>
              <h1 tabIndex={-1}>Home</h1>
              {children}
            </main>
          </MemoryRouter>
        </I18nextProvider>
      </SchedulerContext>
    ),
  };
}

test('a null-link update is plain text with its label and local time', async () => {
  const { me, wrap } = await setup();

  render(wrap(<RecentUpdates items={[update('one', false)]} me={me} />));

  const block = screen.getByRole('region', { name: 'Recent updates' });
  expect(within(block).queryByRole('link')).toBeNull();
  expect(block.textContent).toContain('Tutor one');
  expect(block.textContent).toContain('Working together has ended');
  expect(block.querySelector('time')?.getAttribute('datetime')).toBe('2026-11-01T12:00:00Z');
  expect(block.querySelector('time')?.textContent).toContain('07:00');
});

test('a low balance update renders the card name literally and links to Finances', async () => {
  const { me, wrap } = await setup();
  const item: RecentUpdate = {
    ...update('low'),
    event: 'low_balance',
    label: '<b>Anna</b>',
    link: { kind: 'student_card', id: 'card' },
  };

  render(wrap(<RecentUpdates items={[item]} me={{ ...me, role: 'tutor' }} />));

  const link = screen.getByRole('link');
  expect(link.textContent).toContain('Balance below threshold: <b>Anna</b>');
  expect(link.getAttribute('href')).toBe('/students/card?tab=finance');
});

test('an empty recent updates block remains with its heading', async () => {
  const { me, wrap } = await setup();

  render(wrap(<RecentUpdates items={[]} me={me} />));

  expect(screen.getByRole('heading', { name: 'Recent updates' })).toBeDefined();
  expect(screen.getByText('No recent updates')).toBeDefined();
});

test('a focused link becoming plain text focuses its own row', async () => {
  const { me, wrap } = await setup();
  const view = render(wrap(<RecentUpdates items={[update('one')]} me={me} />));
  screen.getByRole('link').focus();

  view.rerender(wrap(<RecentUpdates items={[update('one', false)]} me={me} />));

  const row = screen.getByRole('listitem');
  expect(row.getAttribute('tabindex')).toBe('-1');
  expect(document.activeElement).toBe(row);
  expect(screen.queryByRole('link')).toBeNull();
});

test('a refetch leaves focus on the page once the user moved it off a surviving link', async () => {
  const { me, wrap } = await setup();
  const view = render(wrap(<RecentUpdates items={[update('one')]} me={me} />));
  const link = screen.getByRole('link');
  link.focus();
  link.blur();

  view.rerender(wrap(<RecentUpdates items={[update('one')]} me={me} />));

  expect(document.activeElement).toBe(document.body);
});

test('a surviving recent update link retains focus after refetch', async () => {
  const { me, wrap } = await setup();
  const view = render(wrap(<RecentUpdates items={[update('one')]} me={me} />));
  const link = screen.getByRole('link');
  link.focus();

  view.rerender(wrap(<RecentUpdates items={[update('new'), update('one')]} me={me} />));

  expect(document.activeElement).toBe(link);
});

for (const scenario of [
  {
    name: 'replacement',
    before: ['one', 'two', 'three'],
    focused: 1,
    after: ['one', 'three'],
    expected: 'Tutor three',
  },
  { name: 'previous', before: ['one', 'two'], focused: 1, after: ['one'], expected: 'Tutor one' },
  { name: 'heading', before: ['one'], focused: 0, after: [], expected: null },
] as const) {
  test(`a removed focused recent update moves focus to the ${scenario.name}`, async () => {
    const { me, wrap } = await setup();
    const view = render(wrap(<RecentUpdates items={scenario.before.map((id) => update(id))} me={me} />));
    screen.getAllByRole('link')[scenario.focused]?.focus();

    view.rerender(wrap(<RecentUpdates items={scenario.after.map((id) => update(id))} me={me} />));

    const expected =
      scenario.expected === null
        ? screen.getByRole('heading', { name: 'Recent updates' })
        : screen.getByRole('link', { name: new RegExp(scenario.expected) });
    expect(document.activeElement).toBe(expected);
  });
}

function lesson(id: string, status: CalendarItem['status'], moved: boolean): CalendarItem {
  return {
    id,
    title: `Lesson ${id}`,
    starts_at: '2026-11-02T12:00:00Z',
    ends_at: '2026-11-02T13:00:00Z',
    status,
    moved,
    took_place: false,
    timezone: 'Europe/Moscow',
    audience: { kind: 'one_to_one', label: 'Student', label_kind: null, colour: null },
    tutor: { name: 'Tutor', colour: null },
  };
}

test('Home seven-day lessons include Cancelled and Moved in their accessible names', async () => {
  const { me, wrap } = await setup();

  render(
    wrap(
      <NextSevenDays
        me={me}
        items={[lesson('cancelled', 'cancelled', false), lesson('moved', 'scheduled', true)]}
        scheduleAddress={null}
      />,
    ),
  );

  const cancelled = screen.getByRole('link', { name: /Lesson cancelled.*Cancelled/ });
  expect(cancelled.querySelector('.line-through')?.textContent).toBe('Lesson cancelled');
  expect(screen.getByRole('link', { name: /Lesson moved.*Moved/ })).toBeDefined();
});

test('the last focused seven-day row leaving the list focuses the block heading', async () => {
  const { me, wrap } = await setup();
  const view = render(
    wrap(<NextSevenDays me={me} items={[lesson('one', 'cancelled', false)]} scheduleAddress={null} />),
  );
  screen.getByRole('link').focus();

  view.rerender(wrap(<NextSevenDays me={me} items={[]} scheduleAddress={null} />));

  expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Next seven days' }));
});
