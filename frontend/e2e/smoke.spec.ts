import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { readFile, rm } from 'node:fs/promises';
import { type Server, createServer } from 'node:http';

import { type Locator, type Page } from '@playwright/test';

import { signInThroughTheApi } from './accounts.ts';
import { diagnosedTest as test, diagnosticRegistry, expect, seedVerifiedUser, watchPage } from './fixtures.ts';
import { expectSettledAfterTheSocketIsReady, todayQueryPaths, trafficAfterReady } from './realtime.ts';
import { seedActiveStudent } from './tutoring.ts';

async function recordThemeAtFirstBody(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const observer = new MutationObserver(() => {
      if (document.querySelector('body') !== null) {
        window.ovcFirstBodyTheme = document.documentElement.dataset.theme ?? 'unset';
        observer.disconnect();
      }
    });
    observer.observe(document, { childList: true, subtree: true });
  });
}

test.use({ locale: 'ru-RU' });

async function chooseEnglish(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
}

async function closeNatively(dialog: Locator): Promise<void> {
  await dialog.evaluate((element) => {
    if (element instanceof HTMLDialogElement) {
      element.close();
    }
  });
}

async function openOverlay(page: Page): Promise<void> {
  await openSettledToday(page);
  await page.getByRole('button', { name: 'Показать боковую панель' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

test('the public frame follows the browser language', async ({ page }) => {
  await page.goto('/login');

  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'ru');
  await expect(page.getByRole('button', { name: 'Русский' })).toHaveAttribute('aria-pressed', 'true');
});

test('the chosen language is remembered across reloads', async ({ page }) => {
  await chooseEnglish(page);

  await page.reload();

  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('main').getByRole('link', { name: 'Sign up' })).toBeVisible();
});

test('the tutor frame shows the tutor sections without a server status block, with the current sidebar item in the primary text colour on the soft accent', async ({
  signedInPage: page,
}) => {
  const readinessRequests = recordRequestsTo(page, '/api/v1/health/ready');

  await openSettledToday(page);

  const navigation = page.getByRole('navigation', { name: 'Основная навигация' });
  for (const label of ['Сегодня', 'Расписание', 'Ученики', 'Группы', 'Задания', 'Сообщения', 'Настройки']) {
    await expect(navigation.getByRole('link', { name: label })).toBeVisible();
  }
  await expect(navigation.getByRole('button', { name: /^Уведомления/ })).toHaveCount(0);
  await expect(navigation.getByRole('link', { name: 'Сегодня' })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByRole('region', { name: 'Состояние сервера' })).toHaveCount(0);
  expect(readinessRequests).toEqual([]);
  await expect(page).toHaveTitle('Сегодня · OVC');
  await expect(navigation.getByRole('link', { name: 'Сегодня' })).toHaveCSS('color', 'rgb(36, 34, 29)');
  await expect(navigation.getByRole('link', { name: 'Сегодня' })).toHaveCSS('background-color', 'rgb(226, 235, 202)');
  await expect(navigation.getByRole('link', { name: 'Расписание' })).toHaveCSS('color', 'rgb(99, 93, 81)');
});

function recordRequestsTo(page: Page, path: string): readonly string[] {
  const requested: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === path) {
      requested.push(request.url());
    }
  });
  return requested;
}

async function openSettledToday(page: Page): Promise<void> {
  const traffic = trafficAfterReady(page, todayQueryPaths);
  await traffic.initialize();
  await page.goto('/today');
  await expectSettledAfterTheSocketIsReady(page, traffic);
}

async function transitionDurations(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const parts: Record<string, string> = {};
    for (const [name, selector] of [
      ['aside', 'aside[data-frame-only]'],
      ['content', '[data-frame-content]'],
      ['page', 'main [data-page-width]'],
    ] as const) {
      const element = document.querySelector(selector);
      if (element !== null) {
        const style = getComputedStyle(element);
        parts[name] = `${style.transitionProperty} ${style.transitionDuration}`;
      }
    }
    return parts;
  });
}

