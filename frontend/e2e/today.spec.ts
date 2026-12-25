import type { Page } from '@playwright/test';

import {
  type TestAccount,
  newTestAccount,
  pageSettled,
  registerTutor,
  seedAccount,
  signInThroughTheApi,
} from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type Diagnostics, diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { holdThePageModule } from './held-module.ts';
import {
  accountId,
  expectReadyForNavigation,
  firstPageFrameReceived,
  todayQueryPaths,
  trafficAfterReady,
  waitForSockets,
} from './realtime.ts';
import { createPastSimpleTemplate, onlySubmission, pastSimple } from './assignment.ts';
import { issueThroughTheApi } from './homework.ts';
import { channelOf } from './messages.ts';
import { answerTextAndSubmit } from './review.ts';
import {
  addDays,
  cancelThisLesson,
  daytimeZone,
  hourIn,
  isoWeekday,
  localClock,
  localDate,
  scheduleLessonsWithIds,
} from './schedule.ts';
import {
  accessToken,
  callApi,
  createCard,
  createGroup,
  decideJoinRequest,
  enterTutorCode,
  seedActiveStudent,
  seedJoinRequests,
  tutorCode,
} from './tutoring.ts';

const markup = '<img src=x onerror="document.title=1"><b>Bold</b>';
const chatRefetchDelayMilliseconds = 1_000;

interface LocalTime {
  readonly zone: string;
  readonly date: string;
  readonly start: string;
}

function laterToday(now: number): LocalTime {
  const zone = daytimeZone(now);
  const start = hourIn(now, zone) + 3;
  return { zone, date: localDate(now, zone), start: `${String(start).padStart(2, '0')}:00` };
}

async function setTimezone(deployment: Deployment, account: TestAccount, zone: string): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, account), 'PATCH', '/users/me', {
    timezone: zone,
  });
  expect(answer.status).toBe(200);
}

async function setBio(deployment: Deployment, account: TestAccount): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, account), 'PATCH', '/users/me', {
    bio: 'I teach conversation.',
  });
  expect(answer.status).toBe(200);
}

async function tutorWithLessonToday(
  deployment: Deployment,
  now: number,
  names: { readonly tutor: string; readonly student: string; readonly title: string },
): Promise<{ readonly tutor: TestAccount; readonly student: TestAccount; readonly cardId: string }> {
  const when = laterToday(now);
  const tutor = await seedVerifiedUser(deployment, names.tutor, 'en');
  await setTimezone(deployment, tutor, when.zone);
  const { student, cardId } = await seedActiveStudent(deployment, tutor, names.student, 'en');
  await scheduleLessonsWithIds(deployment, tutor, {
    relationship_id: cardId,
    title: names.title,
    date: when.date,
    start: when.start,
    duration_minutes: 60,
  });
  return { tutor, student, cardId };
}

async function createAssignment(deployment: Deployment, account: TestAccount): Promise<void> {
  const answer = await callApi(deployment, await accessToken(deployment, account), 'POST', '/library/templates', {
    title: 'First quiz',
    folder_id: null,
    blocks: [],
  });
  expect(answer.status).toBe(201);
}

async function openToday(page: Page, now: number): Promise<void> {
  await page.clock.install({ time: now });
  await page.goto('/today');
}

function lessons(page: Page): ReturnType<Page['getByRole']> {
  return page.getByRole('list', { name: 'Lessons today', exact: true });
}

function checklist(page: Page): ReturnType<Page['getByRole']> {
  return page.getByRole('region', { name: 'Getting started' });
}

