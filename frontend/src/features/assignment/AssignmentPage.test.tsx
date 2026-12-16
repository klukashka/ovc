import { QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { FollowingQueryClient } from '../../app/queryClient.ts';
import { type ApiClient, ApiClientContext, asApiError, createApiClient } from '../../lib/api/client.ts';
import { pastSimpleQuestions, pastSimpleSubmission } from '../../lib/api/fakeSubmissions.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { AssignmentPage, submitForSession } from './AssignmentPage.tsx';
import { type Submission, fetchSubmission } from './api.ts';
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
  readonly server: FakeAuthServer;
  readonly scheduler: ManualScheduler;
}

interface PreparedAssignment extends ShownAssignment {
  readonly show: () => void;
  readonly client: ApiClient;
  readonly cache: FollowingQueryClient;
  readonly session: Session;
  readonly navigate: (path: string) => Promise<void>;
}

async function prepareAssignment(): Promise<PreparedAssignment> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount({ ...student, role: 'student' });
  server.addSubmission(student.email, tutor.email, pastSimpleSubmission(submissionId));
  const scheduler = manualScheduler();
  const session = new Session({ origin, transport: server.transport(), locks: memoryLocks(), scheduler });
  await session.signIn(student.email, student.password);
  const cache = new FollowingQueryClient();
  const client = createApiClient(origin, session.authorizedFetch);
  const router = createMemoryRouter(
    [
      { path: '/', element: <main /> },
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
          <ApiClientContext value={client}>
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
  const navigate = async (path: string): Promise<void> => {
    await act(async () => {
      await router.navigate(path);
    });
  };
  return { server, scheduler, show, cache, client, session, navigate };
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

interface Barrier {
  readonly reached: Promise<void>;
  readonly release: () => void;
  readonly hold: () => Promise<void>;
}

function barrier(): Barrier {
  let release = (): void => undefined;
  let arrive = (): void => undefined;
  const reached = new Promise<void>((resolve) => {
    arrive = resolve;
  });
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    reached,
    release,
    hold: (): Promise<void> => {
      arrive();
      return waiting;
    },
  };
}

const key = submissionKey(submissionId);
const deadline = '2027-01-15T12:00:00Z';

function setDraft(server: FakeAuthServer, version: number, text: string, deadlineAt: string | null = null): void {
  server.addSubmission(student.email, tutor.email, {
    ...pastSimpleSubmission(submissionId),
    version,
    status: 'draft',
    deadline_at: deadlineAt,
    answers: [{ question_id: pastSimpleQuestions.text, value: { text }, files: [] }],
  });
}

function textField(): HTMLInputElement {
  return within(question(2)).getByRole<HTMLInputElement>('textbox');
}

interface PendingSave extends PreparedAssignment {
  readonly send: Barrier;
  readonly saved: Barrier;
  readonly read: Barrier;
}

async function releaseResponse(response: Barrier): Promise<void> {
  await act(async () => {
    response.release();
    await Promise.resolve();
  });
}

async function leaveWithSavePending(): Promise<PendingSave> {
  const page = await prepareAssignment();
  setDraft(page.server, 2, 'old');
  page.show();
  await screen.findByDisplayValue('old');
  const send = barrier();
  const saved = barrier();
  const read = barrier();
  const path = `/api/v1/submissions/${submissionId}`;
  let firstRead = true;
  page.client.use({
    async onRequest({ request }): Promise<void> {
      if (request.method === 'PUT' && new URL(request.url).pathname === `${path}/answers`) await send.hold();
    },
    async onResponse({ request }): Promise<void> {
      const pathname = new URL(request.url).pathname;
      if (request.method === 'PUT' && pathname === `${path}/answers`) await saved.hold();
      if (firstRead && request.method === 'GET' && pathname === path) {
        firstRead = false;
        await read.hold();
      }
    },
  });
  fireEvent.change(textField(), { target: { value: 'went' } });
  await page.navigate('/');
  await send.reached;
  return { ...page, send, saved, read };
}

async function reopenBeforeSave(): Promise<PendingSave> {
  const page = await leaveWithSavePending();
  await page.navigate(`/homework/${submissionId}`);
  await page.read.reached;
  page.send.release();
  await page.saved.reached;
  return page;
}

describe('autosave after leaving the assignment', () => {
  test.each(['GET', 'PUT'])('version 3 survives reopening when %s finishes first', async (first) => {
    const { cache, read, saved } = await reopenBeforeSave();
    const versions: number[] = [];
    const unsubscribe = cache.getQueryCache().subscribe(() => {
      const version = cache.getQueryData<Submission>(key)?.version;
      if (version !== undefined && version !== versions.at(-1)) versions.push(version);
    });

    if (first === 'GET') {
      await releaseResponse(read);
      await waitFor(() => {
        expect(cache.getQueryState(key)?.fetchStatus).toBe('idle');
      });
      await releaseResponse(saved);
    } else {
      await releaseResponse(saved);
      await screen.findByDisplayValue('went');
      await releaseResponse(read);
    }

    await waitFor(() => {
      expect(cache.getQueryState(key)?.fetchStatus).toBe('idle');
      expect(textField().value).toBe('went');
    });
    unsubscribe();
    expect(versions.slice(versions.indexOf(3))).toEqual([3]);
    expect(cache.getQueryData<Submission>(key)?.answers.get(pastSimpleQuestions.text)?.text).toBe('went');
  });

  test('a delayed replacement read cannot reopen the draft after submission', async () => {
    const { cache, client, session, read, saved } = await reopenBeforeSave();
    const replacement = barrier();
    const signals: AbortSignal[] = [];
    const path = `/api/v1/submissions/${submissionId}`;
    let waiting = true;
    client.use({
      async onResponse({ request }): Promise<void> {
        if (waiting && request.method === 'GET' && new URL(request.url).pathname === path) {
          waiting = false;
          signals.push(request.signal);
          await replacement.hold();
        }
      },
    });
    await releaseResponse(saved);
    await replacement.reached;
    await releaseResponse(read);
    await screen.findByDisplayValue('went');
    const versions = [cache.getQueryData<Submission>(key)?.version];
    const unsubscribe = cache.getQueryCache().subscribe(() => {
      const version = cache.getQueryData<Submission>(key)?.version;
      if (version !== undefined && version !== versions.at(-1)) versions.push(version);
    });

    await act(async () => {
      const result = await submitForSession(client, cache, session, session.currentEpoch(), submissionId, 3);
      expect(result?.kind).toBe('submitted');
    });
    await waitFor(() => {
      if (!textField().readOnly) throw new Error('Waiting for the submitted assignment');
    });
    await releaseResponse(replacement);

    await waitFor(() => {
      expect(cache.getQueryState(key)?.fetchStatus).toBe('idle');
      expect(cache.getQueryData<Submission>(key)?.status).toBe('submitted');
    });
    unsubscribe();
    expect(versions).toEqual([3, 4]);
    expect(signals.map((signal) => signal.aborted)).toEqual([false]);
    expect(cache.getQueryData<Submission>(key)?.version).toBe(4);
    expect(textField().readOnly).toBe(true);
    expect(textField().value).toBe('went');
    expect(screen.queryByRole('button', { name: assignmentTexts.submit.action })).toBeNull();
  });

  test('the replacement read picks up a changed deadline without a version increment', async () => {
    const { server, cache, read, saved } = await reopenBeforeSave();
    setDraft(server, 3, 'went', deadline);

    await releaseResponse(saved);
    await screen.findByDisplayValue('went');
    await releaseResponse(read);

    expect(await screen.findByText(/15:00/)).not.toBeNull();
    expect(cache.getQueryData<Submission>(key)?.deadlineAt).toBe(deadline);
    expect(cache.getQueryData<Submission>(key)?.version).toBe(3);
  });

  test('new typing survives both responses and the replacement read', async () => {
    const { cache, read, saved, scheduler } = await reopenBeforeSave();
    fireEvent.change(textField(), { target: { value: 'went home' } });

    await releaseResponse(saved);
    await releaseResponse(read);

    await waitFor(() => {
      expect(cache.getQueryData<Submission>(key)?.version).toBe(3);
      expect(cache.getQueryState(key)?.fetchStatus).toBe('idle');
    });
    expect(textField().value).toBe('went home');
    await letTheAutosaveRun(scheduler);
    const load = await screen.findByRole('button', { name: assignmentTexts.conflict.load });
    expect(textField().value).toBe('went home');
    fireEvent.click(load);
    const use = await screen.findByRole('button', { name: assignmentTexts.conflict.use });
    expect(textField().value).toBe('went');
    fireEvent.click(use);
    await letTheAutosaveRun(scheduler);

    await waitFor(() => {
      expect(cache.getQueryData<Submission>(key)?.version).toBe(4);
    });
    expect(cache.getQueryData<Submission>(key)?.answers.get(pastSimpleQuestions.text)?.text).toBe('went home');
    expect(textField().value).toBe('went home');
  });

  test('a newer read wins over an older save', async () => {
    const page = await leaveWithSavePending();
    page.send.release();
    await page.saved.reached;
    setDraft(page.server, 4, 'newer');
    await page.navigate(`/homework/${submissionId}`);
    await page.read.reached;
    await releaseResponse(page.read);
    await screen.findByDisplayValue('newer');

    await releaseResponse(page.saved);

    expect(page.cache.getQueryData<Submission>(key)?.version).toBe(4);
    expect(textField().value).toBe('newer');
  });

  test('a previous session’s submit response cannot populate the cache or cancel the new read', async () => {
    const { server, client, session, cache, show, navigate } = await prepareAssignment();
    setDraft(server, 2, 'old');
    show();
    await screen.findByDisplayValue('old');
    const submitted = barrier();
    const reading = barrier();
    let submitStatus = 0;
    const path = `/api/v1/submissions/${submissionId}`;
    client.use({
      async onResponse({ request, response }): Promise<void> {
        const pathname = new URL(request.url).pathname;
        if (request.method === 'POST' && pathname === `${path}/submit`) {
          submitStatus = response.status;
          await submitted.hold();
        }
        if (request.method === 'GET' && pathname === path) await reading.hold();
      },
    });
    const pending = submitForSession(client, cache, session, session.currentEpoch(), submissionId, 2);
    await submitted.reached;
    await navigate('/');
    await session.signOut();
    cache.clear();
    await session.signIn(tutor.email, tutor.password);
    const current = cache
      .query({
        queryKey: key,
        queryFn: ({ signal }) => fetchSubmission(client, submissionId, signal),
        retry: false,
      })
      .catch((error: unknown) => asApiError(error).status);
    await reading.reached;

    await releaseResponse(submitted);
    const result = await pending;
    const state = cache.getQueryState(key);
    await releaseResponse(reading);

    expect(submitStatus).toBe(200);
    expect(result).toBeNull();
    expect(state?.fetchStatus).toBe('fetching');
    expect(state?.data).toBeUndefined();
    expect(state?.isInvalidated).toBe(false);
    expect(await current).toBe(404);
    expect(cache.getQueryData(key)).toBeUndefined();
  });

  test('a queued edit cannot follow a pending save into another session', async () => {
    const { client, scheduler, session, cache, show, navigate } = await prepareAssignment();
    show();
    await screen.findByRole('heading', { level: 1, name: 'Past simple' });
    const saved = barrier();
    const path = `/api/v1/submissions/${submissionId}/answers`;
    let puts = 0;
    client.use({
      onRequest({ request }): void {
        if (request.method === 'PUT' && new URL(request.url).pathname === path) puts += 1;
      },
      async onResponse({ request }): Promise<void> {
        if (request.method === 'PUT' && new URL(request.url).pathname === path) await saved.hold();
      },
    });
    fireEvent.change(textField(), { target: { value: 'went' } });
    await letTheAutosaveRun(scheduler);
    await saved.reached;
    fireEvent.change(textField(), { target: { value: 'went home' } });
    await navigate('/');
    await session.signOut();
    cache.clear();
    await session.signIn(tutor.email, tutor.password);

    await releaseResponse(saved);
    await letTheAutosaveRun(scheduler);

    expect(puts).toBe(1);
    expect(cache.getQueryData(key)).toBeUndefined();
  });

  test('the previous session cannot repopulate the cache', async () => {
    const { session, cache, send, saved } = await leaveWithSavePending();
    send.release();
    await saved.reached;
    await session.signOut();
    cache.clear();
    await session.signIn(tutor.email, tutor.password);

    await releaseResponse(saved);

    expect(cache.getQueryData(key)).toBeUndefined();
  });
});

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
