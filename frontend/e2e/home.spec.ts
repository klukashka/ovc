import type { Locator, Page, Route } from '@playwright/test';

import { type TestAccount, emailedLinkTo, newTestAccount, seedAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type Diagnostics, diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { createPastSimpleTemplate, onlySubmission, pastSimple, questionIds } from './assignment.ts';
import { issueThroughTheApi } from './homework.ts';
import { accountId, expectReadyForNavigation, trafficAfterReady, waitForSockets } from './realtime.ts';
import { publishReview } from './results.ts';
import { answerTextAndSubmit } from './review.ts';
import {
  addDays,
  cancelThisLesson,
  editThisLesson,
  localClock,
  localDate,
  scheduleLessonsWithIds,
} from './schedule.ts';
import {
  acceptSignedIn,
  accessToken,
  callApi,
  confirmInTheOwnBrowser,
  createCard,
  createGroup,
  linkStudentThroughCode,
  registerStudentWithCode,
  seedActiveStudent,
  seedStudentThroughCode,
  signUpOnInvitation,
  tutorCode,
} from './tutoring.ts';

const markup = '<img src=x onerror="document.title=1"><b>Bold</b>';
const homeQueryPaths = ['/api/v1/home'];
const unconfirmedSectionName = 'After you confirm your email';
const withoutLinkSentence =
  'Schedule, homework and messages appear here after you confirm your email. Until then you can enter a tutor code, see your tutors and change your settings.';
const withLinkSentence =
  'Your tutor’s lessons, homework and messages appear here after you confirm your email. Until then you can see your tutor under My tutors and change your settings.';

interface TwoTutors {
  readonly maria: TestAccount;
  readonly pavel: TestAccount;
  readonly anna: TestAccount;
  readonly mariaCard: string;
  readonly pavelCard: string;
  readonly date: string;
}

async function studentWithTwoTutors(
  deployment: Deployment,
  now: number,
  names: { readonly maria: string; readonly pavel: string } = { maria: 'Maria', pavel: 'Pavel' },
): Promise<TwoTutors> {
  const maria = await seedVerifiedUser(deployment, names.maria, 'en');
  const pavel = await seedVerifiedUser(deployment, names.pavel, 'en');
  const { student: anna, cardId: mariaCard } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
  const pavelCard = await createCard(deployment, pavel, 'Anna', anna.email);
  await acceptSignedIn(deployment, anna, pavelCard.link);
  const date = addDays(localDate(now, 'Europe/Moscow'), 1);
  for (const [tutor, relationship, title, start] of [
    [maria, mariaCard, 'Maria lesson', '17:00'],
    [pavel, pavelCard.id, 'Pavel lesson', '19:00'],
  ] as const) {
    await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: relationship,
      title,
      date,
      start,
      duration_minutes: 60,
    });
  }
  return { maria, pavel, anna, mariaCard, pavelCard: pavelCard.id, date };
}

async function openHome(page: Page, now: number, address = '/home'): Promise<void> {
  await page.clock.install({ time: now });
  await page.goto(address);
}