test.describe('Today', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test('a tutor with a lesson today sees it on Today', async ({ page, deployment, control }) => {
    const now = await control.now();
    const when = laterToday(now);
    const { tutor, cardId } = await tutorWithLessonToday(deployment, now, {
      tutor: 'Tutor',
      student: 'Vera Student',
      title: 'Conversation practice',
    });
    await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: cardId,
      title: 'Tomorrow lesson',
      date: addDays(when.date, 1),
      start: when.start,
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, tutor);

    await openToday(page, now);

    const row = page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Conversation practice');
    await expect(row).toContainText('Vera Student');
    await expect(row).not.toContainText('Scheduled');
    await expect(row).toContainText(when.start);
    await expect(row).toHaveAttribute('href', /^\/lessons\//);
    await expect(page.getByRole('main')).not.toContainText('Tomorrow lesson');
  });

  test('copying from the unfinished invitation step copies only the displayed active code', async ({
    page,
    deployment,
    browserName,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'New tutor', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    if (browserName === 'chromium')
      await page
        .context()
        .grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(page.url()).origin });
    const code = await page.locator('[data-invite-card] bdi').innerText();

    await checklist(page).getByRole('button', { name: 'Copy code' }).click();

    await expect(checklist(page).getByRole('status')).toHaveText('Code copied.');
    if (browserName === 'chromium') expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(code);
  });

  for (const width of [360, 800, 1280]) {
    test(`aligns the first-run links at ${String(width)}px`, async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'New tutor', 'en');
      await setBio(deployment, tutor);
      await signInThroughTheApi(page, tutor);
      await page.setViewportSize({ width, height: 900 });

      await page.goto('/today');

      await expect(checklist(page).getByRole('link')).toHaveCount(3);
      const bounds = await checklist(page)
        .getByRole('link')
        .evaluateAll((links) =>
          links.map((link) => {
            const { left, right, width, height } = link.getBoundingClientRect();
            const row = link.closest('li');
            return { left, right, full: row !== null && width >= row.clientWidth && height >= 44 };
          }),
        );

      expect(new Set(bounds.map(({ left }) => left)).size).toBe(1);
      expect(new Set(bounds.map(({ right }) => right)).size).toBe(1);
      expect(bounds.every(({ full }) => full)).toBe(true);
    });
  }

  test('a new tutor sees the four undone checklist steps', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'New tutor', 'en');
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    const steps = checklist(page).getByRole('listitem');
    const dismiss = checklist(page).getByRole('button', { name: 'Dismiss' });
    await expect(dismiss).toHaveAttribute('data-hint', 'Dismiss');
    await expect(dismiss.locator('svg')).toBeVisible();
    await expect(dismiss).toHaveText('');
    await expect(steps).toHaveCount(4);
    await expect(steps).toHaveText([
      /Fill in your profile.*not done/,
      /Invite a student.*not done/,
      /Schedule a lesson.*not done/,
      /Create an assignment.*not done/,
    ]);
    await expect(checklist(page).getByRole('link', { name: 'Open your profile' })).toHaveAttribute(
      'href',
      '/settings/profile#details',
    );
  });

  for (const repeat of [false, true]) {
    test(`profile name receives focus from the checklist, repeat=${String(repeat)}`, async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'New tutor', 'en');
      await signInThroughTheApi(page, tutor);
      await page.goto('/today');
      const link = checklist(page).getByRole('link', { name: 'Open your profile' });
      const name = page.getByRole('textbox', { name: 'Name', exact: true });
      if (repeat) {
        await link.click();
        await name.waitFor();
        await page.goBack();
      }

      await link.click();

      await expect(name).toBeFocused();
    });
  }

  test('a tutor with a bio, a student, a lesson and an assignment sees no checklist', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { tutor } = await tutorWithLessonToday(deployment, now, {
      tutor: 'Busy tutor',
      student: 'Vera Student',
      title: 'Lesson',
    });
    await setBio(deployment, tutor);
    await createAssignment(deployment, tutor);
    await signInThroughTheApi(page, tutor);
    const ready = trafficAfterReady(page, todayQueryPaths);
    await ready.initialize();

    await openToday(page, now);
    await expectReadyForNavigation(page, ready);

    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]'),
    ).toHaveCount(1);
    await expect(checklist(page)).toHaveCount(0);
  });

  test('an unconfirmed tutor sees the confirmation prompt in the checklist and no closed route is requested', async ({
    page,
    deployment,
  }) => {
    const account = newTestAccount('Unconfirmed tutor');
    await registerTutor(deployment, account, 'en');
    await signInThroughTheApi(page, account);
    const closedPaths = [
      '/api/v1/students',
      '/api/v1/join-requests',
      '/api/v1/groups',
      '/api/v1/issues',
      '/api/v1/review-queue',
    ];
    const closedRequests: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (closedPaths.includes(path)) {
        closedRequests.push(path);
      }
    });

    await page.goto('/today');

    await expect(checklist(page).getByText('Confirm your email to invite students.')).toBeVisible();
    await expect(checklist(page).getByText('Confirm your email to schedule lessons.')).toBeVisible();
    await expect(page.getByRole('region', { name: 'In queue' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Send again' })).toHaveCount(1);
    expect(closedRequests).toEqual([]);
  });

  test('a tutor can resend once after the initial cooldown', async ({ page, deployment, control }) => {
    const account = newTestAccount('Tutor awaiting confirmation');
    await registerTutor(deployment, account, 'en');
    await signInThroughTheApi(page, account);
    await control.advance(61);
    await page.goto('/today');
    const path = '/api/v1/auth/verify-email/resend';
    const requests: string[] = [];
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === path) requests.push(request.method());
    });
    const response = page.waitForResponse((value) => new URL(value.url()).pathname === path);
    const send = page.getByRole('button', { name: 'Send again' });

    await send.press('Enter');
    const result = await response;
    const sent = page.getByRole('button', { name: 'The email was sent again.' });
    await sent.press('Enter');

    expect(result.status()).toBe(202);
    await expect(sent).toBeDisabled();
    expect(requests).toEqual(['POST']);
  });

  test('Dismiss hides the checklist for good after reloading Today', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Dismissing tutor', 'en');
    await signInThroughTheApi(page, tutor);
    let dismissals = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/tutor/settings' && request.method() === 'PATCH') {
        dismissals += 1;
      }
    });
    await page.goto('/today');
    const dismiss = checklist(page).getByRole('button', { name: 'Dismiss' });

    await dismiss.click();
    await checklist(page).waitFor({ state: 'detached' });
    await page.reload();
    await page.getByRole('button', { name: 'Show tips' }).waitFor();

    await expect(checklist(page)).toHaveCount(0);
    expect(dismissals).toBe(1);
    const settings = await callApi(deployment, await accessToken(deployment, tutor), 'GET', '/tutor/settings');
    expect(settings.body).toMatchObject({ onboarding_dismissed: true });
  });

  test('Dismiss before the Needs attention texts load moves focus to the page heading', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Early dismissing tutor', 'en');
    await signInThroughTheApi(page, tutor);
    const held = await holdThePageModule(page, 'panelTexts.en');
    try {
      await page.goto('/today');
      await held.requested;
      const dismiss = checklist(page).getByRole('button', { name: 'Dismiss' });
      await dismiss.waitFor();

      await dismiss.click();

      await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
      await expect(checklist(page)).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'In queue' })).toHaveCount(0);
    } finally {
      held.release();
      await pageSettled(page);
    }
  });

  test('unread messages show the channel name and count without a preview', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const sent = await callApi(
      deployment,
      await accessToken(deployment, student),
      'POST',
      `/channels/${channel}/messages`,
      {
        body: 'A secret question about homework',
        attachment_ids: [],
      },
    );
    expect(sent.status).toBe(201);
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    const unread = page.getByRole('region', { name: 'In queue' });
    const row = unread.getByRole('listitem');
    await expect(row).toHaveCount(1);
    await expect(row).toContainText('Vera Student');
    await expect(row).toContainText('1');
    await expect(row.getByRole('link')).toHaveAttribute('href', '/messages');
    await expect(page.getByRole('main')).not.toContainText('A secret question about homework');
    await expect(unread.getByRole('link', { name: /1 unread chat/ })).toBeVisible();
  });

  test('Today makes only its listed requests', async ({ page, deployment, control }) => {
    const now = await control.now();
    const when = laterToday(now);
    const { tutor, cardId } = await tutorWithLessonToday(deployment, now, {
      tutor: 'Tutor',
      student: 'Vera Student',
      title: 'First lesson',
    });
    for (const [title, hourOffset] of [
      ['Second lesson', 1],
      ['Third lesson', 2],
    ] as const) {
      await scheduleLessonsWithIds(deployment, tutor, {
        relationship_id: cardId,
        title,
        date: when.date,
        start: `${String(Number(when.start.slice(0, 2)) + hourOffset).padStart(2, '0')}:00`,
        duration_minutes: 60,
      });
    }
    await signInThroughTheApi(page, tutor);
    const requested: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (
        url.pathname.startsWith('/api/v1/') &&
        url.pathname !== '/api/v1/ws' &&
        !url.pathname.startsWith('/api/v1/auth/')
      ) {
        requested.push(`${url.pathname}${url.search}`);
      }
    });
    const ready = trafficAfterReady(page, todayQueryPaths);
    await ready.initialize();

    await openToday(page, now);
    await expectReadyForNavigation(page, ready);
    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]'),
    ).toHaveCount(3);

    const paths = requested.map((read) => new URL(read, 'https://ovc.invalid').pathname);
    expect([...new Set(paths)].sort()).toEqual(
      [
        '/api/v1/channels/unread',
        '/api/v1/home',
        '/api/v1/join-requests/count',
        '/api/v1/review-queue',
        '/api/v1/users/me',
      ].sort(),
    );
    expect(requested.filter((read) => read === '/api/v1/home').length).toBeGreaterThanOrEqual(1);
    expect(
      Math.max(...[...new Set(requested)].map((read) => requested.filter((entry) => entry === read).length)),
    ).toBeLessThanOrEqual(2);
  });

  test('a weekly series of three lessons, whose three lesson frames commit together, costs at most two /home reads on an open Today', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const when = laterToday(now);
    const { tutor, cardId } = await tutorWithLessonToday(deployment, now, {
      tutor: 'Tutor',
      student: 'Vera Student',
      title: 'First lesson',
    });
    await signInThroughTheApi(page, tutor);
    const ready = trafficAfterReady(page, todayQueryPaths);
    await ready.initialize();
    await openToday(page, now);
    await expectReadyForNavigation(page, ready);
    await page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]').first().waitFor();
    let started = 0;
    let finished = 0;
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/home') started += 1;
    });
    page.on('requestfinished', (request) => {
      if (new URL(request.url()).pathname === '/api/v1/home') finished += 1;
    });

    await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: cardId,
      title: 'Series lesson',
      date: when.date,
      start: `${String(Number(when.start.slice(0, 2)) + 1).padStart(2, '0')}:00`,
      duration_minutes: 60,
      weekdays: [isoWeekday(when.date)],
      count: 3,
    });
    await page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]').nth(1).waitFor();

    await expect.poll(() => started > 0 && started === finished).toBe(true);
    expect(started).toBeLessThanOrEqual(2);
  });

  test('a lesson title, group name, student name and channel label with markup show as text on Today', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const when = laterToday(now);
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await setTimezone(deployment, tutor, when.zone);
    const { student, cardId } = await seedActiveStudent(deployment, tutor, markup, 'en');
    const groupId = await createGroup(deployment, tutor, markup, [cardId]);
    await scheduleLessonsWithIds(deployment, tutor, {
      group_id: groupId,
      title: markup,
      date: when.date,
      start: when.start,
      duration_minutes: 60,
    });
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const sent = await callApi(
      deployment,
      await accessToken(deployment, student),
      'POST',
      `/channels/${channel}/messages`,
      {
        body: 'Hello',
        attachment_ids: [],
      },
    );
    expect(sent.status).toBe(201);
    const template = await createPastSimpleTemplate(deployment, tutor, { texts: { ...pastSimple, title: markup } });
    await issueThroughTheApi(
      deployment,
      tutor,
      template,
      { relationship_id: cardId },
      { deadlineAt: new Date(now + 2 * 24 * 60 * 60 * 1_000).toISOString() },
    );
    await answerTextAndSubmit(deployment, student, await onlySubmission(deployment, student), 'went');
    const requester = await seedAccount(deployment, markup, 'student', 'en');
    await enterTutorCode(deployment, requester, await tutorCode(deployment, tutor));
    await signInThroughTheApi(page, tutor);

    await openToday(page, now);

    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]'),
    ).toContainText(markup);
    const attention = page.getByRole('region', { name: 'In queue' });
    await expect(attention.locator('[data-row="unread"]')).toContainText(markup);
    await expect(attention.locator('[data-row="checking"]')).toContainText(markup);
    await expect(attention.getByRole('link', { name: /Due / })).toContainText(markup);
    await expect(attention.getByRole('button', { name: `Accept ${markup}` })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Next lesson' }).locator('bdi')).toHaveText([markup, markup]);
    await expect(page.getByRole('region', { name: 'Invite a student' }).locator('bdi')).toContainText(
      await tutorCode(deployment, tutor),
    );
    await expect(page.getByRole('region', { name: 'Recent updates' }).getByRole('listitem')).toContainText(markup);
    await expect(page.getByRole('main').locator('img, b')).toHaveCount(0);
    await expect(page).toHaveTitle('Today · OVC');
  });

  test("an account change inside the app clears Today's lessons", async ({ page, deployment, control }) => {
    const now = await control.now();
    const { tutor } = await tutorWithLessonToday(deployment, now, {
      tutor: 'First tutor',
      student: 'Vera Student',
      title: 'First tutor lesson',
    });
    const other = await seedVerifiedUser(deployment, 'Second tutor', 'en');
    await signInThroughTheApi(page, tutor);
    await openToday(page, now);
    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]'),
    ).toHaveCount(1);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
    });

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email').fill(other.email);
    await page.getByLabel('Password', { exact: true }).fill(other.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(
      page.getByRole('region', { name: 'Lessons today', exact: true }).getByText('No lessons today'),
    ).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('First tutor lesson');
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
  });

  test('focus moves to the page heading when a live refetch removes the focused unread row', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const sent = await callApi(
      deployment,
      await accessToken(deployment, student),
      'POST',
      `/channels/${channel}/messages`,
      {
        body: 'Hello',
        attachment_ids: [],
      },
    );
    expect(sent.status).toBe(201);
    const seq = typeof sent.body === 'object' && sent.body !== null && 'seq' in sent.body ? sent.body.seq : null;
    if (typeof seq !== 'number') {
      throw new Error('the sent message has no sequence number');
    }
    await page.clock.install();
    await signInThroughTheApi(page, tutor);
    const readUpdated = firstPageFrameReceived(page, 'read.updated');
    await page.goto('/today');
    const unread = page.getByRole('region', { name: 'In queue' });
    await unread.getByRole('listitem').getByRole('link').focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    const read = await callApi(deployment, await accessToken(deployment, tutor), 'POST', `/channels/${channel}/read`, {
      seq,
    });
    await readUpdated;
    await page.clock.fastForward(chatRefetchDelayMilliseconds);

    expect(read.status).toBe(200);
    await expect(unread).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
  });

  for (const start of ['step', 'preview', 'dismiss'] as const) {
    test(`focus returns to Today from ${start} when the last checklist step is done`, async ({
      page,
      deployment,
      control,
    }) => {
      const now = await control.now();
      const when = laterToday(now);
      const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
      await setTimezone(deployment, tutor, when.zone);
      await setBio(deployment, tutor);
      await createAssignment(deployment, tutor);
      const student = await seedActiveStudent(deployment, tutor, 'Anna Student', 'en');
      await signInThroughTheApi(page, tutor);
      await openToday(page, now);
      const dismiss = checklist(page).getByRole('button', { name: 'Dismiss' });
      if (start === 'step') {
        await checklist(page).getByRole('link', { name: 'Open the schedule' }).focus();
      } else if (start === 'preview') {
        await dismiss.click();
        await page.getByRole('button', { name: 'Show tips' }).click();
        await checklist(page).getByRole('heading').waitFor();
      } else {
        await dismiss.focus();
      }
      await waitForSockets(deployment, await accountId(deployment, tutor), 1);

      await scheduleLessonsWithIds(deployment, tutor, {
        relationship_id: student.cardId,
        title: 'First lesson',
        date: when.date,
        start: when.start,
        duration_minutes: 60,
      });

      await expect(checklist(page)).toHaveCount(0);
      await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toBeFocused();
    });
  }

  test('focus moves to the checklist heading when a live refetch marks the focused step done', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    await checklist(page).getByRole('link', { name: 'Open Students' }).focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    await createCard(deployment, tutor, 'Vera Student', null);

    await expect(checklist(page).getByRole('link', { name: 'Open Students' })).toHaveCount(0);
    await expect(checklist(page).getByRole('heading', { name: 'Getting started' })).toBeFocused();
  });
});