test('collapsing the sidebar to the rail keeps focus on the toggle, now named Expand sidebar', async ({
  signedInPage: page,
}) => {
  await openSettledToday(page);

  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

  await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  expect(await transitionDurations(page)).toEqual({
    aside: 'width 0.2s',
    content: 'padding-inline-start 0.2s',
    page: 'max-width, margin-inline-start 0.2s',
  });
});

test('a collapsed rail is remembered across a reload', async ({ signedInPage: page }) => {
  await openSettledToday(page);
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();
  await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();

  await page.reload();

  await expect(page.locator('aside[data-frame-rail]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeVisible();
  expect(await page.evaluate(() => globalThis.localStorage.getItem('ovc.sidebar'))).toBe('hidden');
});

test('expanding the rail again is remembered', async ({ signedInPage: page }) => {
  await openSettledToday(page);
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();
  await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).waitFor();

  await page.reload();

  await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeVisible();
  await expect(page.locator('aside[data-frame-rail]')).toHaveCount(0);
  expect(await page.evaluate(() => globalThis.localStorage.getItem('ovc.sidebar'))).toBe('shown');
});

test.describe('from 768 to 1023 px', () => {
  test.use({ viewport: { width: 800, height: 1000 } });

  test('the top bar shows the page title and a touch-sized sidebar control without a bell', async ({
    signedInPage: page,
  }) => {
    await page.goto('/today');

    const showButton = page.getByRole('button', { name: 'Показать боковую панель' });
    await expect(page.getByRole('banner').getByText('Сегодня')).toBeVisible();
    await expect(page.getByRole('banner').getByRole('button', { name: /^Уведомления/ })).toHaveCount(0);
    for (const target of [showButton]) {
      const box = await target.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(44);
      expect(box?.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('opening the overlay focuses the current item', async ({ signedInPage: page }) => {
    await page.goto('/today');

    await page.getByRole('button', { name: 'Показать боковую панель' }).click();

    await expect(page.getByRole('dialog').getByRole('link', { name: 'Сегодня' })).toBeFocused();
  });

  test('Tab from the overlay’s last section stays inside the overlay on the account menu', async ({
    signedInPage: page,
  }) => {
    await openOverlay(page);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('link', { name: 'Настройки' }).focus();

    await page.keyboard.press('Tab');

    await expect(dialog.getByRole('button', { name: /Меню аккаунта/ })).toBeFocused();
  });

  test('Shift+Tab from the overlay’s account menu stays inside the overlay on its last section', async ({
    signedInPage: page,
  }) => {
    await openOverlay(page);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: /Меню аккаунта/ }).focus();

    await page.keyboard.press('Shift+Tab');

    await expect(dialog.getByRole('link', { name: 'Настройки' })).toBeFocused();
  });

  test('Escape closes the overlay and returns focus to the show button', async ({ signedInPage: page }) => {
    await openOverlay(page);

    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeFocused();
  });

  test('a close by the browser itself, without a cancel event, returns focus to the show button', async ({
    signedInPage: page,
  }) => {
    await openOverlay(page);

    await closeNatively(page.getByRole('dialog'));

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeFocused();
  });

  test('a click on the dimmed page closes the overlay and returns focus', async ({ signedInPage: page }) => {
    await openOverlay(page);

    await page.mouse.click(380, 400);

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeFocused();
  });

  test('Escape in the account menu closes only the menu', async ({ signedInPage: page }) => {
    await openOverlay(page);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /Меню аккаунта/ })
      .click();

    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByRole('dialog').getByRole('button', { name: 'Выйти' })).toHaveCount(0);
    await expect(page.getByRole('dialog').getByRole('button', { name: /Меню аккаунта/ })).toBeFocused();
  });

  test('choosing an item closes the overlay, navigates and focuses the heading', async ({ signedInPage: page }) => {
    await openOverlay(page);

    await page.getByRole('dialog').getByRole('link', { name: 'Расписание' }).click();

    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(page).toHaveURL(/\/schedule$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Расписание' })).toBeFocused();
  });
});

const phoneMarkup = '<img src=x onerror="document.title=1"><b>Bold</b>';

function bottomBar(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Основная навигация' });
}

async function endsAboveTheBar(page: Page, field: Locator): Promise<boolean> {
  const fieldBox = await field.boundingBox();
  const barBox = await bottomBar(page).boundingBox();
  return fieldBox !== null && barBox !== null && fieldBox.y + fieldBox.height <= barBox.y + 1;
}

async function scrollToStartBehindTheBar(page: Page, field: Locator): Promise<void> {
  const fieldBox = await field.boundingBox();
  const barBox = await bottomBar(page).boundingBox();
  if (fieldBox === null || barBox === null) {
    throw new Error('the field or the bottom bar has no box');
  }
  await page.evaluate(
    (distance) => {
      window.scrollBy(0, distance);
    },
    fieldBox.y - barBox.y - 8,
  );
}

function moreSheet(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Ещё' });
}

async function openSheetOnToday(page: Page): Promise<void> {
  await openSettledToday(page);
  await bottomBar(page).getByRole('button', { name: 'Ещё' }).click();
  await expect(moreSheet(page)).toBeVisible();
}

test.describe('below 768 px', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('a bottom bar item opens its section, marks it current and focuses the heading', async ({
    signedInPage: page,
  }) => {
    await openSettledToday(page);
    const schedule = bottomBar(page).getByRole('link', { name: 'Расписание' });

    await schedule.click();

    await expect(page).toHaveURL(/\/schedule$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Расписание' })).toBeFocused();
    await expect(schedule).toHaveAttribute('aria-current', 'page');
    await expect(bottomBar(page).getByRole('link', { name: 'Сегодня' })).not.toHaveAttribute('aria-current');
  });

  test('More opens the sheet on its first section row, and the frame’s icons are 20 px and its targets at least 44 × 44 px', async ({
    signedInPage: page,
  }) => {
    await openSettledToday(page);

    await bottomBar(page).getByRole('button', { name: 'Ещё' }).click();

    await expect(moreSheet(page).getByRole('link', { name: 'Библиотека' })).toBeFocused();
    const sizes = await page.evaluate(() => {
      const frame = [
        ...document.querySelectorAll('header, nav[aria-label="Основная навигация"], dialog[aria-label="Ещё"]'),
      ].filter((element) => element.closest('main') === null);
      const box = (element: Element): { readonly width: number; readonly height: number } => {
        const rect = element.getBoundingClientRect();
        return { width: Math.round(rect.width), height: Math.round(rect.height) };
      };
      return {
        icons: frame.flatMap((part) => [...part.querySelectorAll('svg:not([data-emblem-pose])')].map(box)),
        targets: frame.flatMap((part) => [...part.querySelectorAll('a, button')].map(box)),
      };
    });

    expect(sizes.icons.length).toBeGreaterThanOrEqual(10);
    expect(new Set(sizes.icons.map((icon) => `${String(icon.width)}×${String(icon.height)}`))).toEqual(
      new Set(['20×20']),
    );
    expect(sizes.targets.length).toBeGreaterThanOrEqual(11);
    for (const target of sizes.targets) {
      expect(target.width).toBeGreaterThanOrEqual(44);
      expect(target.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('on a page the sheet lists, More opens the sheet on that page’s row', async ({ signedInPage: page }) => {
    await page.goto('/groups');
    await page.getByRole('heading', { level: 1, name: 'Группы' }).waitFor();

    await bottomBar(page).getByRole('button', { name: 'Ещё' }).click();

    const groups = moreSheet(page).getByRole('link', { name: 'Группы' });
    await expect(groups).toBeFocused();
    await expect(groups).toHaveAttribute('aria-current', 'page');
  });

  test('Shift+Tab from the sheet’s first row moves to Close at the top', async ({
    signedInPage: page,
    browserName,
  }) => {
    await openSheetOnToday(page);

    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');

    await expect(moreSheet(page).getByRole('button', { name: 'Закрыть' })).toBeFocused();
  });

  test('Tab from the sheet’s Close moves to its first row', async ({ signedInPage: page, browserName }) => {
    await openSheetOnToday(page);
    await moreSheet(page).getByRole('button', { name: 'Закрыть' }).focus();

    await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');

    await expect(moreSheet(page).getByRole('link', { name: 'Библиотека' })).toBeFocused();
  });

  test('Tab from the sheet’s Sign out stays inside the sheet on Close', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);
    await moreSheet(page).getByRole('button', { name: 'Выйти' }).focus();

    await page.keyboard.press('Tab');

    await expect(moreSheet(page).getByRole('button', { name: 'Закрыть' })).toBeFocused();
  });

  test('Shift+Tab from the sheet’s Close stays inside the sheet on Sign out', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);
    await moreSheet(page).getByRole('button', { name: 'Закрыть' }).focus();

    await page.keyboard.press('Shift+Tab');

    await expect(moreSheet(page).getByRole('button', { name: 'Выйти' })).toBeFocused();
  });

  test('Escape closes the sheet and returns focus to More', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);

    await page.keyboard.press('Escape');

    await expect(moreSheet(page)).toBeHidden();
    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeFocused();
  });

  test('a close by the browser itself, without a cancel event, returns focus to More', async ({
    signedInPage: page,
  }) => {
    await openSheetOnToday(page);

    await closeNatively(moreSheet(page));

    await expect(moreSheet(page)).toBeHidden();
    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeFocused();
  });

  test('Close closes the sheet and returns focus to More', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);

    await moreSheet(page).getByRole('button', { name: 'Закрыть' }).click();

    await expect(moreSheet(page)).toBeHidden();
    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeFocused();
  });

  test('a tap on the dimmed page closes the sheet and returns focus to More', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);

    await page.mouse.click(180, 20);

    await expect(moreSheet(page)).toBeHidden();
    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeFocused();
  });

  test('a field that Tab focuses behind the bottom bar is scrolled above it', async ({ signedInPage: page }) => {
    await page.goto('/settings/profile');
    const subjects = page.getByLabel('Предметы', { exact: true });
    const about = page.getByLabel('О себе', { exact: true });
    await subjects.focus();
    await scrollToStartBehindTheBar(page, about);
    const aboveBeforeTab = await endsAboveTheBar(page, about);

    await page.keyboard.press('Tab');

    expect(aboveBeforeTab).toBe(false);
    await expect(about).toBeFocused();
    await expect.poll(async () => endsAboveTheBar(page, about)).toBe(true);
  });

  test('a row of the sheet closes it, opens its page and focuses the heading', async ({ signedInPage: page }) => {
    await openSheetOnToday(page);

    await moreSheet(page).getByRole('link', { name: 'Группы' }).click();

    await expect(moreSheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/groups$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Группы' })).toBeFocused();
  });

  test('choosing the current page closes the sheet and returns focus to More', async ({ signedInPage: page }) => {
    await page.goto('/groups');
    await page.getByRole('heading', { level: 1, name: 'Группы' }).waitFor();
    const more = bottomBar(page).getByRole('button', { name: 'Ещё' });
    await more.click();

    await moreSheet(page).getByRole('link', { name: 'Группы' }).press('Enter');

    await expect(moreSheet(page)).toBeHidden();
    await expect(page).toHaveURL(/\/groups$/);
    await expect(more).toBeFocused();
  });

  test('widening the window past 768 px closes the sheet and moves focus from it to the page heading', async ({
    signedInPage: page,
  }) => {
    await openSheetOnToday(page);

    await page.setViewportSize({ width: 800, height: 1000 });

    await expect(moreSheet(page)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeVisible();
  });

  test('narrowing the window below 768 px moves focus from Show sidebar to the page heading', async ({
    signedInPage: page,
  }) => {
    await page.setViewportSize({ width: 800, height: 1000 });
    await openSettledToday(page);
    await page.getByRole('button', { name: 'Показать боковую панель' }).focus();

    await page.setViewportSize({ width: 360, height: 780 });

    await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeFocused();
    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeVisible();
  });

  test('narrowing the window from 1440 to 360 px moves focus from a sidebar item to the page heading', async ({
    signedInPage: page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openSettledToday(page);
    await page
      .getByRole('navigation', { name: 'Основная навигация' })
      .getByRole('link', { name: 'Расписание' })
      .focus();

    await page.setViewportSize({ width: 360, height: 780 });

    await expect(bottomBar(page).getByRole('button', { name: 'Ещё' })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeFocused();
  });

  test('crossing 768 px keeps focus and a typed value inside the page', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор с учеником');
    await seedActiveStudent(deployment, tutor, 'Вера Ученица');
    await signInThroughTheApi(page, tutor);
    await page.goto('/students');
    const search = page.getByRole('main').getByRole('searchbox');
    await search.fill('Вера');

    await page.setViewportSize({ width: 800, height: 1000 });

    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('Вера');
  });

  test('the sheet shows an account name with markup as text', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, phoneMarkup);
    await signInThroughTheApi(page, tutor);

    await openSheetOnToday(page);

    await expect(moreSheet(page)).toContainText(phoneMarkup);
    await expect(moreSheet(page).locator('img, b')).toHaveCount(0);
    await expect(page).not.toHaveTitle('1');
  });
});

