import type { Locator, Page } from '@playwright/test';

import {
  confirmationToken,
  confirmFromAnotherBrowser,
  newTestAccount,
  pageSettled,
  seedAccount,
  signInThroughTheApi,
} from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { type HeldPageModule, holdThePageModule } from './held-module.ts';
import { knownPreferenceKeys } from './preferences.ts';
import { accessToken, callApi, createCard, signUpOnInvitation } from './tutoring.ts';

test.use({ locale: 'ru-RU' });

const russianHeading = 'От расписания до проверки домашней работы';
const englishHeading = 'From scheduling to reviewing homework';
const approvedCopy = {
  ru: [
    'Для частных репетиторов',
    'Пример кабинета репетитора',
    'Как проходит занятие',
    'Меньше рутины между уроками',
    'Банк заданий',
    'Конструктор домашних работ',
    'Автопроверка тестов',
    'Расписание и напоминания',
    'Личные и групповые чаты',
    'Учёт оплат',
    'Начните с одного ученика',
    'Вопросы перед первым уроком',
    'Почему стоит выбрать OVC?',
  ],
  en: [
    'For private tutors',
    'Sample tutor dashboard',
    'How a lesson works',
    'Less admin between lessons',
    'Task bank',
    'Assignment builder',
    'Automatic grading',
    'Scheduling and reminders',
    'Private and group chats',
    'Payment tracking',
    'Start with one student',
    'Before your first lesson',
    'Why choose OVC?',
  ],
};
async function releaseAndSettle(page: Page, held: HeldPageModule): Promise<void> {
  held.release();
  await pageSettled(page);
}

async function openWelcome(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('heading', { level: 2, name: 'Начните с одного ученика', exact: true }).waitFor();
  await pageSettled(page);
}

