import type { BrowserContext, Locator, Page, Request } from '@playwright/test';
import { readFile } from 'node:fs/promises';

import { buildManifestPath, parseManifest } from '../scripts/bundle-budget.ts';

import type { ObservedBrowser } from './browser-diagnostics.ts';

import {
  type TestAccount,
  confirmFromAnotherBrowser,
  confirmationToken,
  newTestAccount,
  pageSettled,
  seedAccount,
  signInThroughTheApi,
} from './accounts.ts';
import type { Deployment } from './deployment.ts';
import {
  type TestControl,
  diagnosedTest as test,
  expect,
  seedVerifiedUser,
  signUpAndConfirmTutor,
} from './fixtures.ts';
import { createReadyTemplate, issueThroughTheApi } from './homework.ts';
import { createLibraryFolder, createLibraryMaterial } from './materials.ts';
import { recordShownRegion, shownRegion } from './observers.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import {
  type LocalDate,
  addDays,
  cancelThisLesson,
  isoWeekday,
  lessonAddresses,
  lessonLinks,
  localClock,
  localDate,
  moscowInstant,
  nextWeekday,
  scheduleLessons,
  scheduleLessonsWithIds,
  seriesDates,
  setTimezone,
  slotTextPattern,
} from './schedule.ts';
import {
  acceptSignedIn,
  accessToken,
  callApi,
  createCard,
  createGroup,
  endRelationship,
  seedActiveStudent,
  signUpActiveStudentOnInvitation,
  signUpOnInvitation,
} from './tutoring.ts';

const moscow = 'Europe/Moscow';
const berlin = 'Europe/Berlin';
const yekaterinburg = 'Asia/Yekaterinburg';
const lessonQueryPaths = ['/api/v1/calendar'];

async function moscowTomorrow(now: () => Promise<number>): Promise<LocalDate> {
  return addDays(localDate(await now(), moscow), 1);
}

async function moscowDayWhoseNextDayIsInTheSameWeek(now: () => Promise<number>): Promise<LocalDate> {
  const tomorrow = await moscowTomorrow(now);
  return isoWeekday(tomorrow) === 7 ? addDays(tomorrow, 1) : tomorrow;
}

function weekAddress(date: LocalDate): string {
  return `/schedule?view=week&date=${date}`;
}

async function phoneContext(
  browser: ObservedBrowser,
  deployment: Deployment,
  timezoneId: string,
): Promise<BrowserContext> {
  return browser.newContext({
    baseURL: deployment.origin,
    ignoreHTTPSErrors: true,
    locale: 'ru-RU',
    timezoneId,
    viewport: { width: 390, height: 844 },
    colorScheme: 'light',
  });
}

async function englishContext(
  browser: ObservedBrowser,
  deployment: Deployment,
  timezoneId: string,
): Promise<BrowserContext> {
  return browser.newContext({
    baseURL: deployment.origin,
    ignoreHTTPSErrors: true,
    locale: 'en-GB',
    timezoneId,
    viewport: { width: 1280, height: 800 },
    colorScheme: 'dark',
  });
}

function newLessonHeading(page: Page): ReturnType<Page['getByRole']> {
  return page.getByRole('heading', { level: 1, name: /^(Новый урок|New lesson)$/ });
}

function lessonStep(form: Locator, title: string): Locator {
  return form.getByRole('region', { name: new RegExp(`^${title}(, готово)?$`) });
}

function lessonSummary(form: Locator): Locator {
  return form.getByRole('complementary', { name: 'Сводка', exact: true });
}

async function openNewLesson(page: Page): Promise<ReturnType<Page['getByRole']>> {
  await page.getByRole('button', { name: 'Новый урок' }).click();
  await expect(newLessonHeading(page)).toBeFocused();
  return page.getByRole('main');
}

async function fillOneOffLesson(
  dialog: ReturnType<Page['getByRole']>,
  student: string,
  date: LocalDate,
  start: string,
): Promise<void> {
  await dialog.getByRole('button', { name: student, exact: true }).click();
  await dialog.getByLabel('Дата', { exact: true }).fill(date);
  await dialog.getByLabel('Время начала').fill(start);
}

const pagingControls: readonly { readonly view: 'week' | 'month' | 'list'; readonly control: string }[] = [
  { view: 'week', control: 'Следующая неделя' },
  { view: 'week', control: 'Предыдущая неделя' },
  { view: 'month', control: 'Следующий месяц' },
  { view: 'list', control: 'Следующая неделя' },
];

async function scheduleConversation(
  deployment: Deployment,
  tutor: TestAccount,
  cardId: string,
  date: LocalDate,
): Promise<void> {
  await scheduleLessons(deployment, tutor, {
    relationship_id: cardId,
    title: conversationTitle,
    date,
    start: '15:00',
    duration_minutes: 60,
  });
}

const conversationTitle = '<b>Разговорная</b> практика';

async function scheduleShortLessons(
  deployment: Deployment,
  tutor: TestAccount,
  cardId: string,
  date: LocalDate,
): Promise<void> {
  for (const [day, start] of [
    [date, '10:00'],
    [date, '10:15'],
    [addDays(date, 1), '11:00'],
  ] as const) {
    await scheduleLessons(deployment, tutor, {
      relationship_id: cardId,
      title: `Короткий урок в ${start}`,
      date: day,
      start,
      duration_minutes: 15,
    });
  }
}

async function expectWeekListedByDay(page: Page): Promise<void> {
  const agenda = page.getByRole('region', { name: 'Уроки по дням' });
  await expect(agenda).toBeVisible();
  await expect(page.getByRole('region', { name: 'Уроки недели' })).toHaveCount(0);
  await expect(agenda.getByRole('heading', { level: 3 })).toHaveCount(2);
  await expect(lessonLinks(page)).toHaveCount(3);
  const heights = await Promise.all(
    (await lessonLinks(page).all()).map(async (link) => (await link.boundingBox())?.height ?? 0),
  );
  expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
}

interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function isInside(part: Box | null, outer: Box | null): boolean {
  return (
    part !== null &&
    outer !== null &&
    part.width > 0 &&
    part.x >= outer.x &&
    part.y >= outer.y &&
    part.x + part.width <= outer.x + outer.width &&
    part.y + part.height <= outer.y + outer.height
  );
}

interface TutorWithStudent {
  readonly maria: TestAccount;
  readonly cardId: string;
}

async function tutorWithStudent(deployment: Deployment): Promise<TutorWithStudent> {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const { cardId } = await seedActiveStudent(deployment, maria, 'Анна', 'ru');
  return { maria, cardId };
}

interface NightWeek {
  readonly maria: TestAccount;
  readonly date: LocalDate;
}

function scheduledNotice(page: Page): Locator {
  return page.getByRole('main').getByRole('status').filter({ hasText: 'Урок запланирован' });
}

function quickDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Новый урок', exact: true });
}

async function openQuick(page: Page, date: LocalDate, start = '14:30'): Promise<Locator> {
  await page.locator(`[data-slot="${date}T${start}"]`).click({ position: { x: 8, y: 2 } });
  const dialog = quickDialog(page);
  await dialog.getByRole('searchbox').waitFor();
  return dialog;
}

interface QuickFixture extends TutorWithStudent {
  readonly date: LocalDate;
  readonly dialog: Locator;
}

async function prepareQuick(page: Page, deployment: Deployment, control: TestControl): Promise<QuickFixture> {
  const tutor = await tutorWithStudent(deployment);
  const date = await moscowTomorrow(control.now);
  await signInThroughTheApi(page, tutor.maria);
  await page.goto(weekAddress(date));
  const dialog = await openQuick(page, date);
  return { ...tutor, date, dialog };
}

function draftLibraryPicker(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Из библиотеки', exact: true });
}

function draftLibraryButton(draft: Locator): Locator {
  return draft.getByRole('button', { name: 'Из библиотеки', exact: true });
}

function draftMaterialChoice(picker: Locator, title: string): Locator {
  return picker.getByRole('list', { name: 'Материалы' }).getByRole('checkbox', { name: title, exact: true });
}

async function calendarLessons(
  deployment: Deployment,
  account: TestAccount,
  date: LocalDate,
): Promise<readonly unknown[]> {
  const query = new URLSearchParams({
    from: new Date(moscowInstant(date, '00:00')).toISOString(),
    to: new Date(moscowInstant(addDays(date, 2), '00:00')).toISOString(),
  });
  const answer = await callApi(
    deployment,
    await accessToken(deployment, account),
    'GET',
    `/calendar?${query.toString()}`,
  );
  if (answer.status !== 200) {
    throw new Error('calendar did not return lesson items');
  }
  return lessonItemsOf(answer.body);
}

function lessonItemsOf(body: unknown): readonly unknown[] {
  if (typeof body !== 'object' || body === null || !('items' in body)) {
    throw new Error('calendar did not return lesson items');
  }
  const items: unknown = body.items;
  if (!Array.isArray(items)) {
    throw new Error('calendar items are not a list');
  }
  return items;
}

async function onlyLesson(deployment: Deployment, account: TestAccount, date: LocalDate): Promise<unknown> {
  const lessons = await calendarLessons(deployment, account, date);
  expect(lessons).toHaveLength(1);
  const lesson = lessons[0];
  if (typeof lesson !== 'object' || lesson === null || !('id' in lesson) || typeof lesson.id !== 'string') {
    throw new Error('calendar lesson has no identifier');
  }
  const answer = await callApi(deployment, await accessToken(deployment, account), 'GET', `/lessons/${lesson.id}`);
  expect(answer.status).toBe(200);
  return answer.body;
}

async function outsidePoint(dialog: Locator): Promise<{ readonly x: number; readonly y: number }> {
  const box = await dialog.boundingBox();
  if (box === null) throw new Error('quick create has no border box');
  return { x: Math.max(1, box.x - 8), y: Math.max(1, box.y - 8) };
}

interface HeldLesson {
  readonly arrived: Promise<void>;
  readonly release: () => void;
  readonly requests: () => number;
}

async function holdLesson(page: Page): Promise<HeldLesson> {
  let release = (): void => undefined;
  let markArrived = (): void => undefined;
  let posts = 0;
  const arrived = new Promise<void>((resolve): void => {
    markArrived = resolve;
  });
  const released = new Promise<void>((resolve): void => {
    release = resolve;
  });
  await page.route('**/api/v1/lessons', async (route): Promise<void> => {
    if (route.request().method() === 'POST') {
      posts += 1;
      markArrived();
      await released;
    }
    await route.continue();
  });
  return { arrived, release, requests: (): number => posts };
}

const nightTitle = 'Ночной урок';
const afternoonTitle = 'Дневной урок';

async function weekWithANightLesson(
  deployment: Deployment,
  control: TestControl,
  daysAfterTomorrow = 0,
): Promise<NightWeek> {
  const { maria, cardId } = await tutorWithStudent(deployment);
  await setTimezone(deployment, maria, moscow);
  const date = addDays(await moscowTomorrow(control.now), daysAfterTomorrow);
  for (const [title, start] of [
    [nightTitle, '00:35'],
    [afternoonTitle, '15:00'],
  ] as const) {
    await scheduleLessons(deployment, maria, { relationship_id: cardId, title, date, start, duration_minutes: 60 });
  }
  return { maria, date };
}

async function shownInTheHoursArea(lesson: Locator): Promise<boolean> {
  return lesson.evaluate((link) => {
    const hours = link.closest('[data-part="hours"]');
    if (hours === null) throw new Error('the lesson is not in the hours area');
    const pane = hours.getBoundingClientRect();
    const block = link.getBoundingClientRect();
    return block.top >= pane.top && block.bottom <= pane.bottom;
  });
}

const listAgenda = 'section[aria-label="Уроки по дням"]';

async function weekWithLessonsOnTwoDays(deployment: Deployment, control: TestControl): Promise<NightWeek> {
  const { maria, cardId } = await tutorWithStudent(deployment);
  const date = await moscowDayWhoseNextDayIsInTheSameWeek(control.now);
  for (const [day, title] of [
    [date, 'Урок первого дня'],
    [addDays(date, 1), 'Урок второго дня'],
  ] as const) {
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title,
      date: day,
      start: '12:00',
      duration_minutes: 60,
    });
  }
  return { maria, date };
}

async function toolbarOrder(page: Page): Promise<string[]> {
  return page
    .getByRole('group', { name: 'Расписание: вид и период' })
    .evaluate((toolbar) =>
      [...toolbar.querySelectorAll('button, h2')].map((element) =>
        element.tagName === 'H2' ? 'heading' : (element.getAttribute('aria-label') ?? element.textContent),
      ),
    );
}

async function clockAtMoscowMinute(control: TestControl, date: LocalDate, clock: string): Promise<number> {
  const target = moscowInstant(date, clock);
  await control.advance(Math.ceil((target - (await control.now())) / 1000));
  return target;
}

