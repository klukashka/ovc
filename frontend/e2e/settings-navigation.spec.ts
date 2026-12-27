import type { Locator, Page } from '@playwright/test';

import { pageSettled, seedAccount, signInThroughTheApi } from './accounts.ts';
import { diagnosedTest as test, expect } from './fixtures.ts';
import { accessToken, callApi } from './tutoring.ts';

test.use({ locale: 'ru-RU' });

const sections = [
  { path: 'profile', name: 'Профиль' },
  { path: 'account', name: 'Аккаунт' },
  { path: 'notifications', name: 'Уведомления' },
  { path: 'teaching', name: 'Преподавание' },
  { path: 'data', name: 'Мои данные' },
] as const;

function navigation(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Разделы настроек' });
}

async function noOverflow(page: Page): Promise<void> {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(
    true,
  );
}

for (const role of ['tutor', 'student'] as const) {
  const allowed = sections.filter((section) => role === 'tutor' || section.path !== 'teaching');
  for (const section of allowed) {
    test(`Settings sections navigate by keyboard and focus the heading: ${role}, ${section.path}`, async ({
      page,
      deployment,
    }) => {
      const account = await seedAccount(deployment, 'Settings reader', role, 'ru');
      await signInThroughTheApi(page, account);
      await page.goto(section.path === 'profile' ? '/settings/account' : '/settings/profile');
      const link = navigation(page).getByRole('link', { name: section.name, exact: true });
      await link.focus();

      await link.press('Enter');

      await expect(page).toHaveURL(`/settings/${section.path}`);
      await expect(link).toHaveAttribute('aria-current', 'page');
      await expect(
        page.getByRole('heading', {
          level: 1,
          name: section.path === 'notifications' ? 'Настройки уведомлений' : section.name,
          exact: true,
        }),
      ).toBeFocused();
      await expect(navigation(page).getByRole('link')).toHaveText(allowed.map((item) => item.name));
      if (section.path === 'notifications') {
        await expect(page.getByRole('heading', { name: 'Необязательные письма' })).toBeVisible();
        await expect(page.getByRole('heading', { name: 'Уведомления на этом устройстве' })).toHaveCount(0);
        expect(await page.evaluate(async () => (await navigator.serviceWorker?.getRegistrations())?.length ?? 0)).toBe(
          0,
        );
      }
    });
  }

  test(`Reload keeps the addressed Settings section: ${role}`, async ({ page, deployment }) => {
    const account = await seedAccount(deployment, 'Settings reader', role, 'ru');
    await signInThroughTheApi(page, account);
    await page.goto('/settings/account');
    await navigation(page).waitFor();
    await page.getByRole('form', { name: 'Язык, часовой пояс и тема' }).waitFor();
    await pageSettled(page);

    await page.reload();

    await expect(page).toHaveURL('/settings/account');
    await expect(navigation(page).getByRole('link', { name: 'Аккаунт', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(page.getByRole('heading', { level: 1, name: 'Аккаунт', exact: true })).toBeVisible();
  });
}

test('Back restores the previous Settings section', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings reader', 'tutor', 'ru');
  await signInThroughTheApi(page, account);
  await page.goto('/settings/profile');
  await navigation(page).getByRole('link', { name: 'Аккаунт', exact: true }).click();
  await page.getByRole('form', { name: 'Язык, часовой пояс и тема' }).waitFor();

  await page.goBack();

  await expect(page).toHaveURL('/settings/profile');
  await expect(navigation(page).getByRole('link', { name: 'Профиль', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  );
  await expect(page.getByRole('heading', { level: 1, name: 'Профиль', exact: true })).toBeFocused();
});

test('Settings reflow preserves typing and focus', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings reader', 'tutor', 'ru');
  await signInThroughTheApi(page, account);
  await page.setViewportSize({ width: 1024, height: 900 });
  await page.goto('/settings/profile');
  const name = page.getByRole('textbox', { name: 'Имя', exact: true });
  await name.fill('Несохранённое имя');
  await name.focus();

  await page.setViewportSize({ width: 320, height: 900 });

  await expect(name).toHaveValue('Несохранённое имя');
  await expect(name).toBeFocused();
  await expect(navigation(page)).toHaveCSS('flex-direction', 'row');
  await noOverflow(page);
});

test('a focused Settings section link keeps focus across 1024 px', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings reader', 'tutor', 'ru');
  await signInThroughTheApi(page, account);
  await page.setViewportSize({ width: 800, height: 900 });
  await page.goto('/settings/profile');
  const link = navigation(page).getByRole('link', { name: 'Аккаунт', exact: true });
  await link.focus();

  await page.setViewportSize({ width: 1024, height: 900 });

  await expect(link).toBeFocused();
  await expect(navigation(page)).toHaveCSS('flex-direction', 'column');
  await noOverflow(page);
});

for (const width of [1024, 1440]) {
  test(`the Settings section list is 218 px beside the section: ${String(width)} px`, async ({ page, deployment }) => {
    const account = await seedAccount(deployment, 'Settings reader', 'tutor', 'ru');
    await signInThroughTheApi(page, account);
    await page.setViewportSize({ width, height: 900 });

    await page.goto('/settings/profile');

    const list = navigation(page);
    const section = page.getByRole('region', { name: 'Фото', exact: true });
    await expect(list).toHaveCSS('width', '218px');
    const listBox = await list.boundingBox();
    const sectionBox = await section.boundingBox();
    expect(listBox).not.toBeNull();
    expect(sectionBox).not.toBeNull();
    if (listBox !== null && sectionBox !== null) {
      expect(sectionBox.x - listBox.x - listBox.width).toBe(24);
      expect(sectionBox.y).toBe(listBox.y);
    }
    await noOverflow(page);
  });
}

test('Profile Save retains focus and announces success', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings writer', 'tutor', 'ru');
  const token = await accessToken(deployment, account);
  await signInThroughTheApi(page, account);
  await page.goto('/settings/profile');
  await page.getByLabel('Имя', { exact: true }).fill('Новое имя');
  await page.getByLabel('Предметы', { exact: true }).fill('Математика');
  await page.getByLabel('О себе', { exact: true }).fill('Описание');
  const form = page.getByRole('form', { name: 'Имя и описание' });
  const save = form.getByRole('button', { name: 'Сохранить', exact: true });
  await save.focus();

  await save.press('Enter');

  await expect(form.getByRole('status')).toHaveText('Сохранено.');
  await expect(save).toBeFocused();
  const stored = await callApi(deployment, token, 'GET', '/users/me');
  expect(stored.status).toBe(200);
  expect(stored.body).toMatchObject({ name: 'Новое имя', subjects: ['Математика'], bio: 'Описание' });
});

test('A refused Profile save retains typing and focuses its error', async ({ page, deployment, diagnostics }) => {
  diagnostics.expectFailure({ method: 'PATCH', path: '/api/v1/users/me', status: 422 });
  const account = await seedAccount(deployment, 'Settings writer', 'tutor', 'ru');
  await signInThroughTheApi(page, account);
  await page.goto('/settings/profile');
  const subjects = page.getByLabel('Предметы', { exact: true });
  await subjects.fill('Математика, Математика');
  const form = page.getByRole('form', { name: 'Имя и описание' });

  await form.getByRole('button', { name: 'Сохранить', exact: true }).click();

  await expect(form.getByRole('alert')).toBeFocused();
  await expect(subjects).toHaveValue('Математика, Математика');
  await expect(subjects).toHaveAttribute('aria-invalid', 'true');
  await expect(subjects).toHaveAccessibleDescription(/.+/);
});

test('Account Save retains focus and persists preferences', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings writer', 'tutor', 'ru');
  const token = await accessToken(deployment, account);
  await signInThroughTheApi(page, account);
  await page.goto('/settings/account');
  const form = page.getByRole('form', { name: 'Язык, часовой пояс и тема' });
  await form.getByLabel('Тема', { exact: true }).selectOption('dark');
  await form.locator('select[name="timezone"]').selectOption('Asia/Tokyo');
  const save = form.getByRole('button', { name: 'Сохранить', exact: true });
  await save.focus();

  await save.press('Enter');

  await expect(form.getByRole('status')).toHaveText('Сохранено.');
  await expect(save).toBeFocused();
  const stored = await callApi(deployment, token, 'GET', '/users/me');
  expect(stored.status).toBe(200);
  expect(stored.body).toMatchObject({ timezone: 'Asia/Tokyo', theme: 'dark' });
});

