import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { pastSimpleSubmission } from '../../lib/api/fakeSubmissions.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { AssignmentPage } from './AssignmentPage.tsx';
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
  const show = (): void => {
    render(
      <SchedulerContext value={scheduler}>
        <SessionContext value={session}>
          <ApiClientContext value={createApiClient(origin, session.authorizedFetch)}>
            <QueryClientProvider client={new QueryClient()}>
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

async function showAssignment(): Promise<ShownAssignment> {
  const { server, scheduler, show } = await prepareAssignment();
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

async function editDuringSave(scheduler: ManualScheduler, edit: () => void): Promise<void> {
  await act(async () => {
    scheduler.pass(autosaveDelayMilliseconds);
    edit();
    await scheduler.nextSchedule();
  });
}

async function editOtherQuestionDuringSave(server: FakeAuthServer, scheduler: ManualScheduler): Promise<void> {
  server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers', code: 'too_many' }]);
  fireEvent.click(within(question(1)).getByRole('radio', { name: 'went' }));
  const field = within(question(2)).getByRole('textbox');
  await editDuringSave(scheduler, () => {
    field.focus();
    fireEvent.change(field, { target: { value: 'newer' } });
  });
}

async function retrySave(scheduler: ManualScheduler): Promise<void> {
  await letTheAutosaveRun(scheduler);
  await screen.findAllByText(assignmentTexts.save.saved);
}

describe('the assignment page after a refused save', () => {
  test('a late validation error leaves the newer text and focus alone', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers[0].value.text', code: 'too_long' }]);
    const field = within(question(2)).getByRole<HTMLInputElement>('textbox');
    const heading = screen.getByRole('heading', { level: 1 });
    fireEvent.change(field, { target: { value: 'older' } });

    await editDuringSave(scheduler, () => {
      fireEvent.change(field, { target: { value: 'newer' } });
      heading.focus();
    });

    expect(server.submissions.saves).toHaveLength(1);
    expect(server.submissions.saves[0]).toContain('older');
    expect(document.activeElement).toBe(heading);
    expect(field.value).toBe('newer');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByText('Too long.')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('the retry sends the newer text and does not restore the stale error', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers[0].value.text', code: 'too_long' }]);
    const field = within(question(2)).getByRole<HTMLInputElement>('textbox');
    const heading = screen.getByRole('heading', { level: 1 });
    fireEvent.change(field, { target: { value: 'older' } });
    await editDuringSave(scheduler, () => {
      fireEvent.change(field, { target: { value: 'newer' } });
      heading.focus();
    });

    await retrySave(scheduler);

    expect(server.submissions.saves).toHaveLength(2);
    expect(server.submissions.saves[1]).toContain('newer');
    expect(document.activeElement).toBe(heading);
    expect(field.value).toBe('newer');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByText('Too long.')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  test('a batch error from before the latest edit does not take focus', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers', code: 'too_many' }]);
    const field = within(question(2)).getByRole('textbox');
    fireEvent.change(field, { target: { value: 'older' } });
    field.focus();

    await editDuringSave(scheduler, () => {
      fireEvent.change(field, { target: { value: 'newer' } });
    });

    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  test('a late batch error does not take focus from an edited question outside the request', async () => {
    const { server, scheduler } = await showAssignment();
    const field = within(question(2)).getByRole<HTMLInputElement>('textbox');

    await editOtherQuestionDuringSave(server, scheduler);

    expect(server.submissions.saves).toHaveLength(1);
    expect(server.submissions.saves[0]).toContain('option_ids');
    expect(server.submissions.saves[0]).not.toContain('newer');
    expect(field.value).toBe('newer');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  test('the retry after a stale batch error saves both answers without moving focus', async () => {
    const { server, scheduler } = await showAssignment();
    const field = within(question(2)).getByRole<HTMLInputElement>('textbox');
    await editOtherQuestionDuringSave(server, scheduler);

    await retrySave(scheduler);

    expect(server.submissions.saves).toHaveLength(2);
    expect(server.submissions.saves[1]).toContain('option_ids');
    expect(server.submissions.saves[1]).toContain('newer');
    expect(field.value).toBe('newer');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(document.activeElement).toBe(field);
  });

  test('a refusal without a question still focuses the page alert for an unchanged batch', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers', code: 'too_many' }]);
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went' } });
    leaveTheQuestion();

    await letTheAutosaveRun(scheduler);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('Check the highlighted fields.');
    expect(document.activeElement).toBe(alert);
  });

  test('only the still-current error in a mixed refusal is shown and focused', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [
      { path: 'body.answers[0].value.option_ids', code: 'invalid' },
      { path: 'body.answers[1].value.text', code: 'too_long' },
    ]);
    const choices = within(question(1));
    const field = within(question(2)).getByRole('textbox');
    fireEvent.click(choices.getByRole('radio', { name: 'goed' }));
    fireEvent.change(field, { target: { value: 'went' } });
    leaveTheQuestion();

    await editDuringSave(scheduler, () => {
      fireEvent.click(choices.getByRole('radio', { name: 'went' }));
    });

    expect(document.activeElement).toBe(field);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(within(question(2)).getByText('Too long.')).toBeTruthy();
    expect(screen.queryByText('Check this value.')).toBeNull();
  });

  test('a successful retry clears the previous error even when only another question was edited', async () => {
    const { server, scheduler } = await showAssignment();
    server.refuseNextAnswerSave(422, 'validation_failed', [{ path: 'body.answers[0].value.text', code: 'too_long' }]);
    const field = within(question(2)).getByRole('textbox');
    fireEvent.change(field, { target: { value: 'went' } });
    await letTheAutosaveRun(scheduler);
    await within(question(2)).findByText('Too long.');
    const choice = within(question(1)).getByRole('radio', { name: 'went' });
    choice.focus();

    fireEvent.click(choice);
    await retrySave(scheduler);

    expect(document.activeElement).toBe(choice);
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(screen.queryByText('Too long.')).toBeNull();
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