async function lessonStartingSoon(
  deployment: Deployment,
  control: TestControl,
  title: string,
): Promise<{ readonly maria: TestAccount; readonly lessonId: string; readonly date: LocalDate }> {
  const { maria, cardId } = await tutorWithStudent(deployment);
  const start = (await control.now()) + 5 * 60_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, maria, {
    relationship_id: cardId,
    title,
    date: localDate(start, moscow),
    start: localClock(start, moscow),
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('the lesson was not scheduled');
  return { maria, lessonId: lesson.id, date: localDate(start, moscow) };
}

test.describe('schedule for a tutor in Russian', () => {
  test.use({ locale: 'ru-RU', timezoneId: moscow, viewport: { width: 1280, height: 800 } });

  test.describe('quick create', (): void => {
    test.use({ viewport: { width: 1280, height: 720 } });

    test('schedule › a phone opens the editor at the bottom of the agenda', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria } = await tutorWithStudent(deployment);
      await page.setViewportSize({ width: 360, height: 780 });
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(await moscowTomorrow(control.now)));
      await page.getByRole('button', { name: 'Новый урок' }).waitFor();
      await pageSettled(page);

      await page.getByRole('button', { name: 'Новый урок' }).click();

      const dialog = quickDialog(page);
      await expect(dialog.getByRole('searchbox')).toBeFocused();
      const box = await dialog.boundingBox();
      if (box === null) throw new Error('missing editor');
      expect(box.y + box.height).toBeCloseTo(780, 0);
      expect(box.width).toBeLessThanOrEqual(360);
    });

    test('schedule › narrowing the window keeps quick create and its focused search in view', async ({
      page,
      deployment,
      control,
    }) => {
      const { dialog } = await prepareQuick(page, deployment, control);
      const search = dialog.getByRole('searchbox');
      const query = 'Ученик вне списка';
      await search.fill(query);
      await dialog.getByText('Ничего не найдено', { exact: true }).waitFor();
      const viewport = { width: 800, height: 720 };

      await page.setViewportSize(viewport);

      await expect.poll(async () => isInside(await dialog.boundingBox(), { x: 0, y: 0, ...viewport })).toBe(true);
      await expect(search).toBeFocused();
      await expect(search).toHaveValue(query);
      expect(isInside(await search.boundingBox(), await dialog.boundingBox())).toBe(true);
    });

    test('schedule › dragging the bottom edge by half an hour retains the start', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);
      const edge = page.locator('[data-edge="end"]');
      await edge.evaluate((node): void => {
        node.scrollIntoView({ block: 'center' });
      });
      const box = await edge.boundingBox();
      if (box === null) throw new Error('missing handle');
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      await page.mouse.move(x, y);

      await page.mouse.down();
      await page.mouse.move(x, y + 42, { steps: 4 });
      await page.mouse.up();

      await expect(dialog.getByLabel('Время начала')).toHaveValue('14:30');
      await expect(dialog.getByLabel('Длительность, минут')).toHaveValue('90');
      await expect(dialog.getByLabel('Окончание', { exact: true })).toHaveValue('16:00');
    });

    test('schedule › repeated clicks on blank grid space preserve a draft without creating a lesson', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { date, dialog, maria } = await prepareQuick(page, deployment, control);
      const empty = page.locator(`[data-slot="${date}T13:00"]`);

      await empty.click();
      await empty.click();

      await expect(dialog).toBeHidden();
      await expect(page.locator('[data-part="selected-slot"]')).toHaveCount(1);
      await expect(page.locator('[data-part="selected-slot"]')).toContainText('14:30');
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(0);
    });

    test('schedule › one saved lesson spans both sides of midnight', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria } = await tutorWithStudent(deployment);
      const date = await moscowDayWhoseNextDayIsInTheSameWeek(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date, '23:00');
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Окончание', { exact: true }).fill('01:00');
      const endDate = await dialog.getByLabel('Дата окончания урока').inputValue();
      const duration = await dialog.getByLabel('Длительность, минут').inputValue();
      const segments = await page.locator('[data-part="selected-slot"]').count();

      await dialog.getByRole('button', { name: 'Создать урок' }).click();

      expect(endDate).toBe(addDays(date, 1));
      expect(duration).toBe('120');
      expect(segments).toBe(2);
      await expect(scheduledNotice(page)).toBeVisible();
      await expect(page.locator('[data-lesson]')).toHaveCount(2);
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(1);
    });

    test('schedule › folding the draft preserves audience, title, duration and endpoints in memory', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Название').fill('Особый урок');
      await dialog.getByLabel('Длительность, минут').fill('90');

      await dialog.getByRole('button', { name: 'К расписанию' }).click();
      await page.locator('[data-part="selected-slot"]').first().click();

      const form = quickDialog(page);
      await expect(form.getByRole('button', { name: 'Изменить', exact: true })).toBeFocused();
      await expect(form.getByText('Анна', { exact: true })).toBeVisible();
      await expect(form.getByLabel('Название')).toHaveValue('Особый урок');
      await expect(form.getByLabel('Длительность, минут')).toHaveValue('90');
      await expect(form.getByLabel('Дата', { exact: true })).toHaveValue(date);
      await expect(form.getByLabel('Время начала')).toHaveValue('14:30');
      expect(new URL(page.url()).pathname + new URL(page.url()).search).toBe(weekAddress(date));
      const stored = await page.evaluate((): string => {
        const state: unknown = history.state;
        return JSON.stringify({
          address: location.href,
          history: state,
          local: Object.entries(localStorage),
          session: Object.entries(sessionStorage),
        });
      });
      expect(stored).not.toContain('Особый урок');
      expect(stored).not.toContain('Анна');
    });

    test('schedule › reopening a scrolled draft brings its focused audience search fully into view', async ({
      page,
      deployment,
      control,
    }) => {
      await page.setViewportSize({ width: 1280, height: 600 });
      const { dialog } = await prepareQuick(page, deployment, control);
      const search = dialog.getByRole('searchbox');
      const query = 'Ученик вне списка';
      await search.fill(query);
      await dialog.getByText('Ничего не найдено', { exact: true }).waitFor();
      await dialog.evaluate((element) => {
        element.scrollTop = 160;
      });
      await dialog.getByRole('button', { name: 'К расписанию' }).click();
      await dialog.waitFor({ state: 'hidden' });

      await page.getByRole('button', { name: 'Новый урок', exact: true }).click();

      await expect(search).toBeFocused();
      await expect(search).toHaveValue(query);
      expect(isInside(await search.boundingBox(), await dialog.boundingBox())).toBe(true);
    });

    test('schedule › reopening a folded lesson keeps an untouched title as the default', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, cardId } = await tutorWithStudent(deployment);
      await createGroup(deployment, maria, 'Разговорная группа', [cardId]);
      await createGroup(deployment, maria, 'Другая группа', [cardId]);
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);
      await dialog.getByRole('button', { name: 'Разговорная группа', exact: true }).click();

      await dialog.getByRole('button', { name: 'К расписанию' }).click();
      await page.locator('[data-part="selected-slot"]').first().click();

      await expect(page.getByLabel('Название')).toHaveValue('Урок Разговорная группа');
      await expect(dialog.getByRole('button', { name: 'Изменить', exact: true })).toBeFocused();
    });

    test('schedule › an untouched title follows a new audience after reopening a draft', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, cardId } = await tutorWithStudent(deployment);
      await createGroup(deployment, maria, 'Разговорная группа', [cardId]);
      await createGroup(deployment, maria, 'Другая группа', [cardId]);
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);
      await dialog.getByRole('button', { name: 'Разговорная группа', exact: true }).click();
      await dialog.getByRole('button', { name: 'К расписанию' }).click();
      await page.locator('[data-part="selected-slot"]').first().click();
      await dialog.waitFor();
      await page.getByRole('button', { name: 'Изменить', exact: true }).click();

      await page.getByRole('button', { name: 'Другая группа', exact: true }).click();

      await expect(page.getByLabel('Название')).toHaveValue('Урок Другая группа');
    });

    test('schedule › reloading a reopened draft clears all fields and keeps the schedule address', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Название').fill('Особый урок');
      await dialog.getByLabel('Длительность, минут').fill('90');
      await dialog.getByRole('button', { name: 'К расписанию' }).click();
      await page.locator('[data-part="selected-slot"]').first().click();
      await dialog.waitFor();
      await pageSettled(page);

      await page.reload();

      await expect(page.locator('[data-slot]').first()).toBeAttached();
      await expect(page.locator('[data-part="selected-slot"]')).toHaveCount(0);
      await expect(dialog).toBeHidden();
      expect(new URL(page.url()).search).toBe(`?view=week&date=${date}`);
    });

    test('schedule › every session signed out while quick create is open leaves through sign-in and creates nothing', async ({
      page,
      deployment,
      control,
      diagnostics,
    }): Promise<void> => {
      const { maria, date } = await prepareQuick(page, deployment, control);
      let posts = 0;
      page.on('request', (request): void => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/lessons') posts += 1;
      });
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/refresh', status: 401 });
      const token = await accessToken(deployment, maria);

      const signedOut = await callApi(deployment, token, 'POST', '/auth/logout-all');

      expect(signedOut.status).toBe(204);
      await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(posts).toBe(0);
      expect(await calendarLessons(deployment, maria, date)).toEqual([]);
    });

    test('schedule › a group name with markup prefills the quick create title as literal text', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, cardId } = await tutorWithStudent(deployment);
      const name = '<b>Разговорная</b> группа';
      await createGroup(deployment, maria, name, [cardId]);
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);

      await dialog.getByRole('button', { name, exact: true }).click();

      await expect(dialog.getByLabel('Название')).toHaveValue(`Урок ${name}`);
      await expect(dialog.locator('b')).toHaveCount(0);
      await expect(dialog.getByText(name, { exact: true })).toHaveAttribute('dir', 'auto');
    });

    test('schedule › choosing a student in quick create keeps the title Урок and saves no part of the card’s name', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const maria = await seedVerifiedUser(deployment, 'Мария');
      await seedActiveStudent(deployment, maria, 'Анна Петрова', 'ru');
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);
      await dialog.getByRole('button', { name: 'Анна Петрова', exact: true }).click();

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog).toBeHidden();
      const saved = await onlyLesson(deployment, maria, date);
      expect(saved).toHaveProperty('title', 'Урок');
      if (typeof saved !== 'object' || saved === null || !('title' in saved)) throw new Error('lesson has no title');
      expect(saved.title).not.toContain('Анна');
      expect(saved.title).not.toContain('Петрова');
    });

    test('schedule › an open draft previews future dates without saving', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);

      await dialog.getByLabel('Повторять', { exact: true }).selectOption('2');
      await dialog.getByText(/Ближайшие занятия/).waitFor();
      await dialog.locator('[name="series_end"]').selectOption('never');

      await expect(dialog.getByText(/Ближайшие занятия/)).toBeVisible();
      await expect(dialog.locator('[name="end_date"]')).toHaveCount(0);
    });

    test('schedule › choosing a student in quick create keeps the title field at Урок', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);

      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();

      await expect(dialog.getByLabel('Название')).toHaveValue('Урок');
    });

    test('schedule › choosing a student in quick create collapses the picker and focuses Change', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);

      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();

      await expect(dialog.getByRole('button', { name: 'Изменить', exact: true })).toBeFocused();
      await expect(dialog.getByText('Анна', { exact: true })).toBeVisible();
      await expect(dialog.getByRole('searchbox')).toHaveCount(0);
    });

    test('schedule › a chosen long card name keeps quick create from overflowing sideways and Change inside it', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const maria = await seedVerifiedUser(deployment, 'Мария');
      const name = 'Олег Смирнов-Длиннофамильный, подготовка к собеседованию по английскому';
      await seedActiveStudent(deployment, maria, name, 'ru');
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);

      await dialog.getByRole('button', { name, exact: true }).click();

      const change = dialog.getByRole('button', { name: 'Изменить', exact: true });
      await expect(change).toBeFocused();
      const overflow = await dialog.evaluate((element): number => element.scrollWidth - element.clientWidth);
      expect(overflow).toBe(0);
      expect(isInside(await change.boundingBox(), await dialog.boundingBox())).toBe(true);
    });

    test('schedule › quick create opened with a long card name in scope does not overflow sideways', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const maria = await seedVerifiedUser(deployment, 'Мария');
      const name = 'Олег Смирнов-Длиннофамильный, подготовка к собеседованию по английскому';
      await seedActiveStudent(deployment, maria, name, 'ru');
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));

      const dialog = await openQuick(page, date);

      await expect(dialog.getByRole('button', { name, exact: true })).toBeVisible();
      const overflow = await dialog.evaluate((element): number => element.scrollWidth - element.clientWidth);
      expect(overflow).toBe(0);
      expect(isInside(await dialog.getByRole('searchbox').boundingBox(), await dialog.boundingBox())).toBe(true);
    });

    test('schedule › a card ended while quick create is open is refused inside it', async ({
      page,
      deployment,
      control,
      diagnostics,
    }): Promise<void> => {
      const { maria, cardId, date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await endRelationship(deployment, maria, cardId);
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog.getByRole('alert')).toBeFocused();
      await expect(dialog.getByRole('alert')).toHaveText(
        'Этот ученик или группа больше недоступны для уроков. Выберите другого.',
      );
      await expect(dialog).toBeVisible();
      expect(await calendarLessons(deployment, maria, date)).toEqual([]);
    });

    test('schedule › quick create keeps its values and focus when the window narrows to 800 px', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Название').fill('Сохранённый черновик');
      await dialog.getByLabel('Длительность, минут').fill('90');
      await dialog.getByLabel('Длительность, минут').focus();

      await page.setViewportSize({ width: 800, height: 900 });

      await expect(dialog).toBeVisible();
      await expect(dialog.getByLabel('Длительность, минут')).toBeFocused();
      await expect(dialog.getByLabel('Длительность, минут')).toHaveValue('90');
      await expect(dialog.getByLabel('Название')).toHaveValue('Сохранённый черновик');
      await expect(dialog.getByText('Анна', { exact: true })).toBeVisible();
      await expect
        .poll(async (): Promise<number> => {
          const box = await dialog.boundingBox();
          if (box === null) throw new Error('dialog has no border box');
          return Math.abs(box.x + box.width / 2 - 400);
        })
        .toBeLessThanOrEqual(1);
      expect(new URL(page.url()).search).toBe(`?view=week&date=${date}`);
    });

    test('schedule › while quick create’s texts load, the week grid offers no free slot', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const manifest = parseManifest(JSON.parse(await readFile(buildManifestPath, 'utf8')));
      const chunk = manifest.get('src/features/schedule/newLessonTexts.ru.ts');
      if (chunk === undefined) throw new Error('the manifest has no Russian new lesson texts');
      let release = (): void => undefined;
      let markArrived = (): void => undefined;
      const arrived = new Promise<void>((resolve): void => {
        markArrived = resolve;
      });
      const released = new Promise<void>((resolve): void => {
        release = resolve;
      });
      await page.route(
        (address): boolean => address.pathname === `/${chunk.file}`,
        async (route): Promise<void> => {
          markArrived();
          await released;
          await route.continue();
        },
      );
      const { maria } = await tutorWithStudent(deployment);
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);

      try {
        await page.goto(weekAddress(date), { waitUntil: 'domcontentloaded' });
        await arrived;

        await expect(page.getByRole('region', { name: 'Уроки недели' })).toBeVisible();
        await expect(page.locator('[data-slot]')).toHaveCount(0);
      } finally {
        release();
        await page.locator('[data-slot]').first().waitFor({ state: 'attached' });
      }
    });

    test('schedule › a second quick create announces Lesson scheduled again', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();
      const notice = scheduledNotice(page);
      await notice.waitFor();
      const second = await openQuick(page, date, '17:00');
      await notice.waitFor({ state: 'detached' });
      await second.getByRole('button', { name: 'Анна', exact: true }).click();

      await second.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(second).toBeHidden();
      await expect(notice).toHaveText('Урок запланирован');
    });

    const dismissalTitles = {
      Escape: 'schedule › Escape closes quick create and focuses New lesson',
      'the close button': 'schedule › the close button closes quick create and focuses New lesson',
      'a click outside': 'schedule › a click outside quick create closes it and focuses New lesson',
    } as const;
    for (const dismissal of ['Escape', 'the close button', 'a click outside'] as const) {
      test(dismissalTitles[dismissal], async ({ page, deployment, control }): Promise<void> => {
        const { maria, date, dialog } = await prepareQuick(page, deployment, control);
        const point = await outsidePoint(dialog);

        if (dismissal === 'Escape') {
          await page.keyboard.press('Escape');
        } else if (dismissal === 'the close button') {
          await dialog.getByRole('button', { name: 'Удалить черновик' }).click();
        } else {
          await page.mouse.click(point.x, point.y);
        }

        await expect(dialog).toBeHidden();
        await expect(page.getByRole('button', { name: 'Новый урок', exact: true })).toBeFocused();
        expect(await calendarLessons(deployment, maria, date)).toEqual([]);
      });
    }

    for (const edge of ['Sunday', '23:30'] as const) {
      test(`schedule › quick create opened on ${edge === 'Sunday' ? 'a Sunday' : 'the 23:30'} slot stays inside the viewport`, async ({
        page,
        deployment,
        control,
      }): Promise<void> => {
        const { maria } = await tutorWithStudent(deployment);
        const tomorrow = await moscowTomorrow(control.now);
        const date = edge === 'Sunday' ? nextWeekday(tomorrow, [7]) : tomorrow;
        await signInThroughTheApi(page, maria);
        await page.goto(weekAddress(date));

        await page
          .locator(`[data-slot="${date}T${edge === 'Sunday' ? '14:30' : '23:30'}"]`)
          .click({ position: { x: 8, y: 2 } });

        const dialog = quickDialog(page);
        await expect(dialog.getByRole('searchbox')).toBeFocused();
        await expect
          .poll(async (): Promise<boolean> => {
            const box = await dialog.boundingBox();
            const viewport = page.viewportSize();
            return (
              box !== null &&
              viewport !== null &&
              box.x >= 16 &&
              box.y >= 16 &&
              box.x + box.width <= viewport.width - 16 &&
              box.y + box.height <= viewport.height - 16
            );
          })
          .toBe(true);
      });
    }

    test('schedule › pressing in the quick create title and releasing outside keeps it open', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      const title = dialog.getByLabel('Название');
      await title.hover();

      await page.mouse.down();
      const point = await outsidePoint(dialog);
      await page.mouse.move(point.x, point.y);
      await page.mouse.up();

      await expect(dialog).toBeVisible();
      await expect(title).toBeFocused();
    });

    test('schedule › a click on quick create’s padding keeps it open', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);
      const box = await dialog.boundingBox();
      if (box === null) throw new Error('dialog has no border box');

      await page.mouse.click(box.x + 5, box.y + 5);

      await expect(dialog).toBeVisible();
    });

    test('schedule › after a right click outside quick create, Enter in its title creates the lesson', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      const point = await outsidePoint(dialog);
      await page.mouse.click(point.x, point.y, { button: 'right' });
      const title = dialog.getByLabel('Название');
      await title.focus();

      await title.press('Enter');

      await expect(dialog).toBeHidden();
      await expect(page.getByRole('button', { name: 'Новый урок', exact: true })).toBeFocused();
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(1);
    });

    test('schedule › quick create saves a lesson, closes, announces it and focuses New lesson', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, cardId, date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Название').fill('Разговорная практика');
      await dialog.getByRole('button', { name: '45 мин', exact: true }).click();
      await createLibraryMaterial(deployment, maria, 'Таблица глаголов');
      const picker = draftLibraryPicker(page);
      await draftLibraryButton(dialog).click();
      await draftMaterialChoice(picker, 'Таблица глаголов').check();
      await picker.getByRole('button', { name: 'Прикрепить', exact: true }).click();
      await picker.waitFor({ state: 'hidden' });

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog).toBeHidden();
      await expect(page.getByRole('button', { name: 'Новый урок', exact: true })).toBeFocused();
      await expect(scheduledNotice(page)).toHaveText('Урок запланирован');
      await expect(lessonLinks(page)).toContainText('Разговорная практика');
      expect(await onlyLesson(deployment, maria, date)).toMatchObject({
        title: 'Разговорная практика',
        starts_at: new Date(moscowInstant(date, '14:30')).toISOString().replace('.000Z', 'Z'),
        duration_minutes: 45,
        audience: { relationship_id: cardId },
        materials: [{ title: 'Таблица глаголов' }],
      });
    });

    test('schedule › Escape closes the library picker and keeps the quick draft', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, date, dialog } = await prepareQuick(page, deployment, control);
      const folder = await createLibraryFolder(deployment, maria, 'Грамматика');
      await createLibraryMaterial(deployment, maria, 'Таблица глаголов', folder);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      const title = dialog.getByLabel('Название', { exact: true });
      await title.fill('Разговорная практика');
      const field = dialog.getByRole('group', { name: 'Материалы' });
      const library = draftLibraryButton(dialog);
      const picker = draftLibraryPicker(page);
      await library.click();
      await picker.getByRole('button', { name: 'Грамматика', exact: true }).click();
      await draftMaterialChoice(picker, 'Таблица глаголов').check();

      await page.keyboard.press('Escape');

      await expect(picker).toBeHidden();
      await expect(library).toBeFocused();
      await expect(field.getByRole('button', { name: 'С устройства' })).toBeVisible();
      await expect(field.getByText('0 из 20')).toBeVisible();
      await expect(title).toHaveValue('Разговорная практика');
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(0);
    });

    test('schedule › attaching from the picker changes only the quick draft', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { maria, date, dialog } = await prepareQuick(page, deployment, control);
      const folder = await createLibraryFolder(deployment, maria, 'Грамматика');
      await createLibraryMaterial(deployment, maria, 'Таблица глаголов', folder);
      const field = dialog.getByRole('group', { name: 'Материалы' });
      const library = draftLibraryButton(dialog);
      const picker = draftLibraryPicker(page);
      await library.click();
      await picker.getByRole('searchbox', { name: 'Поиск по библиотеке' }).fill('глаголов');
      await draftMaterialChoice(picker, 'Таблица глаголов').check();

      await picker.getByRole('button', { name: 'Прикрепить', exact: true }).click();

      await expect(picker).toBeHidden();
      await expect(library).toBeFocused();
      await expect(field.getByText('1 из 20')).toBeVisible();
      await expect(field.getByRole('listitem')).toContainText('Таблица глаголов');
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(0);
    });

    test('schedule › quick create without an audience shows its message under the search and focuses the search', async ({
      page,
      deployment,
      control,
    }): Promise<void> => {
      const { dialog } = await prepareQuick(page, deployment, control);
      const requests: string[] = [];
      page.on('request', (request): void => {
        if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/lessons')
          requests.push(request.url());
      });

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog.getByRole('searchbox')).toBeFocused();
      await expect(dialog.getByRole('searchbox')).toHaveAccessibleDescription('Выберите ученика или группу.');
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      expect(requests).toEqual([]);
    });

    test('schedule › quick create shows a server title refusal under the title and keeps the dialog open', async ({
      page,
      deployment,
      control,
      diagnostics,
    }): Promise<void> => {
      const { maria, date, dialog } = await prepareQuick(page, deployment, control);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      await dialog.getByLabel('Название').fill('');
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 422 });

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog.getByLabel('Название')).toBeFocused();
      await expect(dialog.getByLabel('Название')).toHaveAttribute('aria-invalid', 'true');
      await expect(dialog.getByLabel('Название')).toHaveAccessibleDescription(/Проверьте значение/);
      await expect(dialog.getByRole('alert')).toHaveCount(0);
      await expect(dialog.getByText('Проверьте выделенные поля.')).toHaveCount(0);
      expect(await calendarLessons(deployment, maria, date)).toEqual([]);
    });

    test('schedule › quick create on today’s 09:00 slot at 16:00 shows the past-lesson refusal inside it', async ({
      page,
      deployment,
      control,
      diagnostics,
    }): Promise<void> => {
      const { maria } = await tutorWithStudent(deployment);
      const date = nextWeekday(await moscowTomorrow(control.now), [1, 2, 3, 4, 5]);
      await control.advance(Math.ceil((moscowInstant(date, '16:00') - (await control.now())) / 1000));
      await page.clock.install({ time: await control.now() });
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date, '09:00');
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 422 });

      await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();

      await expect(dialog.getByRole('alert')).toBeFocused();
      await expect(dialog.getByRole('alert')).toHaveText('Время урока уже прошло.');
      await expect(dialog).toBeVisible();
      expect(await calendarLessons(deployment, maria, date)).toEqual([]);
    });

    test('schedule › overlap approval applies only to the submitted draft', async ({
      page,
      deployment,
      control,
      diagnostics,
    }): Promise<void> => {
      const { maria, cardId } = await tutorWithStudent(deployment);
      const date = await moscowTomorrow(control.now);
      await scheduleConversation(deployment, maria, cardId, date);
      await signInThroughTheApi(page, maria);
      await page.goto(weekAddress(date));
      const dialog = await openQuick(page, date);
      await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
      await dialog.getByRole('button', { name: 'Создать урок' }).click();
      await dialog.getByRole('alert').waitFor();
      await diagnostics.finishHttpPhase();
      await dialog.getByLabel('Время начала').fill('14:45');
      diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });

      await dialog.getByRole('button', { name: 'Всё равно запланировать' }).click();

      await expect(dialog.getByRole('alert')).toBeFocused();
      expect(await calendarLessons(deployment, maria, date)).toHaveLength(1);
    });

    for (const confirm of [false, true]) {
      test(
        confirm
          ? 'schedule › Schedule anyway in quick create saves exactly one lesson'
          : 'schedule › quick create shows the overlap warning with focus',
        async ({ page, deployment, control, diagnostics }): Promise<void> => {
          const { maria, cardId } = await tutorWithStudent(deployment);
          const date = await moscowTomorrow(control.now);
          await scheduleConversation(deployment, maria, cardId, date);
          await signInThroughTheApi(page, maria);
          await page.goto(weekAddress(date));
          const dialog = await openQuick(page, date, '14:30');
          await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
          diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
          if (confirm) {
            await dialog.getByRole('button', { name: 'Создать урок', exact: true }).click();
            await dialog.getByRole('alert').waitFor();
          }

          await dialog
            .getByRole('button', { name: confirm ? 'Всё равно запланировать' : 'Создать урок', exact: true })
            .click();

          if (confirm) {
            await expect(dialog).toBeHidden();
            expect(await calendarLessons(deployment, maria, date)).toHaveLength(2);
            await expect(lessonLinks(page).filter({ hasText: '14:30–15:30' })).toHaveCount(1);
          } else {
            await expect(dialog.getByRole('alert')).toBeFocused();
            await expect(dialog.getByRole('alert')).toContainText(conversationTitle);
            await expect(dialog.getByRole('alert')).toContainText('15:00–16:00');
            await expect(dialog.locator('b')).toHaveCount(0);
          }
        },
      );
    }

    for (const dismissal of ['Escape', 'a click outside'] as const) {
      test(`schedule › while quick create saves, ${dismissal} keeps it open`, async ({
        page,
        deployment,
        control,
      }): Promise<void> => {
        const { dialog } = await prepareQuick(page, deployment, control);
        await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
        await dialog.getByLabel('Название').fill('Занятие');
        await dialog.getByLabel('Длительность, минут').fill('90');
        const held = await holdLesson(page);
        const submit = dialog.getByRole('button', { name: 'Создать урок', exact: true });
        const answered = page.waitForResponse(
          (response): boolean =>
            response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1/lessons',
        );
        await submit.focus();
        await submit.press('Enter');
        await held.arrived;
        const point = await outsidePoint(dialog);

        try {
          if (dismissal === 'Escape') {
            await page.keyboard.press('Escape');
          } else {
            await page.mouse.click(point.x, point.y);
          }

          await expect(dialog).toBeVisible();
          await expect(dialog.getByRole('button', { name: 'Удалить черновик' })).toHaveAttribute(
            'aria-disabled',
            'true',
          );
          await expect(dialog.getByRole('button', { name: 'К расписанию' })).toHaveAttribute('aria-disabled', 'true');
          await expect(submit).toHaveAttribute('aria-busy', 'true');
          if (dismissal === 'Escape') await expect(submit).toBeFocused();
          await expect(dialog.getByText('Анна', { exact: true })).toBeVisible();
          await expect(dialog.getByLabel('Название')).toHaveValue('Занятие');
          await expect(dialog.getByLabel('Длительность, минут')).toHaveValue('90');
          expect(held.requests()).toBe(1);
        } finally {
          held.release();
          await answered;
        }
      });
    }
  });

  test('schedule › New lesson opens as a page with focus on its heading', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));

    await page.getByRole('button', { name: 'Новый урок' }).click();

    await expect(page).toHaveURL(/\/schedule\/new\?date=/);
    await expect(newLessonHeading(page)).toBeFocused();
    await expect(page.getByRole('main').getByLabel('Поиск ученика или группы')).toBeVisible();
    await expect(page.getByRole('main').getByLabel('Название')).toHaveValue('Урок');
    await expect(page.getByRole('main').getByRole('link', { name: 'Назад к расписанию' })).toBeVisible();
  });

  for (const { view, control: name } of pagingControls) {
    test(`schedule › previous and next keep focus on the pressed button (${view}, ${name})`, async ({
      page,
      deployment,
      control,
    }) => {
      const { maria } = await tutorWithStudent(deployment);
      const date = await moscowTomorrow(control.now);
      await signInThroughTheApi(page, maria);
      await page.goto(`/schedule?view=${view}&date=${date}`);
      const heading = page.getByRole('main').getByRole('heading', { level: 2 });
      const shownPeriod = await heading.textContent();
      const pressed = page.getByRole('button', { name });
      await pressed.focus();

      await page.keyboard.press('Enter');

      await expect(pressed).toBeFocused();
      await expect(heading).not.toHaveText(shownPeriod ?? '');
      await expect(page).not.toHaveURL(new RegExp(`date=${date}`));
    });
  }

  test('schedule › next week keeps the shown week and its scroll position while the next week loads, then opens at its lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleConversation(deployment, maria, cardId, addDays(date, 7));
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const weekGrid = 'section[aria-label="Уроки недели"]';
    const hours = page.locator(`${weekGrid} [data-part="hours"]`);
    const scrolledTo = await hours.evaluate((element) => {
      element.scrollTop = 0;
      return element.scrollTop;
    });
    await recordShownRegion(page, weekGrid);
    let releaseNextWeek = (): void => undefined;
    const nextWeekReleased = new Promise<void>((resolve) => {
      releaseNextWeek = resolve;
    });
    await page.route('**/api/v1/calendar?**', async (route) => {
      await nextWeekReleased;
      await route.continue();
    });

    await page.getByRole('button', { name: 'Следующая неделя' }).click();
    await page.locator(`[aria-busy="true"]:has(${weekGrid})`).waitFor();
    const scrollWhileLoading = await hours.evaluate((element) => element.scrollTop);
    releaseNextWeek();

    const lesson = lessonLinks(page).filter({ hasText: conversationTitle });
    await expect(lesson).toBeVisible();
    await expect(page.locator(`[aria-busy]:has(${weekGrid})`)).toHaveAttribute('aria-busy', 'false');
    expect(scrollWhileLoading).toBe(scrolledTo);
    await expect(lesson).toBeInViewport();
    expect(await hours.evaluate((element) => element.scrollTop)).toBeGreaterThan(scrolledTo);
    expect(await shownRegion(page)).toEqual({ busy: true, replaced: false });
  });

  test('schedule › at 1440 × 900 a later week opens at its only lesson at 20:30 without scrolling', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = addDays(await moscowTomorrow(control.now), 7);
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title: 'Вечерний урок',
      date,
      start: '20:30',
      duration_minutes: 60,
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));
    const evening = lessonLinks(page).filter({ hasText: 'Вечерний урок' });
    await evening.waitFor();
    const shownWithoutScrolling = await evening.evaluate((link) => {
      const hours = link.closest('[data-part="hours"]');
      if (hours === null) throw new Error('the lesson is not in the hours area');
      const pane = hours.getBoundingClientRect();
      const block = link.getBoundingClientRect();
      return block.top >= pane.top && block.bottom <= pane.bottom && block.bottom <= window.innerHeight;
    });
    const blockText = await evening.innerText();
    await evening.click();

    expect(shownWithoutScrolling).toBe(true);
    expect(blockText).not.toContain('Запланирован');
    await expect(page.getByRole('main').getByText('Запланирован', { exact: true })).toBeVisible();
  });

  test('schedule › a later week whose first lesson is at 00:35 opens at 00:00 with the lesson in view', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await weekWithANightLesson(deployment, control, 7);
    await page.clock.install({ time: await control.now() });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    const night = lessonLinks(page).filter({ hasText: nightTitle });
    await night.waitFor();
    expect(await night.evaluate((link) => link.closest('[data-part="hours"]')?.scrollTop)).toBe(0);
    expect(await shownInTheHoursArea(night)).toBe(true);
  });

  test('schedule › at 16:00 the week of today opens an hour earlier, at its 15:00 lesson, above which the 00:35 lesson sits', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await weekWithANightLesson(deployment, control);
    await control.advance(Math.ceil((moscowInstant(date, '16:00') - (await control.now())) / 1000));
    await page.clock.install({ time: await control.now() });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    const night = lessonLinks(page).filter({ hasText: nightTitle });
    const afternoon = lessonLinks(page).filter({ hasText: afternoonTitle });
    await afternoon.waitFor();
    expect(await shownInTheHoursArea(afternoon)).toBe(true);
    expect(await shownInTheHoursArea(night)).toBe(false);
  });

  test('schedule › in the week of today opened at 16:00, scrolling the hours up to 00:00 reaches the 00:35 lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await weekWithANightLesson(deployment, control);
    await control.advance(Math.ceil((moscowInstant(date, '16:00') - (await control.now())) / 1000));
    await page.clock.install({ time: await control.now() });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const night = lessonLinks(page).filter({ hasText: nightTitle });
    await lessonLinks(page).filter({ hasText: afternoonTitle }).waitFor();
    const hours = page.locator('section[aria-label="Уроки недели"] [data-part="hours"]');

    await hours.evaluate((element) => {
      element.scrollTop = 0;
    });

    await expect.poll(() => shownInTheHoursArea(night)).toBe(true);
    expect(await hours.evaluate((element) => element.scrollTop)).toBe(0);
  });

  test('schedule › New lesson shows three steps and a summary beside them at 1440 px', async ({
    page,
    deployment,
    control,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));

    const form = await openNewLesson(page);

    for (const title of ['Кому', 'Когда', 'Подробности']) {
      await expect(lessonStep(form, title)).toBeVisible();
    }
    const steps = await lessonStep(form, 'Подробности').boundingBox();
    const summary = await lessonSummary(form).boundingBox();
    expect(summary?.x ?? 0).toBeGreaterThan((steps?.x ?? Infinity) + (steps?.width ?? 0));
    await expect(lessonSummary(form).getByRole('button', { name: 'Создать урок', exact: true })).toBeVisible();
  });

  test('schedule › choosing a student on New lesson completes its first step and fills the summary', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));
    const form = await openNewLesson(page);

    await lessonStep(form, 'Кому').getByRole('button', { name: 'Анна', exact: true }).click();

    await expect(lessonStep(form, 'Кому')).toHaveAccessibleName('Кому, готово');
    await expect(lessonStep(form, 'Когда')).toHaveAccessibleName('Когда, готово');
    await expect(lessonSummary(form).getByText('Анна', { exact: true })).toBeVisible();
    await expect(lessonSummary(form).getByText('60 мин', { exact: true })).toBeVisible();
    await expect(lessonSummary(form).getByText('Один раз', { exact: true })).toBeVisible();
  });

  test('schedule › choosing Ends on shows the series end date in the New lesson summary at once', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));
    const form = await openNewLesson(page);

    await form.getByLabel('Повторять', { exact: true }).selectOption('1');
    await form.getByRole('group', { name: 'Дни недели' }).getByRole('checkbox').first().check();

    await expect(lessonSummary(form).getByText(/^До /)).toBeVisible();
  });

  test('schedule › the form from Today keeps the recurrence across browser events', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор');
    const settings = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/tutor/settings', {
      onboarding_dismissed: true,
    });
    if (settings.status !== 200) throw new Error(`dismissing the Today checklist returned ${String(settings.status)}`);
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    await page.getByRole('link', { name: 'Новый урок', exact: true }).click();
    const repeat = page.getByLabel('Повторять', { exact: true });
    await repeat.focus();

    await repeat.evaluate((element) => {
      if (!(element instanceof HTMLSelectElement)) throw new Error('recurrence is not a select');
      element.value = '1';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await repeat.dispatchEvent('change');

    await expect(repeat).toBeFocused();
    await expect(repeat).toHaveValue('1');
    await expect(page.getByRole('group', { name: 'Дни недели' }).getByRole('checkbox')).toHaveCount(7);
  });

  test('schedule › on a phone the New lesson summary follows the steps with Create lesson at its end', async ({
    page,
    deployment,
    control,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    const address = `/schedule/new?date=${await moscowTomorrow(control.now)}`;
    const form = page.getByRole('main');

    await page.goto(address);

    await expect(newLessonHeading(page)).toBeVisible();
    const lastStep = await lessonStep(form, 'Подробности').boundingBox();
    const summary = await lessonSummary(form).boundingBox();
    expect(summary?.y ?? 0).toBeGreaterThanOrEqual((lastStep?.y ?? Infinity) + (lastStep?.height ?? 0));
    const create = await lessonSummary(form).getByRole('button', { name: 'Создать урок', exact: true }).boundingBox();
    expect(create?.y ?? 0).toBeGreaterThanOrEqual((lastStep?.y ?? Infinity) + (lastStep?.height ?? 0));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(
      0,
    );
  });

  test('schedule › failed submit keeps invalid end time visible and focused', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '23:00');
    const end = form.getByLabel('Окончание', { exact: true });
    await end.fill('23:05');

    await form.getByRole('button', { name: 'Создать урок' }).click();

    await expect(end).toBeFocused();
    await expect(end).toHaveValue('23:05');
    await expect(end).toHaveAttribute('aria-invalid', 'true');
  });

  test('schedule › full form allows an overnight interval', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '23:00');
    const end = form.getByLabel('Окончание', { exact: true });
    await end.fill('23:05');

    await end.fill('01:00');

    await expect(form.getByLabel('Дата окончания урока', { exact: true })).toHaveValue(addDays(date, 1));
    await expect(form.locator('[name="duration_minutes"]')).toHaveValue('120');
  });

  test('schedule › a suggested date focuses the series end', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '23:00');
    await form.getByLabel('Повторять', { exact: true }).selectOption('1');
    await form
      .locator('[name="weekday"]')
      .nth(isoWeekday(addDays(date, 1)) - 1)
      .check();
    const last = form.getByLabel('Дата окончания', { exact: true });

    await form.getByRole('button', { name: /^Выбрать .*\d/ }).click();

    await expect(last).toBeFocused();
    await expect(last).toHaveValue(addDays(date, 1));
  });

  test('schedule › the selected first possible date is saved', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '23:00');
    await form.getByLabel('Повторять', { exact: true }).selectOption('1');
    await form
      .locator('[name="weekday"]')
      .nth(isoWeekday(addDays(date, 1)) - 1)
      .check();
    await form.getByRole('button', { name: /^Выбрать .*\d/ }).click();
    await form.getByText(/Ближайшие занятия/).waitFor();

    const response = page.waitForResponse((r) => r.url().endsWith('/lessons') && r.request().method() === 'POST');
    await form.getByRole('button', { name: 'Создать урок' }).click();
    const saved = await response;

    expect(saved.status()).toBe(201);
    expect(await saved.json()).toMatchObject({ series: { end_date: addDays(date, 1) } });
  });

  test('schedule › a fortnightly series ends on the selected inclusive date', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '15:00');
    await form.getByLabel('Повторять', { exact: true }).selectOption('2');
    await form
      .locator('[name="weekday"]')
      .nth(isoWeekday(date) - 1)
      .check();
    await form.getByText(/Ближайшие занятия/).waitFor();

    await form.getByLabel('Дата окончания', { exact: true }).fill(addDays(date, 28));
    await form.getByText(/Ближайшие занятия/).waitFor();

    const response = page.waitForResponse((r) => r.url().endsWith('/lessons') && r.request().method() === 'POST');
    await form.getByRole('button', { name: 'Создать урок' }).click();
    const saved = await response;

    expect(saved.status()).toBe(201);
    expect(await saved.json()).toMatchObject({
      series: { interval_weeks: 2, end_date: addDays(date, 28) },
      lessons: [{}, {}, {}],
    });
    await expect(newLessonHeading(page)).toBeHidden();
  });

  test('schedule › a delayed preview completes without replacing dates for the current rule', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const form = await openNewLesson(page);
    await fillOneOffLesson(form, 'Анна', date, '15:00');
    await form.getByLabel('Повторять', { exact: true }).selectOption('1');
    await form.getByLabel('Окончание серии', { exact: true }).selectOption('date');
    const endDate = form.getByLabel('Дата окончания', { exact: true });
    await endDate.fill(date);
    const latestDates = form.getByText(/^Ближайшие занятия · [^·]+ · [^·]+$/);
    const isInitialPreview = (request: Request): boolean => {
      if (request.method() !== 'POST' || new URL(request.url()).pathname !== '/api/v1/lessons/preview') return false;
      const body: unknown = request.postDataJSON();
      return typeof body === 'object' && body !== null && 'end_date' in body && body.end_date === date;
    };
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/lessons/preview', async (route) => {
      if (isInitialPreview(route.request())) await released;
      await route.continue();
    });
    try {
      const [initial] = await Promise.all([
        page.waitForRequest(isInitialPreview),
        form
          .locator('[name="weekday"]')
          .nth(isoWeekday(date) - 1)
          .check(),
      ]);

      await endDate.fill(addDays(date, 7));
      await latestDates.waitFor();
      release();
      const oldResponse = await initial.response();

      expect(oldResponse?.status()).toBe(200);
      expect(await oldResponse?.json()).toEqual({ dates: [date] });
      await expect(latestDates).toBeVisible();
    } finally {
      release();
    }
  });

  test('schedule › Ends on starts from the first date the tutor chose', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const laterDate = addDays(date, 10);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await dialog.getByLabel('Дата', { exact: true }).fill(laterDate);

    await dialog.getByLabel('Повторять', { exact: true }).selectOption('1');

    await expect(dialog.getByLabel('Дата окончания', { exact: true })).toHaveValue(laterDate);
  });

  test('schedule › a free slot opens quick create beside it with the slot’s date and time and focus on the audience search', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));

    await page.locator(`[data-slot="${date}T14:30"]`).click({ position: { x: 8, y: 2 } });

    const dialog = quickDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(slotTextPattern(date, '14:30'));
    await expect(dialog.getByLabel('Длительность, минут')).toHaveValue('60');
    await expect(dialog.getByLabel('Название')).toHaveValue('Урок');
    await expect(dialog.getByRole('searchbox')).toBeFocused();
  });

  test('schedule › the overlap warning takes focus', async ({ page, deployment, control, diagnostics }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleConversation(deployment, maria, cardId, date);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '15:30');

    await dialog.getByRole('button', { name: 'Создать урок' }).click();

    const warning = dialog.getByRole('alert');
    await expect(warning).toBeFocused();
    await expect(warning).toContainText('Этот урок пересекается с другими вашими уроками:');
    await expect(warning.getByText(conversationTitle, { exact: true })).toHaveAttribute('dir', 'auto');
    await expect(dialog.locator('b')).toHaveCount(0);
    await expect(warning).toContainText('15:00–16:00');
    await expect(warning.getByRole('button', { name: 'Всё равно запланировать' })).toBeVisible();
    await expect(newLessonHeading(page)).toBeVisible();
  });

  test('schedule › the overlap warning takes focus and Schedule anyway saves', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleConversation(deployment, maria, cardId, date);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '15:30');
    await dialog.getByRole('button', { name: 'Создать урок' }).click();
    const scheduleAnyway = dialog.getByRole('alert').getByRole('button', { name: 'Всё равно запланировать' });
    await scheduleAnyway.waitFor();

    await scheduleAnyway.click();

    await expect(newLessonHeading(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Новый урок' })).toBeFocused();
    await expect(lessonLinks(page)).toHaveCount(2);
    await expect(lessonLinks(page).filter({ hasText: '15:30–16:30' })).toHaveCount(1);
  });

  test('schedule › Schedule anyway keeps focus while it saves', async ({ page, deployment, control, diagnostics }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleConversation(deployment, maria, cardId, date);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route('**/api/v1/lessons', async (route) => {
      if (route.request().postData()?.includes('"allow_overlap":true') === true) {
        await released;
      }
      await route.continue();
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '15:30');
    await dialog.getByRole('button', { name: 'Создать урок' }).click();
    const scheduleAnyway = dialog.getByRole('alert').getByRole('button', { name: 'Всё равно запланировать' });
    await scheduleAnyway.waitFor();
    await scheduleAnyway.focus();

    await page.keyboard.press('Enter');

    await expect(scheduleAnyway).toBeFocused();
    await expect(scheduleAnyway).toHaveAttribute('aria-busy', 'true');
    await expect(dialog.getByRole('button', { name: 'Создать урок', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(dialog.getByRole('button', { name: 'Создать урок', exact: true })).toHaveAttribute(
      'aria-busy',
      'false',
    );
    release();
    await expect(newLessonHeading(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Новый урок' })).toBeFocused();
    await expect(lessonLinks(page)).toHaveCount(2);
  });

  test('schedule › a plain resubmit hides the overlap warning while it is pending', async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleConversation(deployment, maria, cardId, date);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let posts = 0;
    await page.route('**/api/v1/lessons', async (route) => {
      if (route.request().method() === 'POST') {
        posts += 1;
        if (posts === 2) {
          await released;
        }
      }
      await route.continue();
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '15:30');
    const submit = dialog.getByRole('button', { name: 'Создать урок', exact: true });
    await submit.click();
    await dialog.getByRole('alert').waitFor();
    await diagnostics.finishHttpPhase();
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/lessons', status: 409 });
    await submit.focus();

    await page.keyboard.press('Enter');

    await expect(submit).toHaveAttribute('aria-busy', 'true');
    await expect(submit).toBeFocused();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    release();
    await expect(dialog.getByRole('alert')).toBeFocused();
    await diagnostics.finishHttpPhase();
  });

  test('schedule › a series without weekdays says so in the error summary, which takes focus and links to the weekdays', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '12:00');

    await dialog.getByLabel('Повторять', { exact: true }).selectOption('1');

    await dialog.getByRole('button', { name: 'Создать урок' }).click();

    const summary = dialog.getByRole('alert', { name: 'Проверьте эти поля' });
    await expect(summary).toBeFocused();
    await expect(summary.getByRole('link')).toHaveText(['Выберите хотя бы один день недели.']);
    await expect(dialog.getByRole('group', { name: 'Дни недели' })).toContainText('Выберите хотя бы один день недели.');
    await expect(newLessonHeading(page)).toBeVisible();
  });

  test('schedule › Escape discards the folded draft and focuses New lesson', async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    await page.locator(`[data-slot="${date}T09:00"]`).click({ position: { x: 8, y: 2 } });
    await quickDialog(page).getByRole('button', { name: 'К расписанию' }).click();
    await quickDialog(page).waitFor({ state: 'hidden' });

    await page.keyboard.press('Escape');

    await expect(page.locator('[data-part="selected-slot"]')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Новый урок' })).toBeFocused();
  });

  test('schedule › below 1024 px the week lists lessons by day with 44 px targets', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowDayWhoseNextDayIsInTheSameWeek(control.now);
    await scheduleShortLessons(deployment, maria, cardId, date);
    await page.setViewportSize({ width: 800, height: 1000 });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    await expectWeekListedByDay(page);
  });

  test('schedule › on a coarse pointer the week lists lessons by day with 44 px targets @coarse-pointer', async ({
    observedBrowser: browser,
    deployment,
    control,
    diagnostics,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowDayWhoseNextDayIsInTheSameWeek(control.now);
    await scheduleShortLessons(deployment, maria, cardId, date);
    const context = await browser.newContext({
      baseURL: deployment.origin,
      ignoreHTTPSErrors: true,
      locale: 'ru-RU',
      timezoneId: moscow,
      viewport: { width: 1280, height: 800 },
      hasTouch: true,
      isMobile: true,
    });
    try {
      const touchPage = await context.newPage();
      await diagnostics.watch(touchPage);
      await signInThroughTheApi(touchPage, maria);

      await touchPage.goto(weekAddress(date));

      const media = await touchPage.evaluate(() => ({
        coarse: globalThis.matchMedia('(pointer: coarse)').matches,
        wide: globalThis.matchMedia('(min-width: 1024px)').matches,
      }));
      expect(media).toEqual({ coarse: true, wide: true });
      await expectWeekListedByDay(touchPage);
    } finally {
      await diagnostics.closeContext(context);
    }
  });

  test('schedule › at 1024 px a 15-minute lesson shows its time, and a cancelled one also its status icon, inside a 24 px link', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowDayWhoseNextDayIsInTheSameWeek(control.now);
    await scheduleShortLessons(deployment, maria, cardId, date);
    const [cancelled] = await scheduleLessonsWithIds(deployment, maria, {
      relationship_id: cardId,
      title: 'Отменённый урок',
      date,
      start: '12:00',
      duration_minutes: 15,
    });
    if (cancelled === undefined) throw new Error('the cancelled lesson was not scheduled');
    await cancelThisLesson(deployment, maria, cancelled.id);
    await page.setViewportSize({ width: 1024, height: 800 });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    await expect(page.getByRole('navigation', { name: 'Основная навигация' })).toBeVisible();
    const scheduled = lessonLinks(page).filter({ hasText: 'Короткий урок в 10:00' });
    const struck = lessonLinks(page).filter({ hasText: 'Отменённый урок' });
    await scheduled.scrollIntoViewIfNeeded();
    const [scheduledBox, scheduledTimeBox] = await Promise.all([
      scheduled.boundingBox(),
      scheduled.locator('[data-part="time"]').boundingBox(),
    ]);
    await struck.scrollIntoViewIfNeeded();
    const [struckBox, struckTimeBox, struckStatusBox] = await Promise.all([
      struck.boundingBox(),
      struck.locator('[data-part="time"]').boundingBox(),
      struck.locator('[data-part="status"]').boundingBox(),
    ]);
    expect(scheduledBox?.height ?? 0).toBeGreaterThanOrEqual(24);
    expect(isInside(scheduledTimeBox, scheduledBox)).toBe(true);
    await expect(scheduled.locator('[data-part="status"]')).toHaveCount(0);
    await expect(scheduled).toHaveAttribute('title', /· \u2068Короткий урок в 10:00\u2069 · \u2068Анна\u2069$/);
    expect(struckBox?.height ?? 0).toBeGreaterThanOrEqual(24);
    for (const part of [struckTimeBox, struckStatusBox]) {
      expect(part).not.toBeNull();
      expect(isInside(part, struckBox)).toBe(true);
    }
    await expect(struck).toHaveAttribute('title', /\u2068Отменённый урок\u2069 · \u2068Анна\u2069 · Отменён$/);
  });

  test('schedule › a focused lesson keeps focus when the week switches between the grid and the list', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title: 'Урок для фокуса',
      date,
      start: '12:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const lesson = lessonLinks(page).filter({ hasText: 'Урок для фокуса' });
    await lesson.focus();

    await page.setViewportSize({ width: 900, height: 800 });

    await expect(page.getByRole('region', { name: 'Уроки по дням' })).toBeVisible();
    await expect(lesson).toBeFocused();
  });

  test('schedule › a saved lesson returns focus to New lesson', async ({ page, deployment, control }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '12:00');

    await dialog.getByRole('button', { name: 'Создать урок' }).click();

    await expect(newLessonHeading(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Новый урок' })).toBeFocused();
    await expect(page.getByRole('status').filter({ hasText: 'Урок запланирован' })).toBeVisible();
    await expect(lessonLinks(page).filter({ hasText: '12:00–13:00' })).toContainText('Анна');
  });

  test('schedule › choosing a student collapses the picker, and Change brings the search back with focus', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    const change = dialog.getByRole('button', { name: 'Изменить', exact: true });

    await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
    const collapsedFocus = await change.evaluate((element) => element === document.activeElement);
    const searchWhileCollapsed = await dialog.getByLabel('Поиск ученика или группы').count();
    await change.click();

    expect(collapsedFocus).toBe(true);
    expect(searchWhileCollapsed).toBe(0);
    await expect(dialog.getByLabel('Поиск ученика или группы')).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Анна', exact: true })).toBeVisible();
  });

  test('schedule › the audience search clear button empties the field, keeps focus in it and then hides', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));
    const dialog = await openNewLesson(page);
    const search = dialog.getByLabel('Поиск ученика или группы');
    await search.fill('Анна');

    await dialog.getByRole('button', { name: 'Очистить поиск', exact: true }).click();

    await expect(search).toHaveValue('');
    await expect(search).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Очистить поиск', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Анна', exact: true })).toBeVisible();
  });

  test('schedule › after Change, submitting from the search asks for an audience instead of scheduling the previous one', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const lessonWrites: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && new URL(request.url()).pathname === '/api/v1/lessons') {
        lessonWrites.push(request.url());
      }
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const dialog = await openNewLesson(page);
    await fillOneOffLesson(dialog, 'Анна', date, '12:00');
    await dialog.getByRole('button', { name: 'Изменить', exact: true }).click();

    await dialog.getByLabel('Поиск ученика или группы').press('Enter');

    await expect(dialog.getByRole('alert', { name: 'Проверьте эти поля' })).toBeFocused();
    await expect(dialog.getByRole('group', { name: 'Ученик или группа' })).toContainText(
      'Выберите ученика или группу.',
    );
    await expect(newLessonHeading(page)).toBeVisible();
    expect(lessonWrites).toEqual([]);
  });

  test('schedule › a duration preset and a free value set the saved length, and Add description opens its field', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const first = await openNewLesson(page);
    await fillOneOffLesson(first, 'Анна', date, '12:00');
    const dateFits = await first
      .getByLabel('Дата', { exact: true })
      .evaluate((element) => element.scrollWidth <= element.clientWidth);
    await first.getByRole('button', { name: '90 мин', exact: true }).click();
    await first.getByRole('button', { name: 'Добавить описание', exact: true }).click();
    const descriptionFocused = await first
      .getByLabel('Описание (необязательно)', { exact: true })
      .evaluate((element) => element === document.activeElement);
    await first.getByLabel('Описание (необязательно)', { exact: true }).fill('Повторение глаголов');
    await first.getByRole('button', { name: 'Создать урок' }).click();
    await newLessonHeading(page).waitFor({ state: 'detached' });
    const second = await openNewLesson(page);
    await fillOneOffLesson(second, 'Анна', date, '15:00');
    await second.getByLabel('Длительность, минут').fill('75');
    await second.getByRole('button', { name: 'Создать урок' }).click();
    await newLessonHeading(page).waitFor({ state: 'detached' });

    expect(dateFits).toBe(true);
    expect(descriptionFocused).toBe(true);
    await expect(lessonLinks(page).filter({ hasText: '12:00–13:30' })).toHaveCount(1);
    await expect(lessonLinks(page).filter({ hasText: '15:00–16:15' })).toHaveCount(1);
    await lessonLinks(page).filter({ hasText: '12:00–13:30' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Открыть' }).click();
    await expect(page.getByRole('main').getByText('Повторение глаголов')).toBeVisible();
  });

  test('schedule › month shows "+{n} more" with 44 px targets', async ({ page, deployment, control }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    for (const start of ['09:00', '10:00', '11:00', '12:00', '13:00']) {
      await scheduleLessons(deployment, maria, {
        relationship_id: cardId,
        title: `Урок в ${start}`,
        date,
        start,
        duration_minutes: 45,
      });
    }
    await signInThroughTheApi(page, maria);
    await page.goto(`/schedule?view=month&date=${date}`);
    const more = page.getByRole('button', { name: '+2 урока', exact: true });
    await expect(lessonLinks(page)).toHaveCount(3);
    const targets = [...(await lessonLinks(page).all()), more];
    const heights = await Promise.all(targets.map(async (target) => (await target.boundingBox())?.height ?? 0));

    await more.click();

    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    await expect(lessonLinks(page)).toHaveCount(5);
    await expect(lessonLinks(page).nth(3)).toBeFocused();
    await expect(lessonLinks(page).nth(3)).toContainText('Урок в 12:00');
    await expect(more).toBeHidden();
  });

  test('schedule › a title with markup is shown as text', async ({ page, deployment, control }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const title = '<img src=x onerror=alert(1)><b>Разметка</b>';
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title,
      date,
      start: '17:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    const shownTitle = lessonLinks(page).getByText(title, { exact: true });
    await expect(shownTitle).toBeVisible();
    await expect(shownTitle).toHaveAttribute('dir', 'auto');
    await expect(page.getByRole('main').locator('img, b')).toHaveCount(0);
  });

  test('schedule › an open calendar shows a lesson scheduled elsewhere', async ({ page, deployment, control }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await signInThroughTheApi(page, maria);
    const traffic = trafficAfterReady(page, lessonQueryPaths);
    await traffic.initialize();
    await page.goto(weekAddress(date));
    await expect(page.getByRole('region', { name: 'Уроки недели' })).toBeVisible();
    await expectRefetchedAfterTheSocketIsReady(traffic);

    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title: 'Урок из другой вкладки',
      date,
      start: '19:00',
      duration_minutes: 60,
    });

    await expect(lessonLinks(page).filter({ hasText: 'Урок из другой вкладки' })).toHaveCount(1);
  });

  test('schedule › the jump control focuses the upcoming lesson', async ({ page, deployment, control }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title: 'Ближайший урок',
      date,
      start: '19:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));

    await page.getByRole('button', { name: 'К ближайшему уроку' }).click();

    const card = page.getByRole('dialog');
    await expect(card.getByText('Ближайший урок')).toBeVisible();
    await expect(card.getByRole('button', { name: 'Перенести' })).toBeVisible();
    await card.getByRole('button', { name: 'Закрыть' }).click();
    await expect(lessonLinks(page).filter({ hasText: 'Ближайший урок' })).toBeFocused();
  });

  test('schedule › returning from rescheduling restores the summary and closing it restores the link', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title: 'Ближайший урок',
      date,
      start: '19:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    const card = page.getByRole('dialog');
    await lessonLinks(page).filter({ hasText: 'Ближайший урок' }).click();
    await card.getByRole('button', { name: 'Перенести' }).click();

    const timeVisible = await card.getByLabel('Время начала').isVisible();
    const titleVisible = await card.getByLabel('Название').isVisible();
    await card.getByRole('button', { name: 'Назад', exact: true }).click();
    await card.getByText('Ближайший урок').waitFor();
    await card.getByRole('button', { name: 'Закрыть' }).click();

    expect(timeVisible).toBe(true);
    expect(titleVisible).toBe(false);
    await expect(lessonLinks(page).filter({ hasText: 'Ближайший урок' })).toBeFocused();
  });

  test('schedule › the toolbar reads Today, previous, next, the period heading and Week Month List in order', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(await moscowTomorrow(control.now)));

    expect(await toolbarOrder(page)).toEqual([
      'Сегодня',
      'Предыдущая неделя',
      'Следующая неделя',
      'heading',
      'Неделя',
      'Месяц',
      'Список',
    ]);
    await expect(page.getByRole('group', { name: 'Вид календаря' }).getByRole('button')).toHaveCount(3);
  });

  test('schedule › the phone toolbar reads the views first, then Today, previous and next', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await page.setViewportSize({ width: 360, height: 780 });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(await moscowTomorrow(control.now)));

    expect(await toolbarOrder(page)).toEqual([
      'Неделя',
      'Месяц',
      'Список',
      'Сегодня',
      'Предыдущая неделя',
      'Следующая неделя',
      'heading',
    ]);
  });

  test('schedule › a focused toolbar control keeps focus when the window crosses 768 px', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await page.setViewportSize({ width: 800, height: 800 });
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(await moscowTomorrow(control.now)));
    const next = page.getByRole('button', { name: 'Следующая неделя' });
    await next.focus();

    await page.setViewportSize({ width: 360, height: 780 });

    await expect(page.getByRole('group', { name: 'Вид календаря' })).toBeInViewport();
    await expect(next).toBeFocused();
  });

  test('schedule › choosing List on a loaded week shows the lessons by day and keeps the address and focus', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await weekWithLessonsOnTwoDays(deployment, control);
    await signInThroughTheApi(page, maria);
    await page.goto(weekAddress(date));
    await expect(page.getByRole('region', { name: 'Уроки недели' })).toBeVisible();
    const list = page.getByRole('button', { name: 'Список', exact: true });

    await list.click();

    await expect(page).toHaveURL(/view=list/);
    await expect(page.getByRole('region', { name: 'Уроки недели' })).toHaveCount(0);
    await expect(page.locator(listAgenda).getByRole('heading', { level: 3 })).toHaveCount(2);
    await expect(lessonLinks(page)).toHaveCount(2);
    await expect(list).toBeFocused();
    await expect(list).toHaveAttribute('aria-pressed', 'true');
  });

  test('schedule › List of an empty week says there are no lessons in this period', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    await signInThroughTheApi(page, maria);

    await page.goto(`/schedule?view=list&date=${await moscowTomorrow(control.now)}`);

    await expect(page.getByRole('main').getByText('В этом периоде нет уроков', { exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Уроки недели' })).toHaveCount(0);
  });

  test('schedule › switching from List to Month while the month loads keeps the List shown and busy', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await weekWithLessonsOnTwoDays(deployment, control);
    await signInThroughTheApi(page, maria);
    await page.goto(`/schedule?view=list&date=${date}`);
    await expect(lessonLinks(page)).toHaveCount(2);
    let releaseMonth = (): void => undefined;
    const monthReleased = new Promise<void>((resolve) => {
      releaseMonth = resolve;
    });
    await page.route('**/api/v1/calendar?**', async (route) => {
      await monthReleased;
      await route.continue();
    });

    await page.getByRole('button', { name: 'Месяц', exact: true }).click();

    await expect(page.locator(`[aria-busy="true"]:has(${listAgenda})`)).toBeVisible();
    await expect(page.locator(listAgenda).getByRole('heading', { level: 3 })).toHaveCount(2);
    releaseMonth();
  });

  test('schedule › List and its date survive a resize from 1280 to 800 px', async ({ page, deployment, control }) => {
    const { maria, date } = await weekWithLessonsOnTwoDays(deployment, control);
    await signInThroughTheApi(page, maria);
    await page.goto(`/schedule?view=list&date=${date}`);
    await expect(lessonLinks(page)).toHaveCount(2);

    await page.setViewportSize({ width: 800, height: 800 });

    await expect(page).toHaveURL(new RegExp(`view=list&date=${date}`));
    await expect(page.getByRole('button', { name: 'Список', exact: true })).toHaveAttribute('aria-pressed', 'true');
    await expect(lessonLinks(page)).toHaveCount(2);
  });

  test('schedule › the now-line sits at the current minute in the week of today', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const target = await clockAtMoscowMinute(control, date, '18:26');
    await signInThroughTheApi(page, maria);
    await page.clock.install({ time: target });

    await page.goto(weekAddress(date));

    const line = page.locator('[data-part="now-line"]');
    await expect(line).toHaveText('18:26');
    await expect(line).toHaveAttribute('aria-hidden', 'true');
    const offset = await line.evaluate((element) => {
      const bar = element.querySelector('[data-part="now-bar"]');
      const grid = element.parentElement;
      if (bar === null || grid === null) throw new Error('the now-line has no bar');
      const box = bar.getBoundingClientRect();
      return box.top + box.height / 2 - grid.getBoundingClientRect().top;
    });
    expect(Math.abs(offset - (18 * 84 + 26 * 1.4))).toBeLessThanOrEqual(1);
  });

  test('schedule › at a 20 px root font size the now-line still sits at its hour label', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const target = await clockAtMoscowMinute(control, date, '18:26');
    await signInThroughTheApi(page, maria);
    await page.clock.install({ time: target });
    await page.goto(weekAddress(date));
    const line = page.locator('[data-part="now-line"]');
    await line.waitFor();

    await page.evaluate(() => {
      document.documentElement.style.fontSize = '20px';
    });

    const placement = await line.evaluate((element) => {
      const bar = element.querySelector('[data-part="now-bar"]');
      const grid = element.parentElement;
      const label = [...(grid?.querySelectorAll('span') ?? [])].find((span) => span.textContent === '18:00');
      const day = grid?.querySelector('[data-day]');
      if (bar === null || grid === null || label === undefined || day === null || day === undefined) {
        throw new Error('the week grid is missing a part');
      }
      const barBox = bar.getBoundingClientRect();
      return {
        fromLabel: barBox.top + barBox.height / 2 - label.getBoundingClientRect().top,
        labelHeight: label.getBoundingClientRect().height,
        dayHeight: day.getBoundingClientRect().height,
      };
    });
    expect(Math.abs(placement.fromLabel - (26 / 60) * placement.labelHeight)).toBeLessThanOrEqual(1);
    expect(placement.dayHeight).toBeCloseTo(24 * placement.labelHeight, 0);
  });

  test('schedule › a live lesson keeps its audience edge and gains the live tint', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, lessonId, date } = await lessonStartingSoon(deployment, control, 'Идущий урок');
    const joined = await callApi(deployment, await accessToken(deployment, maria), 'POST', `/lessons/${lessonId}/join`);
    if (joined.status !== 200) throw new Error('the tutor could not join through the API');
    await signInThroughTheApi(page, maria);
    await page.clock.install({ time: await control.now() });

    await page.goto(weekAddress(date));

    const live = lessonLinks(page).filter({ hasText: 'Идущий урок' });
    await expect(live).toHaveAttribute('data-status', 'live');
    await expect(live).toContainText('Идёт сейчас');
    await expect(live).toHaveCSS('background-color', 'rgb(248, 236, 234)');
    await expect(live).not.toHaveCSS('border-left-color', 'rgb(185, 68, 47)');
  });

  test('schedule › a scheduled lesson spanning the current minute has no live marker', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, date } = await lessonStartingSoon(deployment, control, 'Обычный урок');
    await control.advance(15 * 60);
    await signInThroughTheApi(page, maria);
    await page.clock.install({ time: await control.now() });

    await page.goto(weekAddress(date));

    const lesson = lessonLinks(page).filter({ hasText: 'Обычный урок' });
    await expect(lesson).toHaveAttribute('data-status', 'scheduled');
    await expect(lesson).not.toContainText('Идёт сейчас');
    await expect(lesson).toHaveClass(/(?:^| )bg-clay\/10(?: |$)/);
    await expect(lesson).toHaveCSS('background-color', /^(?:oklab\(.+ \/ 0\.1\)|rgba\(110, 61, 34, 0\.1\))$/);
  });

  test('schedule › a title with bidirectional controls stays verbatim on the block and isolated in its tooltip', async ({
    page,
    deployment,
    control,
  }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = addDays(await moscowTomorrow(control.now), 7);
    const title = 'x\u2069\u202eкоротко';
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title,
      date,
      start: '09:00',
      duration_minutes: 15,
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    await signInThroughTheApi(page, maria);

    await page.goto(weekAddress(date));

    const block = lessonLinks(page).filter({ hasText: 'коротко' });
    await expect(block).toHaveAttribute('data-layout', 'compact');
    await expect(block).toHaveAttribute('title', '09:00–09:15 · \u2068xкоротко\u2069 · \u2068Анна\u2069');
    await expect(block.locator('[data-part="label"]')).toHaveAttribute('dir', 'auto');
  });

  test('schedule › a title with markup is shown as text in List', async ({ page, deployment, control }) => {
    const { maria, cardId } = await tutorWithStudent(deployment);
    const date = await moscowTomorrow(control.now);
    const title = '<img src=x onerror=alert(1)><b>Разметка</b>';
    await scheduleLessons(deployment, maria, {
      relationship_id: cardId,
      title,
      date,
      start: '17:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, maria);

    await page.goto(`/schedule?view=list&date=${date}`);

    await expect(lessonLinks(page).getByText(title, { exact: true })).toBeVisible();
    await expect(page.getByRole('main').locator('img, b')).toHaveCount(0);
  });
});