interface SoonLesson {
  readonly title: string;
  readonly minutesAhead: number;
}

interface TutorWithSoonLessons {
  readonly tutor: TestAccount;
  readonly zone: string;
  readonly lessonIds: readonly string[];
}

async function tutorWithSoonLessons(
  deployment: Deployment,
  now: number,
  soon: readonly SoonLesson[],
): Promise<TutorWithSoonLessons> {
  const zone = daytimeZone(now);
  const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
  await setTimezone(deployment, tutor, zone);
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
  const lessonIds: string[] = [];
  for (const lesson of soon) {
    const start = now + lesson.minutesAhead * 60_000;
    const [scheduled] = await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: cardId,
      title: lesson.title,
      date: localDate(start, zone),
      start: localClock(start, zone),
      duration_minutes: 30,
    });
    if (scheduled === undefined) {
      throw new Error('no lesson was scheduled');
    }
    lessonIds.push(scheduled.id);
  }
  return { tutor, zone, lessonIds };
}

async function tutorWithOverlappingLessonsInTheirWindows(
  deployment: Deployment,
  now: number,
  soon: readonly SoonLesson[],
): Promise<TestAccount> {
  const zone = daytimeZone(now);
  const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
  await setTimezone(deployment, tutor, zone);
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
  for (const lesson of soon) {
    const start = now + lesson.minutesAhead * 60_000;
    const answer = await callApi(deployment, await accessToken(deployment, tutor), 'POST', '/lessons', {
      relationship_id: cardId,
      title: lesson.title,
      date: localDate(start, zone),
      start: localClock(start, zone),
      duration_minutes: 30,
      allow_overlap: true,
    });
    expect(answer.status).toBe(201);
  }
  return tutor;
}

