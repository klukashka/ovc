import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { pastSimpleQuestions, pastSimpleSubmission } from '../../lib/api/fakeSubmissions.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { AssignmentPage } from './AssignmentPage.tsx';
import { autosaveDelayMilliseconds } from './autosave.ts';
import { submissionKey } from './keys.ts';
import { assignmentTexts } from './texts.en.ts';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const submissionId = '4c3b2a19-0f8e-4d7c-9b6a-5f4e3d2c1b0a';
const tutor = { id: 'tutor-1', name: 'Maria', email: 'maria@example.org', password: 'a long password' };
const student = { id: 'student-1', name: 'Anna', email: 'anna@example.org', password: 'another long password' };

interface ShownAssignment {
  readonly cache: QueryClient;
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
}

async function prepareAssignment(): Promise<ShownAssignment & { readonly show: () => void }> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount({ ...student, role: 'student' });
  server.addSubmission(student.email, tutor.email, pastSimpleSubmission(submissionId));
  const scheduler = manualScheduler();
  const cache = new QueryClient();
  const session = new Session({ origin, transport: server.transport(), locks: memoryLocks(), scheduler });
  await session.signIn(student.email, student.password);
  const router = createMemoryRouter(
    [
      {
        path: '/homework/:submissionId',
        element: (
          <main>
            <AssignmentPage />
          </main>
        ),
      },
    ],
    { initialEntries: [`/homework/${submissionId}`] },
  );
  const i18n = await createI18n('en');
  const show = (): void => {
    render(
      <SchedulerContext value={scheduler}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <QueryClientProvider client={cache}>
              <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} />
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </SchedulerContext>,
    );
  };
  return { server, scheduler, cache, show };
}

async function showAssignment(): Promise<ShownAssignment> {
  const { server, scheduler, cache, show } = await prepareAssignment();
  show();
  await screen.findByRole('heading', { level: 1, name: 'Past simple' });
  return { server, scheduler, cache };
}

function question(number: number): HTMLElement {
  return screen.getByRole('group', {
    name: new RegExp(`^Question ${String(number)} · (Checked automatically|Your tutor checks it)$`),
  });
}

function leaveTheQuestion(): void {
  screen.getByRole('heading', { level: 1 }).focus();
}

async function letTheAutosaveRun(scheduler: ManualScheduler): Promise<void> {
  await act(async () => {
    scheduler.pass(autosaveDelayMilliseconds);
    await Promise.resolve();
  });
}

describe('the assignment page while its texts load', () => {
  test('focus on the heading while the texts load moves to the loaded page heading', async (): Promise<void> => {
    const { show } = await prepareAssignment();
    show();
    const loadingHeading = screen.getByRole('heading', { level: 1 });
    loadingHeading.focus();

    const heading = await screen.findByRole('heading', { level: 1, name: 'Past simple' });

    expect(heading).not.toBe(loadingHeading);
    expect(document.activeElement).toBe(heading);
  });
});

function storedWork(text: string, version: number): ReturnType<typeof pastSimpleSubmission> {
  return {
    ...pastSimpleSubmission(submissionId),
    version,
    status: 'draft',
    answers: [{ question_id: pastSimpleQuestions.text, value: { text }, files: [] }],
  };
}

async function conflictWith(work: ShownAssignment, text: string, version: number): Promise<HTMLElement> {
  work.server.addSubmission(student.email, tutor.email, storedWork('stored', version));
  fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: text } });
  await letTheAutosaveRun(work.scheduler);
  return screen.findByRole('button', { name: assignmentTexts.conflict.load });
}

async function failedSecondLoad(): Promise<ShownAssignment> {
  const work = await showAssignment();
  fireEvent.click(await conflictWith(work, 'first', 2));
  await screen.findByText('Your unsaved answer: first');
  const load = await conflictWith(work, 'second', 3);
  work.server.advance(16 * 60);
  work.server.failNextAccountCheck();
  fireEvent.click(load);
  await screen.findByRole('button', { name: 'Try again' });
  return work;
}

async function refreshWork(cache: QueryClient): Promise<void> {
  await act(async () => {
    await cache.invalidateQueries({ queryKey: submissionKey(submissionId) });
  });
}