function region(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

function weekRows(page: Page): Locator {
  return region(page, 'Next seven days').getByRole('list').getByRole('link');
}

function recordApiReads(page: Page): string[] {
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
  return requested;
}

function readPaths(requested: readonly string[]): string[] {
  return [...new Set(requested.map((read) => new URL(read, 'https://ovc.invalid').pathname))].sort();
}

interface UnconfirmedHome {
  readonly paths: readonly string[];
  readonly assignmentReads: readonly string[];
}

async function openUnconfirmedHome(
  page: Page,
  student: TestAccount,
  sentence: string,
  requested: string[],
): Promise<UnconfirmedHome> {
  await page.context().clearCookies();
  await signInThroughTheApi(page, student);
  requested.splice(0);
  const ready = trafficAfterReady(page, homeQueryPaths);
  try {
    await ready.initialize();
    await page.goto('/home');
    await expectReadyForNavigation(page, ready);
  } finally {
    await ready.dispose();
  }
  await region(page, unconfirmedSectionName).getByText(sentence, { exact: true }).waitFor();
  return {
    paths: readPaths(requested),
    assignmentReads: requested.filter((read) => read.startsWith('/api/v1/assignments')),
  };
}

test.describe('Home', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
  });

  test('Home keeps the lead lesson, To do and Recently checked in the main column and Recent updates, Next seven days and My tutors beside it', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    await page.setViewportSize({ width: 1280, height: 900 });
    await signInThroughTheApi(page, anna);
    const main = page.locator('[data-column="main"]');
    const aside = page.getByRole('complementary', { name: 'Recent updates, this week and my tutors', exact: true });

    await openHome(page, now);

    await expect(region(page, 'To do')).toBeVisible();
    await expect(region(page, 'Recently checked')).toBeVisible();
    await expect(region(page, 'Recent updates')).toBeVisible();
    expect(Math.abs((await topOf(main)) - (await topOf(aside)))).toBeLessThanOrEqual(1);
    for (const [column, names] of [
      [main, ['Next lesson', 'To do', 'Recently checked']],
      [aside, ['Recent updates', 'Next seven days', 'My tutors']],
    ] as const) {
      await expect(column.getByRole('heading', { level: 2 })).toHaveText([...names]);
      const tops = await Promise.all(names.map((name): Promise<number> => topOf(region(page, name))));
      expect(tops).toEqual([...tops].sort((left, right): number => left - right));
    }
    const sideBox = await aside.boundingBox();
    const mainBox = await main.boundingBox();
    expect(sideBox).not.toBeNull();
    expect(mainBox).not.toBeNull();
    if (sideBox === null || mainBox === null) {
      throw new Error('the Home columns have no layout boxes');
    }
    expect(sideBox.x).toBeGreaterThanOrEqual(mainBox.x + mainBox.width);
  });

  test('a student with no tutor sees My tutors with the code entry first in the side column', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const student = await seedAccount(deployment, 'Anna', 'student', 'en');
    await page.setViewportSize({ width: 1280, height: 900 });
    await signInThroughTheApi(page, student);
    const aside = page.getByRole('complementary', { name: 'Recent updates, this week and my tutors', exact: true });

    await openHome(page, now);

    await expect(aside.getByRole('heading', { level: 2 })).toHaveText([
      'My tutors',
      'Recent updates',
      'Next seven days',
    ]);
    await expect(
      region(page, 'My tutors').getByRole('textbox', { name: 'Enter your tutor’s code', exact: true }),
    ).toBeVisible();
  });

  test('the lead lesson card shows the tutor, title, time range and state with one link to the lesson', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);

    await openHome(page, now);

    const panel = region(page, 'Next lesson');
    await expect(panel.getByRole('link')).toHaveCount(1);
    await expect(panel.getByRole('link')).toHaveAccessibleName(/17:00.*18:00.*Maria lesson.*Maria/);
    await expect(panel.locator('[data-part="lead-state"]')).toHaveText('Starts at 17:00');
    await expect(panel.getByRole('link')).not.toContainText('Starts at');
    await expect(panel.getByRole('link')).toHaveAttribute('href', /^\/lessons\//);
    await expect(panel.locator('details')).toHaveCount(0);
  });

  test('the student’s next lesson shows local time and discloses the different lesson time zone', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    const updated = await callApi(deployment, await accessToken(deployment, anna), 'PATCH', '/users/me', {
      timezone: 'UTC',
    });
    if (updated.status !== 200) throw new Error(`changing the student’s time zone answered ${String(updated.status)}`);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    const panel = region(page, 'Next lesson');
    const disclosure = panel.getByText('Your local time · UTC', { exact: true });

    await disclosure.press('Enter');

    await expect(panel.getByRole('link')).toHaveAccessibleName(/14:00.*15:00.*Maria lesson/);
    await expect(panel.getByText(/In the lesson time zone \(Europe\/Moscow\).*17:00.*18:00/)).toBeVisible();
    await expect(disclosure).toBeFocused();
  });

  test('Join is the only filled button on Home and Next seven days offers no second Join', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const { anna, maria, mariaCard } = await studentWithTwoTutors(deployment, now);
    const lesson = await lessonSoon(
      deployment,
      maria,
      { relationship_id: mariaCard },
      'Live practice',
      now + 5 * 60_000,
    );
    await tutorJoins(deployment, maria, lesson);
    await signInThroughTheApi(page, anna);

    await openHome(page, now);

    await expect(homeJoinButton(page, 'Join')).toBeVisible();
    await expect(page.getByRole('main').locator('a.bg-accent, button.bg-accent')).toHaveCount(1);
    await expect(
      region(page, 'Next lesson').locator('[data-part="join"][data-emphasis="filled"] button.bg-accent'),
    ).toHaveCount(1);
    await expect(region(page, 'Next seven days').getByRole('button')).toHaveCount(0);
    await expect(weekRows(page).filter({ hasText: 'Live practice' })).toHaveAttribute('href', `/lessons/${lesson}`);
  });

  test('Fix on a returned assignment opens its assignment page with the heading focused', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna', 'en');
    const template = await createPastSimpleTemplate(deployment, tutor);
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    const submission = await onlySubmission(deployment, student);
    await answerTextAndSubmit(deployment, student, submission, 'went');
    await publishReview(deployment, tutor, submission, 'return', 'Please revise this answer.', []);
    await signInThroughTheApi(page, student);
    const ready = trafficAfterReady(page, homeQueryPaths);
    try {
      await ready.initialize();
      await openHome(page, now);
      await expectReadyForNavigation(page, ready);
    } finally {
      await ready.dispose();
    }

    await region(page, 'To do')
      .getByRole('link', { name: `Fix ${pastSimple.title}`, exact: true })
      .click();

    await expect(page).toHaveURL(`/homework/${submission}`);
    await expect(page.getByRole('heading', { level: 1, name: pastSimple.title, exact: true })).toBeFocused();
  });

  test('opening Home with new feedback shows the badge and sends no feedback-seen write', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna', 'en');
    const template = await createPastSimpleTemplate(deployment, tutor);
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    const submission = await onlySubmission(deployment, student);
    await answerTextAndSubmit(deployment, student, submission, 'went');
    const [, , fileQuestion] = await questionIds(deployment, student, submission);
    await publishReview(deployment, tutor, submission, 'check', 'Well done.', [
      { questionId: fileQuestion ?? '', points: 6 },
    ]);
    await signInThroughTheApi(page, student);
    const seenWrites: string[] = [];
    page.on('request', (request): void => {
      const path = new URL(request.url()).pathname;
      if (request.method() === 'POST' && path.endsWith('/feedback-seen')) {
        seenWrites.push(path);
      }
    });
    const ready = trafficAfterReady(page, homeQueryPaths);
    await ready.initialize();

    try {
      await openHome(page, now);
      await expectReadyForNavigation(page, ready);
    } finally {
      await ready.dispose();
    }

    await expect(
      region(page, 'Recently checked').getByRole('img', { name: 'New feedback', exact: true }),
    ).toBeVisible();
    expect(seenWrites).toEqual([]);
  });

  test('a To do deadline two Moscow dates ahead reads in 2 days', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const now = await control.now();
    const tutor = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna', 'en');
    const template = await createPastSimpleTemplate(deployment, tutor);
    const date = addDays(localDate(now, 'Europe/Moscow'), 2);
    await issueThroughTheApi(
      deployment,
      tutor,
      template,
      { relationship_id: cardId },
      { deadlineAt: `${date}T12:00:00+03:00` },
    );
    await signInThroughTheApi(page, student);

    await openHome(page, now);

    await expect(region(page, 'To do').getByRole('listitem')).toContainText('(in 2 days)');
  });

  test('a student with two tutors sees each lesson on Home with its tutor label', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);

    await openHome(page, now);

    await expect(weekRows(page)).toHaveText([/Maria lesson.*Maria/, /Pavel lesson.*Pavel/]);
    await expect(region(page, 'Next lesson').getByRole('link')).toContainText('Maria lesson');
    await expect(region(page, 'Next lesson').getByRole('link')).toContainText('Maria');
    await expect(weekRows(page).first()).toHaveAttribute('href', /^\/lessons\//);
    for (const row of await weekRows(page).all()) {
      await expect(row.locator('span[aria-hidden="true"].rounded-full')).toHaveCount(1);
    }
  });

  test("filtering by one tutor shows only that tutor's lessons and keeps My tutors whole", async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, pavelCard } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    await expect(weekRows(page)).toHaveCount(2);
    const filter = page.getByRole('group', { name: 'Tutor' });

    await filter.getByRole('button', { name: 'Pavel' }).click();

    await expect(page).toHaveURL(`/home?tutor=${pavelCard}`);
    await expect(filter.getByRole('button', { name: 'Pavel' })).toHaveAttribute('aria-pressed', 'true');
    await expect(weekRows(page)).toHaveText([/Pavel lesson/]);
    await expect(region(page, 'My tutors').getByRole('listitem')).toHaveCount(2);
  });

  test('Back after filtering restores all tutors', async ({ page, deployment, control }) => {
    const now = await control.now();
    const { anna, pavelCard } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    await expect(weekRows(page)).toHaveCount(2);
    await page.getByRole('group', { name: 'Tutor' }).getByRole('button', { name: 'Pavel' }).click();
    await expect(page).toHaveURL(`/home?tutor=${pavelCard}`);

    await page.goBack();

    await expect(page).toHaveURL('/home');
    await expect(weekRows(page)).toHaveCount(2);
    await expect(
      page.getByRole('group', { name: 'Tutor' }).getByRole('button', { name: 'All tutors' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  test('a refused tutor value shows that the tutor is not available and reaches /home once per first load', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    const other = await seedVerifiedUser(deployment, 'Olga', 'en');
    const { cardId: otherCard } = await seedActiveStudent(deployment, other, 'Boris', 'en');
    await signInThroughTheApi(page, anna);
    const values = [otherCard, 'not-an-identifier'];
    for (const value of values) {
      diagnostics.expectFailure({
        method: 'GET',
        path: `/api/v1/home?${new URLSearchParams({ tutor: value }).toString()}`,
        status: 404,
      });
    }
    const homeQueries: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (url.pathname === '/api/v1/home') {
        homeQueries.push(url.search);
      }
    });

    const shown: string[] = [];
    const updatesShown: boolean[] = [];
    for (const value of values) {
      await openHome(page, now, `/home?${new URLSearchParams({ tutor: value }).toString()}`);
      await expect(region(page, 'My tutors').getByRole('listitem')).toHaveCount(2);
      await expect(page.getByRole('main')).toContainText('This tutor is not available.');
      shown.push((await page.getByRole('main').textContent()) ?? '');
      await region(page, 'Recent updates').waitFor();
      updatesShown.push(await region(page, 'Recent updates').isVisible());
    }

    for (const [index, value] of values.entries()) {
      expect(shown[index]).not.toContain(value);
      expect(updatesShown[index]).toBe(true);
      expect(shown[index]).not.toContain('Maria lesson');
      expect(
        homeQueries.filter((query) => query === `?${new URLSearchParams({ tutor: value }).toString()}`),
      ).toHaveLength(1);
    }
    await expect(page.getByRole('main').getByRole('link', { name: 'All tutors' })).toHaveAttribute('href', '/home');
  });

  test('cancelled lessons remain in the seven-day list with a mark while the next lesson skips them', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, maria, mariaCard, date } = await studentWithTwoTutors(deployment, now);
    const [cancelled] = await scheduleLessonsWithIds(deployment, maria, {
      relationship_id: mariaCard,
      title: 'Cancelled lesson',
      date,
      start: '09:00',
      duration_minutes: 60,
    });
    if (cancelled === undefined) {
      throw new Error('no lesson was created');
    }
    await cancelThisLesson(deployment, maria, cancelled.id);
    await signInThroughTheApi(page, anna);

    await openHome(page, now);

    await expect(weekRows(page)).toHaveCount(3);
    await expect(
      region(page, 'Next seven days').getByRole('link', { name: /Cancelled lesson.*Cancelled/ }),
    ).toBeVisible();
    await expect(region(page, 'Next lesson')).not.toContainText('Cancelled lesson');
    await expect(region(page, 'Next lesson').getByRole('link')).toContainText('Maria lesson');
  });

  test("an unconfirmed student's Home shows the tutor without a lesson or summary", async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    await scheduleLessonsWithIds(deployment, pavel, {
      relationship_id: card.id,
      title: 'Provisional lesson',
      date: addDays(localDate(now, 'Europe/Moscow'), 1),
      start: '10:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, boris);

    await openHome(page, now);

    await expect(region(page, unconfirmedSectionName)).toContainText(withLinkSentence);
    await expect(region(page, 'My tutors')).toContainText('Pavel');
    await expect(region(page, 'Recent updates')).toBeVisible();
    await expect(page.getByText('Provisional lesson')).toHaveCount(0);
    await expect(page.getByText(/^(No lessons|[0-9]+ lessons?) today$/)).toHaveCount(0);
    await expect(region(page, 'Next lesson')).toHaveCount(0);
    await expect(region(page, 'Next seven days')).toHaveCount(0);
    await expect(page.getByRole('group', { name: 'Tutor' })).toHaveCount(0);
  });

  test("a reclaim_pending link's lessons are not shown on Home", async ({ page, deployment, control, diagnostics }) => {
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/verify-email', status: 422 });
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const owner = newTestAccount('Owner', 'student');
    const card = await createCard(deployment, maria, 'Anna', owner.email);
    await signUpOnInvitation(deployment, card.link, owner, 'en');
    await scheduleLessonsWithIds(deployment, maria, {
      relationship_id: card.id,
      title: 'Squatted lesson',
      date: addDays(localDate(now, 'Europe/Moscow'), 1),
      start: '10:00',
      duration_minutes: 60,
    });
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/home?tutor=${card.id}`, status: 404 });
    await control.tick();
    await page.goto(emailedLinkTo(await control.mail(owner.email), '/verify-email'));
    await page.getByLabel('New password').fill(`${owner.password} reclaimed`);
    const reclaimRead = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/users/me/reclaim',
    );
    await page.getByRole('button', { name: 'Confirm and sign in' }).click();
    await expect(page).toHaveURL('/reclaim');
    await reclaimRead;

    await openHome(page, now);
    await expect(region(page, 'Next lesson').getByText('No lesson scheduled')).toBeVisible();
    const hiddenLesson = await page.getByRole('main').textContent();
    await openHome(page, now, `/home?tutor=${card.id}`);

    expect(hiddenLesson).not.toContain('Squatted lesson');
    await expect(page.getByRole('main')).toContainText('This tutor is not available.');
    await expect(page.getByRole('main')).not.toContainText('Squatted lesson');
  });

  test("a removed group member's open Home drops the group lesson without reloading", async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const anna = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const groupId = await createGroup(deployment, maria, 'Evening group', [anna.cardId]);
    await scheduleLessonsWithIds(deployment, maria, {
      group_id: groupId,
      title: 'Group lesson',
      date: addDays(localDate(now, 'Europe/Moscow'), 1),
      start: '18:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, anna.student);
    await openHome(page, now);
    await expect(weekRows(page)).toHaveText([/Group lesson/]);
    await waitForSockets(deployment, await accountId(deployment, anna.student), 1);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
    });
    await weekRows(page).first().focus();

    const removed = await callApi(deployment, await accessToken(deployment, maria), 'PATCH', `/groups/${groupId}`, {
      remove: [anna.cardId],
    });

    expect(removed.status).toBe(200);
    await expect(region(page, 'Next seven days').getByText('No lessons in the next seven days')).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
    await expect(region(page, 'Next seven days').getByRole('heading', { name: 'Next seven days' })).toBeFocused();
  });

  test('focus moves to the lesson that takes the place of a cancelled focused next lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, maria, mariaCard, date } = await studentWithTwoTutors(deployment, now);
    const [first] = await scheduleLessonsWithIds(deployment, maria, {
      relationship_id: mariaCard,
      title: 'Earliest lesson',
      date,
      start: '09:00',
      duration_minutes: 60,
    });
    if (first === undefined) {
      throw new Error('no lesson was created');
    }
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    const next = region(page, 'Next lesson').getByRole('link');
    await expect(next).toContainText('Earliest lesson');
    await waitForSockets(deployment, await accountId(deployment, anna), 1);
    await next.focus();

    await cancelThisLesson(deployment, maria, first.id);

    await expect(next).toContainText('Maria lesson');
    await expect(next).toBeFocused();
  });

  test("an ended relationship's group lesson leaves an open Home", async ({ page, deployment, control }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const anna = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const groupId = await createGroup(deployment, maria, 'Evening group', [anna.cardId]);
    await scheduleLessonsWithIds(deployment, maria, {
      group_id: groupId,
      title: 'Group lesson',
      date: addDays(localDate(now, 'Europe/Moscow'), 1),
      start: '18:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, anna.student);
    await openHome(page, now);
    await expect(weekRows(page)).toHaveText([/Group lesson/]);
    await waitForSockets(deployment, await accountId(deployment, anna.student), 1);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
    });

    const ended = await callApi(
      deployment,
      await accessToken(deployment, maria),
      'POST',
      `/students/${anna.cardId}/end`,
      {},
    );

    expect(ended.status).toBe(200);
    await expect(page.getByRole('main')).not.toContainText('Group lesson');
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
  });

  test('an account change inside the app clears Home', async ({ page, deployment, control }) => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    const other = await seedVerifiedUser(deployment, 'Olga', 'en');
    const { student: boris } = await seedActiveStudent(deployment, other, 'Boris', 'en');
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    await expect(weekRows(page)).toHaveCount(2);
    await page.getByRole('group', { name: 'Tutor' }).getByRole('button', { name: 'Pavel' }).click();
    await expect(weekRows(page)).toHaveText([/Pavel lesson/]);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
      const watcher = new MutationObserver(() => {
        const signedOutOnce = document.querySelector('main h1')?.textContent === 'Sign in';
        if (signedOutOnce) {
          document.documentElement.dataset.signedOut = 'yes';
        }
        const text = document.querySelector('main')?.textContent ?? '';
        if (document.documentElement.dataset.signedOut === 'yes' && /Maria lesson|Pavel lesson/.test(text)) {
          document.documentElement.dataset.leaked = 'yes';
        }
      });
      watcher.observe(document.body, { subtree: true, childList: true, characterData: true });
    });

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.getByLabel('Email').fill(boris.email);
    await page.getByLabel('Password', { exact: true }).fill(boris.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(region(page, 'My tutors').getByRole('listitem')).toHaveText([/Olga/]);
    await expect(region(page, 'Next seven days').getByText('No lessons in the next seven days')).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Maria lesson');
    await expect(page.getByRole('main')).not.toContainText('Pavel lesson');
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
    await expect(page.locator('html')).toHaveAttribute('data-signed-out', 'yes');
    await expect(page.locator('html')).not.toHaveAttribute('data-leaked', 'yes');
  });

  test('focus moves to the page heading when the filter disappears with focus on it', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, pavel, pavelCard } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    const filter = page.getByRole('group', { name: 'Tutor' });
    await expect(weekRows(page)).toHaveCount(2);
    await waitForSockets(deployment, await accountId(deployment, anna), 1);
    await filter.getByRole('button', { name: 'Pavel' }).focus();

    const ended = await callApi(
      deployment,
      await accessToken(deployment, pavel),
      'POST',
      `/students/${pavelCard}/end`,
      {},
    );

    expect(ended.status).toBe(200);
    await expect(filter).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
  });

  test('Home makes only its listed requests', async ({ page, deployment, control }) => {
    const now = await control.now();
    const { anna } = await studentWithTwoTutors(deployment, now);
    await signInThroughTheApi(page, anna);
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
    const ready = trafficAfterReady(page, homeQueryPaths);
    await ready.initialize();

    await openHome(page, now);
    await expectReadyForNavigation(page, ready);
    await expect(weekRows(page)).toHaveCount(2);

    await expect(region(page, unconfirmedSectionName)).toHaveCount(0);
    const paths = requested.map((read) => new URL(read, 'https://ovc.invalid').pathname);
    expect([...new Set(paths)].sort()).toEqual(
      ['/api/v1/assignments', '/api/v1/channels/unread', '/api/v1/home', '/api/v1/users/me'].sort(),
    );
    expect(requested.filter((read) => read.startsWith('/api/v1/assignments'))).toEqual(
      requested.filter((read) => read === '/api/v1/assignments?status=todo&limit=1'),
    );
    expect(requested.filter((read) => read === '/api/v1/home').length).toBeGreaterThanOrEqual(1);
    expect(
      Math.max(...[...new Set(requested)].map((read) => requested.filter((entry) => entry === read).length)),
    ).toBeLessThanOrEqual(2);
  });

  test("an unconfirmed student's Home says which sections arrive after confirming", async ({ page, deployment }) => {
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const waiting = newTestAccount('Boris', 'student');
    await registerStudentWithCode(deployment, waiting, await tutorCode(deployment, maria), 'en');
    const linked = newTestAccount('Vera', 'student');
    const card = await createCard(deployment, maria, 'Vera', linked.email);
    await signUpOnInvitation(deployment, card.link, linked, 'en');
    const requested = recordApiReads(page);

    const withoutLink = await openUnconfirmedHome(page, waiting, withoutLinkSentence, requested);
    const withoutLinkSection = {
      shown: await region(page, unconfirmedSectionName).getByText(withoutLinkSentence, { exact: true }).count(),
      other: await page.getByText(withLinkSentence, { exact: true }).count(),
    };
    const withLink = await openUnconfirmedHome(page, linked, withLinkSentence, requested);
    const withLinkSection = {
      shown: await region(page, unconfirmedSectionName).getByText(withLinkSentence, { exact: true }).count(),
      other: await page.getByText(withoutLinkSentence, { exact: true }).count(),
    };

    expect(withoutLinkSection).toEqual({ shown: 1, other: 0 });
    expect(withoutLink.paths).toEqual(['/api/v1/home', '/api/v1/join-requests/sent', '/api/v1/users/me'].sort());
    expect(withLinkSection).toEqual({ shown: 1, other: 0 });
    expect(withLink.paths).toEqual(['/api/v1/home', '/api/v1/users/me']);
    expect(withoutLink.assignmentReads).toEqual([]);
    expect(withLink.assignmentReads).toEqual([]);
    expect([...withoutLink.paths, ...withLink.paths]).not.toContain('/api/v1/join-requests/count');
  });

  test('a lesson title, group name, tutor name, assignment titles and feedback with markup show as text on Home', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, maria, mariaCard, date } = await studentWithTwoTutors(deployment, now, {
      maria: markup,
      pavel: 'Pavel',
    });
    const groupId = await createGroup(deployment, maria, markup, [mariaCard]);
    const thirdTutor = await seedVerifiedUser(deployment, `Third ${markup}`, 'en');
    await linkStudentThroughCode(deployment, thirdTutor, anna);
    await scheduleLessonsWithIds(deployment, maria, {
      group_id: groupId,
      title: markup,
      date,
      start: '12:00',
      duration_minutes: 60,
    });
    const template = await createPastSimpleTemplate(deployment, maria, { texts: { ...pastSimple, title: markup } });
    await issueThroughTheApi(deployment, maria, template, { relationship_id: mariaCard });
    const checked = await onlySubmission(deployment, anna);
    await answerTextAndSubmit(deployment, anna, checked, 'went');
    const [, , fileQuestion] = await questionIds(deployment, anna, checked);
    await publishReview(deployment, maria, checked, 'check', `**${markup}**`, [
      { questionId: fileQuestion ?? '', points: 6 },
    ]);
    await issueThroughTheApi(deployment, maria, template, { relationship_id: mariaCard });
    await signInThroughTheApi(page, anna);

    await openHome(page, now);

    await expect(region(page, 'To do').getByRole('listitem')).toContainText(markup);
    await expect(region(page, 'Recently checked').getByRole('listitem')).toContainText(markup);
    await expect(region(page, 'Recently checked').locator('[data-excerpt]')).toContainText(markup);
    await expect(weekRows(page).first()).toContainText(markup);
    await expect(region(page, 'Next lesson').getByRole('link')).toContainText(markup);
    await expect(
      region(page, 'To do')
        .getByRole('link', { name: `Start ${markup}`, exact: true })
        .locator('.sr-only [dir="auto"]'),
    ).toHaveText(markup);
    await expect(region(page, 'Recent updates').locator('bdi').filter({ hasText: thirdTutor.name })).toHaveText(
      thirdTutor.name,
    );
    await expect(region(page, 'My tutors').locator('[dir="auto"]').filter({ hasText: thirdTutor.name })).toHaveText(
      thirdTutor.name,
    );
    await expect(page.getByRole('group', { name: 'Tutor' }).getByRole('button')).toHaveCount(4);
    await expect(region(page, 'Next lesson').locator('[data-part="lead-card"] > a > [aria-hidden="true"]')).toHaveCount(
      1,
    );
    await expect(
      region(page, 'Next lesson').locator('[data-part="lead-card"] > a > [aria-hidden="true"] img'),
    ).toHaveCount(0);
    await expect(
      page.getByRole('group', { name: 'Tutor' }).getByRole('button', { name: markup, exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('main').locator('img, b')).toHaveCount(0);
    await expect(page).toHaveTitle('Home · OVC');
  });
});

const moscow = 'Europe/Moscow';
const waitingText = 'The room opens when your tutor joins';

type LessonAudience = { readonly relationship_id: string } | { readonly group_id: string };

async function lessonSoon(
  deployment: Deployment,
  tutor: TestAccount,
  audience: LessonAudience,
  title: string,
  start: number,
): Promise<string> {
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    ...audience,
    title,
    date: localDate(start, moscow),
    start: localClock(start, moscow),
    duration_minutes: 60,
  });
  if (lesson === undefined) {
    throw new Error('no lesson was scheduled');
  }
  return lesson.id;
}

async function tutorJoins(deployment: Deployment, tutor: TestAccount, lessonId: string): Promise<void> {
  const joined = await callApi(deployment, await accessToken(deployment, tutor), 'POST', `/lessons/${lessonId}/join`);
  expect(joined.status).toBe(200);
}

function nextLessonRegion(page: Page): Locator {
  return region(page, 'Next lesson');
}

function homeJoinButton(page: Page, name: string): Locator {
  return nextLessonRegion(page).getByRole('button', { name, exact: true });
}

async function joinFromHome(page: Page, name: string, diagnostics: Diagnostics): Promise<Page> {
  const opened = page.context().waitForEvent('page');
  await homeJoinButton(page, name).click();
  const room = await opened;
  await diagnostics.watch(room);
  await expect(room.locator('#room')).toHaveAttribute('data-state', 'entered');
  return room;
}

function recordLessonReads(page: Page): string[] {
  const reads: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'GET' && path.startsWith('/api/v1/lessons/')) {
      reads.push(path);
    }
  });
  return reads;
}

async function holdJoin(page: Page): Promise<{ readonly held: Promise<Route>; readonly release: () => Promise<void> }> {
  let received: (route: Route) => void = () => undefined;
  const held = new Promise<Route>((resolve) => {
    received = resolve;
  });
  await page.route('**/api/v1/lessons/*/join', (route) => {
    received(route);
  });
  return {
    held,
    release: async (): Promise<void> => {
      await (await held).continue();
      await page.unroute('**/api/v1/lessons/*/join');
    },
  };
}

const identifierPattern = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

function apiPathOf(address: string): string | null {
  const path = new URL(address).pathname;
  return path.startsWith('/api/') ? path.replace(identifierPattern, ':id') : null;
}

interface ApiTraffic {
  readonly startedAt: number;
  readonly lines: string[];
}

function observeApiTraffic(page: Page): ApiTraffic {
  const traffic: ApiTraffic = { startedAt: performance.now(), lines: [] };
  const note = (line: string): void => {
    traffic.lines.push(`${String(Math.round(performance.now() - traffic.startedAt))} ms ${line}`);
  };
  page.on('request', (request) => {
    const path = apiPathOf(request.url());
    if (path !== null) note(`> ${request.method()} ${path}`);
  });
  page.on('response', (response) => {
    const path = apiPathOf(response.url());
    if (path !== null) note(`< ${String(response.status())} ${response.request().method()} ${path}`);
  });
  page.on('requestfailed', (request) => {
    const path = apiPathOf(request.url());
    if (path !== null) note(`x ${request.method()} ${path}`);
  });
  return traffic;
}

async function headingsOf(page: Page): Promise<readonly string[]> {
  try {
    return await page.getByRole('heading').allInnerTexts();
  } catch {
    return ['unread'];
  }
}

async function expectSignInForm(page: Page, traffic: ApiTraffic): Promise<void> {
  try {
    await expect(page.getByLabel('Email')).toBeVisible();
  } catch (failure) {
    const state = {
      elapsed: Math.round(performance.now() - traffic.startedAt),
      path: new URL(page.url()).pathname.replace(identifierPattern, ':id'),
      pages: page.context().pages().length,
      traffic: traffic.lines.slice(-60),
    };
    const headings = await headingsOf(page);
    throw new Error(`the sign-in form did not appear after signing out: ${JSON.stringify({ ...state, headings })}`, {
      cause: failure,
    });
  }
}

test.describe('Join on Home', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: moscow,
    viewport: { width: 1440, height: 900 },
    colorScheme: 'light',
  });

  test('the student waits in the window, Join appears without a reload once the tutor joins, and the room opens as viewer with her name', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const lessonId = await lessonSoon(deployment, maria, { relationship_id: cardId }, 'Soon lesson', now + 5 * 60_000);
    await signInThroughTheApi(page, anna);
    const lessonReads = recordLessonReads(page);
    const consoleTexts: string[] = [];
    page.on('console', (message) => {
      consoleTexts.push(message.text());
    });
    const requests: string[] = [];
    page.on('request', (request) => {
      requests.push(`${request.url()} ${request.postData() ?? ''}`);
    });
    await openHome(page, now);
    await expect(nextLessonRegion(page).getByText(waitingText)).toBeVisible();
    await expect(nextLessonRegion(page).getByRole('button')).toHaveCount(0);
    await expect.poll(() => lessonReads.length).toBeGreaterThan(0);
    await waitForSockets(deployment, await accountId(deployment, anna), 1);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
    });

    await tutorJoins(deployment, maria, lessonId);
    const room = await joinFromHome(page, 'Join', diagnostics);

    await expect(room.locator('#participant-name')).toHaveText('Anna');
    await expect(room.locator('#participant-role')).toHaveText('viewer');
    await expect(room.locator('body')).not.toContainText('Maria');
    expect(await room.evaluate(() => window.opener === null)).toBe(true);
    await expect(page).toHaveURL('/home');
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
    await expect(homeJoinButton(page, 'Open again')).toBeFocused();
    expect(new Set(lessonReads)).toEqual(new Set([`/api/v1/lessons/${lessonId}`]));
    const capability = new URL(room.url()).hash.slice(1);
    const stored = await page.evaluate(() =>
      JSON.stringify([Object.entries(window.localStorage), Object.entries(window.sessionStorage), history.state]),
    );
    expect(capability).not.toBe('');
    expect(stored).not.toContain(capability);
    expect(consoleTexts.join('\n')).not.toContain(capability);
    expect(requests.join('\n')).not.toContain(capability);
    expect(page.url()).not.toContain(capability);
  });

  test("Home reads only the next lesson's detail while two lessons are in their window", async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, maria, pavel, mariaCard, pavelCard } = await studentWithTwoTutors(deployment, now);
    const nextId = await lessonSoon(deployment, maria, { relationship_id: mariaCard }, 'First soon', now + 4 * 60_000);
    await lessonSoon(deployment, pavel, { relationship_id: pavelCard }, 'Second soon', now + 8 * 60_000);
    await signInThroughTheApi(page, anna);
    const lessonReads = recordLessonReads(page);

    await openHome(page, now);
    await expect(weekRows(page)).toHaveCount(4);
    await expect(nextLessonRegion(page).getByText(waitingText)).toBeVisible();
    await expect.poll(() => lessonReads.length).toBeGreaterThan(0);

    expect(new Set(lessonReads)).toEqual(new Set([`/api/v1/lessons/${nextId}`]));
    await expect(region(page, 'Next seven days').getByRole('button')).toHaveCount(0);
  });

  test('a live lesson started before confirmation has no Join on Home', async ({ page, deployment, control }) => {
    const now = await control.now();
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    const lessonId = await lessonSoon(
      deployment,
      pavel,
      { relationship_id: card.id },
      'Provisional lesson',
      now + 5 * 60_000,
    );
    await tutorJoins(deployment, pavel, lessonId);
    await signInThroughTheApi(page, boris);

    await openHome(page, now);

    await expect(region(page, unconfirmedSectionName)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Join', exact: true })).toHaveCount(0);
    await expect(page.getByText('Provisional lesson')).toHaveCount(0);
  });

  test('a student joins a lesson that goes live after confirming from Home', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    const lessonId = await lessonSoon(
      deployment,
      pavel,
      { relationship_id: card.id },
      'Confirmed lesson',
      now + 5 * 60_000,
    );
    await confirmInTheOwnBrowser(deployment, control, boris);
    await tutorJoins(deployment, pavel, lessonId);
    await signInThroughTheApi(page, boris);
    await openHome(page, now);

    const room = await joinFromHome(page, 'Join', diagnostics);

    await expect(room.locator('#participant-name')).toHaveText('Boris');
    await expect(room.locator('#participant-role')).toHaveText('viewer');
  });

  test("a reclaim_pending account's Home shows no lesson and no Join for the live lesson", async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/verify-email', status: 422 });
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const owner = newTestAccount('Owner', 'student');
    const card = await createCard(deployment, maria, 'Anna', owner.email);
    await signUpOnInvitation(deployment, card.link, owner, 'en');
    const lessonId = await lessonSoon(
      deployment,
      maria,
      { relationship_id: card.id },
      'Squatted lesson',
      now + 5 * 60_000,
    );
    await tutorJoins(deployment, maria, lessonId);
    await control.tick();
    await page.goto(emailedLinkTo(await control.mail(owner.email), '/verify-email'));
    await page.getByLabel('New password').fill(`${owner.password} reclaimed`);
    const reclaimRead = page.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/users/me/reclaim',
    );
    await page.getByRole('button', { name: 'Confirm and sign in' }).click();
    await expect(page).toHaveURL('/reclaim');
    await reclaimRead;

    await openHome(page, now);

    await expect(nextLessonRegion(page).getByText('No lesson scheduled')).toBeVisible();
    await expect(page.getByRole('main')).not.toContainText('Squatted lesson');
    await expect(page.getByRole('main').getByRole('button', { name: 'Join', exact: true })).toHaveCount(0);
  });

  test('after an ending the live lesson seen only through the roster refuses Join, closes the tab and keeps no button', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const lessonId = await lessonSoon(deployment, maria, { relationship_id: cardId }, 'Live lesson', now + 5 * 60_000);
    await lessonSoon(deployment, maria, { relationship_id: cardId }, 'Future lesson', now + 26 * 60 * 60_000);
    await tutorJoins(deployment, maria, lessonId);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    await expect(homeJoinButton(page, 'Join')).toBeVisible();
    await expect(weekRows(page)).toHaveCount(2);
    await waitForSockets(deployment, await accountId(deployment, anna), 1);
    const ended = await callApi(
      deployment,
      await accessToken(deployment, maria),
      'POST',
      `/students/${cardId}/end`,
      {},
    );
    expect(ended.status).toBe(200);
    await expect(weekRows(page).filter({ hasText: 'Future lesson' })).toContainText('Cancelled');
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/lessons/${lessonId}/join`, status: 404 });
    const opened = page.context().waitForEvent('page');

    await homeJoinButton(page, 'Join').click();
    const refusedTab = await opened;
    await diagnostics.watch(refusedTab);

    await expect(nextLessonRegion(page).getByRole('alert')).toHaveText("You can't join this lesson");
    await expect.poll(() => refusedTab.isClosed()).toBe(true);
    await expect(nextLessonRegion(page).getByRole('button')).toHaveCount(0);
    await expect(nextLessonRegion(page).getByRole('link')).toContainText('Live lesson');
  });

  test('a live lesson past its scheduled end stays on Home, saying Live now once, with its Join', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const lessonId = await lessonSoon(
      deployment,
      maria,
      { relationship_id: cardId },
      'Overrunning lesson',
      now + 5 * 60_000,
    );
    await tutorJoins(deployment, maria, lessonId);
    await control.advance(66 * 60);
    await signInThroughTheApi(page, anna);

    await openHome(page, now + 66 * 60_000);
    await region(page, 'To do').getByText('Nothing to do', { exact: true }).waitFor();

    await expect(nextLessonRegion(page).getByText('Live now', { exact: true })).toHaveCount(1);
    await expect(nextLessonRegion(page).locator('[data-part="lead-state"]')).toHaveCount(0);
    await expect(homeJoinButton(page, 'Join')).toBeVisible();
    await expect(weekRows(page).filter({ hasText: 'Overrunning lesson' })).toHaveAttribute(
      'href',
      `/lessons/${lessonId}`,
    );
    await expect(weekRows(page).filter({ hasText: 'Overrunning lesson' })).toContainText('Live now');
  });

  test('a live lesson past its scheduled end leaves Home without a reload when its tutor ends it', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const lessonId = await lessonSoon(
      deployment,
      maria,
      { relationship_id: cardId },
      'Overrunning lesson',
      now + 5 * 60_000,
    );
    await tutorJoins(deployment, maria, lessonId);
    await control.advance(66 * 60);
    await signInThroughTheApi(page, anna);
    await openHome(page, now + 66 * 60_000);
    await homeJoinButton(page, 'Join').waitFor();
    await waitForSockets(deployment, await accountId(deployment, anna), 1);
    await page.evaluate(() => {
      document.documentElement.dataset.sameDocument = 'yes';
    });

    const ended = await callApi(deployment, await accessToken(deployment, maria), 'POST', `/lessons/${lessonId}/end`);

    expect(ended.status).toBe(200);
    await expect(nextLessonRegion(page).getByText('No lesson scheduled')).toBeVisible();
    await expect(weekRows(page).filter({ hasText: 'Overrunning lesson' })).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-same-document', 'yes');
  });

  test('after a group removal the live lesson seen only through the roster refuses Open again and closes the tab', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const anna = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const groupId = await createGroup(deployment, maria, 'Evening group', [anna.cardId]);
    const lessonId = await lessonSoon(deployment, maria, { group_id: groupId }, 'Group lesson', now + 5 * 60_000);
    await tutorJoins(deployment, maria, lessonId);
    await signInThroughTheApi(page, anna.student);
    await openHome(page, now);
    const firstRoom = await joinFromHome(page, 'Join', diagnostics);
    const removed = await callApi(deployment, await accessToken(deployment, maria), 'PATCH', `/groups/${groupId}`, {
      remove: [anna.cardId],
    });
    expect(removed.status).toBe(200);
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/lessons/${lessonId}/join`, status: 404 });
    const opened = page.context().waitForEvent('page');

    await homeJoinButton(page, 'Open again').click();
    const refusedTab = await opened;
    await diagnostics.watch(refusedTab);

    await expect(nextLessonRegion(page).getByRole('alert')).toHaveText("You can't join this lesson");
    await expect.poll(() => refusedTab.isClosed()).toBe(true);
    await expect(nextLessonRegion(page).getByRole('button')).toHaveCount(0);
    await expect(firstRoom.locator('#room')).toHaveAttribute('data-state', 'entered');
  });

  test('an account change during a held join closes the blank tab and the next account sees nothing of the previous one', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const now = await control.now();
    const maria = await seedVerifiedUser(deployment, 'Maria', 'en');
    const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Anna', 'en');
    const olga = await seedVerifiedUser(deployment, 'Olga', 'en');
    const { student: boris } = await seedActiveStudent(deployment, olga, 'Boris', 'en');
    const lessonId = await lessonSoon(deployment, maria, { relationship_id: cardId }, 'Held lesson', now + 5 * 60_000);
    await tutorJoins(deployment, maria, lessonId);
    await signInThroughTheApi(page, anna);
    await openHome(page, now);
    const traffic = observeApiTraffic(page);
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/lessons/${lessonId}/join`, status: 401 });
    const write = await holdJoin(page);
    const opened = page.context().waitForEvent('page');
    await homeJoinButton(page, 'Join').click();
    const blank = await opened;
    await diagnostics.watch(blank);
    await write.held;
    const closed = blank.waitForEvent('close');
    const refused = page.waitForResponse((response) => response.url().endsWith('/join'));

    await page.getByRole('button', { name: /Account menu/ }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await closed;
    await write.release();
    await refused;
    await diagnostics.finishHttpPhase();
    await expectSignInForm(page, traffic);
    await page.getByLabel('Email').fill(boris.email);
    await page.getByLabel('Password', { exact: true }).fill(boris.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    await expect(region(page, 'My tutors').getByRole('listitem')).toHaveText([/Olga/]);
    expect(page.context().pages()).toEqual([page]);
    await expect(page.getByRole('main')).not.toContainText('Held lesson');
    await expect(page.getByRole('main').getByRole('button', { name: 'Join', exact: true })).toHaveCount(0);
  });
});