function lessonRow(page: Page, title: string): ReturnType<Page['getByRole']> {
  return lessons(page).getByRole('listitem').filter({ hasText: title });
}

function leadLesson(page: Page, title: string): ReturnType<Page['getByRole']> {
  return page.getByRole('region', { name: /^(Lesson now|Next lesson)$/ }).filter({ hasText: title });
}

async function joinFromToday(page: Page, title: string, diagnostics: Diagnostics, name = 'Join lesson'): Promise<Page> {
  const opened = page.context().waitForEvent('page');
  await leadLesson(page, title).getByRole('button', { name, exact: true }).click();
  const room = await opened;
  await diagnostics.watch(room);
  await expect(room.locator('#room')).toHaveAttribute('data-state', 'entered');
  return room;
}

test.describe('Join on Today', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test("the tutor's Join opens the room in one new tab without an opener and focus lands on Open again", async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const { tutor, lessonIds } = await tutorWithSoonLessons(deployment, now, [
      { title: 'Conversation practice', minutesAhead: 5 },
    ]);
    await signInThroughTheApi(page, tutor);
    const lessonReads: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'GET' && path.startsWith('/api/v1/lessons/')) {
        lessonReads.push(path);
      }
    });
    await openToday(page, now);
    const row = leadLesson(page, 'Conversation practice');
    await expect(row.getByRole('button', { name: 'Join lesson', exact: true })).toBeVisible();

    const room = await joinFromToday(page, 'Conversation practice', diagnostics);

    await expect(room.locator('#participant-name')).toHaveText('Tutor');
    await expect(room.locator('#participant-role')).toHaveText('moderator');
    expect(await room.evaluate(() => window.opener === null)).toBe(true);
    expect(page.context().pages()).toHaveLength(2);
    await expect(page).toHaveURL('/today');
    await expect(row.getByRole('button', { name: 'Open again', exact: true })).toBeFocused();
    await expect(leadLesson(page, 'Conversation practice').getByRole('link')).toHaveAttribute(
      'href',
      `/lessons/${lessonIds[0] ?? ''}`,
    );
    await expect(leadLesson(page, 'Conversation practice').getByRole('link').getByRole('button')).toHaveCount(0);
    expect(lessonReads).toEqual([]);
  });

  test('before its window the next lesson shows when the room opens with no button, and a cancelled lesson shows no control', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { tutor, zone, lessonIds } = await tutorWithSoonLessons(deployment, now, [
      { title: 'Cancelled lesson', minutesAhead: 5 },
      { title: 'Later lesson', minutesAhead: 60 },
      { title: 'Last lesson', minutesAhead: 120 },
    ]);
    await cancelThisLesson(deployment, tutor, lessonIds[0] ?? '');
    await signInThroughTheApi(page, tutor);
    const opensAt = localClock(now + 60 * 60_000 - 10 * 60_000, zone);

    await openToday(page, now);

    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]'),
    ).toHaveCount(3);
    await expect(leadLesson(page, 'Later lesson')).toContainText(`Room opens at ${opensAt}`);
    await expect(lessons(page).getByRole('button')).toHaveCount(0);
    await expect(lessonRow(page, 'Cancelled lesson')).not.toContainText('Room opens at');
    await expect(lessonRow(page, 'Last lesson')).not.toContainText('Room opens at');
  });

  test("only the lead panel's Join is filled", async ({ page, deployment, control }) => {
    const now = await control.now();
    const tutor = await tutorWithOverlappingLessonsInTheirWindows(deployment, now, [
      { title: 'First lesson', minutesAhead: 2 },
      { title: 'Second lesson', minutesAhead: 5 },
      { title: 'Third lesson', minutesAhead: 8 },
    ]);
    await signInThroughTheApi(page, tutor);

    await openToday(page, now);

    await expect(page.getByRole('main').getByRole('button', { name: 'Join lesson', exact: true })).toHaveCount(3);
    await expect(page.getByRole('main').locator('button.bg-accent')).toHaveCount(1);
    await expect(leadLesson(page, 'First lesson').locator('[data-emphasis="filled"]').getByRole('button')).toHaveText(
      'Join lesson',
    );
    await expect(lessons(page).locator('[data-emphasis="quiet"]').getByRole('button')).toHaveCount(2);
    await expect(lessonRow(page, 'Second lesson').locator('[data-emphasis="quiet"]')).toHaveCount(1);
    await expect(lessonRow(page, 'Third lesson').locator('[data-emphasis="quiet"]')).toHaveCount(1);
    await expect(
      page.locator('main [data-part="lesson-summary"], main [data-agenda] a[href^="/lessons/"]').getByRole('button'),
    ).toHaveCount(0);
  });
});

