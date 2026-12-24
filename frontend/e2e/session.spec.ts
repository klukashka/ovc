import type { Locator, Page, Response } from '@playwright/test';

import { newTestAccount, pageLoaded, pageSettled, registerTutor, signInThroughTheApi } from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser, type PageDiagnostics } from './fixtures.ts';
import { knownPreferenceKeys } from './preferences.ts';
import {
  accessTokenExpiredWithinSocketGrace,
  expectRefetchedAfterTheSocketIsReady,
  expectReadyForNavigation,
  todayQueryPaths,
  trafficAfterReady,
} from './realtime.ts';
import { seedActiveStudent } from './tutoring.ts';
import { holdThePageModule, type HeldPageModule } from './held-module.ts';

test.use({ locale: 'ru-RU' });

async function signInThroughTheForm(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/login');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await answered;
}

async function signOutThroughTheMenu(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Меню аккаунта/ }).click();
  await page.getByRole('button', { name: 'Выйти' }).click();
}

function authResponses(page: Page): Response[] {
  const seen: Response[] = [];
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;
    if (
      path.startsWith('/api/v1/auth/') &&
      !(response.request().method() === 'GET' && path === '/api/v1/auth/external')
    ) {
      seen.push(response);
    }
  });
  return seen;
}

function summary(responses: readonly Response[]): string[] {
  return responses.map((response) => `${new URL(response.url()).pathname} ${String(response.status())}`);
}

async function browserStorage(page: Page): Promise<{ local: string[]; session: number; cookie: string }> {
  return page.evaluate(() => ({
    local: Object.keys(globalThis.localStorage).sort(),
    session: globalThis.sessionStorage.length,
    cookie: globalThis.document.cookie,
  }));
}

test('a blocked account is signed out and told it is blocked when it signs in again', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const blocked = await seedVerifiedUser(deployment, 'Заблокированный репетитор');
  await page.goto('/login');
  const ready = trafficAfterReady(page, todayQueryPaths);
  await ready.initialize();
  await signInThroughTheForm(page, blocked.email, blocked.password);
  await expect(page).toHaveURL('/today');
  await expectReadyForNavigation(page, ready);
  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/refresh', status: 401 });
  deployment.administer(['users', 'block', blocked.email]);
  await expect(page.getByRole('status')).toHaveText('Вы вышли из аккаунта на этом устройстве');
  await expect(page).toHaveURL('/login');
  await diagnostics.finishHttpPhase();
  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/login', status: 403 });

  await signInThroughTheForm(page, blocked.email, blocked.password);

  await expect(page.getByText('Этот аккаунт заблокирован.')).toBeVisible();
  await expect(page).toHaveURL('/login');
  await diagnostics.finishHttpPhase();
});

test('pilot-4 › step 8 anonymous redirect', async ({ page, request }) => {
  await page.goto('/schedule?week=3');

  const me = await request.get('/api/v1/users/me');

  await expect(page).toHaveURL('/login?next=%2Fschedule%3Fweek%3D3');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  expect(me.status()).toBe(401);
  expect(await me.json()).toMatchObject({ error: { code: 'unauthenticated' } });
});

test('signing in follows next, signing out returns to sign-in that a reload keeps, and only known preferences are stored', async ({
  page,
  tutor,
}) => {
  await page.goto('/schedule?week=3');
  const calendar = trafficAfterReady(page, ['/api/v1/calendar']);
  await calendar.initialize();
  await signInThroughTheForm(page, tutor.email, tutor.password);
  await expect(page.getByRole('heading', { level: 1, name: 'Расписание' })).toBeVisible();
  await expectReadyForNavigation(page, calendar);
  const signedInUrl = page.url();
  const signedInStorage = await browserStorage(page);
  await signOutThroughTheMenu(page);
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  await pageSettled(page);

  await page.reload();

  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  expect(new URL(signedInUrl).pathname + new URL(signedInUrl).search).toBe('/schedule?week=3');
  for (const storage of [signedInStorage, await browserStorage(page)]) {
    expect(knownPreferenceKeys).toEqual(expect.arrayContaining(storage.local));
    expect(storage.session).toBe(0);
    expect(storage.cookie).toBe('');
  }
});