async function widthOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return box.width;
}

async function topOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return box.y;
}

test.describe('Home on a phone', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: moscow,
    viewport: { width: 360, height: 780 },
    colorScheme: 'light',
  });

  test('Home stacks its panels in order with the tutor filter and Join at the full width and shows markup as text', async ({
    page,
    deployment,
    control,
  }) => {
    const now = await control.now();
    const { anna, maria, mariaCard } = await studentWithTwoTutors(deployment, now, { maria: markup, pavel: 'Pavel' });
    const lessonId = await lessonSoon(deployment, maria, { relationship_id: mariaCard }, markup, now + 5 * 60_000);
    await tutorJoins(deployment, maria, lessonId);
    const template = await createPastSimpleTemplate(deployment, maria, { texts: { ...pastSimple, title: markup } });
    await issueThroughTheApi(deployment, maria, template, { relationship_id: mariaCard });
    const checked = await onlySubmission(deployment, anna);
    await answerTextAndSubmit(deployment, anna, checked, 'went');
    const [, , fileQuestion] = await questionIds(deployment, anna, checked);
    await publishReview(deployment, maria, checked, 'check', `**${markup}**`, [
      { questionId: fileQuestion ?? '', points: 6 },
    ]);
    await issueThroughTheApi(deployment, maria, template, { relationship_id: mariaCard });
    await signInThroughTheApi(page, anna);
    const filter = page.getByRole('group', { name: 'Tutor' });
    const panels = [
      filter,
      nextLessonRegion(page),
      region(page, 'To do'),
      region(page, 'Recently checked'),
      region(page, 'Recent updates'),
      region(page, 'Next seven days'),
      region(page, 'My tutors'),
    ];

    await openHome(page, now);
    await homeJoinButton(page, 'Join').waitFor();
    await region(page, 'Recently checked').locator('[data-excerpt]').waitFor();
    const column = await widthOf(page.locator('main article').first());
    const tops = await Promise.all(panels.map(topOf));
    const filterWidth = await widthOf(filter);
    const joinWidth = await widthOf(homeJoinButton(page, 'Join'));
    const nextLessonWidth = await nextLessonRegion(page)
      .locator('[data-part="lead-card"]')
      .evaluate((card): number => {
        const style = getComputedStyle(card);
        return card.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
      });

    expect(tops).toEqual([...tops].sort((first, second) => first - second));
    expect(Math.abs(filterWidth - column)).toBeLessThanOrEqual(1);
    expect(Math.abs(joinWidth - nextLessonWidth)).toBeLessThanOrEqual(1);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth),
    ).toBe(true);
    await expect(nextLessonRegion(page)).toContainText(markup);
    await expect(region(page, 'To do').getByRole('listitem')).toContainText(markup);
    await expect(region(page, 'Recently checked').locator('[data-excerpt]')).toContainText(markup);
    await expect(filter.getByRole('button', { name: markup })).toBeVisible();
    await expect(page.getByRole('main').locator('img, b')).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText(/\d+\s*(points?|pts)\b/);
    await expect(page).toHaveTitle('Home · OVC');
  });
});

