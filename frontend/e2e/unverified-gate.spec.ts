import type { Locator, Page } from '@playwright/test';

import { type TestAccount, emailedLinkTo, newTestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { addDays, localDate, scheduleLessonsWithIds } from './schedule.ts';
import { createCard, myTutorNames, signUpOnInvitation } from './tutoring.ts';

interface LinkedStudent {
  readonly student: TestAccount;
  readonly tutor: TestAccount;
  readonly card: string;
}

async function linkedStudent(page: Page, deployment: Deployment): Promise<LinkedStudent> {
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const student = newTestAccount('Anna', 'student');
  const card = await createCard(deployment, tutor, 'Anna', student.email);
  await signUpOnInvitation(deployment, card.link, student, 'en');
  await signInThroughTheApi(page, student);
  return { tutor, student, card: card.id };
}

async function schedule(deployment: Deployment, link: LinkedStudent, now: number): Promise<string> {
  const [lesson] = await scheduleLessonsWithIds(deployment, link.tutor, {
    relationship_id: link.card,
    title: 'Reading practice',
    date: addDays(localDate(now, 'Europe/Moscow'), 1),
    start: '10:00',
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('No lesson was scheduled');
  return lesson.id;
}

function navigation(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Main navigation' });
}

test.describe('unverified gate', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 1280, height: 800 },
    reducedMotion: 'reduce',
  });

  test('the sidebar lists Home, My tutors and Settings only', async ({ page, deployment }) => {
    await linkedStudent(page, deployment);
    await page.goto('/home');
    await page.getByRole('region', { name: 'My tutors' }).getByText('Pavel').waitFor();

    await navigation(page).getByRole('link', { name: 'My tutors' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'My tutors' })).toBeFocused();
    await expect(navigation(page).getByRole('link')).toHaveText(['Home', 'My tutors', 'Settings']);
  });

  test('the phone bar shows Home and More, and the More sheet lists My tutors, Settings and Sign out', async ({
    page,
    deployment,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await linkedStudent(page, deployment);
    await page.goto('/home');
    await page.getByRole('region', { name: 'Recent updates' }).waitFor();
    const bar = navigation(page);
    const labels = await bar.getByRole('link').allTextContents();
    const box = await bar.getByRole('link', { name: 'Home' }).boundingBox();
    const more = bar.getByRole('button', { name: 'More', exact: true });
    const moreBox = await more.boundingBox();
    const sheet = page.getByRole('dialog', { name: 'More' });

    await more.click();

    await expect(sheet.getByRole('link', { name: 'My tutors' })).toBeFocused();
    await expect(sheet.getByRole('link')).toHaveText(['My tutors', 'Settings']);
    await expect(sheet.getByRole('button', { name: 'Sign out' })).toBeVisible();
    expect(labels).toEqual(['Home']);
    expect(box).toMatchObject({ x: 108, width: 72 });
    expect(moreBox).toMatchObject({ x: 180, width: 72 });
  });

  test('Schedule, a lesson, Messages and Homework redirect to email confirmation', async ({
    page,
    deployment,
    control,
  }) => {
    const link = await linkedStudent(page, deployment);
    const lesson = await schedule(deployment, link, await control.now());
    const requested: string[] = [];
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (/^\/api\/v1\/(calendar|lessons|channels|assignments|submissions|my\/program|programs)/.test(path))
        requested.push(path);
    });
    const redirects: string[] = [];

    for (const address of [
      '/schedule',
      '/lessons/' + lesson,
      '/messages',
      '/homework',
      '/programs',
      '/programs/' + link.card,
    ]) {
      await page.goto(address);
      await page.getByRole('heading', { level: 1, name: 'Check your email' }).waitFor();
      redirects.push(new URL(page.url()).pathname);
    }

    await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeFocused();
    expect(redirects).toEqual(Array.from({ length: 6 }, () => '/verify-email'));
    expect(requested).toEqual([]);
  });

  test('My tutors lists the tutor without Messages and Stop studying removes the link', async ({
    page,
    deployment,
  }) => {
    const link = await linkedStudent(page, deployment);
    await page.goto('/tutors?program=' + link.card);
    const row = page.getByRole('row').filter({ hasText: 'Pavel' });
    await row.waitFor();
    const links = await row.getByRole('link').allTextContents();
    await row.getByRole('button', { name: 'More actions for Pavel' }).click();
    await page.getByRole('button', { name: 'Stop studying' }).click();
    const dialog = page.getByRole('dialog', { name: 'Stop studying with this tutor?' });
    const stop = dialog.getByRole('button', { name: 'Stop studying' });
    await expect(stop).toHaveAttribute('aria-disabled', 'false');
    const cancelFocused = await dialog
      .getByRole('button', { name: 'Cancel' })
      .evaluate((button) => button === document.activeElement);

    await stop.click();

    await expect(page.getByRole('status').filter({ hasText: 'The link to the tutor was removed.' })).toBeFocused();
    await expect(page.getByRole('main').getByText('No tutor yet.')).toBeVisible();
    expect(links).toEqual([]);
    expect(cancelFocused).toBe(true);
    expect(await myTutorNames(deployment, link.student)).toEqual([]);
  });

  test('Home shows the confirmation section, then My tutors in the main column and Recent updates in the side column only', async ({
    page,
    deployment,
  }) => {
    await linkedStudent(page, deployment);
    await page.goto('/tutors');
    await page.getByRole('button', { name: 'More actions for Pavel' }).waitFor();

    await navigation(page).getByRole('link', { name: 'Home', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Home', level: 1 })).toBeFocused();
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([
      'After you confirm your email',
      'My tutors',
      'Recent updates',
    ]);
    await expect(page.locator('[data-column="main"]').getByRole('heading', { level: 2 })).toHaveText(['My tutors']);
    await expect(page.locator('[data-column="aside"]').getByRole('heading', { level: 2 })).toHaveText([
      'Recent updates',
    ]);
    await expect(page.getByRole('main').getByRole('link', { name: 'Open the schedule' })).toHaveCount(0);
  });

  test('email confirmation focuses the success message', async ({ page, deployment, control }) => {
    const link = await linkedStudent(page, deployment);
    await control.tick();
    const address = emailedLinkTo(await control.mail(link.student.email), '/verify-email');

    await page.goto(address);

    await expect(page.getByRole('status').filter({ hasText: 'You are now studying with your tutor.' })).toBeFocused();
  });

  test('after confirming, Schedule, Homework and Chats appear and Home shows the next lesson', async ({
    page,
    deployment,
    control,
  }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    const link = await linkedStudent(page, deployment);
    const now = await control.now();
    const lesson = await schedule(deployment, link, now);
    await page.clock.install({ time: now });
    await control.tick();
    await page.goto(emailedLinkTo(await control.mail(link.student.email), '/verify-email'));
    const confirmed = page.getByRole('status').filter({ hasText: 'You are now studying with your tutor.' });
    await confirmed.waitFor();

    await page.getByRole('main').getByRole('link', { name: 'Continue' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Home' })).toBeFocused();
    await expect(navigation(page).getByRole('link')).toHaveText(['Home', 'Schedule', 'Homework', 'Chats']);
    await expect(
      page.getByRole('region', { name: 'Next lesson' }).getByRole('link', { name: /Reading practice/ }),
    ).toHaveAttribute('href', '/lessons/' + lesson);
  });
});