for (const language of ['ru', 'en'] as const) {
  test.describe(language, (): void => {
    test.use({ locale: language === 'ru' ? 'ru-RU' : 'en-US' });

    test('welcome legal links and safe claims', async ({ page, deployment }): Promise<void> => {
      const otherOrigins: string[] = [];
      page.on('request', (request): void => {
        const address = new URL(request.url());
        if (address.origin !== deployment.origin) {
          otherOrigins.push(address.origin);
        }
      });

      await page.goto('/');
      await page
        .getByRole('heading', {
          level: 2,
          name: language === 'ru' ? 'Начните с одного ученика' : 'Start with one student',
          exact: true,
        })
        .waitFor();
      await pageSettled(page);

      const main = page.getByRole('main');
      for (const text of approvedCopy[language]) {
        await expect(main.getByText(text, { exact: true })).toBeVisible();
      }
      await expect(
        main.getByRole('navigation', { name: language === 'ru' ? 'Документы' : 'Documents', exact: true }),
      ).toBeVisible();
      await expect(page).toHaveTitle(`${language === 'ru' ? russianHeading : englishHeading} · OVC`);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(
        language === 'ru' ? russianHeading : englishHeading,
      );
      const primary = main.getByRole('link', {
        name: language === 'ru' ? 'Создать аккаунт' : 'Create an account',
        exact: true,
      });
      await expect(primary).toHaveCount(2);
      for (const link of await primary.all()) await expect(link).toHaveAttribute('href', '/signup');
      await expect(main.locator('a.bg-accent')).toHaveCount(2);
      expect(
        await main
          .locator('footer a')
          .evaluateAll((links): (string | null)[] => links.map((link): string | null => link.getAttribute('href'))),
      ).toEqual(['#top', '/privacy', '/consent', '/terms']);
      await expect(page.locator('a[href^="http"], a[href^="//"], a[href^="mailto:"]')).toHaveCount(0);
      const visibleCopy = await page.evaluate((): string =>
        [
          document.body.innerText,
          document.title,
          ...Array.from(document.querySelectorAll('[aria-label], [title], [alt]')).flatMap((element): string[] =>
            ['aria-label', 'title', 'alt'].map((attribute): string => element.getAttribute(attribute) ?? ''),
          ),
        ].join('\n'),
      );
      expect(visibleCopy).not.toMatch(
        /бесплатн|free|₽|тариф|пробн|trial|запис|record|Росси|Russia|\[|оператор|operator/i,
      );
      await expect(main).toContainText(
        language === 'ru' ? 'видеоурок из расписания' : 'video lesson from your schedule',
      );
      await expect(main).toContainText(language === 'ru' ? '18 лет' : '18 or older');
      await expect(main.locator('details').nth(1)).toContainText('14–17');
      await expect(main).toContainText(language === 'ru' ? 'общей доске' : 'shared whiteboard');
      expect(visibleCopy).not.toMatch(/Видеозвонки пока недоступны|Video calls are not available yet/i);
      await page.getByRole('button', { name: language === 'ru' ? /Я ученик/ : /How do I join/ }).click();
      const instructions = page.getByRole('dialog');
      await expect(instructions).toContainText('14–17');
      await expect(instructions).toContainText(language === 'ru' ? 'полной дееспособности' : 'full legal capacity');
      await expect(instructions).toContainText(
        language === 'ru'
          ? 'знать о вашем участии и быть согласен с ним'
          : 'know about your participation and agree to it',
      );
      expect(otherOrigins).toEqual([]);
    });
  });
}

test('welcome Create an account opens the account choice and focuses its heading', async ({ page }): Promise<void> => {
  await openWelcome(page);

  await page.getByRole('main').getByRole('link', { name: 'Создать аккаунт', exact: true }).first().click();

  await expect(page).toHaveURL('/signup');
  await expect(page.getByRole('heading', { level: 1, name: 'Регистрация', exact: true })).toBeFocused();
});

test('welcome Sign in opens /login and focuses its heading', async ({ page }): Promise<void> => {
  await openWelcome(page);

  await page.getByRole('banner').getByRole('link', { name: 'Войти', exact: true }).click();

  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход', exact: true })).toBeFocused();
});

test("the public header's sign-up is a primary button link to /signup and sign-in a secondary button link to /login", async ({
  page,
}): Promise<void> => {
  const banner = page.getByRole('banner');

  await openWelcome(page);

  const signUp = banner.getByRole('link', { name: 'Создать аккаунт', exact: true });
  const signIn = banner.getByRole('link', { name: 'Войти', exact: true });
  await expect(signUp).toHaveAttribute('href', '/signup');
  await expect(signUp).toContainClass('bg-accent');
  await expect(signIn).toHaveAttribute('href', '/login');
  await expect(signIn).toContainClass('border-border-strong');
});

test('the hero opens the sample lesson', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await openWelcome(page);

  await page.getByRole('link', { name: 'Посмотреть пример' }).click();

  await expect(page.locator('#example')).toBeInViewport();
});

for (const [subject, title] of [
  ['Математика', 'Квадратные уравнения'],
  ['Английский', 'Рассказываем о поездке'],
] as const) {
  test(`the sample lesson cycles through four stages in ${subject}`, async ({ page }): Promise<void> => {
    await openWelcome(page);
    const demo = page.locator('#example [aria-live]');
    const stages: string[] = [];

    await page.getByRole('button', { name: subject, exact: true }).click();
    for (let i = 0; i < 4; i++) {
      stages.push(await demo.innerText());
      await page.locator('#example .next').click();
    }

    expect(stages).toEqual(
      ['Разбор примера', 'Домашнее задание', 'На проверке', 'Кабинет ученика'].map((label) =>
        expect.stringContaining(label),
      ),
    );
    await expect(demo).toContainText(title);
  });
}

test('review shortcut selects and focuses review', async ({ page }): Promise<void> => {
  await openWelcome(page);

  await page.getByRole('button', { name: '2 работы ждут проверки' }).click();

  await expect(page.locator('#example')).toBeFocused();
  await expect(page.locator('#example [aria-live]')).toContainText('На проверке');
});