describe('assignment conflict recovery', () => {
  test('a 503 keeps the field and the earlier alternative until the load succeeds', async () => {
    const work = await showAssignment();
    fireEvent.click(await conflictWith(work, 'first', 2));
    await screen.findByText('Your unsaved answer: first');
    const load = await conflictWith(work, 'second', 3);
    work.server.advance(16 * 60);
    work.server.failNextRefresh();

    fireEvent.click(load);

    await screen.findByRole('button', { name: 'Try again' });
    expect(screen.getByText('Your unsaved answer: first').isConnected).toBe(true);
    expect(screen.getByDisplayValue('second').isConnected).toBe(true);
    expect(load.isConnected).toBe(true);
  });

  test('retry restores the stored field and retains both distinct alternatives without saving', async () => {
    const work = await failedSecondLoad();
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'latest' } });

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText('Your unsaved answer: latest');
    await letTheAutosaveRun(work.scheduler);

    expect(screen.getByDisplayValue('stored').isConnected).toBe(true);
    expect(screen.getByText('Your unsaved answer: first').isConnected).toBe(true);
    expect(screen.getAllByRole('button', { name: assignmentTexts.conflict.use })).toHaveLength(2);
    expect(work.server.submissions.saves).toHaveLength(2);
  });

  test('retry focuses the first available alternative', async () => {
    await failedSecondLoad();

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getAllByRole('button', { name: assignmentTexts.conflict.use })[0]);
    });
  });

  test('a background retry removes duplicates and only an explicit choice saves at the new version', async () => {
    const work = await failedSecondLoad();
    work.server.addSubmission(student.email, tutor.email, storedWork('first', 4));
    await refreshWork(work.cache);
    await screen.findByText('Your unsaved answer: second');

    fireEvent.click(screen.getByRole('button', { name: assignmentTexts.conflict.use }));
    await letTheAutosaveRun(work.scheduler);

    await screen.findByText('Saved');
    expect(screen.getByDisplayValue('second').isConnected).toBe(true);
    expect(work.server.submissions.saves).toHaveLength(3);
    expect(work.server.submissions.saves[2]).toContain('"version":4');
    expect(work.server.submissions.saves[2]).toContain('"text":"second"');
  });

  test('a frozen question shows the stored value without offering a write', async () => {
    const work = await failedSecondLoad();
    work.server.addSubmission(student.email, tutor.email, {
      ...storedWork('submitted', 4),
      status: 'submitted',
      editable_question_ids: [],
    });

    await refreshWork(work.cache);
    await screen.findByDisplayValue('submitted');
    await letTheAutosaveRun(work.scheduler);

    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(work.server.submissions.saves).toHaveLength(2);
  });

  test('a background read freezing a pending answer cancels the queued write', async () => {
    const work = await showAssignment();
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'pending' } });
    work.server.addSubmission(student.email, tutor.email, {
      ...storedWork('submitted', 2),
      status: 'submitted',
      editable_question_ids: [],
    });

    await refreshWork(work.cache);
    await screen.findByDisplayValue('submitted');
    await letTheAutosaveRun(work.scheduler);

    expect(screen.getByText('Your unsaved answer: pending').isConnected).toBe(true);
    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(work.server.submissions.saves).toHaveLength(0);
  });

  test('choosing one alternative focuses the remaining one after two conflicts', async () => {
    const work = await failedSecondLoad();
    await refreshWork(work.cache);
    await screen.findByText('Your unsaved answer: second');
    const [first] = screen.getAllByRole('button', { name: assignmentTexts.conflict.use });
    if (first === undefined) throw new Error('missing alternative');

    fireEvent.click(first);

    expect(document.activeElement).toBe(screen.getByRole('button', { name: assignmentTexts.conflict.use }));
    expect(screen.getByText('Your unsaved answer: first').isConnected).toBe(true);
  });

  test('a confirmed 404 clears edits and alternatives even if access returns', async () => {
    const work = await failedSecondLoad();
    work.server.addAccount({ ...student, role: 'student', id: 'student-2', email: 'other@example.org' });
    work.server.addSubmission('other@example.org', tutor.email, storedWork('other', 4));

    await refreshWork(work.cache);
    await screen.findByText(assignmentTexts.gone);
    work.server.addSubmission(student.email, tutor.email, storedWork('restored', 5));
    await refreshWork(work.cache);
    await screen.findByDisplayValue('restored');
    await letTheAutosaveRun(work.scheduler);

    expect(screen.queryByText(/Your unsaved answer:/)).toBeNull();
    expect(screen.queryByText(assignmentTexts.conflict.banner)).toBeNull();
    expect(work.server.submissions.saves).toHaveLength(2);
  });
});

describe('the assignment page after a refused save', () => {
  test('a save refused as validation_failed moves focus to the first named question', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers[0].value.text', code: 'too_long' }]);
    const field = within(question(2)).getByRole('textbox');
    fireEvent.change(field, { target: { value: 'went' } });
    leaveTheQuestion();

    await letTheAutosaveRun(scheduler);

    await waitFor(() => {
      expect(document.activeElement).toBe(field);
    });
    expect(field.getAttribute('aria-invalid')).toBe('true');
  });

  test('a file binding refused over the tutor’s full quota focuses the alert under the file question', async () => {
    const { server, scheduler } = await showAssignment();
    server.fillFileQuota(tutor.email);
    const input = question(3).querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) {
      throw new Error('the file question shows no file input');
    }
    await act(async () => {
      fireEvent.change(input, {
        target: { files: [new File(['%PDF-1.7'], 'answer.pdf', { type: 'application/pdf' })] },
      });
      await Promise.resolve();
    });
    await within(question(3)).findByText('answer.pdf');
    leaveTheQuestion();

    await letTheAutosaveRun(scheduler);

    const alert = await within(question(3)).findByRole('alert');
    expect(alert.textContent).toBe(assignmentTexts.files.storageFull);
    expect(document.activeElement).toBe(alert);
  });
});