test.describe('with the dark colour scheme', () => {
  test.use({ colorScheme: 'dark' });

  test('the theme is applied before the body is parsed', async ({ page }) => {
    await recordThemeAtFirstBody(page);

    await page.goto('/today');

    const themeAtFirstBody = await page.evaluate(() => String(window.ovcFirstBodyTheme));
    expect(themeAtFirstBody).toBe('dark');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(38, 33, 25)');
    await expect(page.locator('html')).toHaveCSS('background-image', 'none');
    await expect(page.locator('body')).toHaveCSS('background-image', 'none');
  });
});

test.describe('with the light colour scheme', () => {
  test.use({ colorScheme: 'light' });

  test('the page background is one flat colour', async ({ page }) => {
    await page.goto('/today');

    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(245, 241, 232)');
    await expect(page.locator('html')).toHaveCSS('background-image', 'none');
    await expect(page.locator('body')).toHaveCSS('background-image', 'none');
  });
});

async function boxSizes(locators: Locator[]): Promise<{ width: number; height: number }[]> {
  const sizes: { width: number; height: number }[] = [];
  for (const locator of locators) {
    const box = await locator.boundingBox();
    sizes.push({ width: box?.width ?? 0, height: box?.height ?? 0 });
  }
  return sizes;
}

test('expanding the rail keeps focus on the toggle, now named Collapse sidebar', async ({ signedInPage: page }) => {
  await page.goto('/today');
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

  await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();

  await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeFocused();
});