interface Box {
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
  readonly width: number;
}

async function boxOf(locator: ReturnType<Page['getByRole']>): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return { left: box.x, top: box.y, bottom: box.y + box.height, width: box.width };
}

interface PhoneLayout {
  readonly lessonLink: Box;
  readonly join: Box;
  readonly requesterName: Box;
  readonly accept: Box;
  readonly decline: Box;
  readonly newLessonInHeader: number;
  readonly week: Box;
  readonly today: Box;
  readonly next: Box;
  readonly newLessonPage: {
    readonly searchFocused: boolean;
    readonly sheet: Box;
    readonly start: Box;
    readonly duration: Box;
    readonly create: Box;
    readonly pageOverflow: number;
  };
}

async function phoneLayoutOfTodayAndSchedule(page: Page, now: number, title: string): Promise<PhoneLayout> {
  await openToday(page, now);
  const row = leadLesson(page, title);
  const request = page.getByRole('main').locator('li[data-row]').filter({ hasText: 'Requester 01' });
  const requesterName = request.getByText('Requester 01', { exact: true });
  await requesterName.waitFor();
  const today = {
    lessonLink: await boxOf(row.locator('[data-part="lesson-summary"]')),
    join: await boxOf(row.getByRole('button', { name: 'Join lesson', exact: true })),
    requesterName: await boxOf(requesterName),
    accept: await boxOf(request.getByRole('button', { name: 'Accept Requester 01' })),
    decline: await boxOf(request.getByRole('button', { name: 'Decline Requester 01' })),
  };
  await page.goto('/schedule');
  const toolbar = page.getByRole('group', { name: 'Schedule view and period' });
  await toolbar.waitFor();
  const schedule = {
    newLessonInHeader: await page.locator('main header').getByRole('button', { name: 'New lesson' }).count(),
    week: await boxOf(toolbar.getByRole('button', { name: 'Week', exact: true })),
    today: await boxOf(toolbar.getByRole('button', { name: 'Today', exact: true })),
    next: await boxOf(toolbar.getByRole('button', { name: 'Next week', exact: true })),
  };
  await page.locator('main header').getByRole('button', { name: 'New lesson' }).click();
  const form = page.getByRole('dialog', { name: 'New lesson' });
  const search = form.getByRole('searchbox');
  await search.waitFor();
  const newLessonPage = {
    searchFocused: await search.evaluate((node) => document.activeElement === node),
    start: await boxOf(form.getByLabel('Start time')),
    duration: await boxOf(form.getByLabel('Duration, minutes')),
    create: await boxOf(form.getByRole('button', { name: 'Create lesson', exact: true })),
    pageOverflow: await form.evaluate((node) => node.scrollWidth - node.clientWidth),
    sheet: await boxOf(form),
  };
  await form.getByRole('button', { name: 'Close new lesson' }).click();
  await form.waitFor({ state: 'detached' });
  return { ...today, ...schedule, newLessonPage };
}