test('panel preferences contain no account data', async ({ page, tutor }) => {
  await signInThroughTheApi(page, tutor);
  await page.goto('/today');
  await pageSettled(page);
  await page.getByRole('separator', { name: 'Ширина боковой панели' }).press('ArrowRight');
  await page.goto('/messages');
  await pageSettled(page);
  await page.getByRole('separator', { name: 'Ширина списка чатов' }).press('ArrowRight');
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();
  await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();

  await signOutThroughTheMenu(page);

  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  const storage = await browserStorage(page);
  expect(knownPreferenceKeys).toEqual(expect.arrayContaining(storage.local));
  expect(await page.evaluate(() => globalThis.localStorage.getItem('ovc.sidebar'))).toBe('hidden');
  const widths = await page.evaluate((): (string | null)[] => [
    localStorage.getItem('ovc.sidebarWidth'),
    localStorage.getItem('ovc.chatListWidth'),
  ]);
  expect(widths).toEqual(['224', '356']);
  for (const width of widths) expect(width).toMatch(/^[1-9][0-9]{2}$/);
  expect(storage.session).toBe(0);
  expect(storage.cookie).toBe('');
});

test('a page counts as settled only once its page module has loaded, not while its loading heading shows', async ({
  page,
}) => {
  const signInModule = await holdThePageModule(page, 'SignInPage');
  await page.goto('/login');
  await signInModule.requested;
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  const order: string[] = [];
  const settled = pageSettled(page).then(() => {
    order.push('settled');
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(1);

  order.push('released');
  signInModule.release();
  await settled;

  expect(order).toEqual(['released', 'settled']);
  await expect(page.getByLabel('Email')).toBeVisible();
});

async function heldUntilLoaded(page: Page, held: HeldPageModule, busy: Locator): Promise<readonly string[]> {
  await held.requested;
  await expect(busy).toHaveAttribute('aria-busy', 'true');
  const order: string[] = [];
  const loaded = pageLoaded(page).then(() => {
    order.push('loaded');
  });
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  order.push('released');
  held.release();
  await loaded;
  return order;
}

test('a page counts as loaded only once the texts of a section shown without its own loading state have loaded', async ({
  page,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const { cardId } = await seedActiveStudent(deployment, maria, 'Анна', 'ru');
  const homeworkTexts = await holdThePageModule(page, 'texts.en');
  await signInThroughTheApi(page, maria);
  await page.goto(`/students/${cardId}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Анна' })).toBeVisible();
  const sections = page.getByRole('navigation', { name: 'Разделы карточки' });

  const order = await heldUntilLoaded(page, homeworkTexts, sections);

  expect(order).toEqual(['released', 'loaded']);
  await expect(sections).toHaveAttribute('aria-busy', 'false');
});

test('a page counts as loaded only once the Recent updates texts have loaded', async ({ page, deployment }) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  await seedActiveStudent(deployment, maria, 'Анна', 'ru');
  await signInThroughTheApi(page, maria);
  await page.goto('/students');
  await pageSettled(page);
  const eventTexts = await holdThePageModule(page, 'recentUpdateTexts.en');
  await page.goto('/today', { waitUntil: 'commit' });
  const sideColumn = page.locator('main [data-column="aside"] > [aria-busy]');

  const order = await heldUntilLoaded(page, eventTexts, sideColumn);

  expect(order).toEqual(['released', 'loaded']);
  await expect(sideColumn).toHaveAttribute('aria-busy', 'false');
});

test('a next address on another origin is ignored after sign-in', async ({ page, tutor }) => {
  await page.goto('/login?next=%2F%2Fevil.example%2Ftoday');

  await signInThroughTheForm(page, tutor.email, tutor.password);

  await expect(page).toHaveURL('/today');
  await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeVisible();
});

async function refusalOf(page: Page, diagnostics: PageDiagnostics, email: string, password: string): Promise<string> {
  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/login', status: 401 });
  await signInThroughTheForm(page, email, password);
  const alert = page.getByRole('alert');
  await expect(alert).toBeFocused();
  await diagnostics.finishHttpPhase();
  return (await alert.textContent()) ?? '';
}

test('a wrong password and an unknown email show the same message', async ({ page, tutor, diagnostics }) => {
  await page.goto('/login');

  const wrongPassword = await refusalOf(page, diagnostics, tutor.email, 'not the right password');
  const unknownEmail = await refusalOf(page, diagnostics, newTestAccount('Nobody').email, tutor.password);

  expect([wrongPassword, unknownEmail]).toEqual(['Неверный email или пароль.', 'Неверный email или пароль.']);
  await expect(page).toHaveURL('/login');
});

test('the sixth failed sign-in within 15 minutes says when to try again', async ({ page, diagnostics }) => {
  const stranger = newTestAccount('Stranger');
  await page.goto('/login');
  for (let attempt = 0; attempt < 5; attempt += 1) {
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/login', status: 401 });
    await signInThroughTheForm(page, stranger.email, stranger.password);
    await diagnostics.finishHttpPhase();
  }

  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/login', status: 429 });
  await signInThroughTheForm(page, stranger.email, stranger.password);

  await expect(page.getByRole('alert')).toHaveText(
    /^Слишком много попыток, попробуйте через \d+ (минуту|минуты|минут)\.$/,
  );
  await diagnostics.finishHttpPhase();
});

test('a signed-in tutor opening sign-in is sent to Today', async ({ signedInPage: page }) => {
  await page.goto('/login');

  await expect(page).toHaveURL('/today');
  await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeVisible();
});

test('a signed-in tutor sees Not found in their own frame at a student address', async ({ signedInPage: page }) => {
  await page.goto('/home');

  await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Ученики' })).toBeVisible();
  await expect(page).toHaveTitle('Страница не найдена · OVC');
});

test.describe('from 768 to 1023 px', () => {
  test.use({ viewport: { width: 800, height: 1000 } });

  test('the top bar names Not found, not the student page, at a student address', async ({ signedInPage: page }) => {
    await page.goto('/home');

    await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
    await expect(page.getByRole('banner').getByText('Страница не найдена')).toBeVisible();
    await expect(page.getByRole('banner').getByText('Главная')).toHaveCount(0);
  });
});

async function expectTodayLoaded(page: Page): Promise<void> {
  const requests = page.getByRole('region', { name: 'Требует внимания' });
  await expect(requests.getByText('Ничего не требует вашего внимания')).toBeVisible();
  await expect(
    page.getByRole('region', { name: 'Пригласить ученика' }).getByText(/^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/),
  ).toBeVisible();
}

async function expectSignedIn(page: Page): Promise<void> {
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Сегодня' })).toBeVisible();
}

test('two tabs refreshing at once keep the session', async ({ signedInPage: page }) => {
  const second = await page.context().newPage();
  const firstReady = trafficAfterReady(page, todayQueryPaths);
  await firstReady.initialize();
  const secondReady = trafficAfterReady(second, todayQueryPaths);
  await secondReady.initialize();
  await Promise.all([page.goto('/today'), second.goto('/today')]);
  await Promise.all([expectSignedIn(page), expectSignedIn(second)]);
  await Promise.all([expectReadyForNavigation(page, firstReady), expectReadyForNavigation(second, secondReady)]);
  const firstResponses = authResponses(page);
  const secondResponses = authResponses(second);

  const firstReloadReady = trafficAfterReady(page, todayQueryPaths);

  await firstReloadReady.initialize();
  const secondReloadReady = trafficAfterReady(second, todayQueryPaths);
  await secondReloadReady.initialize();
  await Promise.all([page.reload(), second.reload()]);

  await Promise.all([expectSignedIn(page), expectSignedIn(second)]);
  await Promise.all([
    expectReadyForNavigation(page, firstReloadReady),
    expectReadyForNavigation(second, secondReloadReady),
  ]);
  const third = await page.context().newPage();
  const thirdReady = trafficAfterReady(third, todayQueryPaths);
  await thirdReady.initialize();
  await third.goto('/today');
  await expectSignedIn(third);
  await expectReadyForNavigation(third, thirdReady);
  const refreshes = [...summary(firstResponses), ...summary(secondResponses)];
  expect(refreshes.length).toBeGreaterThanOrEqual(2);
  expect(new Set(refreshes)).toEqual(new Set(['/api/v1/auth/refresh 200']));
});

test('an expired access token is refreshed once and the request is retried', async ({
  page,
  tutor,
  control,
  diagnostics,
}) => {
  await signInThroughTheApi(page, tutor);
  const traffic = trafficAfterReady(page, todayQueryPaths);
  await traffic.initialize();
  await page.goto('/today');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Сегодня' })).toBeVisible();
  await expectTodayLoaded(page);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  const responses = authResponses(page);
  await control.advance(accessTokenExpiredWithinSocketGrace);

  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/auth/logout', status: 401 });
  await signOutThroughTheMenu(page);

  await expect(page).toHaveURL('/login');
  expect(summary(responses)).toEqual([
    '/api/v1/auth/logout 401',
    '/api/v1/auth/refresh 200',
    '/api/v1/auth/logout 204',
  ]);
  await diagnostics.finishHttpPhase();
});

test('the access token is refreshed before it expires', async ({ page, tutor }) => {
  await page.clock.install();
  const traffic = trafficAfterReady(page, todayQueryPaths);
  await traffic.initialize();
  await signInThroughTheApi(page, tutor);
  await page.goto('/today');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Сегодня' })).toBeVisible();
  await expectReadyForNavigation(page, traffic);
  const proactive = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/refresh');
  await page.clock.fastForward('12:00');

  const refreshed = await proactive;
  expect(refreshed.status()).toBe(200);
  expect(await refreshed.finished()).toBeNull();
});

test('an unverified tutor signs in to the account language and sees the confirmation banner', async ({
  page,
  deployment,
}) => {
  const account = newTestAccount('A tutor who reads English');
  await registerTutor(deployment, account, 'en');
  await page.goto('/login');

  await signInThroughTheForm(page, account.email, account.password);

  const banner = page.getByRole('region', { name: 'Email confirmation' });
  await expect(page).toHaveURL('/today');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(banner).toContainText(account.email);
  await expect(banner.getByRole('link', { name: 'Confirm email' })).toHaveAttribute('href', '/verify-email');
  expect(await page.evaluate(() => globalThis.localStorage.getItem('ovc.language'))).toBe('en');
});

test.describe('below 768 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('signing out from the More sheet returns to sign-in and the old session is refused', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Телефонный репетитор');
    await signInThroughTheApi(page, tutor);
    const bearers = new Set<string>();
    page.on('request', (request) => {
      const bearer = request.headers().authorization;
      if (bearer !== undefined && new URL(request.url()).pathname === '/api/v1/users/me') {
        bearers.add(bearer);
      }
    });
    const ready = trafficAfterReady(page, todayQueryPaths);
    await ready.initialize();
    await page.goto('/today');
    await expectReadyForNavigation(page, ready);
    await page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('button', { name: 'Ещё' }).click();

    await page.getByRole('dialog', { name: 'Ещё' }).getByRole('button', { name: 'Выйти' }).click();

    await expect(page).toHaveURL('/login');
    await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
    expect(bearers.size).toBeGreaterThanOrEqual(1);
    for (const bearer of bearers) {
      const answer = await page.request.get('/api/v1/users/me', { headers: { Authorization: bearer } });
      expect(answer.status()).toBe(401);
    }
  });
});