test('the public frame’s controls on a computer follow the token sizes', async ({ page }) => {
  await page.goto('/login');

  const languageButtons = await boxSizes([page.getByRole('button', { name: 'Русский' })]);
  const logo = await boxSizes([page.getByRole('link', { name: 'OVC' })]);

  expect(languageButtons[0]?.height).toBeGreaterThanOrEqual(40);
  expect(logo[0]?.height).toBeGreaterThanOrEqual(44);
});

test('the sidebar items, the account row and the toggle on a computer are 44 px tall', async ({ page, tutor }) => {
  await signInThroughTheApi(page, tutor);

  await page.goto('/today');

  const sizes = await boxSizes([
    page.getByRole('navigation').getByRole('link', { name: 'Сегодня' }),
    page.getByRole('navigation').getByRole('link', { name: 'Настройки' }),
    page.getByRole('button', { name: /Меню аккаунта/ }),
    page.getByRole('button', { name: 'Свернуть боковую панель' }),
  ]);
  expect(sizes.map((size) => Math.round(size.height))).toEqual([44, 44, 44, 44]);
});

test.describe('at 1440 px', () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test('the rail’s items and buttons are 44 × 44 px', async ({ page, tutor }) => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();

    const sizes = await boxSizes([
      page.getByRole('navigation').getByRole('link', { name: 'Сегодня' }),
      page.getByRole('button', { name: /Меню аккаунта/ }),
      page.getByRole('navigation').getByRole('link', { name: 'Настройки' }),
      page.getByRole('button', { name: 'Развернуть боковую панель' }),
    ]);

    for (const size of sizes) {
      expect({ width: Math.round(size.width), height: Math.round(size.height) }).toEqual({ width: 44, height: 44 });
    }
  });
});

