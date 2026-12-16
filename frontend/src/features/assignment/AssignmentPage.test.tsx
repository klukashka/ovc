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
import { submissionKey } from './api.ts';
import { autosaveDelayMilliseconds } from './autosave.ts';
import { assignmentTexts } from './texts.en.ts';

afterEach(() => {
  cleanup();
});

const origin = 'https://ovc.example';
const submissionId = '4c3b2a19-0f8e-4d7c-9b6a-5f4e3d2c1b0a';
const tutor = { id: 'tutor-1', name: 'Maria', email: 'maria@example.org', password: 'a long password' };
const student = { id: 'student-1', name: 'Anna', email: 'anna@example.org', password: 'another long password' };

interface ShownAssignment {
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
}

async function prepareAssignment(queries = new QueryClient()): Promise<ShownAssignment & { readonly show: () => void }> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount({ ...student, role: 'student' });
  server.addSubmission(student.email, tutor.email, pastSimpleSubmission(submissionId));
  const scheduler = manualScheduler();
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
            <QueryClientProvider client={queries}>
              <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} />
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </SchedulerContext>,
    );
  };
  return { server, scheduler, show };
}

async function showAssignment(queries?: QueryClient): Promise<ShownAssignment> {
  const { server, scheduler, show } = await prepareAssignment(queries);
  show();
  await screen.findByRole('heading', { level: 1, name: 'Past simple' });
  return { server, scheduler };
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

function storeText(server: FakeAuthServer, version: number, text: string): void {
  server.addSubmission(student.email, tutor.email, {
    ...pastSimpleSubmission(submissionId),
    status: 'draft',
    version,
    answers: [{ question_id: pastSimpleQuestions.text, value: { text }, files: [] }],
  });
}

async function firstConflict(queries?: QueryClient): Promise<ShownAssignment> {
  const { server, scheduler } = await showAssignment(queries);
  fireEvent.click(within(question(1)).getByRole('radio', { name: 'goed' }));
  fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went' } });
  storeText(server, 2, 'gone');
  await letTheAutosaveRun(scheduler);
  fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
  await within(question(2)).findByDisplayValue('gone');
  await within(question(2)).findByRole('button', { name: assignmentTexts.conflict.use });
  return { server, scheduler };
}

async function secondConflict(): Promise<ShownAssignment> {
  const { server, scheduler } = await firstConflict();
  fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went home' } });
  storeText(server, 3, 'gone away');
  await letTheAutosaveRun(scheduler);
  await screen.findByRole('button', { name: assignmentTexts.conflict.load });
  server.advance(901);
  server.failNextRefresh();
  return { server, scheduler };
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

describe('the assignment page after a refused save', () => {
  test('a 404 discards both kept and pending answers even if a later read succeeds', async () => {
    const queries = new QueryClient();
    const { server, scheduler } = await firstConflict(queries);
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'local edit' } });
    server.submissions.add('another-student', tutor.id, pastSimpleSubmission(submissionId));

    await act(async () => {
      await queries.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });
    await screen.findByText(assignmentTexts.gone);
    storeText(server, 3, 'restored');
    await act(async () => {
      await queries.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });
    await screen.findByDisplayValue('restored');
    await letTheAutosaveRun(scheduler);

    expect(screen.queryByText(/^Your unsaved answer:/)).toBeNull();
    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(within(question(1)).getByRole<HTMLInputElement>('radio', { name: 'goed' }).checked).toBe(false);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('restored');
    expect(server.submissions.saves).toHaveLength(1);
  });

  test('a background update moves focus from a removed alternative to the next one and then the heading', async () => {
    const queries = new QueryClient();
    const { server } = await firstConflict(queries);
    const use = { name: assignmentTexts.conflict.use };
    const choice = within(question(1)).getByRole('button', use);
    choice.focus();
    server.addSubmission(student.email, tutor.email, {
      ...pastSimpleSubmission(submissionId),
      version: 3,
      status: 'draft',
      editable_question_ids: [pastSimpleQuestions.text],
    });

    await act(async () => {
      await queries.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });
    await waitFor(() => {
      expect(document.activeElement).toBe(within(question(2)).getByRole('button', use));
    });
    server.addSubmission(student.email, tutor.email, {
      ...pastSimpleSubmission(submissionId),
      version: 4,
      status: 'submitted',
      editable_question_ids: [],
    });
    await act(async () => {
      await queries.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
    expect(server.submissions.saves).toHaveLength(1);
  });

  test('a failed second reload keeps the conflict, the earlier choice and the latest typing', async () => {
    const { server } = await secondConflict();
    const banner = screen.getByRole('alert');
    const load = within(banner).getByRole('button', { name: assignmentTexts.conflict.load });

    fireEvent.click(load);
    await within(banner).findByText('The service is temporarily unavailable. Try again later.');

    expect(load.getAttribute('aria-busy')).toBe('false');
    expect(within(question(1)).getAllByText('Your unsaved answer: goed')).toHaveLength(1);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('went home');
    expect(server.submissions.saves).toHaveLength(2);
  });

  test('retry restores focus and saves only the explicitly selected alternative', async () => {
    const { server, scheduler } = await secondConflict();
    const banner = screen.getByRole('alert');
    const load = within(banner).getByRole('button', { name: assignmentTexts.conflict.load });
    fireEvent.click(load);
    await within(banner).findByText('The service is temporarily unavailable. Try again later.');

    fireEvent.click(load);
    const use = { name: assignmentTexts.conflict.use };
    await within(question(2)).findByDisplayValue('gone away');
    const text = await within(question(2)).findByRole('button', use);
    const choice = within(question(1)).getByRole('button', use);
    const focused = document.activeElement;
    const alternatives = screen.getAllByRole('button', use);
    const stored = within(question(2)).getByRole<HTMLInputElement>('textbox').value;
    const kept = within(question(2)).getByText(/^Your unsaved answer:/).textContent;
    const savesBeforeChoice = server.submissions.saves.length;
    text.focus();
    fireEvent.click(text);
    await letTheAutosaveRun(scheduler);
    await screen.findByText(assignmentTexts.save.saved, { selector: '[role="status"]' });

    expect(focused).toBe(choice);
    expect(alternatives).toHaveLength(2);
    expect(stored).toBe('gone away');
    expect(kept).toBe('Your unsaved answer: went home');
    expect(savesBeforeChoice).toBe(2);
    expect(document.activeElement).toBe(choice);
    expect(screen.getAllByRole('button', use)).toHaveLength(1);
    expect(within(question(1)).getAllByText('Your unsaved answer: goed')).toHaveLength(1);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('went home');
    expect(server.submissions.saves).toHaveLength(3);
    expect(JSON.parse(server.submissions.saves[2] ?? 'null')).toMatchObject({
      version: 3,
      answers: [{ question_id: pastSimpleQuestions.text, value: { text: 'went home' } }],
    });
  });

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