test('language change keeps the selected example and stage', async ({ page }): Promise<void> => {
  await openWelcome(page);
  await page.getByRole('button', { name: 'Английский', exact: true }).click();
  await page.getByRole('button', { name: '2 работы ждут проверки' }).click();

  await page.getByRole('banner').getByRole('button', { name: 'English', exact: true }).click();

  const demo = page.locator('#example [aria-live]');
  await expect(page.getByText('3 of 4', { exact: true })).toBeVisible();
  await expect(demo).toContainText('Awaiting review');
  await expect(demo).toContainText('Yesterday I see the sea.');
});

for (const name of ['Я ученик. Как присоединиться?', '1 непрочитанный чат']) {
  test(`the example dialog for ${name} focuses dismissal`, async ({ page }): Promise<void> => {
    await openWelcome(page);

    await page.getByRole('button', { name, exact: true }).click();

    await expect(page.getByRole('button', { name: 'Понятно' })).toBeFocused();
  });
  for (const width of [1440, 360]) {
    test(`the example dialog for ${name} keeps words intact at ${String(width)}px`, async ({ page }): Promise<void> => {
      await page.setViewportSize({ width, height: 850 });
      await openWelcome(page);
      const dialog = page.getByRole('dialog');

      await page.getByRole('button', { name, exact: true }).click();

      await expect(dialog.locator('p')).toHaveCount(3);
      await page.evaluate(async (): Promise<void> => {
        await document.fonts.ready;
      });
      const layout = await dialog.evaluate(
        (element): { wholeWords: boolean; gap: number; closeOffset: number; fits: boolean } => {
          const title = element.querySelector('h2');
          const text = title?.firstChild;
          const first = element.querySelector('p');
          const close = element.querySelector('button');
          if (!title || !text || !first || !close) throw new Error('Missing dialog content');
          const range = document.createRange();
          const words = [...(text.textContent ?? '').matchAll(/\S+/gu)];
          const box = title.getBoundingClientRect();
          return {
            wholeWords:
              words.length > 0 &&
              words.every((word): boolean => {
                range.setStart(text, word.index);
                range.setEnd(text, word.index + word[0].length);
                return new Set(Array.from(range.getClientRects(), (rect): number => Math.round(rect.top))).size === 1;
              }),
            gap: first.getBoundingClientRect().top - box.bottom,
            closeOffset: Math.abs(close.getBoundingClientRect().top - box.top),
            fits: element.scrollWidth <= element.clientWidth,
          };
        },
      );
      expect(layout.wholeWords).toBe(true);
      expect(layout.gap).toBeGreaterThanOrEqual(12);
      expect(layout.closeOffset).toBeLessThanOrEqual(10);
      expect(layout.fits).toBe(true);
    });
  }
  test(`the scrolling example dialog for ${name} starts at its heading`, async ({ page }): Promise<void> => {
    await page.setViewportSize({ width: 360, height: 240 });
    await openWelcome(page);
    const heading = page.getByRole('dialog').getByRole('heading');

    await page.getByRole('button', { name, exact: true }).click();

    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport({ ratio: 0.95 });
  });
  test(`closing the example dialog restores focus to ${name}`, async ({ page }): Promise<void> => {
    await openWelcome(page);
    const opener = page.getByRole('button', { name, exact: true });
    await opener.click();

    const dismissal = name === '1 непрочитанный чат' ? 'Закрыть' : 'Понятно';
    await page.getByRole('dialog').getByRole('button', { name: dismissal, exact: true }).click();

    await expect(opener).toBeFocused();
  });
}

test('the welcome headline keeps its three lines at standard text size', async ({ page }): Promise<void> => {
  await openWelcome(page);
  await page.evaluate(async (): Promise<void> => {
    await document.fonts.ready;
  });
  const lines: number[] = [];
  const widths = [320, 360, 800, 1024, 1280, 1440, 1920];

  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 });
    lines.push(
      await page
        .locator('.headline')
        .evaluate((el): number =>
          Math.round(el.getBoundingClientRect().height / Number.parseFloat(getComputedStyle(el).lineHeight)),
        ),
    );
  }

  expect(lines).toEqual(widths.map(() => 3));
});