test('the account menu closes when focus leaves it', async ({ signedInPage: page }) => {
  await page.goto('/today');
  await page.getByRole('button', { name: /Меню аккаунта/ }).click();
  await page.getByRole('button', { name: 'Выйти' }).waitFor();
  await page.getByRole('button', { name: 'Выйти' }).focus();

  await page.keyboard.press('Tab');

  await expect(page.getByRole('button', { name: 'Выйти' })).toHaveCount(0);
});

test.describe('at 900 px', () => {
  test.use({ viewport: { width: 900, height: 800 } });

  test('every public frame target is at least 44 px', async ({ page }) => {
    await page.goto('/login');

    const publicTargets = await boxSizes([
      page.getByRole('button', { name: 'Русский' }),
      page.getByRole('main').getByRole('button', { name: 'Войти', exact: true }),
    ]);

    for (const size of publicTargets) {
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('every target of the overlay is at least 44 px', async ({ page, tutor }) => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');

    await page.getByRole('button', { name: 'Показать боковую панель' }).click();

    const overlayTargets = await boxSizes([
      page.getByRole('dialog').getByRole('link', { name: 'Сегодня' }),
      page.getByRole('dialog').getByRole('button', { name: /Меню аккаунта/ }),
    ]);
    for (const size of overlayTargets) {
      expect(size.height).toBeGreaterThanOrEqual(44);
    }
  });

  test('the overlay is named and does not reopen after the window widens and narrows', async ({
    signedInPage: page,
  }) => {
    await page.goto('/today');
    await page.getByRole('button', { name: 'Показать боковую панель' }).click();
    await page.getByRole('dialog', { name: 'Боковая панель' }).waitFor();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole('button', { name: 'Свернуть боковую панель' }).waitFor();

    await page.setViewportSize({ width: 900, height: 800 });

    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeVisible();
    await expect(page.getByRole('dialog')).toBeHidden();
  });

  test('the overlay has no notification controls or reserved slot', async ({ signedInPage: page }) => {
    await page.goto('/today');

    await page.getByRole('button', { name: 'Показать боковую панель' }).click();

    const overlay = page.getByRole('dialog', { name: 'Боковая панель' });
    await expect(overlay.getByRole('button', { name: /^Уведомления/ })).toHaveCount(0);
    await expect(overlay.getByRole('link', { name: 'Уведомления', exact: true })).toHaveCount(0);
    await expect(overlay.getByRole('link', { name: 'Настройки' })).toBeVisible();
  });
});

interface HoldingServer {
  readonly origin: string;
  readonly reached: Promise<void>;
  readonly close: () => Promise<void>;
}

async function closeServer(server: Server): Promise<void> {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error === undefined) resolve();
      else reject(error);
    });
  });
}

