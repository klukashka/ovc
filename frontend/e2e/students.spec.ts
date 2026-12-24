import type { BrowserContext, Locator, Page, Request, Response } from '@playwright/test';

import { type TestAccount, newTestAccount, pageLoaded, registerTutor, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { redactPath } from './diagnostic-redaction.ts';
import { knownPreferenceKeys } from './preferences.ts';
import {
  chooseFromPageMenu,
  diagnosedTest as test,
  expect,
  openPageMenu,
  pageMenuButton,
  seedVerifiedUser,
  signUpAndConfirmTutor,
  tableRows,
} from './fixtures.ts';
import {
  apiRequestsInFlight,
  busyControls,
  headingsAtPopstate,
  recordBusyControls,
  recordHeadingsAtPopstate,
} from './observers.ts';
import { createPastSimpleTemplate, onlySubmission, submitThroughTheApi } from './assignment.ts';
import { expectDangerConfirmation, expectLastDangerItem, openedMenu } from './dangerActions.ts';
import { issueThroughTheApi } from './homework.ts';
import { channelOf, postMessage } from './messages.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { installPageClock, skipSaveDelay } from './save-delay.ts';
import { addDays, cancelThisLesson, localDate, scheduleLessons, scheduleLessonsWithIds } from './schedule.ts';
import {
  accessToken,
  callApi,
  createCard,
  createGroup,
  invitationIsUsable,
  removeStudent,
  seedActiveStudent,
  seedInvitedCards,
  seedJoinRequests,
  signUpOnInvitation,
} from './tutoring.ts';

interface HeldReads {
  readonly held: Promise<void>;
  readonly sent: () => number;
  readonly release: () => Promise<Response>;
}

function isCardIssueRead(address: URL, cardId: string): boolean {
  return address.pathname === '/api/v1/issues' && address.searchParams.get('student') === cardId;
}

async function holdCardIssueReads(page: Page, cardId: string): Promise<HeldReads> {
  let resume: () => void = () => undefined;
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let reach: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    reach = resolve;
  });
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (isCardIssueRead(new URL(request.url()), cardId)) {
      sent.push(request);
    }
  });
  const matches = (address: URL): boolean => isCardIssueRead(address, cardId);
  await page.route(matches, async (route) => {
    reach();
    await resumed;
    await route.continue();
  });
  return {
    held,
    sent: () => sent.length,
    release: async (): Promise<Response> => {
      const answered = page.waitForResponse((response) => isCardIssueRead(new URL(response.url()), cardId));
      resume();
      const response = await answered;
      await page.unroute(matches);
      return response;
    },
  };
}

function isCardRead(request: Request, cardId: string): boolean {
  return request.method() === 'GET' && new URL(request.url()).pathname === `/api/v1/students/${cardId}`;
}

async function holdCardRead(page: Page, cardId: string): Promise<HeldReads> {
  let resume: () => void = () => undefined;
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let reach: () => void = () => undefined;
  const held = new Promise<void>((resolve) => {
    reach = resolve;
  });
  let sent = 0;
  page.on('request', (request) => {
    if (isCardRead(request, cardId)) {
      sent += 1;
    }
  });
  const address = `**/api/v1/students/${cardId}`;
  await page.route(address, async (route) => {
    if (isCardRead(route.request(), cardId)) {
      reach();
      await resumed;
    }
    await route.continue();
  });
  return {
    held,
    sent: () => sent,
    release: async (): Promise<Response> => {
      const answered = page.waitForResponse((response) => isCardRead(response.request(), cardId));
      resume();
      const response = await answered;
      await page.unroute(address);
      return response;
    },
  };
}

async function openStudentListForFiltering(page: Page, address = '/students'): Promise<void> {
  const traffic = trafficAfterReady(page, ['/api/v1/students']);
  await traffic.initialize();
  await page.goto(address);
  await expectRefetchedAfterTheSocketIsReady(traffic);
}

async function chooseTabUntilCurrent(tab: Locator): Promise<void> {
  await tab.click();
  await expect(tab).toHaveAttribute('aria-current', 'page');
}

async function secondPageCursor(deployment: Deployment, tutor: TestAccount, cardId: string): Promise<string> {
  const firstPage = await callApi(
    deployment,
    await accessToken(deployment, tutor),
    'GET',
    `/students/${cardId}/lessons`,
  );
  const body = firstPage.body;
  const cursor = typeof body === 'object' && body !== null && 'next_cursor' in body ? body.next_cursor : null;
  if (typeof cursor !== 'string') {
    throw new Error('the card has a single page of lessons');
  }
  return cursor;
}

function invitationLinks(links: readonly string[]): string[] {
  return links.filter((link) => new URL(link).pathname.startsWith('/invite/'));
}

function countRequests(page: Page, method: string, path: string): () => number {
  let count = 0;
  page.on('request', (request) => {
    if (request.method() === method && new URL(request.url()).pathname === path) {
      count += 1;
    }
  });
  return () => count;
}

function invitationDialog(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Create a new invitation link?' });
}

async function openNewLinkDialog(page: Page): Promise<Locator> {
  await page.getByRole('button', { name: 'Invitation actions', exact: true }).click();
  await openedMenu(page).getByRole('button', { name: 'Create a new link', exact: true }).click();
  return invitationDialog(page);
}

async function shownLink(region: Locator): Promise<string> {
  const link = await region.getByText(/\/invite\//).textContent();
  if (link === null) {
    throw new Error('no invitation link is shown');
  }
  return link.trim();
}

async function allowClipboard(context: BrowserContext, browserName: string): Promise<boolean> {
  if (browserName !== 'chromium') {
    return false;
  }
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  return true;
}

async function clipboardText(page: Page): Promise<string> {
  return page.evaluate(() => navigator.clipboard.readText());
}

function recordAddresses(page: Page): string[] {
  const addresses: string[] = [];
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      addresses.push(frame.url());
    }
  });
  return addresses;
}

async function expectNoLinkStored(page: Page): Promise<void> {
  const stored = await page.evaluate(() => ({
    local: Object.keys(globalThis.localStorage).sort(),
    localValues: Object.values(globalThis.localStorage).join(' '),
    session: globalThis.sessionStorage.length,
    historyState: JSON.stringify(globalThis.history.state),
  }));
  expect(stored.local.every((key) => knownPreferenceKeys.includes(key))).toBe(true);
  expect(stored.localValues).not.toContain('/invite/');
  expect(stored.session).toBe(0);
  expect(stored.historyState).not.toContain('/invite/');
}

function recordCardWrites(page: Page, cardId: string): string[] {
  const writes: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PATCH' && new URL(request.url()).pathname === `/api/v1/students/${cardId}`) {
      writes.push(request.method());
    }
  });
  return writes;
}

async function storedNotes(deployment: Deployment, tutor: TestAccount, cardId: string): Promise<unknown> {
  const answer = await callApi(deployment, await accessToken(deployment, tutor), 'GET', `/students/${cardId}`);
  return typeof answer.body === 'object' && answer.body !== null && 'notes' in answer.body ? answer.body.notes : null;
}

async function expectNothingStoredContaining(page: Page, text: string): Promise<void> {
  const stored = await page.evaluate(() => ({
    local: Object.keys(globalThis.localStorage).sort(),
    localValues: Object.values(globalThis.localStorage).join(' '),
    session: globalThis.sessionStorage.length,
    historyState: JSON.stringify(globalThis.history.state),
    address: globalThis.location.href,
  }));
  expect(stored.local.every((key) => knownPreferenceKeys.includes(key))).toBe(true);
  expect(stored.localValues).not.toContain(text);
  expect(stored.session).toBe(0);
  expect(stored.historyState).not.toContain(text);
  expect(decodeURIComponent(stored.address)).not.toContain(text);
}

async function stopReconnectsBeforeTeardown(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.waitForURL('/login');
}

function refusedApiReads(page: Page): string[] {
  const refused: string[] = [];
  page.on('response', (response) => {
    const address = new URL(response.url());
    if (response.status() < 400 || !address.pathname.startsWith('/api/')) return;
    const cursor = address.searchParams.has('cursor') ? '?cursor' : '';
    refused.push(
      `${response.request().method()} ${String(response.status())} ${redactPath(address.pathname)}${cursor}`,
    );
  });
  return refused;
}

