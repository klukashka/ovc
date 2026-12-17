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
  const cache = new QueryClient();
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

function optionalSubmission(): ReturnType<typeof pastSimpleSubmission> {
  const work = pastSimpleSubmission(submissionId);
  for (const block of work.blocks) {
    if (block.type === 'file') block.allow_text_answer = true;
  }
  return work;
}

async function showKeptAnswers(): Promise<ShownAssignment> {
  const shown = await prepareAssignment();
  shown.server.addSubmission(student.email, tutor.email, optionalSubmission());
  shown.show();
  await screen.findByRole('heading', { level: 1, name: 'Past simple' });
  shown.server.refuseNextAnswerSave(409, 'conflict');
  fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went' } });
  fireEvent.click(within(question(3)).getByRole('radio', { name: assignmentTexts.mode.text }));
  fireEvent.change(within(question(3)).getByRole('textbox'), { target: { value: 'My draft' } });
  await letTheAutosaveRun(shown.scheduler);
  fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
  await within(question(2)).findByRole('button', { name: assignmentTexts.conflict.use });
  return shown;
}

function submitElsewhere(server: FakeAuthServer): void {
  server.addSubmission(student.email, tutor.email, {
    ...optionalSubmission(),
    status: 'submitted',
    editable_question_ids: [],
    version: 2,
    answers: [{ question_id: pastSimpleQuestions.text, value: { text: 'gone' }, files: [] }],
  });
}

describe('answer recovery after a change of status', () => {
  test('a live submission leaves drafts readable and moves focus from recovery to the heading', async () => {
    const { server, scheduler, cache } = await showKeptAnswers();
    within(question(2)).getByRole('button', { name: assignmentTexts.conflict.use }).focus();
    submitElsewhere(server);

    await act(async () => {
      await cache.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });
    await letTheAutosaveRun(scheduler);

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    });
    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(screen.getByText('Your unsaved answer: went')).not.toBeNull();
    expect(screen.getByText('Your unsaved answer: My draft')).not.toBeNull();
    expect(server.submissions.saves).toHaveLength(1);
  });

  test('a restored answer freezes before the save timer fires without a second PUT', async () => {
    const { server, scheduler, cache } = await showKeptAnswers();
    fireEvent.click(within(question(2)).getByRole('button', { name: assignmentTexts.conflict.use }));
    submitElsewhere(server);

    await act(async () => {
      await cache.invalidateQueries({ queryKey: submissionKey(submissionId) });
    });
    await screen.findByText('Your unsaved answer: went');
    await letTheAutosaveRun(scheduler);

    expect(server.submissions.saves).toHaveLength(1);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('gone');
    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(screen.getByText('Your unsaved answer: My draft')).not.toBeNull();
  });

  test('typing and saving a new answer leaves the earlier variant available', async () => {
    const { server, scheduler } = await showKeptAnswers();
    const field = within(question(2)).getByRole<HTMLInputElement>('textbox');

    fireEvent.change(field, { target: { value: 'edited' } });
    await letTheAutosaveRun(scheduler);

    await waitFor(() => {
      expect(server.submissions.saves).toHaveLength(2);
    });
    expect(field.value).toBe('edited');
    expect(within(question(2)).getByText('Your unsaved answer: went')).not.toBeNull();
    expect(within(question(2)).getByRole('button', { name: assignmentTexts.conflict.use })).not.toBeNull();
    expect(screen.getByText('Your unsaved answer: My draft')).not.toBeNull();
  });

  for (const refusal of ['conflict', 'answer_frozen']) {
    test(`a local answer matching the server keeps its earlier variant after ${refusal}`, async () => {
      const { server, scheduler } = await showKeptAnswers();
      const field = within(question(2)).getByRole<HTMLInputElement>('textbox');
      fireEvent.change(field, { target: { value: 'editing' } });
      fireEvent.change(field, { target: { value: 'gone' } });
      submitElsewhere(server);
      server.returnSubmission(submissionId);
      server.refuseNextAnswerSave(409, refusal);

      await letTheAutosaveRun(scheduler);
      if (refusal === 'conflict') {
        fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
      }
      await screen.findByText(assignmentTexts.returnedBanner);
      await letTheAutosaveRun(scheduler);

      expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('gone');
      expect(within(question(2)).getByText('Your unsaved answer: went')).not.toBeNull();
      expect(within(question(2)).queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
      expect(within(question(3)).getByText('Your unsaved answer: My draft')).not.toBeNull();
      expect(server.submissions.saves).toHaveLength(2);
    });
  }

  test('a second conflict keeps the manual answer when the automatic question freezes', async () => {
    const { server, scheduler } = await showKeptAnswers();
    const use = { name: assignmentTexts.conflict.use };
    fireEvent.click(within(question(2)).getByRole('button', use));
    submitElsewhere(server);
    server.returnSubmission(submissionId);

    await letTheAutosaveRun(scheduler);
    fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
    await screen.findByText(assignmentTexts.returnedBanner);
    await letTheAutosaveRun(scheduler);

    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('gone');
    expect(within(question(2)).queryByRole('button', use)).toBeNull();
    expect(screen.getAllByText('Your unsaved answer: My draft')).toHaveLength(1);
    expect(document.activeElement).toBe(within(question(3)).getByRole('button', use));
    expect(server.submissions.saves).toHaveLength(2);
  });

  test('a missing submission after a refused change drops all drafts even if access returns', async () => {
    const { server, scheduler, cache } = await showKeptAnswers();
    fireEvent.click(within(question(2)).getByRole('button', { name: assignmentTexts.conflict.use }));
    submitElsewhere(server);
    const other = { ...student, id: 'student-2', email: 'other@example.org' };
    server.addAccount({ ...other, role: 'student' });
    const queryKey = submissionKey(submissionId);
    const submission = cache.getQueryCache().find({ queryKey, exact: true });
    const unsubscribe = cache.getQueryCache().subscribe((event) => {
      if (event.query === submission && event.query.state.fetchStatus === 'fetching') {
        server.addSubmission(other.email, tutor.email, optionalSubmission());
      }
    });

    await letTheAutosaveRun(scheduler);
    await screen.findByText(assignmentTexts.gone);
    unsubscribe();
    server.addSubmission(student.email, tutor.email, optionalSubmission());
    await act(async () => {
      await cache.invalidateQueries({ queryKey });
    });
    await screen.findByRole('heading', { level: 1, name: 'Past simple' });
    await letTheAutosaveRun(scheduler);

    expect(screen.queryByText(/^Your unsaved answer:/)).toBeNull();
    expect(screen.queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').readOnly).toBe(false);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('');
    expect(server.submissions.saves).toHaveLength(2);
  });

  test('a frozen answer refusal keeps the other draft available for recovery', async () => {
    const { server, scheduler } = await showKeptAnswers();
    fireEvent.click(within(question(2)).getByRole('button', { name: assignmentTexts.conflict.use }));
    submitElsewhere(server);
    server.returnSubmission(submissionId);
    server.refuseNextAnswerSave(409, 'answer_frozen');

    await letTheAutosaveRun(scheduler);

    await screen.findByText(assignmentTexts.returnedBanner);
    expect(within(question(2)).getByRole<HTMLInputElement>('textbox').value).toBe('gone');
    expect(within(question(2)).queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(within(question(3)).getByText('Your unsaved answer: My draft')).not.toBeNull();
    expect(await within(question(3)).findByRole('button', { name: assignmentTexts.conflict.use })).not.toBeNull();
    expect(server.submissions.saves).toHaveLength(2);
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