function htmlPage(body: string): string {
  return `<!DOCTYPE html><html><head><link rel="icon" href="data:,"></head><body>${body}</body></html>`;
}

async function startHoldingServer(heldAddress: string): Promise<HoldingServer> {
  const heldPath = new URL(heldAddress, 'http://127.0.0.1').pathname;
  let markReached: () => void = () => undefined;
  const reached = new Promise<void>((resolve) => {
    markReached = resolve;
  });
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (path === heldPath) {
      markReached();
      return;
    }
    response.setHeader('Content-Type', 'text/html; charset=utf-8');
    response.end(
      path === '/frame'
        ? htmlPage(`<script>fetch(${JSON.stringify(heldAddress)}).catch(() => undefined)</script>`)
        : htmlPage('<iframe src="/frame"></iframe>'),
    );
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('the holding server has no port');
  return {
    origin: `http://127.0.0.1:${String(address.port)}`,
    reached,
    close: () => closeServer(server),
  };
}

async function removeFrame(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.querySelector('iframe')?.remove();
  });
}

async function thrownBy(action: () => unknown): Promise<string> {
  try {
    await action();
  } catch (error) {
    return error instanceof Error ? error.message : 'not an error';
  }
  return 'nothing thrown';
}

test('the diagnostics fixture records an unexpected request failure in the redacted details and its failure message', async ({
  browser,
  browserName,
}, testInfo) => {
  const invitationToken = randomBytes(32).toString('base64url');
  const queryToken = randomBytes(32).toString('base64url');
  const server = await startHoldingServer(
    `/api/v1/invitations/${invitationToken}?token=${queryToken}#token=${queryToken}`,
  );
  const context = await browser.newContext();
  const registry = diagnosticRegistry(browserName);
  await registry.watch(context);
  const page = await context.newPage();
  const watched = watchPage(page, server.origin, registry);
  const failed = page.waitForEvent('requestfailed');
  await page.goto(`${server.origin}/diagnostics`);
  await server.reached;
  let pageFailure: string;
  let registryFailure: string;
  let attached: string;

  try {
    await removeFrame(page);
    await failed;
    watched.recordUnexpected();
    pageFailure = await thrownBy(() => {
      watched.verify();
    });
    registryFailure = await thrownBy(() => registry.verify(testInfo));
    const attachment = testInfo.attachments.find((entry) => entry.name === 'browser-diagnostics');
    attached = attachment?.path === undefined ? 'no attachment' : await readFile(attachment.path, 'utf8');
  } finally {
    await context.close();
    await server.close();
  }

  expect(pageFailure).toContain('request_failure');
  expect(pageFailure).not.toContain('/api/v1/invitations');
  expect(registryFailure).not.toBe('nothing thrown');
  const redactedDetail = {
    category: 'request_failure',
    engine: browserName,
    stage: 'journey',
    route: 'unknown',
    page: `${server.origin}/diagnostics`,
    method: 'GET',
    path: '/api/v1/invitations/:redacted',
    failure: 'cancellation',
  };
  expect(JSON.parse(registryFailure)).toEqual({
    event: 'browser.diagnostics_failed',
    records: [
      {
        category: 'request_failure',
        classification: 'unknown',
        engine: browserName,
        stage: 'journey',
        route: 'unknown',
        count: 1,
      },
    ],
    missingExpectedErrors: 0,
    details: [redactedDetail],
    omittedDetails: 0,
  });
  expect(JSON.parse(attached)).toEqual({
    details: [redactedDetail],
    omitted: 0,
  });
  for (const evidence of [pageFailure, registryFailure, attached]) {
    expect(evidence).not.toContain(invitationToken);
    expect(evidence).not.toContain(queryToken);
  }
  await rm(testInfo.outputPath(), { recursive: true, force: true });
});
