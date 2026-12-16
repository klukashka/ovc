import { newTestAccount } from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';

test.use({ locale: 'ru-RU' });

test('external sign-up confirms the OVC mailbox before signing in without a password', async ({ page, control }) => {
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
  const code = page.getByRole('region', { name: 'Пригласить ученика' }).locator('bdi').filter({ visible: true });
  await expect.poll(() => code.evaluateAll((nodes) => nodes.length === 1)).toBe(true);
  const fontReady = await code.evaluateAll(async (nodes) => {
    const [element] = nodes;
    if (nodes.length !== 1 || !element) return false;
    const style = getComputedStyle(element);
    const text = element.textContent.trim();
    if (!text || !style.fontFamily.includes('JetBrains Mono')) return false;
    const faces = await document.fonts.load(style.fontWeight + ' ' + style.fontSize + ' "JetBrains Mono"', text);
    await document.fonts.ready;
    return (
      faces.length > 0 &&
      faces.every((face) => face.status === 'loaded') &&
      [...document.fonts].every((face) => face.status !== 'error' && face.status !== 'loading')
    );
  });
  expect(fontReady).toBe(true);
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
