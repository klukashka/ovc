import type { Page, Request } from '@playwright/test';

import { newTestAccount } from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';

function observeFont(page: Page, origin: string): (stage: 'settings') => void {
  const ids = new WeakMap<Request, number>();
  let count = 0;
  function mark(
    event: 'start' | 'finish' | 'failed' | 'http-error' | 'navigation' | 'frame' | 'error' | 'settings',
    id = 0,
  ): void {
    if (count >= 96) return;
    count += 1;
    console.log('mono-observation', count, event, id);
  }
  page.on('request', (request) => {
    if (request.isNavigationRequest()) mark('navigation');
    const url = new URL(request.url());
    if (
      url.origin === origin &&
      url.pathname.startsWith('/assets/jetbrains-mono-') &&
      url.pathname.endsWith('.woff2')
    ) {
      ids.set(request, count + 1);
      mark('start', count + 1);
    }
  });
  page.on('response', (response) => {
    const id = ids.get(response.request());
    if (id !== undefined && response.status() >= 400) mark('http-error', id);
  });
  page.on('requestfinished', (request) => {
    const id = ids.get(request);
    if (id !== undefined) mark('finish', id);
  });
  page.on('requestfailed', (request) => {
    const id = ids.get(request);
    if (id !== undefined) mark('failed', id);
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) mark('frame');
  });
  page.on('console', (message) => {
    if (message.text().includes('JetBrains Mono')) mark('error');
  });
  return mark;
}

test.use({ locale: 'ru-RU' });

test('external sign-up confirms the OVC mailbox before signing in without a password', async ({
  page,
  control,
  deployment,
}) => {
  const mark = observeFont(page, deployment.origin);
  const account = newTestAccount('Учебный репетитор');
  await page.goto('/login');
  await page.getByRole('button', { name: 'VK ID' }).click();
  await page.getByRole('button', { name: 'Mail', exact: true }).click();
  await page.getByRole('link', { name: 'Создать аккаунт OVC' }).click();
  await page.getByRole('link', { name: /Я преподаю/ }).click();
  await expect(page.getByLabel('Пароль', { exact: true })).toHaveCount(0);
  await page.getByLabel('Имя', { exact: true }).fill(account.name);
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel(/^Я даю согласие/).check();
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  await expect(page.getByRole('heading', { name: 'Проверьте почту' })).toBeVisible();
  await control.tick();
  const confirmation = (await control.mail(account.email))
    .flatMap((m) => m.links)
    .find((link) => new URL(link).pathname === '/verify-email');
  if (!confirmation) throw new Error('missing confirmation');
  await page.goto(confirmation);
  await expect(page).toHaveURL('/login');
  await page.getByRole('button', { name: 'VK ID' }).click();
  await page.getByRole('button', { name: 'Mail', exact: true }).click();
  await expect(page).toHaveURL('/today');
  await expect(page.getByRole('region', { name: 'Требует внимания' })).toBeVisible();
  mark('settings');
  await page.goto('/settings/account');
  await expect(page.getByRole('link', { name: 'Задать пароль через почту' })).toBeVisible();
});

test('external linking requires the existing account and explicit approval', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Владелец профиля');
  await page.goto('/login');
  await page.getByRole('button', { name: 'Яндекс ID' }).click();
  await page.getByRole('link', { name: 'У меня уже есть аккаунт OVC' }).click();
  await page.getByLabel('Email', { exact: true }).fill(account.email);
  await page.getByLabel('Пароль', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page).toHaveURL('/settings/account/external');
  await expect(page.getByText(account.email, { exact: false })).toBeVisible();
  await page.getByLabel('Пароль', { exact: true }).fill(account.password);
  await page.getByLabel(/^Я даю согласие/).check();
  await page.getByRole('button', { name: 'Подключить', exact: true }).click();
  await expect(page.getByRole('status')).toContainText('Способ входа подключён');
});
