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

async function prepareAssignment(uploadGate?: Promise<void>): Promise<ShownAssignment & { readonly show: () => void }> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount({ ...student, role: 'student' });
  server.addSubmission(student.email, tutor.email, pastSimpleSubmission(submissionId));
  const scheduler = manualScheduler();
  const transport = server.transport();
  const session = new Session({
    origin,
    transport: {
      ...transport,
      send: async (request, upload): Promise<Response> => {
        if (upload !== undefined && uploadGate !== undefined) {
          await uploadGate;
        }
        return transport.send(request, upload);
      },
    },
    locks: memoryLocks(),
    scheduler,
  });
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

function attachPdf(name: string): void {
  const input = question(3).querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) {
    throw new Error('the file question shows no file input');
  }
  fireEvent.change(input, { target: { files: [new File(['%PDF-1.7'], name, { type: 'application/pdf' })] } });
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

describe('the assignment page after a refused save', () => {
  test('a conflict keeps the new upload without restoring a remotely deleted file', async () => {
    const { server, scheduler } = await showAssignment();
    attachPdf('old.pdf');
    await within(question(3)).findByRole('button', { name: 'Remove old.pdf' });
    await letTheAutosaveRun(scheduler);
    await screen.findByText(assignmentTexts.save.saved);
    server.addSubmission(student.email, tutor.email, { ...pastSimpleSubmission(submissionId), version: 3 });
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went' } });
    await letTheAutosaveRun(scheduler);
    const load = await screen.findByRole('button', { name: assignmentTexts.conflict.load });

    attachPdf('new.pdf');
    await within(question(3)).findByRole('button', { name: 'Remove new.pdf' });
    fireEvent.click(load);
    fireEvent.click(await within(question(3)).findByRole('button', { name: assignmentTexts.conflict.use }));
    await letTheAutosaveRun(scheduler);

    await screen.findByText(assignmentTexts.save.saved);
    expect(server.submissions.saves[2]).toContain('"attachment_ids":["00000000-0000-4000-a000-000000000002"]');
    expect(within(question(3)).queryByText(/old\.pdf/)).toBeNull();
    expect(within(question(3)).getByText('new.pdf')).toBeTruthy();
  });

  test('a refused pair of pending files can be recovered separately without an automatic retry', async () => {
    const { server, scheduler } = await showAssignment();
    attachPdf('first.pdf');
    await within(question(3)).findByRole('button', { name: 'Remove first.pdf' });
    attachPdf('second.pdf');
    await within(question(3)).findByRole('button', { name: 'Remove second.pdf' });
    server.refuseNextAnswerSave(404, 'not_found');

    await letTheAutosaveRun(scheduler);
    const alert = await within(question(3)).findByRole('alert');
    await letTheAutosaveRun(scheduler);

    expect(alert.textContent).toBe(assignmentTexts.files.unavailable);
    expect(server.submissions.saves).toHaveLength(1);
    const choices = within(question(3)).getAllByRole('button', { name: assignmentTexts.conflict.use });
    expect(choices).toHaveLength(2);
    const second = choices[1];
    if (second === undefined) {
      throw new Error('missing second recovery choice');
    }

    fireEvent.click(second);
    await letTheAutosaveRun(scheduler);

    await screen.findByText(assignmentTexts.save.saved);
    expect(server.submissions.saves[1]).toContain('"attachment_ids":["00000000-0000-4000-a000-000000000002"]');
    expect(within(question(3)).getByText(/first\.pdf/)).toBeTruthy();
  });

  test('a refused upload stays visible and focused after loading a written answer', async () => {
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { server, scheduler, show } = await prepareAssignment(gate);
    const work = pastSimpleSubmission(submissionId);
    const blocks = work.blocks.map((block) => (block.type === 'file' ? { ...block, allow_text_answer: true } : block));
    const file = blocks.find((block) => block.type === 'file');
    if (file === undefined) {
      throw new Error('missing file question');
    }
    server.addSubmission(student.email, tutor.email, { ...work, blocks });
    show();
    await screen.findByRole('heading', { level: 1, name: 'Past simple' });
    server.refuseNextHomeworkUpload(503, 'service_unavailable');
    attachPdf('refused.pdf');
    server.addSubmission(student.email, tutor.email, {
      ...work,
      blocks,
      version: 2,
      answers: [{ question_id: file.id, value: { text: 'Remote' }, files: [] }],
    });
    fireEvent.change(within(question(2)).getByRole('textbox'), { target: { value: 'went' } });
    await letTheAutosaveRun(scheduler);

    fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
    await within(question(3)).findByDisplayValue('Remote');
    release();

    const alert = await within(question(3)).findByRole('alert');
    expect(alert.textContent).toBe(assignmentTexts.files.busy);
    expect(document.activeElement).toBe(alert);
    expect(within(question(3)).getByRole('textbox')).toHaveProperty('value', 'Remote');
  });

  test('a return keeps the frozen choice read-only and restores only the manual answer', async () => {
    const { server, scheduler } = await showAssignment();
    fireEvent.click(within(question(1)).getByRole('radio', { name: 'went' }));
    const input = question(3).querySelector<HTMLInputElement>('input[type="file"]');
    if (input === null) {
      throw new Error('the file question shows no file input');
    }
    fireEvent.change(input, {
      target: { files: [new File(['%PDF-1.7'], 'return.pdf', { type: 'application/pdf' })] },
    });
    await within(question(3)).findByText('return.pdf');
    const work = pastSimpleSubmission(submissionId);
    server.addSubmission(student.email, tutor.email, { ...work, status: 'submitted', editable_question_ids: [] });
    server.returnSubmission(submissionId);
    server.refuseNextAnswerSave(409, 'answer_frozen');

    await letTheAutosaveRun(scheduler);
    const restore = await within(question(3)).findByRole('button', { name: assignmentTexts.conflict.use });
    fireEvent.click(restore);
    await letTheAutosaveRun(scheduler);

    await waitFor(() => {
      expect(server.submissions.saves).toHaveLength(2);
    });
    expect(within(question(1)).queryByRole('button', { name: assignmentTexts.conflict.use })).toBeNull();
    expect(within(question(1)).getByText('Your unsaved answer: went')).toBeTruthy();
    expect(server.submissions.saves[1]).toContain('"version":2');
    expect(server.submissions.saves[1]).toMatch(/"attachment_ids":\["[^"]+"\]/);
    await within(question(3)).findByText('return.pdf');
    expect(server.submissions.saves[1]).not.toContain('option_ids');
  });

  test('a second conflict keeps the earlier alternative even when the new value matches the server', async () => {
    const { server, scheduler } = await showAssignment();
    const field = within(question(2)).getByRole('textbox');
    server.refuseNextAnswerSave(409, 'conflict');
    fireEvent.change(field, { target: { value: 'went' } });
    await letTheAutosaveRun(scheduler);
    fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));
    await screen.findByRole('button', { name: assignmentTexts.conflict.use });
    server.refuseNextAnswerSave(409, 'conflict');

    fireEvent.change(field, { target: { value: 'go' } });
    fireEvent.change(field, { target: { value: '' } });
    await letTheAutosaveRun(scheduler);
    fireEvent.click(await screen.findByRole('button', { name: assignmentTexts.conflict.load }));

    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('button', { name: assignmentTexts.conflict.use }));
    });
    expect(screen.getByText('Your unsaved answer: went')).toBeTruthy();
    expect(server.submissions.saves).toHaveLength(2);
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