for (const legalPage of [
  { path: '/privacy', heading: 'Политика конфиденциальности' },
  { path: '/consent', heading: 'Согласие на обработку персональных данных' },
  { path: '/terms', heading: 'Пользовательское соглашение' },
]) {
  test(`welcome footer link opens ${legalPage.path} and focuses its heading`, async ({ page }): Promise<void> => {
    await openWelcome(page);

    await page.locator(`main footer a[href="${legalPage.path}"]`).click();

    await expect(page).toHaveURL(legalPage.path);
    await expect(page.getByRole('heading', { level: 1, name: legalPage.heading, exact: true })).toBeFocused();
  });
}

for (const role of ['tutor', 'student'] as const) {
  const home = role === 'tutor' ? '/today' : '/home';
  test(`welcome redirects a signed-in ${role} to ${home}`, async ({ page, deployment }): Promise<void> => {
    const account = await seedAccount(deployment, 'Посетитель', role, 'ru');
    await signInThroughTheApi(page, account);

    await page.goto('/');

    await expect(page).toHaveURL(home);
  });
}

test('welcome redirects a signed-in reclaim-pending account to /reclaim', async ({
  page,
  deployment,
  control,
}): Promise<void> => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const owner = newTestAccount('Ученик', 'student');
  const card = await createCard(deployment, tutor, 'Ученик', owner.email);
  await signUpOnInvitation(deployment, card.link, owner, 'ru');
  await control.tick();
  await confirmFromAnotherBrowser(deployment, owner, confirmationToken(await control.mail(owner.email)));
  await signInThroughTheApi(page, owner);

  await page.goto('/');

  await expect(page).toHaveURL('/reclaim');
});

for (const next of [
  { name: 'local', value: '/schedule?week=3', destination: '/schedule?week=3' },
  { name: 'protocol relative', value: '//evil.example', destination: '/today' },
  { name: 'backslash', value: '/\\evil.example', destination: '/today' },
  { name: 'absolute', value: 'https://evil.example', destination: '/today' },
  { name: 'control character', value: '/schedule\t', destination: '/today' },
]) {
  test(`welcome preserves authentication routes: ${next.name}`, async ({ page, tutor }): Promise<void> => {
    await page.goto(`/login?${new URLSearchParams({ next: next.value }).toString()}`);
    await page.getByLabel('Email').fill(tutor.email);
    await page.getByLabel('Пароль', { exact: true }).fill(tutor.password);

    await page.getByRole('button', { name: 'Войти', exact: true }).click();

    await expect(page).toHaveURL(next.destination);
  });
}

test('a root next is ignored for an anonymous visitor', async ({ page }): Promise<void> => {
  const address = '/?next=%2Fschedule';

  await page.goto(address);
  await page.getByRole('heading', { level: 2, name: 'Начните с одного ученика', exact: true }).waitFor();
  await pageSettled(page);

  await expect(page).toHaveURL(address);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(russianHeading);
});

test('a root next is ignored for a signed-in tutor', async ({ page, tutor }): Promise<void> => {
  await signInThroughTheApi(page, tutor);

  await page.goto('/?next=%2Fschedule');

  await expect(page).toHaveURL('/today');
});

test('welcome language change keeps focus on the language button', async ({ page }): Promise<void> => {
  await openWelcome(page);
  const english = page.getByRole('banner').getByRole('button', { name: 'English', exact: true });
  await english.focus();

  await english.press('Enter');

  await expect(page.getByRole('heading', { level: 1 })).toHaveText(englishHeading);
  await expect(page.getByRole('heading', { level: 2, name: 'Start with one student', exact: true })).toBeVisible();
  await expect(english).toBeFocused();
  await expect(english).toHaveAttribute('aria-pressed', 'true');
});