test.describe('in Russian', () => {
  test.use({ locale: 'ru-RU', colorScheme: 'light' });

  test('pilot-1 › step 4 Maria creates a card for Anna and sends the invitation by email', async ({
    page,
    deployment,
    control,
  }) => {
    const maria = await signUpAndConfirmTutor(deployment, 'Мария');
    const anna = newTestAccount('Анна', 'student');
    await signInThroughTheApi(page, maria);
    await page.goto('/students');
    await expect(page.getByRole('heading', { level: 2, name: 'Пригласите первого ученика' })).toBeVisible();

    await page.getByRole('button', { name: 'Добавить ученика' }).click();
    const form = page.getByRole('dialog', { name: 'Новый ученик' });
    await expect(form.getByLabel('Имя')).toBeFocused();
    await form.getByLabel('Имя').fill('Анна');
    await form.getByLabel('Email (необязательно)').fill(anna.email);
    await form.getByRole('button', { name: 'Создать приглашение' }).click();
    const ready = page.getByRole('dialog', { name: 'Приглашение готово' });
    await expect(ready.getByRole('heading', { name: 'Приглашение готово' })).toBeFocused();
    const link = await shownLink(ready);
    await ready.getByRole('button', { name: 'Отправить по email' }).click();
    await expect(ready.getByRole('status')).toHaveText('Отправлено.');
    await expect(ready.getByRole('status')).toBeFocused();
    await ready.getByRole('button', { name: 'Готово' }).click();
    await control.tick();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Добавить ученика' })).toHaveCount(1);
    await expect(page.locator('main header').getByRole('button', { name: 'Добавить ученика' })).toBeFocused();
    await page.getByRole('link', { name: 'Приглашённые' }).click();
    await expect(page).toHaveURL('/students?state=invited');
    const row = tableRows(page, 'Приглашённые').filter({ hasText: 'Анна' });
    await expect(row).toContainText(anna.email);
    await expect(row).toContainText('Приглашение отправлено');
    const emailed = invitationLinks((await control.mail(anna.email)).flatMap((message) => message.links));
    expect(emailed).toEqual([link]);
    await row.getByRole('link', { name: 'Анна' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Анна' })).toBeFocused();
    expect(await shownLink(page.getByRole('main'))).toBe(link);
  });

  test('unverified tutor › Students shows the confirmation prompt instead of Add student', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    diagnostics.expectFailure({ method: 'GET', path: '/api/v1/students?state=active&summary=1', status: 403 });
    const tutor = newTestAccount('Неподтверждённый репетитор');
    await registerTutor(deployment, tutor, 'ru');
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    await expect(page.getByText('Подтвердите email, чтобы приглашать учеников.')).toBeVisible();
    await expect(page.getByRole('main').getByRole('link', { name: 'Подтвердить email' })).toHaveAttribute(
      'href',
      '/verify-email',
    );
    await expect(page.getByRole('button', { name: 'Добавить ученика' })).toHaveCount(0);
  });

  test('unverified tutor › teaching settings show the code with the confirmation prompt instead of regenerate', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    diagnostics.expectFailure({ method: 'GET', path: '/api/v1/tutor/blocked-requesters', status: 403 });
    const tutor = newTestAccount('Неподтверждённый репетитор');
    await registerTutor(deployment, tutor, 'ru');
    await signInThroughTheApi(page, tutor);

    await page.goto('/settings/teaching');

    await expect(page.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/)).toBeVisible();
    await expect(page.getByText('Код начнёт работать, когда вы подтвердите email.')).toBeVisible();
    await expect(page.getByText('Подтвердите email, чтобы код заработал и его можно было обновить.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Обновить код' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Действия с кодом' })).toHaveCount(0);
    await expect(
      page
        .getByRole('region', { name: 'Заблокированные ученики' })
        .getByText('Список заблокированных учеников доступен после подтверждения email.'),
    ).toBeVisible();
  });
});

async function createThroughTheDialog(page: Page, email: string): Promise<Locator> {
  await page.getByRole('button', { name: 'Add student' }).click();
  const form = page.getByRole('dialog', { name: 'New student' });
  await form.getByLabel('Name').fill('Boris');
  await form.getByLabel('Email (optional)').fill(email);
  await form.getByRole('button', { name: 'Create invitation' }).click();
  const ready = page.getByRole('dialog', { name: 'The invitation is ready' });
  await expect(ready.getByRole('heading', { name: 'The invitation is ready' })).toBeFocused();
  return ready;
}

async function withdrawThroughTheDialog(page: Page): Promise<void> {
  await chooseFromPageMenu(page, 'Card actions', 'Withdraw invitation');
  await page
    .getByRole('dialog', { name: 'Withdraw the invitation?' })
    .getByRole('button', { name: 'Withdraw invitation', exact: true })
    .click();
}

function listLoaded(page: Page, state: 'active' | 'invited'): Promise<unknown> {
  return page.waitForResponse((response) => {
    const address = new URL(response.url());
    return (
      address.pathname === '/api/v1/students' &&
      address.searchParams.get('state') === state &&
      !address.searchParams.has('cursor') &&
      !address.searchParams.has('q') &&
      response.status() === 200
    );
  });
}

for (const language of ['ru', 'en'] as const) {
  test.describe(`student notice ${language}`, () => {
    test.use({ locale: language === 'ru' ? 'ru-RU' : 'en-GB' });
    test('students › show the agreement before entering student details', async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'Pavel', language);
      await signInThroughTheApi(page, tutor);
      await page.goto('/students');
      const ru = language === 'ru';
      await page.getByRole('button', { name: ru ? 'Добавить ученика' : 'Add student' }).click();
      const form = page.getByRole('dialog', { name: ru ? 'Новый ученик' : 'New student' });
      const link = form.getByRole('link', { name: ru ? /Открыть соглашение/ : /Open the agreement/ });

      const [agreement] = await Promise.all([page.waitForEvent('popup'), link.click()]);

      await expect(form.getByText(ru ? /дождитесь согласия/ : /wait for their consent/)).toBeVisible();
      await expect(link).toHaveAttribute('href', '/terms');
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      const name = form.getByLabel(ru ? 'Имя' : 'Name', { exact: true });
      await expect(name).toHaveValue('');
      await expect(
        agreement.getByText(ru ? 'Сообщение ученику.' : 'Message to the student.', { exact: true }),
      ).toBeVisible();
      await expect(form).toBeVisible();
    });
  });
}