interface StudentWeek {
  readonly student: TestAccount;
  readonly date: LocalDate;
}

const secretCardName = 'Секретная карточка';

async function studentWithNormalAndCompactLessons(deployment: Deployment, control: TestControl): Promise<StudentWeek> {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const student = await seedAccount(deployment, 'Аня Студентка', 'student', 'ru');
  const card = await createCard(deployment, maria, secretCardName, student.email);
  await acceptSignedIn(deployment, student, card.link);
  const date = addDays(await moscowTomorrow(control.now), 7);
  for (const [start, duration] of [
    ['10:00', 60],
    ['12:00', 15],
  ] as const) {
    await scheduleLessons(deployment, maria, {
      relationship_id: card.id,
      title: 'Урок',
      date,
      start,
      duration_minutes: duration,
    });
  }
  return { student, date };
}

async function shownNamesOf(page: Page): Promise<string> {
  return page
    .getByRole('main')
    .evaluate((main) =>
      [
        main.textContent,
        ...[...main.querySelectorAll('[title], [aria-label]')].flatMap((element) => [
          element.getAttribute('title') ?? '',
          element.getAttribute('aria-label') ?? '',
        ]),
      ].join('\n'),
    );
}

test.describe('schedule for a student in Russian', () => {
  test.use({ locale: 'ru-RU', timezoneId: moscow, viewport: { width: 1280, height: 800 } });

  test('student schedule › the week never shows the card name, in blocks, tooltips or names', async ({
    page,
    deployment,
    control,
  }) => {
    const { student, date } = await studentWithNormalAndCompactLessons(deployment, control);
    await signInThroughTheApi(page, student);

    await page.goto(weekAddress(date));

    await expect(lessonLinks(page)).toHaveCount(2);
    await expect(page.getByRole('main').locator('a[data-layout="compact"]')).toHaveCount(1);
    expect(await shownNamesOf(page)).not.toContain(secretCardName);
  });

  test('student schedule › clearing the only tutor filter moves focus to the heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Мария');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Анна', 'ru');
    await signInThroughTheApi(page, student);
    await page.goto(`/schedule?tutor=${encodeURIComponent(cardId)}`);
    const filter = page.getByRole('combobox', { name: 'Репетитор', exact: true });
    await filter.focus();

    await filter.selectOption('');

    await expect(page).toHaveURL('/schedule');
    await expect(filter).toHaveCount(0);
    await expect(page.getByText('Мария · Europe/Moscow', { exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Расписание', exact: true })).toBeFocused();
  });

  test('student schedule › List never shows the card name and keeps the view in the address', async ({
    page,
    deployment,
    control,
  }) => {
    const { student, date } = await studentWithNormalAndCompactLessons(deployment, control);
    await signInThroughTheApi(page, student);

    await page.goto(`/schedule?view=list&date=${date}`);

    await expect(lessonLinks(page)).toHaveCount(2);
    await expect(page).toHaveURL(/view=list/);
    expect(await shownNamesOf(page)).not.toContain(secretCardName);
  });
});

async function quickForInvitedCard(page: Page, deployment: Deployment, control: TestControl): Promise<Locator> {
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  await createCard(deployment, tutor, 'Boris', null);
  await createCard(deployment, tutor, 'Anna', null);
  const date = await moscowTomorrow(control.now);
  await signInThroughTheApi(page, tutor);
  await page.goto(weekAddress(date));
  await page.locator(`[data-slot="${date}T14:30"]`).click({ position: { x: 8, y: 2 } });
  return page.getByRole('dialog', { name: 'New lesson', exact: true });
}

test.describe('schedule for a tutor in English', () => {
  test.use({ locale: 'en-GB', timezoneId: moscow, viewport: { width: 1280, height: 800 } });

  test('schedule › quick search shows the tutor-only hint on a matching invited card', async ({
    page,
    deployment,
    control,
  }) => {
    const dialog = await quickForInvitedCard(page, deployment, control);
    const rows = dialog.getByRole('list', { name: 'Students' }).getByRole('button');
    await rows.filter({ hasText: 'Anna' }).waitFor();

    await dialog.getByRole('searchbox').fill('Boris');

    await expect(rows).toHaveCount(1);
    await expect(rows).toHaveAccessibleName('Boris');
    await expect(rows).toHaveAccessibleDescription('No account yet: only you see the lesson');
  });

  test('schedule › choosing an invited card in quick create collapses the picker onto Change', async ({
    page,
    deployment,
    control,
  }) => {
    const dialog = await quickForInvitedCard(page, deployment, control);
    const other = dialog.getByRole('button', { name: 'Anna' });
    await other.waitFor();
    await dialog.getByRole('searchbox').fill('Boris');
    await other.waitFor({ state: 'hidden' });

    await dialog.getByRole('button', { name: 'Boris' }).click();

    const change = dialog.getByRole('button', { name: 'Change', exact: true });
    await expect(change).toBeFocused();
    await expect(change).toHaveAccessibleDescription('Boris');
    await expect(dialog.getByRole('searchbox')).toHaveCount(0);
  });

  test('schedule › quick create for an invited card shows its name in the week', async ({
    page,
    deployment,
    control,
  }) => {
    const dialog = await quickForInvitedCard(page, deployment, control);
    await dialog.getByRole('button', { name: 'Boris' }).click();

    await dialog.getByRole('button', { name: 'Create lesson', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(lessonLinks(page).filter({ hasText: '14:30–15:30' })).toContainText('Boris');
  });

  test('schedule › New lesson offers an invited card but excludes reclaim-pending and ended cards', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const owner = newTestAccount('Anna', 'student');
    const pending = await createCard(deployment, tutor, 'Anna', owner.email);
    await signUpOnInvitation(deployment, pending.link, owner, 'en');
    await control.tick();
    await confirmFromAnotherBrowser(deployment, owner, confirmationToken(await control.mail(owner.email)));
    const ended = await seedActiveStudent(deployment, tutor, 'Clara');
    await endRelationship(deployment, tutor, ended.cardId);
    await createCard(deployment, tutor, 'Boris', null);
    await signInThroughTheApi(page, tutor);

    await page.goto('/schedule/new');

    const students = page.getByRole('main').getByRole('list', { name: 'Students' });
    await expect(students.getByRole('button')).toHaveCount(1);
    await expect(students.getByRole('button', { name: 'Boris' })).toHaveAccessibleDescription(
      'No account yet: only you see the lesson',
    );
  });

  test('schedule › the audience picker shows more students with focus on the first new one', async ({
    page,
    studentsOfPavel,
  }) => {
    await signInThroughTheApi(page, studentsOfPavel.pavel);
    await page.goto('/schedule');
    await page.getByRole('button', { name: 'New lesson' }).click();
    await expect(newLessonHeading(page)).toBeFocused();
    const dialog = page.getByRole('main');
    const students = dialog.getByRole('list', { name: 'Students' }).getByRole('button');
    await expect(students).toHaveCount(30);

    await dialog.getByRole('button', { name: 'Show more' }).click();

    await expect(students).toHaveCount(31);
    await expect(students.nth(30)).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Show more' })).toHaveCount(0);
  });
});

interface PilotOneSeed {
  readonly maria: TestAccount;
  readonly anna: TestAccount;
  readonly firstLesson: number;
}

let pilotOneSeed: PilotOneSeed | null = null;

function pilotOne(): PilotOneSeed {
  if (pilotOneSeed === null) {
    throw new Error('pilot 1 step 6 has not run');
  }
  return pilotOneSeed;
}

test.describe('schedule for an unconfirmed student in English', () => {
  test.use({ locale: 'en-GB', timezoneId: moscow, viewport: { width: 1280, height: 800 } });

  test('unconfirmed student › Schedule redirects to email confirmation', async ({ page, deployment, control }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    const tomorrow = await moscowTomorrow(control.now);
    await scheduleLessons(deployment, pavel, {
      relationship_id: card.id,
      title: 'Lesson',
      date: tomorrow,
      start: '10:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, boris);

    await page.goto(weekAddress(tomorrow));

    await expect(page).toHaveURL('/verify-email');
    await expect(page.getByRole('heading', { level: 1, name: 'Check your email' })).toBeFocused();
    await expect(page.getByRole('navigation').getByRole('link', { name: 'Schedule' })).toHaveCount(0);
    await expect(lessonLinks(page)).toHaveCount(0);
  });
});

test.describe('pilot 1, the first lessons of Maria and Anna', () => {
  test.describe.configure({ mode: 'serial' });
  test.use({ locale: 'ru-RU', timezoneId: moscow, viewport: { width: 1280, height: 800 } });

  test('pilot-1 › step 6 Maria schedules eight lessons on Tuesdays and Thursdays, which Anna sees in Berlin time', async ({
    page,
    observedBrowser: browser,
    deployment,
    control,
    diagnostics,
  }) => {
    const maria = await signUpAndConfirmTutor(deployment, 'Мария');
    const { student: anna } = await signUpActiveStudentOnInvitation(deployment, control, maria, 'Анна', 'ru');
    await setTimezone(deployment, anna, berlin);
    const firstDate = await moscowTomorrow(control.now);
    const lessonDates = seriesDates(firstDate, [2, 4], 8);
    await signInThroughTheApi(page, maria);
    await page.goto(`/schedule?view=month&date=${firstDate}`);
    const dialog = await openNewLesson(page);
    await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
    await dialog.getByLabel('Дата', { exact: true }).fill(firstDate);
    await dialog.getByLabel('Время начала').fill('18:00');

    await dialog.getByLabel('Повторять', { exact: true }).selectOption('1');
    await dialog.getByRole('checkbox', { name: 'вторник' }).check();
    await dialog.getByRole('checkbox', { name: 'четверг' }).check();
    await dialog.getByLabel('Дата окончания', { exact: true }).fill(lessonDates.at(-1) ?? firstDate);

    await dialog.getByRole('button', { name: 'Создать урок' }).click();

    await expect(newLessonHeading(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Новый урок' })).toBeFocused();
    const addresses = new Set<string>();
    for (const month of [firstDate, lessonDates.at(-1) ?? firstDate]) {
      await page.goto(`/schedule?view=month&date=${month}`);
      await expect(lessonLinks(page).first()).toBeVisible();
      await expect(lessonLinks(page).filter({ hasNotText: '18:00–19:00' })).toHaveCount(0);
      for (const address of await lessonAddresses(page)) {
        addresses.add(address);
      }
    }
    expect(addresses.size).toBe(8);
    const annaContext = await phoneContext(browser, deployment, berlin);
    const annaPage = await annaContext.newPage();
    await diagnostics.watch(annaPage);
    await signInThroughTheApi(annaPage, anna);
    const firstLesson = moscowInstant(lessonDates[0] ?? firstDate, '18:00');
    await annaPage.goto(weekAddress(lessonDates[0] ?? firstDate));
    const annaLessons = lessonLinks(annaPage);
    await expect(annaLessons.first()).toBeVisible();
    const expectedClock = `${localClock(firstLesson, berlin)}–${localClock(firstLesson + 3_600_000, berlin)}`;
    await expect(annaLessons.first()).toContainText(expectedClock);
    await expect(annaLessons.first()).toContainText('Индивидуальный урок');
    await expect(annaLessons.first()).toContainText('Мария');
    await expect(annaLessons.filter({ hasText: 'Анна' })).toHaveCount(0);
    await annaLessons.first().click();
    await expect(
      annaPage
        .getByRole('main')
        .getByText(`18:00 по времени Москвы (${localClock(firstLesson, berlin)} по вашему)`)
        .first(),
    ).toBeVisible();
    await diagnostics.closeContext(annaContext);
    pilotOneSeed = { maria, anna, firstLesson };
  });

  test('pilot-1 › step 7 the one-hour reminders reach Maria and Anna in Russian, Anna’s in Berlin time', async ({
    control,
  }) => {
    const { maria, anna, firstLesson } = pilotOne();
    const now = await control.now();
    await control.advance(Math.ceil((firstLesson - 3_600_000 - now) / 1000));

    const reminders = async (email: string): Promise<string[]> => {
      await control.tick();
      return (await control.mail(email))
        .filter((mail) => mail.subject.startsWith('Урок через 1 час'))
        .map((mail) => mail.text);
    };

    await expect.poll(async () => (await reminders(maria.email)).length).toBe(1);
    await expect.poll(async () => (await reminders(anna.email)).length).toBe(1);
    const [mariaText] = await reminders(maria.email);
    const [annaText] = await reminders(anna.email);
    expect(mariaText).toContain(localClock(firstLesson, moscow));
    expect(annaText).toContain(localClock(firstLesson, berlin));
  });
});

interface PilotThreeSeed {
  readonly maria: TestAccount;
  readonly anna: TestAccount;
  readonly firstWednesday: LocalDate;
}

let pilotThreeSeed: PilotThreeSeed | null = null;
let pavelOfPilotThree: TestAccount | null = null;
let pavelCardOfPilotThree: string | null = null;
let movedLessonOfPilotThree: number | null = null;

function pilotThree(): PilotThreeSeed {
  if (pilotThreeSeed === null) {
    throw new Error('the pilot 3 seed has not run');
  }
  return pilotThreeSeed;
}

function pavelMonday(seed: PilotThreeSeed): LocalDate {
  return addDays(seed.firstWednesday, 5);
}

test.describe('pilot 3, two tutors in Anna’s schedule', () => {
  test.describe.configure({ mode: 'serial' });

  test('pilot-3 › seed Maria teaches Anna on Wednesdays, Boris, and the group B1 evening, and has issued Anna an assignment', async ({
    deployment,
    control,
  }) => {
    const maria = await signUpAndConfirmTutor(deployment, 'Мария');
    const anna = await signUpActiveStudentOnInvitation(deployment, control, maria, 'Анна', 'ru');
    const boris = await signUpActiveStudentOnInvitation(deployment, control, maria, 'Boris', 'en');
    await setTimezone(deployment, anna.student, berlin);
    await createGroup(deployment, maria, 'B1 evening', [anna.cardId, boris.cardId]);
    const firstWednesday = nextWeekday(await moscowTomorrow(control.now), [3]);

    const starts = await scheduleLessons(deployment, maria, {
      relationship_id: anna.cardId,
      title: 'Урок',
      date: firstWednesday,
      start: '19:00',
      duration_minutes: 60,
      weekdays: [3],
      count: 4,
    });
    const exercises = await createReadyTemplate(deployment, maria, 'Упражнения');
    const issued = await issueThroughTheApi(deployment, maria, exercises.id, { relationship_id: anna.cardId });

    expect(starts).toHaveLength(4);
    expect(issued).not.toBe('');
    pilotThreeSeed = { maria, anna: anna.student, firstWednesday };
  });

  test('pilot-3 › step 3 Pavel schedules a Monday lesson at 10:00 his time for Anna and issues her an assignment', async ({
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const seed = pilotThree();
    const pavel = await signUpAndConfirmTutor(deployment, 'Pavel', 'en');
    await setTimezone(deployment, pavel, yekaterinburg);
    const card = await createCard(deployment, pavel, 'Anna', seed.anna.email);
    await acceptSignedIn(deployment, seed.anna, card.link);
    const context = await englishContext(browser, deployment, yekaterinburg);
    const page = await context.newPage();
    await diagnostics.watch(page);
    await signInThroughTheApi(page, pavel);
    const monday = pavelMonday(seed);
    await page.goto(weekAddress(monday));

    await page.locator(`[data-slot="${monday}T10:00"]`).click({ position: { x: 8, y: 2 } });
    const dialog = page.getByRole('dialog', { name: 'New lesson', exact: true });
    await dialog.getByRole('button', { name: 'Anna', exact: true }).click();
    await dialog.getByRole('button', { name: 'Create lesson', exact: true }).click();

    await expect(dialog).toBeHidden();
    await expect(lessonLinks(page).filter({ hasText: '10:00–11:00' })).toContainText('Lesson');
    await createReadyTemplate(deployment, pavel, 'Fractions');
    await page.goto('/homework/library');
    await page.getByRole('button', { name: 'Actions for Fractions', exact: true }).click();
    await page
      .locator('main [aria-expanded="true"] + div')
      .getByRole('button', { name: 'Issue assignment', exact: true })
      .click();
    const issueHeading = page.getByRole('heading', { level: 1, name: 'Issue assignment' });
    await expect(issueHeading).toBeFocused();
    const issue = page.getByRole('main');
    await issue.getByRole('button', { name: 'Anna', exact: true }).click();
    await issue.getByRole('button', { name: 'Issue', exact: true }).click();
    await expect(issueHeading).toBeHidden();
    await expect(page.getByText('Assignment issued.', { exact: true })).toBeFocused();
    await diagnostics.closeContext(context);
    pavelOfPilotThree = pavel;
    pavelCardOfPilotThree = card.id;
  });

  test('pilot-3 › step 4 Anna’s Schedule and Home’s To do show both tutors’ items, and the filter leaves Pavel’s', async ({
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const seed = pilotThree();
    if (pavelOfPilotThree === null) {
      throw new Error('pilot 3 step 3 has not run');
    }
    const monday = pavelMonday(seed);
    const pavelLesson = Date.parse(`${monday}T10:00:00+05:00`);
    const mariaLesson = moscowInstant(addDays(seed.firstWednesday, 7), '19:00');
    const context = await phoneContext(browser, deployment, berlin);
    const page = await context.newPage();
    await diagnostics.watch(page);
    await signInThroughTheApi(page, seed.anna);

    await page.goto(weekAddress(monday));

    const lessons = lessonLinks(page);
    await expect(lessons).toHaveCount(2);
    await expect(lessons.filter({ hasText: 'Pavel' })).toContainText(localClock(pavelLesson, berlin));
    await expect(lessons.filter({ hasText: 'Мария' })).toContainText(localClock(mariaLesson, berlin));
    await page.getByLabel('Репетитор').selectOption({ label: 'Pavel' });
    await expect(page).toHaveURL(/tutor=/);
    await expect(lessons).toHaveCount(1);
    await expect(lessons).toContainText('Pavel');
    await expect(lessons).toContainText('Индивидуальный урок');
    await page.goto('/home');
    const toDo = page.getByRole('region', { name: 'Нужно сделать' }).locator('[data-row-link]');
    await expect(toDo).toHaveCount(2);
    await expect(toDo.filter({ hasText: 'Упражнения' })).toHaveCount(1);
    await expect(toDo.filter({ hasText: 'Fractions' })).toHaveCount(1);
    await page.getByRole('button', { name: 'Pavel', exact: true }).click();
    await expect(page).toHaveURL(/tutor=/);
    await expect(toDo).toHaveText(['Fractions']);
    await diagnostics.closeContext(context);
  });

  test('pilot-3 › step 5 Pavel’s card for Anna lists only his lesson and work with her, none of Maria’s', async ({
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    if (pavelOfPilotThree === null || pavelCardOfPilotThree === null) {
      throw new Error('pilot 3 step 3 has not run');
    }
    const context = await englishContext(browser, deployment, yekaterinburg);
    const page = await context.newPage();
    await diagnostics.watch(page);
    await signInThroughTheApi(page, pavelOfPilotThree);

    await page.goto(`/students/${pavelCardOfPilotThree}?tab=lessons`);

    const history = page.getByRole('list', { name: 'Lessons', exact: true }).getByRole('listitem');
    await expect(history).toHaveCount(1);
    await expect(history).toContainText('10:00–11:00');
    await expect(history).toContainText('Lesson');
    await page.getByRole('link', { name: 'Overview' }).click();
    const next = page.getByRole('list', { name: 'Next lessons', exact: true }).getByRole('listitem');
    await expect(next).toHaveCount(1);
    await expect(next).toContainText('10:00–11:00');
    const open = page.getByRole('list', { name: 'Open assignments', exact: true }).getByRole('listitem');
    await expect(open).toHaveCount(1);
    await expect(open).toContainText('Fractions');
    await page
      .getByRole('navigation', { name: 'Card sections' })
      .getByRole('link', { name: 'Homework', exact: true })
      .click();
    const work = page.getByRole('list', { name: 'Homework', exact: true }).getByRole('listitem');
    await expect(work).toHaveCount(1);
    await expect(work).toContainText('Fractions');
    await expect(page.getByText('Упражнения')).toHaveCount(0);
    await diagnostics.closeContext(context);
  });

  test('pilot-3 › step 12 Maria moves the next Wednesday lesson to 20:00, and Anna’s email says 18:00 her time', async ({
    observedBrowser: browser,
    deployment,
    control,
    diagnostics,
  }) => {
    const seed = pilotThree();
    const context = await browser.newContext({
      baseURL: deployment.origin,
      ignoreHTTPSErrors: true,
      locale: 'ru-RU',
      timezoneId: moscow,
      viewport: { width: 1280, height: 800 },
      colorScheme: 'light',
    });
    const page = await context.newPage();
    await diagnostics.watch(page);
    await signInThroughTheApi(page, seed.maria);
    await page.goto(weekAddress(seed.firstWednesday));
    await lessonLinks(page).filter({ hasText: '19:00–20:00' }).first().click();
    await page.getByRole('button', { name: 'Изменить урок' }).click();
    const dialog = page.getByRole('dialog', { name: 'Изменение урока' });
    await expect(dialog.getByRole('radio', { name: 'Этот урок' })).toBeChecked();
    await dialog.getByLabel('Время начала').fill('20:00');

    await dialog.getByRole('button', { name: 'Сохранить' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('main').getByText('20:00–21:00').first()).toBeVisible();
    const moved = moscowInstant(seed.firstWednesday, '20:00');
    const movedEmails = async (): Promise<string[]> => {
      await control.tick();
      return (await control.mail(seed.anna.email))
        .filter((mail) => mail.subject.startsWith('Урок перенесён'))
        .map((mail) => mail.text);
    };
    await expect.poll(async () => (await movedEmails()).length).toBe(1);
    const [movedText] = await movedEmails();
    expect(movedText).toContain(localClock(moved, berlin));
    await diagnostics.closeContext(context);
    movedLessonOfPilotThree = moved;
  });

  test('pilot-3 › step 13 the reminder uses the new time, and none is sent for the old one', async ({ control }) => {
    const seed = pilotThree();
    if (movedLessonOfPilotThree === null) {
      throw new Error('pilot 3 step 12 has not run');
    }
    const moved = movedLessonOfPilotThree;
    const oldStart = moscowInstant(seed.firstWednesday, '19:00');
    const now = await control.now();
    await control.advance(Math.ceil((moved - 3_600_000 - now) / 1000));

    const reminders = async (): Promise<string[]> => {
      await control.tick();
      return (await control.mail(seed.anna.email))
        .filter((mail) => mail.subject.startsWith('Урок через 1 час'))
        .map((mail) => mail.text);
    };

    await expect.poll(async () => (await reminders()).length).toBe(1);
    const [reminder] = await reminders();
    expect(reminder).toContain(localClock(moved, berlin));
    expect(reminder).not.toContain(localClock(oldStart, berlin));
  });
});
