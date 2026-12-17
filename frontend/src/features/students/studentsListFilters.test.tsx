import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import type { RouteHandle } from '../../app/handles.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { isStudentListState, studentListStates } from './api.ts';
import { StudentsPage } from './StudentsPage.tsx';
import { studentListTexts as englishStudentListTexts } from './listTexts.en.ts';
import { studentListTexts as russianStudentListTexts } from './listTexts.ru.ts';
import { joinRequestTexts as englishJoinRequestTexts } from './joinRequestTexts.en.ts';
import { joinRequestTexts as russianJoinRequestTexts } from './joinRequestTexts.ru.ts';
import { studentInvitationTexts as englishInvitationTexts } from './invitationTexts.en.ts';
import { studentInvitationTexts as russianInvitationTexts } from './invitationTexts.ru.ts';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const markupName = '<b>Bold</b> student';

interface ShownList {
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
  readonly router: ReturnType<typeof createMemoryRouter>;
}

async function showStudents(address: string, extraWithOpenWork = 0): Promise<ShownList> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'tutor-1', name: 'Maria', email: 'maria@example.org', password: 'a long password' });
  const scheduler = manualScheduler();
  const session = new Session({ origin, transport: server.transport(), locks: memoryLocks(), scheduler });
  await session.signIn('maria@example.org', 'a long password');
  const client = createApiClient(origin, session.authorizedFetch);
  const vera = await client.POST('/api/v1/students', { body: { display_name: 'Vera' } });
  await client.POST('/api/v1/students', { body: { display_name: markupName } });
  server.setOpenAssignments(vera.data?.id ?? '', 3);
  for (let index = 1; index <= extraWithOpenWork; index += 1) {
    const extra = await client.POST('/api/v1/students', { body: { display_name: `Busy ${String(index)}` } });
    server.setOpenAssignments(extra.data?.id ?? '', 1);
  }
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { studentList: englishStudentListTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { studentList: russianStudentListTexts }, true, true);
  i18n.addResourceBundle('en', 'translation', { joinRequests: englishJoinRequestTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { joinRequests: russianJoinRequestTexts }, true, true);
  i18n.addResourceBundle('en', 'translation', { studentInvitation: englishInvitationTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { studentInvitation: russianInvitationTexts }, true, true);
  const router = createMemoryRouter(
    [{ path: '/students', element: <StudentsPage />, handle: { title: 'page.students' } satisfies RouteHandle }],
    { initialEntries: [address] },
  );
  render(
    <SchedulerContext value={scheduler}>
      <SessionContext value={session}>
        <ApiClientContext value={client}>
          <QueryClientProvider client={new QueryClient()}>
            <I18nextProvider i18n={i18n}>
              <main>
                <RouterProvider router={router} />
              </main>
            </I18nextProvider>
          </QueryClientProvider>
        </ApiClientContext>
      </SessionContext>
    </SchedulerContext>,
  );
  await screen.findAllByRole('link', { name: /^(Vera|Busy \d+)$/ });
  return { server, scheduler, router };
}

function searchField(): HTMLInputElement {
  const field = screen.getByRole('searchbox', { name: 'Name or email' });
  if (!(field instanceof HTMLInputElement)) {
    throw new Error('the search field is not an input');
  }
  return field;
}

async function nextFrame(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => {
      window.requestAnimationFrame(() => {
        resolve();
      });
    });
  });
}

function typeInSearch(scheduler: ManualScheduler, text: string, wait: number): void {
  fireEvent.change(searchField(), { target: { value: text } });
  act(() => {
    scheduler.pass(wait);
  });
}