test.describe('Today and Schedule on a phone', () => {
  test.use({ locale: 'en-GB', viewport: { width: 360, height: 780 }, colorScheme: 'light' });

  test('at 360 px Join stands at the full width under its lead lesson summary, Accept and Decline sit under the requester, Schedule keeps New lesson in the header above a two-row toolbar, and New lesson opens a sheet focused on search and returns focus on close', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { tutor } = await tutorWithSoonLessons(deployment, now, [
      { title: 'Conversation practice', minutesAhead: 5 },
    ]);
    await seedJoinRequests(deployment, tutor, 1);
    await signInThroughTheApi(page, tutor);

    const shown = await phoneLayoutOfTodayAndSchedule(page, now, 'Conversation practice');

    expect(shown.join.top).toBeGreaterThanOrEqual(shown.lessonLink.bottom);
    expect(Math.abs(shown.join.width - shown.lessonLink.width)).toBeLessThanOrEqual(1);
    expect(shown.accept.top).toBeGreaterThanOrEqual(shown.requesterName.bottom);
    expect(Math.abs(shown.decline.top - shown.accept.top)).toBeLessThanOrEqual(1);
    expect(shown.decline.left).toBeGreaterThan(shown.accept.left);
    expect(shown.newLessonInHeader).toBe(1);
    expect(shown.today.top).toBeGreaterThanOrEqual(shown.week.bottom);
    expect(Math.abs(shown.next.top - shown.today.top)).toBeLessThanOrEqual(1);
    expect(shown.newLessonPage.duration.top).toBeGreaterThanOrEqual(shown.newLessonPage.start.bottom);
    expect(shown.newLessonPage.searchFocused).toBe(true);
    expect(shown.newLessonPage.sheet.width).toBe(360);
    expect(shown.newLessonPage.duration.width).toBeGreaterThan(shown.newLessonPage.start.width);
    expect(shown.newLessonPage.create.bottom).toBeLessThanOrEqual(shown.newLessonPage.sheet.bottom);
    expect(shown.newLessonPage.create.top).toBeGreaterThan(shown.newLessonPage.start.bottom);
    expect(shown.newLessonPage.pageOverflow).toBeLessThanOrEqual(0);
    await expect(page.locator('main header').getByRole('button', { name: 'New lesson' })).toBeFocused();
  });
});