test("a student's Settings list has no Teaching link", async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings student', 'student', 'ru');
  await signInThroughTheApi(page, account);

  await page.goto('/settings/profile');

  await expect(navigation(page).getByRole('link')).toHaveCount(4);
  await expect(navigation(page).getByRole('link', { name: 'Преподавание', exact: true })).toHaveCount(0);
});

test('a student opening /settings/teaching sees Not found', async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings student', 'student', 'ru');
  await signInThroughTheApi(page, account);

  await page.goto('/settings/teaching');

  await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Действия с кодом' })).toHaveCount(0);
});

test("A student's Profile shows only their own read-only email", async ({ page, deployment }) => {
  const account = await seedAccount(deployment, 'Settings student', 'student', 'ru');
  const other = await seedAccount(deployment, 'Other student', 'student', 'ru');
  await signInThroughTheApi(page, account);

  await page.goto('/settings/profile');

  const email = page.getByRole('region', { name: 'Электронная почта', exact: true });
  await expect(email.locator('bdi[dir="auto"]')).toHaveText(account.email);
  await expect(email.getByText('Подтверждена', { exact: true })).toBeVisible();
  await expect(email.locator('input, button, a')).toHaveCount(0);
  await expect(page.getByText(other.email, { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('Предметы', { exact: true })).toHaveCount(0);
  await expect(page.getByLabel('О себе', { exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toHaveCount(1);
});