test('welcome at 320 px has no sideways scroll and 44 px targets', async ({ page }): Promise<void> => {
  await page.setViewportSize({ width: 320, height: 800 });

  await openWelcome(page);

  const dimensions = await page.evaluate((): { scroll: number; client: number } => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
  const heights = await page
    .locator('header a, header button, main a')
    .evaluateAll((links): number[] => links.map((link): number => link.getBoundingClientRect().height));
  expect(heights.length).toBeGreaterThanOrEqual(12);
  for (const height of heights) expect(height).toBeGreaterThanOrEqual(44);
});

test('welcome keeps its heading while its texts load', async ({ page }): Promise<void> => {
  const held = await holdThePageModule(page, 'welcomeTexts.ru');

  try {
    await page.goto('/');
    await held.requested;

    await expect(page.getByRole('heading', { level: 1, name: russianHeading, exact: true })).toBeVisible();
    await expect(page.locator('main [aria-busy="true"]')).toHaveCount(1);
  } finally {
    await releaseAndSettle(page, held);
  }
});

function themeGroup(page: Page): Locator {
  return page.getByRole('group', { name: 'Тема', exact: true });
}

async function cycleToDark(page: Page): Promise<void> {
  const button = themeGroup(page).getByRole('button');
  await button.click();
  await button.click();
}

async function signInThroughTheForm(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  const answered = page.waitForResponse((response) => new URL(response.url()).pathname === '/api/v1/auth/login');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await answered;
}

function accountWrites(page: Page): string[] {
  const writes: string[] = [];
  page.on('request', (request): void => {
    if (request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/v1/users/me') {
      writes.push(request.url());
    }
  });
  return writes;
}

test('public theme switch: choosing Dark on Welcome applies it and keeps focus on the theme button', async ({
  page,
}): Promise<void> => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openWelcome(page);
  const button = themeGroup(page).getByRole('button');
  await button.focus();

  await button.press('Enter');
  await button.press('Space');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'dark');
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName('Тёмная тема → Как в системе');
});

test('public theme switch: a signed-out choice is applied again after a reload, with no account write', async ({
  page,
}): Promise<void> => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openWelcome(page);
  const writes = accountWrites(page);
  await cycleToDark(page);

  await page.reload({ waitUntil: 'domcontentloaded' });

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(themeGroup(page).getByRole('button')).toHaveAccessibleName('Тёмная тема → Как в системе');
  expect(writes).toEqual([]);
});

test('public theme switch: System under a light colour scheme applies the light theme', async ({
  page,
}): Promise<void> => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openWelcome(page);
  await cycleToDark(page);

  await themeGroup(page).getByRole('button').click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system');
});

test('public theme switch: System follows a change of the colour scheme to dark', async ({ page }): Promise<void> => {
  await page.emulateMedia({ colorScheme: 'light' });
  await openWelcome(page);

  await page.emulateMedia({ colorScheme: 'dark' });

  await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'system');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('public theme switch: a signed-out choice stores only the known preference keys', async ({
  page,
}): Promise<void> => {
  await openWelcome(page);

  await cycleToDark(page);

  const stored = await page.evaluate(() => ({
    local: Object.keys(globalThis.localStorage).sort(),
    theme: globalThis.localStorage.getItem('ovc.theme'),
    session: globalThis.sessionStorage.length,
    cookie: globalThis.document.cookie,
  }));
  expect(knownPreferenceKeys).toEqual(expect.arrayContaining(stored.local));
  expect(stored.theme).toBe('dark');
  expect(stored.session).toBe(0);
  expect(stored.cookie).toBe('');
});

for (const path of [
  '/login',
  '/signup',
  '/forgot-password',
  '/privacy',
  '/reset-password',
  '/verify-email',
  '/invite',
  '/unsubscribe',
]) {
  test(`public theme switch is shown on ${path}`, async ({ page }): Promise<void> => {
    await page.goto(path);
    await themeGroup(page).waitFor();
    const address = page.url();

    await cycleToDark(page);

    await expect(themeGroup(page).getByRole('button')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-theme-preference', 'dark');
    await expect(page).toHaveURL(address);
  });
}

test("the account's theme replaces a signed-out choice at sign-in", async ({ page, deployment }): Promise<void> => {
  const account = await seedVerifiedUser(deployment, 'Tutor who prefers light');
  const saved = await callApi(deployment, await accessToken(deployment, account), 'PATCH', '/users/me', {
    theme: 'light',
  });
  expect(saved.status).toBe(200);
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/login');
  await cycleToDark(page);

  await signInThroughTheForm(page, account.email, account.password);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => globalThis.localStorage.getItem('ovc.theme'))).toBe('light');
});