test.describe('Dismiss on a phone', () => {
  test.use({ locale: 'en-GB', viewport: { width: 360, height: 780 }, colorScheme: 'light' });

  test('focus moves to the page heading when the checklist is dismissed', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Focused tutor', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const dismiss = checklist(page).getByRole('button', { name: 'Dismiss' });

    await dismiss.click();

    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(checklist(page)).toHaveCount(0);
  });
});

test.describe('Recent updates and Students count', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 900 } });

  test('Today omits an empty Recent updates block without notification controls', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    await expect(checklist(page)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Recent updates' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /^Notifications/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: /^Notifications/ })).toHaveCount(0);
  });

  test('an invitation update opens its student card without a read action', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Invited student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const update = page
      .getByRole('region', { name: 'Recent updates' })
      .getByRole('link', { name: /Invitation accepted.*Invited student/ });
    await update.waitFor();

    await update.click();

    await expect(page).toHaveURL(`/students/${cardId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Invited student' })).toBeFocused();
  });

  test('a surviving Recent updates link retains focus after a live refetch', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await seedActiveStudent(deployment, tutor, 'First student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const link = page.getByRole('region', { name: 'Recent updates' }).getByRole('link', { name: /First student/ });
    await link.focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    await seedActiveStudent(deployment, tutor, 'Second student', 'en');

    await expect(page.getByRole('region', { name: 'Recent updates' }).getByRole('listitem')).toHaveCount(2);
    await expect(link).toBeFocused();
  });

  test('an eleventh newer update moves focus from the oldest link to the previous row', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    for (let index = 0; index < 10; index += 1) {
      await seedActiveStudent(deployment, tutor, `Student ${String(index)}`, 'en');
      await control.advance(1);
    }
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const updates = page.getByRole('region', { name: 'Recent updates' });
    const oldest = updates.getByRole('link', { name: /Student 0 / });
    await oldest.focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    await seedActiveStudent(deployment, tutor, 'Newest student', 'en');

    await expect(oldest).toHaveCount(0);
    await expect(updates.getByRole('listitem')).toHaveCount(10);
    await expect(updates.getByRole('link', { name: /Student 1 / })).toBeFocused();
  });

  test('a Students count update keeps focus on its navigation link', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const students = page.getByRole('navigation').getByRole('link', { name: /^Students/ });
    await students.focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    await seedJoinRequests(deployment, tutor, 1);

    await expect(students).toHaveAccessibleName('Students, 1 pending request');
    await expect(students).toBeFocused();
    await expect(page.getByRole('region', { name: 'In queue' }).getByRole('listitem')).toHaveCount(1);
  });
});

test.describe('Today attention actions', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 } });

  test('Today leads with the live lesson and joins it in a new tab', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const { tutor, lessonIds } = await tutorWithSoonLessons(deployment, now, [
      { title: 'Live conversation', minutesAhead: 5 },
    ]);
    const joined = await callApi(
      deployment,
      await accessToken(deployment, tutor),
      'POST',
      `/lessons/${lessonIds[0] ?? ''}/join`,
    );
    expect(joined.status).toBe(200);
    await signInThroughTheApi(page, tutor);
    await openToday(page, now);
    await page.getByRole('region', { name: 'Lesson now' }).waitFor();

    const room = await joinFromToday(page, 'Live conversation', diagnostics, 'Rejoin');

    await expect(room.locator('#room')).toHaveAttribute('data-state', 'entered');
    expect(await room.evaluate(() => window.opener === null)).toBe(true);
    await expect(
      page.getByRole('region', { name: 'Lesson now' }).getByRole('button', { name: 'Open again' }),
    ).toBeFocused();
  });

  test('accepting a request in Needs attention moves focus to the notice and the row leaves', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await seedJoinRequests(deployment, tutor, 1);
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const attention = page.getByRole('region', { name: 'In queue' });
    await attention.getByRole('button', { name: /^Accept / }).waitFor();

    await attention.getByRole('button', { name: /^Accept / }).click();

    await expect(page.getByRole('main').getByRole('status').filter({ hasText: /.+/ })).toBeFocused();
    await expect(attention.getByRole('button', { name: /^Accept / })).toHaveCount(0);
  });

  test('the last attention row going moves focus to the page heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const [requester] = await seedJoinRequests(deployment, tutor, 1);
    if (requester === undefined) {
      throw new Error('no requester was seeded');
    }
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const attention = page.getByRole('region', { name: 'In queue' });
    await attention.getByRole('button', { name: /^Accept / }).focus();
    await waitForSockets(deployment, await accountId(deployment, tutor), 1);

    await decideJoinRequest(deployment, tutor, requester.email, 'decline');

    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(attention).toHaveCount(0);
  });

  test('the unread row opens Messages on All', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const sent = await callApi(
      deployment,
      await accessToken(deployment, student),
      'POST',
      `/channels/${channel}/messages`,
      { body: 'Private message', attachment_ids: [] },
    );
    expect(sent.status).toBe(201);
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const unread = page.getByRole('region', { name: 'In queue' }).getByRole('link', { name: /1 unread chat/ });
    await unread.waitFor();

    await unread.click();

    await expect(page).toHaveURL('/messages');
    await expect(page.getByRole('button', { name: 'All', exact: true })).toHaveAttribute('aria-pressed', 'true');
  });
});
