import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import {
  type MediaQueries,
  MediaQueriesContext,
  fixedMediaQueries,
  phoneLayoutQuery,
  useMediaQuery,
} from '../../app/context.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { StudentCardDetail } from './api.ts';
import { CardTiles } from './CardTiles.tsx';
import { studentCardTexts } from './cardTexts.ru.ts';
import { studentInvitationTexts } from './invitationTexts.ru.ts';
import { homeworkTexts } from '../homework/texts.ru.ts';
import { CardActions } from './StudentCardPage.tsx';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';

const activeCard: StudentCardDetail = {
  id: '00000000-0000-4000-8000-000000000010',
  state: 'active',
  display_name: 'Анна',
  email: 'anna@example.org',
  email_erased: false,
  account: { name: 'Анна Петрова', email: 'anna@example.org', avatar_id: null, email_confirmed: true },
  groups: [{ id: '00000000-0000-4000-8000-000000000020', name: 'B1 вечер', colour: 'moss' }],
  notes: '',
  invitation: null,
  linked_at: '2026-10-25T15:00:00Z',
  ended_at: null,
  ended_by: null,
  created_at: '2026-10-24T15:00:00Z',
  next_lessons: [],
  channel_id: '00000000-0000-4000-8000-000000000030',
  open_assignments: 2,
  awaiting_review: 1,
};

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

async function renderWith(element: ReactElement, phone: boolean | MediaQueries = false): Promise<void> {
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
    { studentCard: studentCardTexts, homework: homeworkTexts, studentInvitation: studentInvitationTexts },
    true,
    true,
  );
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: ['/students/card'] });
  await act(async () => {
    render(
      <MediaQueriesContext
        value={typeof phone === 'function' ? phone : fixedMediaQueries(phone ? [phoneLayoutQuery] : [])}
      >
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <QueryClientProvider client={new QueryClient()}>
              <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} />
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </MediaQueriesContext>,
    );
    await Promise.resolve();
  });
}

function narrowingMediaQueries(): { readonly queries: MediaQueries; readonly narrow: () => void } {
  let phone = false;
  const listeners = new Set<() => void>();
  return {
    queries: (query) => ({
      subscribe: (onChange) => {
        listeners.add(onChange);
        return (): void => {
          listeners.delete(onChange);
        };
      },
      snapshot: () => phone && query === phoneLayoutQuery,
    }),
    narrow: (): void => {
      phone = true;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

const noHandlers = {
  onChanged: (): void => undefined,
  onStale: (): void => undefined,
  onSent: (): void => undefined,
  onWithdrawn: (): void => undefined,
  onRemoved: (): void => undefined,
  onEnded: (): void => undefined,
  onChangedElsewhere: (): void => undefined,
  onDialog: (): void => undefined,
  onLeaving: (): void => undefined,
  onEnterEmail: (): void => undefined,
};

function HeaderWithCardActions(): ReactElement {
  const phone = useMediaQuery(phoneLayoutQuery);
  return (
    <>
      {phone ? null : <button type="button">Выдать задание</button>}
      <CardActions
        card={activeCard}
        reloads={0}
        handlers={noHandlers}
        onDetails={() => undefined}
        onSaved={() => undefined}
        phoneActions={{ messagesAddress: '/messages/channel', issuePreset: null }}
      />
    </>
  );
}

describe('the student card tiles and phone actions', () => {
  test('an active card shows the lesson, work and groups tiles', async () => {
    await renderWith(<CardTiles card={activeCard} />);

    expect(screen.getAllByRole('region')).toHaveLength(3);
    expect(screen.getByRole('heading', { level: 2, name: 'Урок' })).toBeTruthy();
    expect(screen.getByText('Открытых: 2, нужно проверить: 1')).toBeTruthy();
    expect(screen.getByText('B1 вечер')).toBeTruthy();
  });

  test('an invited card shows no tiles', async () => {
    await renderWith(<CardTiles card={{ ...activeCard, state: 'invited', account: null }} />);

    expect(document.querySelector('[data-part="card-tiles"]')).toBeNull();
  });

  test('the live lesson tile links Open lesson to the lesson page', async () => {
    await renderWith(<CardTiles card={{ ...activeCard, current_lesson: liveLesson }} />);

    const link = screen.getByRole('link', { name: 'Открыть урок' });

    expect(link.getAttribute('href')).toBe(`/lessons/${liveLesson.id}`);
    expect(screen.getByText('Идёт сейчас')).toBeTruthy();
  });

  test('below 768 px Messages and Issue assignment are menu items above the separator, and the dangerous item is last', async () => {
    await renderWith(
      <CardActions
        card={activeCard}
        reloads={0}
        handlers={noHandlers}
        onDetails={() => undefined}
        onSaved={() => undefined}
        phoneActions={{
          messagesAddress: '/messages/channel',
          issuePreset: { audience: { kind: 'one_to_one', id: activeCard.id, name: activeCard.display_name } },
        }}
      />,
      true,
    );
    const menuButton = screen.getByRole('button', { name: 'Действия с карточкой' });

    fireEvent.click(menuButton);

    const menu = document.getElementById(menuButton.getAttribute('aria-controls') ?? '');
    if (menu === null) throw new Error('the card actions menu did not open');
    expect(
      within(menu)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Сообщения', 'Выдать задание', 'Имя и email…', 'Завершить занятия']);
  });

  test('narrowing the window below 768 px while focus is on a header action that it removes focuses Card actions', async () => {
    const media = narrowingMediaQueries();
    await renderWith(<HeaderWithCardActions />, media.queries);
    screen.getByRole('button', { name: 'Выдать задание' }).focus();

    act(() => {
      media.narrow();
    });

    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Действия с карточкой' }));
  });

  test('a card opened at phone width leaves focus where the page put it', async () => {
    await renderWith(<HeaderWithCardActions />, true);

    expect(document.activeElement).not.toBe(screen.getByRole('button', { name: 'Действия с карточкой' }));
  });
});