test.describe('in English with the dark theme', () => {
  test.use({ locale: 'en-GB', colorScheme: 'dark' });

  test('student card › while its texts load the card keeps its heading, which keeps focus once they arrive', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await seedActiveStudent(deployment, pavel, 'Boris');
    let release: () => void = () => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    const held = page.waitForRequest(/\/assets\/cardTexts\.(en|ru)-[^/]+\.js$/);
    await page.route(/\/assets\/cardTexts\.(en|ru)-[^/]+\.js$/, async (route) => {
      await released;
      await route.continue();
    });
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    await page.getByRole('link', { name: 'Boris', exact: true }).click();
    await held;
    await page.waitForFunction(
      () => document.activeElement instanceof HTMLHeadingElement && document.activeElement.matches('main h1'),
    );
    const sectionsWhileLoading = await page.getByRole('navigation', { name: 'Card sections' }).count();

    release();

    expect(sectionsWhileLoading).toBe(0);
    await expect(page.getByRole('navigation', { name: 'Card sections' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Boris' })).toBeFocused();
  });

  test('students › creating an invitation focuses the ready dialog and Copy link copies its link', async ({
    page,
    browserName,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const clipboardReadable = await allowClipboard(page.context(), browserName);
    const addresses = recordAddresses(page);
    await recordBusyControls(page);
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const ready = await createThroughTheDialog(page, boris.email);
    const created = await shownLink(ready);

    await ready.getByRole('button', { name: 'Copy link' }).click();

    await expect(ready.getByRole('status')).toHaveText('Link copied.');
    await expect(ready.getByRole('status')).toBeFocused();
    if (clipboardReadable) {
      expect(await clipboardText(page)).toBe(created);
    }
    expect(await busyControls(page)).toEqual([['Create invitation']]);
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › Open the card from the ready invitation shows the invitation it created', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const addresses = recordAddresses(page);
    await recordBusyControls(page);
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    const ready = await createThroughTheDialog(page, boris.email);
    const created = await shownLink(ready);

    await ready.getByRole('link', { name: 'Open the card' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Boris' })).toBeFocused();
    await expect(page.getByRole('main').getByText('Invitation sent')).toBeVisible();
    await expect(page.getByText(/^Valid until \d{1,2} [A-Z][a-z]{2}, \d{2}:\d{2}$/)).toBeVisible();
    expect(await shownLink(page.getByRole('main'))).toBe(created);
    expect(await busyControls(page)).toEqual([['Create invitation']]);
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › Withdraw invitation is the last item of Card actions after a separator and confirms with a filled button', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    await pageMenuButton(page, 'Card actions').click();
    await expectLastDangerItem(page, 'Withdraw invitation', true);

    await openedMenu(page).getByRole('button', { name: 'Withdraw invitation', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Withdraw the invitation?' });
    await expectDangerConfirmation(dialog, 'Withdraw invitation', 'Cancel');
    await expect(dialog).toContainText('erased for good');
  });

  test('students › End working together is the last item of Card actions after a separator and confirms with a filled button', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, pavel, 'Anna');
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${anna.cardId}`);
    await pageMenuButton(page, 'Card actions').click();
    await expectLastDangerItem(page, 'End working together', true);

    await openedMenu(page).getByRole('button', { name: 'End working together', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'End working together?' });
    await expectDangerConfirmation(dialog, 'End', 'Cancel');
    await expect(dialog).toContainText('your data export and the student’s, if any, are withdrawn');
  });

  test('students › Create a new link for an open link is the dangerous item of Invitation actions and asks first', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
    await expect(page.getByRole('main').getByRole('button', { name: 'Create a new link', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Invitation actions', exact: true }).click();
    await expectLastDangerItem(page, 'Create a new link', false);

    await openedMenu(page).getByRole('button', { name: 'Create a new link', exact: true }).click();

    const dialog = invitationDialog(page);
    await expectDangerConfirmation(dialog, 'Create a new link', 'Cancel');
    await expect(dialog).toContainText('including a link already sent by email');
    expect(await invitationIsUsable(deployment, card.link)).toBe(true);
  });

  test('students › Cancel and Escape close the new link dialog onto Invitation actions and keep the link', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
    const menu = page.getByRole('button', { name: 'Invitation actions', exact: true });

    const cancelled = await openNewLinkDialog(page);
    await cancelled.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(cancelled).toBeHidden();
    await expect(menu).toBeFocused();
    const escaped = await openNewLinkDialog(page);
    await page.keyboard.press('Escape');

    await expect(escaped).toBeHidden();
    await expect(menu).toBeFocused();
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
    expect(await invitationIsUsable(deployment, card.link)).toBe(true);
  });

  test('students › a card accepted elsewhere while the new link dialog is open closes it without a new link', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
    const newLinks = countRequests(page, 'POST', `/api/v1/students/${card.id}/invitation`);
    const dialog = await openNewLinkDialog(page);
    await expect(dialog).toBeVisible();

    await signUpOnInvitation(deployment, card.link, boris, 'en');

    await expect(dialog).toBeHidden();
    await expect(page.getByText('This card changed in the meantime. Its current state is shown below.')).toBeFocused();
    expect(newLinks()).toBe(0);
  });

  test('students › after Send by email, Create a new link replaces the emailed link and only the new one works', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    const addresses = recordAddresses(page);
    await recordBusyControls(page);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
    const mainColumn = page.locator('[data-column="main"]');
    await page.getByRole('button', { name: 'Send by email' }).click();
    await expect(mainColumn.getByRole('status')).toHaveText('Sent.');
    await expect(mainColumn.getByRole('status')).toBeFocused();
    await control.tick();

    const dialog = await openNewLinkDialog(page);
    await dialog.getByRole('button', { name: 'Create a new link', exact: true }).click();

    await expect(mainColumn.getByRole('status')).toHaveText('A new link was created. The old one no longer works.');
    await expect(mainColumn.getByRole('status')).toBeFocused();
    const regenerated = await shownLink(page.getByRole('main'));
    expect(await busyControls(page)).toEqual([['Send by email'], ['Create a new link']]);
    expect(regenerated).not.toBe(card.link);
    expect(await invitationIsUsable(deployment, card.link)).toBe(false);
    expect(await invitationIsUsable(deployment, regenerated)).toBe(true);
    const emailed = invitationLinks((await control.mail(boris.email)).flatMap((message) => message.links));
    expect(emailed).toEqual([card.link]);
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › withdrawing after Escape and a second opening removes the card and keeps no link', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    const addresses = recordAddresses(page);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    const opener = pageMenuButton(page, 'Card actions');
    await chooseFromPageMenu(page, 'Card actions', 'Withdraw invitation');
    const confirm = page.getByRole('dialog', { name: 'Withdraw the invitation?' });
    await expect(confirm).toContainText(
      'The link stops working, and this card with its name, email and notes is erased for good.',
    );
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await chooseFromPageMenu(page, 'Card actions', 'Withdraw invitation');
    await expect(confirm.getByRole('button', { name: 'Cancel' })).toBeFocused();

    await confirm.getByRole('button', { name: 'Withdraw invitation', exact: true }).click();

    await expect(page).toHaveURL('/students?state=invited');
    await expect(page.getByRole('status').filter({ hasText: 'The invitation was withdrawn.' })).toBeVisible();
    await expect(page.getByText('No open invitations.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Add student' })).toBeVisible();
    expect(await invitationIsUsable(deployment, card.link)).toBe(false);
    await expectNoLinkStored(page);
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › after a withdrawal, Active, Back and a reload drop the notice and show no open invitations', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    const addresses = recordAddresses(page);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    await withdrawThroughTheDialog(page);
    await expect(page.getByRole('status').filter({ hasText: 'The invitation was withdrawn.' })).toBeVisible();
    const activeLoaded = listLoaded(page, 'active');
    await page.getByRole('link', { name: /^Active( \d+)?$/ }).click();
    await activeLoaded;
    await expect(page.getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/)).toBeVisible();
    await expect(page.getByText('The invitation was withdrawn.')).toHaveCount(0);
    const invitedAgain = listLoaded(page, 'invited');
    await page.goBack();
    await invitedAgain;
    await expect(page.getByText('No open invitations.')).toBeVisible();

    await pageLoaded(page);
    await page.reload();

    await expect(page.getByText('No open invitations.')).toBeVisible();
    await expect(page.getByText('The invitation was withdrawn.')).toHaveCount(0);
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › the address of a withdrawn card is not found', async ({ page, deployment, diagnostics }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', null);
    expect(
      (await callApi(deployment, await accessToken(deployment, pavel), 'DELETE', `/students/${card.id}`)).status,
    ).toBe(204);
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/students/${card.id}`, status: 404 });
    const addresses = recordAddresses(page);
    await signInThroughTheApi(page, pavel);

    await page.goto(`/students/${card.id}`);

    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    expect(addresses.filter((address) => address.includes('/invite/'))).toEqual([]);
  });

  test('students › the card of an active student opens from its row without invitation controls and autosaves its notes', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    const inFlight = apiRequestsInFlight(page);
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    const row = tableRows(page, 'Active').filter({ hasText: 'Boris' });
    await expect(row).toContainText(student.email);
    await expect(row).not.toContainText('Invitation sent');
    await row.getByRole('link', { name: 'Boris' }).click();
    await expect(page).toHaveURL(`/students/${cardId}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Boris' })).toBeFocused();
    await expect(page.getByRole('heading', { level: 2, name: 'Invitation link' })).toHaveCount(0);
    const actions = await openPageMenu(page, 'Card actions');
    await expect(actions.getByRole('button', { name: 'End working together' })).toBeVisible();
    await expect(actions.getByRole('button', { name: 'Withdraw invitation' })).toHaveCount(0);
    await page.keyboard.press('Escape');
    const writes = recordCardWrites(page, cardId);
    const notes = page.getByRole('form', { name: 'Notes' });
    const cardRefetched = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' && new URL(response.url()).pathname === `/api/v1/students/${cardId}`,
    );
    await notes.getByLabel('Notes').fill('Prefers evening lessons.');
    await skipSaveDelay(page);
    await expect(notes.getByRole('status')).toHaveText('Saved.');
    await expect(notes.getByLabel('Notes')).toBeFocused();
    await expect(notes.getByRole('button')).toHaveCount(0);
    await cardRefetched;
    expect(writes).toEqual(['PATCH']);
    expect(await storedNotes(deployment, pavel, cardId)).toBe('Prefers evening lessons.');
    await expect.poll(inFlight).toBe(0);

    await page.reload();

    await expect(page.getByRole('form', { name: 'Notes' }).getByLabel('Notes')).toHaveValue('Prefers evening lessons.');
  });

  test('student card › at 1440 × 900 the notes of an active card are in view without scrolling', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    await signInThroughTheApi(page, pavel);
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto(`/students/${cardId}`);
    const notes = page.getByRole('form', { name: 'Notes' }).getByLabel('Notes');
    await notes.waitFor();

    await expect(notes).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => globalThis.scrollY)).toBe(0);
    await expect(page.getByRole('complementary', { name: 'Notes' })).toContainText('Only you see this.');
  });

  test('student card › notes typed and reloaded before the save keep nothing in storage or the address', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${cardId}`);
    const draft = 'Draft that must not be stored';
    await page.getByRole('form', { name: 'Notes' }).getByLabel('Notes').fill(draft);

    await expectNothingStoredContaining(page, draft);
    await pageLoaded(page);
    await page.reload();
    await page.getByRole('form', { name: 'Notes' }).getByLabel('Notes').waitFor();

    await expectNothingStoredContaining(page, draft);
  });

  test('student card › notes the server refuses keep the text and say they were not saved, and Try again keeps focus in the notes', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/students/${cardId}`, status: 422 });
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${cardId}`);
    const form = page.getByRole('form', { name: 'Notes' });
    const notes = form.getByLabel('Notes');
    const refused = 'Bell \u0007 character';
    await notes.focus();
    await notes.evaluate((field, value) => {
      if (!(field instanceof HTMLTextAreaElement)) throw new Error('the notes field is not a text area');
      field.setRangeText(value, 0, field.value.length, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, refused);
    await skipSaveDelay(page);

    await form.getByRole('status').filter({ hasText: 'Notes were not saved.' }).waitFor();
    await diagnostics.finishHttpPhase();
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/students/${cardId}`, status: 422 });
    const failures = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && response.status() === 422,
    );

    await form.getByRole('button', { name: 'Try again' }).focus();
    await page.keyboard.press('Enter');
    await failures;

    await expect(notes).toBeFocused();
    await expect(notes).toHaveValue(refused);
    await expect(form.getByRole('status')).toHaveText('Notes were not saved.');
    await expect(form.getByRole('button', { name: 'Try again' })).toBeVisible();
  });

  test('student card › notes corrected after a refusal are saved', async ({ page, deployment, diagnostics }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/students/${cardId}`, status: 422 });
    await installPageClock(page, { pageClock: true });
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${cardId}`);
    const form = page.getByRole('form', { name: 'Notes' });
    const notes = form.getByLabel('Notes');
    const refused = 'Bell \u0007 character';
    await notes.focus();
    await notes.evaluate((field, value) => {
      if (!(field instanceof HTMLTextAreaElement)) throw new Error('the notes field is not a text area');
      field.setRangeText(value, 0, field.value.length, 'end');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, refused);
    await skipSaveDelay(page);
    await form.getByRole('status').filter({ hasText: 'Notes were not saved.' }).waitFor();

    await notes.fill('Prefers mornings.');
    await skipSaveDelay(page);
    await expect(form.getByRole('status')).toHaveText('Saved.');

    await expect(form.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    expect(await storedNotes(deployment, pavel, cardId)).toBe('Prefers mornings.');
  });

  test('student card › an invited card edits its email in Name and email…, which replaces the link, and an active card offers no email field', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const invited = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    const { cardId: activeCard } = await seedActiveStudent(deployment, pavel, 'Vera');
    const newEmail = newTestAccount('Boris', 'student').email;
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${activeCard}`);
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    const activeDialog = page.getByRole('dialog', { name: 'Name and email' });
    await activeDialog.getByLabel('Name', { exact: true }).waitFor();
    const activeEmailFields = await activeDialog.getByLabel('Email (optional)').count();
    await page.keyboard.press('Escape');
    await pageLoaded(page);
    await page.goto(`/students/${invited.id}`);
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    const dialog = page.getByRole('dialog', { name: 'Name and email' });
    const email = dialog.getByLabel('Email (optional)');

    await email.fill(newEmail);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });

    expect(activeEmailFields).toBe(0);
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeFocused();
    await expect(page.getByRole('main')).toContainText(newEmail);
    expect(await shownLink(page.getByRole('main'))).not.toBe(invited.link);
  });

  test('student card › the schedule colour remains selected after a reload', async ({ page, deployment }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    const dialog = page.getByRole('dialog', { name: 'Name and email' });
    await dialog.locator('input[value="teal"]').check();

    await dialog.getByRole('button', { name: 'Save' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.reload();
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');

    await expect(dialog.locator('input[value="teal"]')).toBeChecked();
  });

  test('student card › Name and email… edits the name in a dialog that opens on its first field and closes onto Saved', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, pavel, 'Boris', newTestAccount('Boris', 'student').email);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    const dialog = page.getByRole('dialog', { name: 'Name and email' });
    await expect(dialog.getByLabel('Name', { exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(pageMenuButton(page, 'Card actions')).toBeFocused();
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    await dialog.getByLabel('Name', { exact: true }).fill('Boris Petrov');

    await dialog.getByRole('button', { name: 'Save' }).click();

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeFocused();
    await expect(page.getByRole('heading', { level: 1, name: 'Boris Petrov' })).toBeVisible();
    expect(await shownLink(page.getByRole('main'))).toBe(card.link);
  });

  for (const { chosen, from } of [
    { chosen: 'Lessons', from: '' },
    { chosen: 'Overview', from: '?tab=lessons' },
    { chosen: 'Homework', from: '' },
  ] as const) {
    test(`student card › choosing ${chosen} keeps focus on it`, async ({ page, deployment }) => {
      const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
      const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
      await signInThroughTheApi(page, pavel);
      await page.goto(`/students/${cardId}${from}`);
      const tab = page.getByRole('navigation', { name: 'Card sections' }).getByRole('link', { name: chosen });
      await tab.focus();

      await page.keyboard.press('Enter');

      await expect(tab).toHaveAttribute('aria-current', 'page');
      await expect(tab).toBeFocused();
    });
  }

  for (const { chosen, shown } of [
    { chosen: 'Lessons', shown: 'No lessons yet.' },
    { chosen: 'Homework', shown: 'No assignments yet.' },
  ] as const) {
    test(`student card › choosing ${chosen} while Overview's homework is loading lets that read finish and sends it once`, async ({
      page,
      deployment,
    }) => {
      const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
      const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
      await signInThroughTheApi(page, pavel);
      const traffic = trafficAfterReady(page, [`/api/v1/students/${cardId}`]);
      await traffic.initialize();
      await page.goto(`/students/${cardId}?tab=lessons`);
      await expectRefetchedAfterTheSocketIsReady(traffic);
      const reads = await holdCardIssueReads(page, cardId);
      const sections = page.getByRole('navigation', { name: 'Card sections' });
      await sections.getByRole('link', { name: 'Overview' }).click();
      await reads.held;
      const tab = sections.getByRole('link', { name: chosen });

      await chooseTabUntilCurrent(tab);
      const answer = await reads.release();

      expect(answer.status()).toBe(200);
      expect(reads.sent()).toBe(1);
      await expect(page.getByRole('main').getByText(shown)).toBeVisible();
    });
  }

  test('student card › Schedule a lesson opens New lesson with the invited card selected', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, tutor, 'Boris', null);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/students/${card.id}`);

    await page.getByRole('button', { name: 'Schedule a lesson' }).click();

    await expect(page).toHaveURL('/schedule/new');
    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeFocused();
    const picker = page.getByRole('group', { name: 'Student or group', exact: true });
    await expect(picker.getByRole('button', { name: 'Change' })).toHaveAccessibleDescription('Boris');
    await expect(picker.getByRole('searchbox')).toHaveCount(0);
  });

  test('student card › saving returns focus and shows the lesson under the invited card’s visibility hint', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const card = await createCard(deployment, tutor, 'Boris', null);
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/students/${card.id}`);
    const opener = page.getByRole('button', { name: 'Schedule a lesson' });
    await opener.click();
    await page.getByLabel('Date', { exact: true }).fill(tomorrow);
    await page.getByLabel('Start time').fill('09:00');

    await page.getByRole('button', { name: 'Create lesson', exact: true }).click();

    await expect(opener).toBeFocused();
    const next = page.getByRole('region', { name: 'Next lessons', exact: true });
    await expect(
      next.getByText(
        'The student has no account yet. Only you see these lessons; they open to the student once their email is confirmed.',
        { exact: true },
      ),
    ).toBeVisible();
    await expect(next.getByRole('link')).toHaveText(/09:00–10:00.*Lesson.*Boris/);
    await expect(page.getByRole('button', { name: 'Issue assignment' })).toHaveCount(0);
  });

  test('student card › Lessons lists the history and Schedule a lesson preselects the card', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    const oneOff = { relationship_id: cardId, title: 'Lesson', date: tomorrow, duration_minutes: 60 };
    await scheduleLessons(deployment, pavel, { ...oneOff, start: '10:00' });
    const [later] = await scheduleLessonsWithIds(deployment, pavel, { ...oneOff, start: '12:00' });
    if (later === undefined) {
      throw new Error('no lesson was scheduled');
    }
    await cancelThisLesson(deployment, pavel, later.id);
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${cardId}?tab=lessons`);
    const opener = page.getByRole('button', { name: 'Schedule a lesson' });
    await opener.click();
    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeFocused();
    const dialog = page.getByRole('main');
    await dialog.getByLabel('Date', { exact: true }).fill(addDays(tomorrow, 1));
    await dialog.getByLabel('Start time').fill('09:00');

    await dialog.getByRole('button', { name: 'Create lesson', exact: true }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'New lesson' })).toBeHidden();
    await expect(opener).toBeFocused();
    const history = page.getByRole('list', { name: 'Lessons', exact: true }).getByRole('listitem');
    await expect(history).toHaveText([
      /09:00–10:00.*Lesson.*Boris$/,
      /12:00–13:00.*Lesson.*Boris.*Cancelled/,
      /10:00–11:00.*Lesson.*Boris$/,
    ]);
  });

  test('student card › Show more in Lessons moves focus to the first new lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await scheduleLessons(deployment, pavel, {
      relationship_id: cardId,
      title: 'Lesson',
      date: tomorrow,
      start: '10:00',
      duration_minutes: 60,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      count: 31,
    });
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${cardId}?tab=lessons`);

    await page.getByRole('button', { name: 'Show more' }).click();

    const history = page.getByRole('list', { name: 'Lessons', exact: true }).getByRole('listitem');
    await expect(history).toHaveCount(31);
    await expect(history.nth(30).getByRole('link')).toBeFocused();
  });

  test('student card › Show more for a card removed meanwhile shows that the student is no longer on the list', async ({
    page,
    deployment,
    control,
    diagnostics,
    socketSlots,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await scheduleLessons(deployment, pavel, {
      relationship_id: card.id,
      title: 'Lesson',
      date: tomorrow,
      start: '10:00',
      duration_minutes: 60,
      weekdays: [1, 2, 3, 4, 5, 6, 7],
      count: 31,
    });
    const cursor = await secondPageCursor(deployment, pavel, card.id);
    diagnostics.expectFailure({
      method: 'GET',
      path: `/api/v1/students/${card.id}/lessons?cursor=${encodeURIComponent(cursor)}`,
      status: 404,
    });
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/students/${card.id}`, status: 404 });
    await socketSlots.keepPageSocketsOff(pavel);
    await signInThroughTheApi(page, pavel);
    const refusedReads = refusedApiReads(page);
    await page.goto(`/students/${card.id}?tab=lessons`);
    const showMore = page.getByRole('button', { name: 'Show more' });
    await showMore.waitFor();
    await removeStudent(deployment, pavel, card.id);

    await showMore.press('Enter');

    await expect(page.getByRole('status').filter({ hasText: 'This student is no longer on your list.' })).toBeFocused();
    await expect(page.getByRole('main').getByRole('link', { name: 'All students' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    await expect(page.getByRole('list', { name: 'Lessons', exact: true })).toHaveCount(0);
    expect
      .soft([...refusedReads].sort())
      .toEqual([`GET 404 /api/v1/students/${card.id}`, `GET 404 /api/v1/students/${card.id}/lessons?cursor`].sort());
    await socketSlots.expectPageSocketsRefused();
    await stopReconnectsBeforeTeardown(page);
    await socketSlots.expectPageSocketsRefused();
    await diagnostics.finishHttpPhase();
    await diagnostics.closeContext(page.context());
    expect(page.isClosed()).toBe(true);
    expect(refusedReads.length).toBe(2);
  });

  test('student card › the only next lesson cancelled elsewhere while focused moves focus to the page heading', async ({
    page,
    deployment,
    control,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    const [lesson] = await scheduleLessonsWithIds(deployment, pavel, {
      relationship_id: cardId,
      title: 'Lesson',
      date: tomorrow,
      start: '10:00',
      duration_minutes: 60,
    });
    if (lesson === undefined) {
      throw new Error('no lesson was scheduled');
    }
    await signInThroughTheApi(page, pavel);
    const traffic = trafficAfterReady(page, [`/api/v1/students/${cardId}`]);
    await traffic.initialize();
    await page.goto(`/students/${cardId}`);
    await expectRefetchedAfterTheSocketIsReady(traffic);
    await page.getByRole('list', { name: 'Next lessons', exact: true }).getByRole('link').focus();

    await cancelThisLesson(deployment, pavel, lesson.id);

    await expect(page.getByRole('main').getByText('No lessons scheduled.')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Boris' })).toBeFocused();
  });

  test('students › a row shows the student’s next lesson', async ({ page, deployment, control }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await scheduleLessons(deployment, pavel, {
      relationship_id: cardId,
      title: 'Lesson',
      date: tomorrow,
      start: '10:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, pavel);

    await page.goto('/students');

    await expect(tableRows(page, 'Active').filter({ hasText: 'Boris' })).toContainText(/Next lesson.*10:00–11:00/);
  });

  test('students › a new student with the email of an active student is refused with a link to that card', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/students', status: 409 });
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    await page.getByRole('button', { name: 'Add student' }).click();
    const form = page.getByRole('dialog', { name: 'New student' });
    await form.getByLabel('Name').fill('Boris again');
    await form.getByLabel('Email (optional)').fill(student.email);
    await form.getByRole('button', { name: 'Create invitation' }).click();
    await expect(form.getByRole('alert')).toHaveText('A student with this email already exists.');

    await form.getByRole('link', { name: 'Open the card of this student' }).click();

    await expect(page).toHaveURL(`/students/${cardId}`);
  });

  test('students › the Invited tab lives in the address and Show more loads the remaining invitations', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await seedInvitedCards(deployment, pavel, 31);
    await signInThroughTheApi(page, pavel);
    await page.goto('/students?state=invited');
    await expect(
      page.getByRole('navigation', { name: 'Student lists' }).getByRole('link', { name: /^Invited( \d+)?$/ }),
    ).toHaveAttribute('aria-current', 'page');
    const rows = tableRows(page, 'Invited');
    await expect(rows).toHaveCount(30);

    await page.getByRole('button', { name: 'Show more' }).click();

    await expect(rows).toHaveCount(31);
    await expect(rows.nth(30).getByRole('link')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Show more' })).toHaveCount(0);
    const names = await rows.getByText(/^Invited \d{2}$/).allTextContents();
    expect(new Set(names)).toEqual(
      new Set(Array.from({ length: 31 }, (_, index) => `Invited ${String(index + 1).padStart(2, '0')}`)),
    );
  });

  test('students › Back after a chip toggle restores the list without it', async ({ page, deployment }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    await seedActiveStudent(deployment, pavel, 'Vera Active');
    await signInThroughTheApi(page, pavel);
    await openStudentListForFiltering(page, '/students?state=invited');
    await page.getByRole('link', { name: /^Active( \d+)?$/ }).click();
    await expect(tableRows(page, 'Active').getByRole('link', { name: /Vera Active/ })).toBeVisible();
    await page.getByRole('button', { name: 'Has open work' }).click();
    await expect(page).toHaveURL('/students?state=active&open_work=1');
    await expect(page.getByText('Nobody matches the filters.', { exact: true })).toBeVisible();

    await page.goBack();

    await expect(page).toHaveURL('/students?state=active');
    await expect(page.getByRole('link', { name: /Vera Active/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Has open work' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('students › Back while the card is still loading commits the student list at the address change', async ({
    page,
    deployment,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, pavel, 'Boris');
    await signInThroughTheApi(page, pavel);
    await page.goto('/students');
    await expect(page.getByRole('heading', { level: 1, name: 'Students' })).toBeVisible();
    const cardRead = await holdCardRead(page, cardId);
    await tableRows(page, 'Active').getByRole('link', { name: 'Boris' }).click();
    await expect(page).toHaveURL(`/students/${cardId}`);
    await cardRead.held;
    await recordHeadingsAtPopstate(page);

    await page.goBack();
    const cardAnswer = await cardRead.release();

    await expect(page).toHaveURL('/students');
    await expect(page.getByRole('heading', { level: 1, name: 'Students' })).toBeVisible();
    expect(await headingsAtPopstate(page)).toEqual(['Students']);
    expect(cardAnswer.status()).toBe(200);
    expect(cardRead.sent()).toBe(1);
  });

  test.describe('Pavel with one empty group, shared by the tests below', () => {
    test.describe.configure({ mode: 'default' });

    test('students › Enter in the search field keeps focus on the field and an empty search keeps Add student', async ({
      page,
      pavelAndAGroup: { pavel },
    }) => {
      await signInThroughTheApi(page, pavel);
      await openStudentListForFiltering(page);
      const field = page.getByLabel('Name or email');
      await field.fill('nobody');

      await field.press('Enter');

      await expect(page).toHaveURL('/students?state=active&q=nobody');
      await expect(page.getByText('Nobody matches the search.')).toBeVisible();
      await expect(field).toBeFocused();
      await expect(field).toHaveValue('nobody');
      await expect(page.getByRole('button', { name: 'Add student' })).toBeVisible();
    });

    test('students › choosing a group applies it and keeps focus on the choice', async ({
      page,
      pavelAndAGroup: { pavel, groupId },
    }) => {
      await signInThroughTheApi(page, pavel);
      await openStudentListForFiltering(page);
      const search = page.getByRole('search', { name: 'Search students' });
      const group = search.getByLabel('Group', { exact: true });
      await group.focus();

      await group.selectOption({ label: 'Evening algebra' });

      await expect(page).toHaveURL(`/students?state=active&group=${groupId}`);
      await expect(group).toBeFocused();
      await expect(group).toHaveValue(groupId);
      await expect(search.getByRole('button', { name: 'Reset filters', exact: true })).toBeVisible();
    });

    test('students › Reset is absent while no search or filter applies', async ({
      page,
      pavelAndAGroup: { pavel },
    }) => {
      await signInThroughTheApi(page, pavel);

      await page.goto('/students');

      const search = page.getByRole('search', { name: 'Search students' });
      await expect(search.getByLabel('Name or email')).toBeVisible();
      await expect(search.getByRole('button', { name: 'Has open work', exact: true })).toBeVisible();
      await expect(search.getByRole('button', { name: 'Reset filters', exact: true })).toHaveCount(0);
    });

    test('students › Reset clears the search and filters and focuses the search field', async ({
      page,
      pavelAndAGroup: { pavel, groupId },
    }) => {
      await signInThroughTheApi(page, pavel);
      await openStudentListForFiltering(page, `/students?state=active&group=${groupId}&q=vera&open_work=1`);
      const search = page.getByRole('search', { name: 'Search students' });
      await search.getByRole('button', { name: 'Reset filters', exact: true }).waitFor();

      await search.getByRole('button', { name: 'Reset filters', exact: true }).click();

      await expect(page).toHaveURL('/students?state=active');
      await expect(search.getByLabel('Name or email')).toBeFocused();
      await expect(search.getByLabel('Name or email')).toHaveValue('');
      await expect(search.getByLabel('Group', { exact: true })).toHaveValue('');
      await expect(search.getByRole('button', { name: 'Has open work', exact: true })).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(search.getByRole('button', { name: 'Reset filters', exact: true })).toHaveCount(0);
    });

    test('students › the clear button empties the field, keeps focus in it and then hides', async ({
      page,
      pavelAndAGroup: { pavel },
    }) => {
      await signInThroughTheApi(page, pavel);
      await openStudentListForFiltering(page);
      const search = page.getByRole('search', { name: 'Search students' });
      const field = search.getByLabel('Name or email');
      await field.fill('nobody');
      await page.waitForURL('/students?state=active&q=nobody');
      await page.getByText('Nobody matches the search.', { exact: true }).waitFor();
      await search.getByLabel('Group', { exact: true }).waitFor();
      await page.evaluate(() => document.fonts.ready.then(() => true));
      const clear = search.getByRole('button', { name: 'Clear the search', exact: true });
      const delivery = await clear.evaluateHandle((button) => {
        const event = { clicked: false };
        button.addEventListener(
          'click',
          () => {
            event.clicked = true;
          },
          { once: true },
        );
        return event;
      });

      await clear.click();

      expect(await delivery.evaluate((event) => event.clicked)).toBe(true);
      await delivery.dispose();
      await expect(field).toHaveValue('');
      await expect(field).toBeFocused();
      await expect(search.getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
      await expect(page).toHaveURL('/students?state=active');
    });

    test('students › a malformed group in the address is not available and links to all groups', async ({
      page,
      diagnostics,
      pavelAndAGroup: { pavel },
    }) => {
      diagnostics.expectFailure({
        method: 'GET',
        path: '/api/v1/students?state=active&summary=1&group=not-a-group',
        status: 422,
      });
      await signInThroughTheApi(page, pavel);

      await page.goto('/students?group=not-a-group');

      await expect(page.getByText('This group is not available.')).toBeVisible();
      await expect(page.getByRole('main').getByRole('link', { name: 'All groups' })).toHaveAttribute(
        'href',
        '/students?state=active',
      );
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    });

    test('students › an over-long search in the address is explained and links to the list without it', async ({
      page,
      diagnostics,
      pavelAndAGroup: { pavel },
    }) => {
      const longSearch = 'a'.repeat(255);
      diagnostics.expectFailure({
        method: 'GET',
        path: `/api/v1/students?state=active&summary=1&q=${longSearch}`,
        status: 422,
      });
      await signInThroughTheApi(page, pavel);

      await page.goto(`/students?q=${longSearch}`);

      await expect(page.getByText('This search cannot be used. A search holds at most 254 characters.')).toBeVisible();
      await expect(page.getByRole('link', { name: 'Show the list without the search' })).toHaveAttribute(
        'href',
        '/students?state=active',
      );
      await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
    });
  });

  test('students › a card that changed meanwhile shows its current name and keeps the notes typed before it', async ({
    socketSlots,
    page,
    deployment,
    diagnostics,
  }) => {
    const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const boris = newTestAccount('Boris', 'student');
    const card = await createCard(deployment, pavel, 'Boris', boris.email);
    diagnostics.expectFailure({ method: 'DELETE', path: `/api/v1/students/${card.id}`, status: 409 });
    await socketSlots.keepPageSocketsOff(pavel);
    let releaseNotes = (): void => undefined;
    const notesHeld = new Promise<void>((resolve) => {
      releaseNotes = resolve;
    });
    await page.route(`**/api/v1/students/${card.id}`, async (route) => {
      if (route.request().method() === 'PATCH') {
        await notesHeld;
      }
      await route.fallback();
    });
    await signInThroughTheApi(page, pavel);
    await page.goto(`/students/${card.id}`);
    const notes = page.getByRole('form', { name: 'Notes' }).getByLabel('Notes');
    await notes.fill('Typed before: prefers evenings.');
    const renamed = await callApi(deployment, await accessToken(deployment, pavel), 'PATCH', `/students/${card.id}`, {
      display_name: 'Boris Petrov',
    });
    expect(renamed.status).toBe(200);
    await signUpOnInvitation(deployment, card.link, boris, 'en');
    await chooseFromPageMenu(page, 'Card actions', 'Withdraw invitation');

    await page
      .getByRole('dialog', { name: 'Withdraw the invitation?' })
      .getByRole('button', { name: 'Withdraw invitation', exact: true })
      .click();
    const changedNotice = page
      .getByRole('status')
      .filter({ hasText: 'This card changed in the meantime. Its current state is shown below.' });
    await changedNotice.waitFor();
    const noticeFocused = await page
      .waitForFunction(
        (text) => document.activeElement?.textContent.includes(text) === true,
        'This card changed in the meantime.',
      )
      .then(
        () => true,
        () => false,
      );
    const notesWhileHeld = await notes.inputValue();
    const notesSaved = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && response.url().endsWith(`/students/${card.id}`),
    );
    releaseNotes();
    const savedStatus = (await notesSaved).status();

    expect(noticeFocused).toBe(true);
    expect(notesWhileHeld).toBe('Typed before: prefers evenings.');
    expect(savedStatus).toBe(200);
    expect(await storedNotes(deployment, pavel, card.id)).toBe('Typed before: prefers evenings.');
    await expect(page.getByRole('heading', { level: 1, name: 'Boris Petrov' })).toBeVisible();
    await expect(notes).toHaveValue('Typed before: prefers evenings.');
    await chooseFromPageMenu(page, 'Card actions', 'Name and email…');
    await expect(page.getByRole('form', { name: 'Name and email' }).getByLabel('Name', { exact: true })).toHaveValue(
      'Boris Petrov',
    );
  });
});

async function layoutBox(
  locator: Locator,
): Promise<{ readonly y: number; readonly height: number; readonly width: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return box;
}

test.describe('the open assignments column', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test('shows each student’s open work in a column, and under the name with the groups on a phone below stacked filters', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
    await seedActiveStudent(deployment, tutor, 'Oleg Student', 'en');
    await createGroup(deployment, tutor, 'Evening group', [cardId]);
    const template = await createPastSimpleTemplate(deployment, tutor);
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    await signInThroughTheApi(page, tutor);
    await page.goto('/students');
    const vera = page.getByRole('row', { name: /Vera Student/ });
    await vera.waitFor();

    const wide = {
      header: await page.getByRole('columnheader', { name: 'Open work' }).isVisible(),
      vera: (await vera.getByRole('cell').nth(1).innerText()).trim(),
      oleg: (
        await page
          .getByRole('row', { name: /Oleg Student/ })
          .getByRole('cell')
          .nth(1)
          .innerText()
      ).trim(),
    };
    await page.setViewportSize({ width: 360, height: 780 });

    expect(wide).toEqual({ header: true, vera: '1', oleg: '0' });
    await expect(vera.getByText('Open assignments: 1')).toBeVisible();
    await expect(page.getByRole('columnheader', { name: 'Open work' })).toBeHidden();
    await expect(page.getByRole('columnheader', { name: 'Messages' })).toBeHidden();
    await expect(vera.getByRole('rowheader').getByText('Evening group')).toBeVisible();
    expect((await vera.getByRole('link', { name: 'Vera Student' }).boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(
      44,
    );
    await expect(page.getByRole('table', { name: 'Active', exact: true }).getByRole('columnheader')).toHaveText([
      'Student',
      'Next lesson',
    ]);
    const search = await layoutBox(page.getByRole('searchbox', { name: 'Name or email' }));
    const group = await layoutBox(page.getByRole('combobox', { name: 'Group' }));
    const chips = await layoutBox(page.getByRole('group', { name: 'Filters' }));
    expect(group.y).toBeGreaterThanOrEqual(search.y + search.height);
    expect(chips.y).toBeGreaterThanOrEqual(group.y + group.height);
    expect(Math.abs(group.width - search.width)).toBeLessThanOrEqual(1);
  });
});

async function joinedLessonOf(
  deployment: Deployment,
  tutor: TestAccount,
  cardId: string,
  now: number,
  title: string,
): Promise<string> {
  const start = now + 5 * 60_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    relationship_id: cardId,
    title,
    date: localDate(start, 'Europe/Moscow'),
    start: new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Moscow',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).format(start),
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('the lesson was not scheduled');
  const joined = await callApi(deployment, await accessToken(deployment, tutor), 'POST', `/lessons/${lesson.id}/join`);
  if (joined.status !== 200) throw new Error('the tutor could not join through the API');
  return lesson.id;
}

async function chevronInsideSelect(page: Page): Promise<boolean> {
  return page.locator('[data-part="group-select"]').evaluate((wrapper) => {
    const select = wrapper.querySelector('select');
    const chevron = wrapper.querySelector('svg');
    if (select === null || chevron === null) throw new Error('the group choice has no select or chevron');
    const field = select.getBoundingClientRect();
    const icon = chevron.getBoundingClientRect();
    return (
      icon.width > 0 &&
      icon.left >= field.left &&
      icon.right <= field.right - 1 &&
      icon.top >= field.top &&
      icon.bottom <= field.bottom
    );
  });
}

test.describe('the redesigned Students list', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test('students › Open lesson in a live lesson’s row goes to the lesson page without joining', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Live Student', 'en');
    const lessonId = await joinedLessonOf(deployment, tutor, cardId, await control.now(), 'Live lesson');
    await signInThroughTheApi(page, tutor);
    await page.goto('/students');
    const cell = page
      .getByRole('row', { name: /Live Student/ })
      .getByRole('cell')
      .first();
    await cell.getByRole('link', { name: 'Open lesson' }).waitFor();
    const joins: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/join')) joins.push(request.url());
    });

    await cell.getByRole('link', { name: 'Open lesson' }).click();

    await expect(page).toHaveURL(`/lessons/${lessonId}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(joins).toEqual([]);
  });

  test('students › a live lesson’s row shows its time beside Live now', async ({ page, deployment, control }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Live Student', 'en');
    await joinedLessonOf(deployment, tutor, cardId, await control.now(), 'Live lesson');
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    const cell = page
      .getByRole('row', { name: /Live Student/ })
      .getByRole('cell')
      .first();
    await expect(cell).toContainText('Live now');
    await expect(cell).toContainText(/\d{2}:\d{2}–\d{2}:\d{2}/);
  });

  test('students › a live lesson’s row fits a 360 px phone with Открыть урок inside its cell', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор', 'ru');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Живой Ученик', 'ru');
    await joinedLessonOf(deployment, tutor, cardId, await control.now(), 'Живой урок');
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 360, height: 780 });

    await page.goto('/students');

    const cell = page
      .getByRole('row', { name: /Живой Ученик/ })
      .getByRole('cell')
      .first();
    const open = cell.getByRole('link', { name: 'Открыть урок' });
    await expect(open).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    const fits = await cell.evaluate((element) => {
      const link = element.querySelector('[data-part="open-lesson"]');
      if (link === null) throw new Error('the live row has no Open lesson link');
      const box = element.getBoundingClientRect();
      const button = link.getBoundingClientRect();
      return {
        sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        inside: button.left >= box.left && button.right <= box.right && button.bottom <= box.bottom,
        tall: button.height >= 44,
      };
    });
    expect(fits).toEqual({ sideways: false, inside: true, tall: true });
  });

  test('students › Has open work lists only the card with open work', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Busy Student', 'en');
    await seedActiveStudent(deployment, tutor, 'Idle Student', 'en');
    const template = await createPastSimpleTemplate(deployment, tutor);
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    await signInThroughTheApi(page, tutor);
    await openStudentListForFiltering(page);
    await expect(tableRows(page, 'Active')).toHaveCount(2);

    await page.getByRole('button', { name: 'Has open work' }).click();

    await expect(page).toHaveURL('/students?state=active&open_work=1');
    await expect(tableRows(page, 'Active')).toHaveCount(1);
    await expect(tableRows(page, 'Active').getByRole('link', { name: 'Busy Student' })).toBeVisible();
  });

  test('students › No lesson on Invited shows only the card with an empty lesson cell', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const busy = await createCard(deployment, tutor, 'Scheduled Student', null);
    await createCard(deployment, tutor, 'Free Student', null);
    await scheduleLessons(deployment, tutor, {
      relationship_id: busy.id,
      title: 'Lesson',
      date: addDays(localDate(await control.now(), 'Europe/Moscow'), 1),
      start: '12:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, tutor);
    await openStudentListForFiltering(page, '/students?state=invited');
    const rows = tableRows(page, 'Invited');
    await rows.getByRole('link', { name: 'Scheduled Student' }).waitFor();
    const filter = page.getByRole('button', { name: 'No lesson', exact: true });

    await filter.click();

    await expect(filter).toHaveAttribute('aria-pressed', 'true');
    await expect(rows).toHaveCount(1);
    await expect(rows.getByRole('link', { name: 'Free Student' })).toBeVisible();
    await expect(rows.getByRole('cell', { name: 'No lesson scheduled', exact: true })).toBeVisible();
  });

  test('students › a reload keeps the No lesson filter', async ({ page, deployment, control }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Scheduled Student', 'en');
    await seedActiveStudent(deployment, tutor, 'Free Student', 'en');
    const tomorrow = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await scheduleLessons(deployment, tutor, {
      relationship_id: cardId,
      title: 'Lesson',
      date: tomorrow,
      start: '12:00',
      duration_minutes: 60,
    });
    await signInThroughTheApi(page, tutor);
    await page.goto('/students?state=active&no_lesson=1');
    await tableRows(page, 'Active').getByRole('link', { name: 'Free Student' }).waitFor();

    await page.reload();

    await expect(tableRows(page, 'Active')).toHaveCount(1);
    await expect(tableRows(page, 'Active').getByRole('link', { name: 'Free Student' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'No lesson' })).toHaveAttribute('aria-pressed', 'true');
  });

  test('students › the tabs show each tab’s total', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await seedActiveStudent(deployment, tutor, 'First Student', 'en');
    await seedActiveStudent(deployment, tutor, 'Second Student', 'en');
    await createCard(deployment, tutor, 'Invited Student', null);
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    const tabs = page.getByRole('navigation', { name: 'Student lists' }).getByRole('link');
    await expect(tabs).toHaveText(['Active 2', 'Invited 1', 'Ended 0']);
  });

  test('students › the Messages cell shows the last message time and the unread count', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Chatty Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await postMessage(deployment, student, channel, 'Hello', null);
    await postMessage(deployment, student, channel, 'Are you there?', null);
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    const messages = page
      .getByRole('row', { name: /Chatty Student/ })
      .getByRole('cell')
      .last();
    await expect(messages.locator('time')).toHaveCount(1);
    await expect(messages.getByText('Unread: 2', { exact: true })).toHaveCount(1);
    await expect(messages.locator('[data-part="unread"] [aria-hidden="true"]')).toHaveText('2');
  });

  test('students › a hand-edited open_work value shows the unusable-filter notice', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    diagnostics.expectFailure({
      method: 'GET',
      path: '/api/v1/students?state=active&summary=1&open_work=2',
      status: 422,
    });
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await seedActiveStudent(deployment, tutor, 'Any Student', 'en');
    await signInThroughTheApi(page, tutor);

    await page.goto('/students?state=active&open_work=2');

    await expect(page.getByText('This filter cannot be used.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Show the list without filters' })).toHaveAttribute(
      'href',
      '/students?state=active',
    );
  });

  for (const theme of ['light', 'dark'] as const) {
    test(`students › the All groups chevron stays inside the field at every width in the ${theme} theme`, async ({
      page,
      deployment,
    }) => {
      const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
      const { cardId } = await seedActiveStudent(deployment, tutor, 'Grouped Student', 'en');
      await createGroup(deployment, tutor, 'Evening group', [cardId]);
      const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
      if (saved.status !== 200) throw new Error('the theme was not saved');
      await signInThroughTheApi(page, tutor);
      await page.goto('/students');
      await page.getByRole('combobox', { name: 'Group' }).waitFor();

      const inside: Record<string, boolean> = {};
      for (const width of [1440, 1024, 800, 360]) {
        await page.setViewportSize({ width, height: 900 });
        inside[String(width)] = await chevronInsideSelect(page);
      }

      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      expect(inside).toEqual({ '1440': true, '1024': true, '800': true, '360': true });
    });
  }
});