describe('the Students list search and filters', () => {
  test('the lesson picker state is not a student tab or a valid list URL state', () => {
    const pickerState = 'lessons';

    const accepted = isStudentListState(pickerState);

    expect(accepted).toBe(false);
    expect(studentListStates).toEqual(['active', 'invited', 'ended']);
  });

  test('typing a term sends one request 300 ms after the last key', async () => {
    const { server, scheduler, router } = await showStudents('/students?state=invited');
    const readsBefore = server.studentListReads();

    typeInSearch(scheduler, 'Ve', 100);
    typeInSearch(scheduler, 'Ver', 300);

    await waitFor(() => {
      expect(router.state.location.search).toContain('q=Ver');
    });
    expect(server.studentListReads() - readsBefore).toBe(1);
  });

  test('Enter sends the search at once', async () => {
    const { server, router } = await showStudents('/students?state=invited');
    const readsBefore = server.studentListReads();

    fireEvent.change(searchField(), { target: { value: 'Vera' } });
    fireEvent.keyDown(searchField(), { key: 'Enter' });

    await waitFor(() => {
      expect(router.state.location.search).toContain('q=Vera');
    });
    expect(server.studentListReads() - readsBefore).toBe(1);
  });

  test('a term sends nothing before 300 ms have passed', async () => {
    const { server, scheduler, router } = await showStudents('/students?state=invited');
    const readsBefore = server.studentListReads();

    typeInSearch(scheduler, 'Vera', 299);
    await nextFrame();

    expect(router.state.location.search).not.toContain('q=');
    expect(server.studentListReads()).toBe(readsBefore);
  });

  test('a whitespace-only change sends no request', async () => {
    const { server, scheduler, router } = await showStudents('/students?state=invited');
    const readsBefore = server.studentListReads();

    typeInSearch(scheduler, '   ', 300);
    await nextFrame();

    expect(router.state.location.search).not.toContain('q=');
    expect(server.studentListReads()).toBe(readsBefore);
  });

  test('typing replaces the address entry instead of pushing one', async () => {
    const { scheduler, router } = await showStudents('/students?state=invited');

    typeInSearch(scheduler, 'Vera', 300);

    await waitFor(() => {
      expect(router.state.location.search).toContain('q=Vera');
    });
    expect(router.state.historyAction).toBe('REPLACE');
  });

  test('a chip toggle presses it and pushes its filter into the address', async () => {
    const { router } = await showStudents('/students?state=invited');

    fireEvent.click(screen.getByRole('button', { name: 'Has open work' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Has open work' }).getAttribute('aria-pressed')).toBe('true');
    });
    expect(router.state.location.search).toContain('open_work=1');
    expect(router.state.historyAction).toBe('PUSH');
  });

  test('Reset filters clears the term and the chips and focuses the field', async () => {
    const { router } = await showStudents('/students?state=invited&q=Vera&open_work=1');

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));

    await waitFor(() => {
      expect(router.state.location.search).toBe('?state=invited');
    });
    expect(document.activeElement).toBe(searchField());
  });

  test('the status announces the shown rows after a chip change', async () => {
    await showStudents('/students?state=invited');

    fireEvent.click(screen.getByRole('button', { name: 'Has open work' }));

    expect(await screen.findByText('Shown: 1')).toBeTruthy();
  });

  test('Show more after a chip change keeps the status of that change', async () => {
    await showStudents('/students?state=invited', 30);
    fireEvent.click(screen.getByRole('button', { name: 'Has open work' }));
    await screen.findByText('Shown: 30, more below');

    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));

    await screen.findByRole('link', { name: 'Vera' });
    await nextFrame();
    expect(screen.getByText('Shown: 30, more below')).toBeTruthy();
    expect(screen.queryByText('Shown: 31')).toBeNull();
  });

  test('Reset filters after a chip change announces the cleared list', async () => {
    await showStudents('/students?state=invited');
    fireEvent.click(screen.getByRole('button', { name: 'Has open work' }));
    await screen.findByText('Shown: 1');

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));

    expect(await screen.findByText('Shown: 2')).toBeTruthy();
  });

  test('the status stays silent on the first load', async () => {
    const shown = await showStudents('/students?state=invited');

    expect(shown.router.state.location.search).toBe('?state=invited');
    expect(screen.queryByText(/^Shown:/)).toBeNull();
  });

  test('a name with markup renders as text', async () => {
    await showStudents('/students?state=invited');

    const link = screen.getByRole('link', { name: markupName });
    expect(link.textContent).toBe(markupName);
    expect(within(screen.getByRole('table')).queryAllByText('Bold', { selector: 'b' })).toHaveLength(0);
  });
});