test.describe('Recent updates and moved lessons on Home', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 900 } });

  test('an accepted request appears in Recent updates and opens My tutors', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student } = await seedStudentThroughCode(deployment, tutor, 'Student', 'en');
    await signInThroughTheApi(page, student);
    await page.goto('/home');
    const update = page
      .getByRole('region', { name: 'Recent updates' })
      .getByRole('link', { name: /Your request was accepted/ });
    await update.waitFor();

    await update.click();

    await expect(page).toHaveURL('/tutors');
    await expect(page.getByRole('heading', { level: 1, name: 'My tutors' })).toBeFocused();
  });

  test('a moved lesson is marked in the next lesson and seven-day accessible names', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Student', 'en');
    const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: cardId,
      title: 'Moved practice',
      date: addDays(localDate(await control.now(), 'Europe/Moscow'), 1),
      start: '10:00',
      duration_minutes: 60,
    });
    if (lesson === undefined) throw new Error('no lesson was scheduled');
    await editThisLesson(deployment, tutor, lesson.id, { start: '11:00' });
    await signInThroughTheApi(page, student);

    await page.goto('/home');

    await expect(region(page, 'Next lesson').getByRole('link', { name: /Moved practice.*Moved/ })).toBeVisible();
    await expect(region(page, 'Next seven days').getByRole('link', { name: /Moved practice.*Moved/ })).toBeVisible();
  });
});