test.describe('the redesigned student card', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1440, height: 900 }, colorScheme: 'light' });

  test('student card › the lesson tile reads Live now with its time during a live lesson', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Live Student', 'en');
    await joinedLessonOf(deployment, tutor, cardId, await control.now(), 'Live lesson');
    await signInThroughTheApi(page, tutor);

    await page.goto(`/students/${cardId}`);

    const tile = page.getByRole('region', { name: 'Lesson', exact: true });
    await expect(tile).toContainText('Live now');
    await expect(tile).toContainText(/\d{2}:\d{2}–\d{2}:\d{2}/);
  });

  test('student card › Open lesson goes to the lesson page without a join request', async ({
    page,
    deployment,
    control,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Live Student', 'en');
    const lessonId = await joinedLessonOf(deployment, tutor, cardId, await control.now(), 'Live lesson');
    await signInThroughTheApi(page, tutor);
    await page.goto(`/students/${cardId}`);
    const open = page.getByRole('region', { name: 'Lesson', exact: true }).getByRole('link', { name: 'Open lesson' });
    await open.waitFor();
    const joins: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/join')) joins.push(request.url());
    });

    await open.click();

    await expect(page).toHaveURL(`/lessons/${lessonId}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(joins).toEqual([]);
  });

  test('student card › the work tile counts open work and work needing checking', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Busy Student', 'en');
    const template = await createPastSimpleTemplate(deployment, tutor);
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    await submitThroughTheApi(deployment, student, await onlySubmission(deployment, student));
    await issueThroughTheApi(deployment, tutor, template, { relationship_id: cardId });
    await signInThroughTheApi(page, tutor);

    await page.goto(`/students/${cardId}`);

    await expect(page.getByRole('region', { name: 'Assignments', exact: true })).toContainText(
      'Open: 2, needs checking: 1',
    );
  });

  test('student card › at 360 px coming back from Issue assignment without saving focuses Card actions', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Phone Student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/students/${cardId}`);
    await page.getByRole('button', { name: 'Card actions' }).click();
    await page.getByRole('button', { name: 'Issue assignment', exact: true }).click();
    await page.getByRole('heading', { level: 1, name: 'Issue assignment' }).waitFor();

    await page.getByRole('main').getByRole('button', { name: 'Cancel', exact: true }).click();

    await expect(page).toHaveURL(`/students/${cardId}`);
    await expect(page.getByRole('button', { name: 'Card actions' })).toBeFocused();
  });

  test('student card › the icon-only Messages link opens this student’s chat from the keyboard', async ({
    browserName,
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Chat Student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`/students/${cardId}`);
    const chat = page.getByRole('main').getByRole('link', { name: 'Messages', exact: true });
    await expect(chat).toBeVisible();
    await page.getByRole('heading', { level: 1, name: 'Chat Student', exact: true }).focus();
    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
    await expect(chat).toBeFocused();
    const hint = page.locator('[data-tooltip]').filter({ hasText: /^Messages$/ });
    await expect(hint).toBeVisible();
    const label = await chat.textContent();
    const icons = await chat.locator('svg[data-outline-icon]').count();

    await page.keyboard.press('Enter');

    expect(label).toBe('');
    expect(icons).toBe(1);
    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Chat Student', exact: true })).toBeVisible();
  });

  test('student card › at 360 px Messages from Card actions opens the chat', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Chat Student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/students/${cardId}`);
    await page.getByRole('button', { name: 'Card actions' }).click();

    await page.getByRole('button', { name: 'Messages', exact: true }).click();

    await expect(page).toHaveURL(/\/messages\/[0-9a-f-]+$/);
    await expect(page.getByRole('heading', { level: 2, name: 'Chat Student', exact: true })).toBeVisible();
  });

  test('student card › browser Back from a chat opened from Card actions focuses the card heading', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Chat Student', 'en');
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 360, height: 780 });
    await page.goto(`/students/${cardId}`);
    await page.getByRole('button', { name: 'Card actions' }).click();
    await page.getByRole('button', { name: 'Messages', exact: true }).click();
    await page.waitForURL(/\/messages\//);

    await page.goBack();

    await expect(page.getByRole('heading', { level: 1, name: 'Chat Student' })).toBeFocused();
  });

  test('student card › the Students page requests block reads New requests with its count', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await seedJoinRequests(deployment, tutor, 2);
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    await expect(page.getByRole('heading', { level: 2, name: 'New requests · 2' })).toBeVisible();
  });
});

async function tutorWithAGroup(deployment: Deployment): Promise<TestAccount> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Вера Студентова', 'ru');
  await createGroup(deployment, tutor, 'Вечерняя группа', [cardId]);
  return tutor;
}

test.describe('the Students controls', () => {
  test.use({ locale: 'ru-RU', colorScheme: 'light' });

  for (const width of [1024, 1280, 1440]) {
    test(`students › at ${String(width)} px the tabs sit above one row of search, group and chips`, async ({
      page,
      deployment,
    }) => {
      const tutor = await tutorWithAGroup(deployment);
      await signInThroughTheApi(page, tutor);
      await page.setViewportSize({ width, height: 900 });

      await page.goto('/students');

      const controls = page.getByRole('search', { name: 'Поиск учеников' });
      await expect(controls.getByRole('combobox', { name: 'Группа' })).toBeVisible();
      const tabs = await page.getByRole('navigation', { name: 'Списки учеников' }).boundingBox();
      const search = await page.getByRole('searchbox', { name: 'Имя или email' }).boundingBox();
      const group = await controls.getByRole('combobox', { name: 'Группа' }).boundingBox();
      const chips = await controls.getByRole('group', { name: 'Фильтры' }).boundingBox();
      if (tabs === null || search === null || group === null || chips === null) {
        throw new Error('a Students control has no layout box');
      }
      expect(search.y).toBeGreaterThanOrEqual(tabs.y + tabs.height);
      expect(Math.abs(search.x - tabs.x)).toBeLessThanOrEqual(1);
      expect(search.width).toBeGreaterThanOrEqual(240);
      expect(Math.abs(group.y + group.height - (search.y + search.height))).toBeLessThanOrEqual(1);
      expect(Math.abs(chips.y + chips.height - (search.y + search.height))).toBeLessThanOrEqual(1);
      expect(chips.x + chips.width).toBeLessThanOrEqual(tabs.x + tabs.width + 1);
    });
  }

  test('students › at 360 px the list tabs stay on one line', async ({ page, deployment }) => {
    const tutor = await tutorWithAGroup(deployment);
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize({ width: 360, height: 780 });

    await page.goto('/students');

    const tabs = page.getByRole('navigation', { name: 'Списки учеников' }).getByRole('link');
    await expect(tabs).toHaveCount(3);
    const tops = await tabs.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
  });
});