test('public theme switch is hidden on a public page while signed in', async ({ page, tutor }): Promise<void> => {
  await signInThroughTheApi(page, tutor);

  await page.goto('/privacy');

  await expect(page.getByRole('group', { name: 'Язык', exact: true })).toBeVisible();
  await expect(themeGroup(page)).toHaveCount(0);
});

for (const width of [360, 320]) {
  test(`the theme button is separate from the language options after opening signup at ${String(width)} px`, async ({
    page,
  }): Promise<void> => {
    await page.setViewportSize({ width, height: 800 });
    await openWelcome(page);
    await cycleToDark(page);

    await page.getByRole('banner').getByRole('link', { name: 'Создать аккаунт', exact: true }).click();

    await expect(page).toHaveURL('/signup');
    const button = themeGroup(page).getByRole('button');
    await expect(button).toHaveAccessibleName('Тёмная тема → Как в системе');
    const language = await page.getByRole('group', { name: 'Язык', exact: true }).boundingBox();
    const theme = await button.boundingBox();
    if (language === null || theme === null) throw new Error('Missing header controls');
    expect(theme.x - language.x - language.width).toBeGreaterThanOrEqual(12);
    expect(theme.width).toBeGreaterThanOrEqual(44);
    expect(theme.height).toBeGreaterThanOrEqual(44);
    expect(theme.x + theme.width).toBeLessThanOrEqual(width);
  });

  test(`the phone header takes two rows at ${String(width)} px`, async ({ page }): Promise<void> => {
    await page.setViewportSize({ width, height: 800 });

    await openWelcome(page);

    const header = await page.getByRole('banner').boundingBox();
    const language = await page.getByRole('group', { name: 'Язык', exact: true }).boundingBox();
    const theme = await themeGroup(page).boundingBox();
    const logo = await page.getByRole('banner').getByRole('link', { name: 'OVC', exact: true }).boundingBox();
    if (header === null || language === null || theme === null || logo === null) {
      throw new Error('the phone header is not laid out');
    }
    expect(Math.abs(header.height - 124)).toBeLessThanOrEqual(2);
    expect(theme.y).toBe(language.y);
    expect(language.y).toBeGreaterThan(logo.y + logo.height - 1);
    const dimensions = await page.evaluate((): { scroll: number; client: number } => ({
      scroll: document.documentElement.scrollWidth,
      client: document.documentElement.clientWidth,
    }));
    expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
  });
}

test('the phone header tabs from the links to the language and theme', async ({ page, browserName }): Promise<void> => {
  await page.setViewportSize({ width: 360, height: 800 });
  await openWelcome(page);
  await page.getByRole('banner').getByRole('link', { name: 'Создать аккаунт', exact: true }).focus();

  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');

  await expect(page.getByRole('button', { name: 'Русский', exact: true })).toBeFocused();
});

async function headerRows(page: Page): Promise<number> {
  const box = await page.getByRole('banner').boundingBox();
  if (box === null) throw new Error('the public header is not laid out');
  return box.height > 100 ? 2 : 1;
}

for (const [crossing, from, to, rows] of [
  ['narrowing below 1024 px', 1280, 800, 2],
  ['widening to 1024 px', 800, 1280, 1],
] as const) {
  test(`the public header keeps focus on the theme button when ${crossing}`, async ({ page }): Promise<void> => {
    await page.setViewportSize({ width: from, height: 800 });
    await openWelcome(page);
    await themeGroup(page).getByRole('button').focus();

    await page.setViewportSize({ width: to, height: 800 });

    await expect.poll(async (): Promise<number> => headerRows(page)).toBe(rows);
    await expect(themeGroup(page).getByRole('button')).toBeFocused();
  });
}
