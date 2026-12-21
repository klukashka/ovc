import type { Locator, Page } from '@playwright/test';

import { type TestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { recordLazyChunkAddresses } from './observers.ts';
import { accessToken, callApi } from './tutoring.ts';
import { unsubscribeTokenFromAReminder } from './unsubscribe.ts';

async function enabledGroups(deployment: Deployment, account: TestAccount): Promise<string> {
  const answer = await callApi(
    deployment,
    await accessToken(deployment, account),
    'GET',
    '/users/me/email-preferences',
  );
  expect(answer.status).toBe(200);
  return JSON.stringify(answer.body);
}

function tutorPreferences(off?: 'submissions' | 'lesson_reminders' | 'low_balance', morningSummary = false): string {
  return JSON.stringify({
    groups: [
      ...['lesson_reminders', 'submissions', 'message_digest', 'low_balance', 'payment_marks'].map((group) => ({
        group,
        enabled: group !== off,
      })),
      { group: 'morning_summary', enabled: morningSummary },
    ],
    student_low_balance_available: false,
  });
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

async function expectTokenNowhere(page: Page, token: string): Promise<void> {
  const stored = await page.evaluate(() => ({
    address: globalThis.location.href,
    historyState: JSON.stringify(globalThis.history.state),
    local: Object.values(globalThis.localStorage).join(' '),
    session: Object.values(globalThis.sessionStorage).join(' '),
    cookies: document.cookie,
  }));
  expect(stored.address).not.toContain(token);
  expect(stored.historyState).not.toContain(token);
  expect(stored.local).not.toContain(token);
  expect(stored.session).not.toContain(token);
  expect(stored.cookies).not.toContain(token);
}

test("settings › email switches show the role's groups and save", async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Настройки писем');
  await signInThroughTheApi(page, account);
  await page.goto('/settings/notifications');
  const switches = page.getByRole('switch');
  const submissions = page.getByRole('switch', { name: 'Сданные работы' });
  await submissions.waitFor();

  await submissions.focus();
  await page.keyboard.press('Space');

  await expect(switches).toHaveCount(6);
  await expect(switches.nth(5)).toHaveAccessibleName('Утренняя сводка');
  await expect(switches.nth(5)).toHaveAttribute('aria-checked', 'false');
  await expect(switches.nth(0)).toHaveAccessibleName('Напоминания об уроках');
  await expect(switches.nth(1)).toHaveAccessibleName('Сданные работы');
  await expect(switches.nth(2)).toHaveAccessibleName('Непрочитанные сообщения');
  await expect(page.getByText('Обязательные письма отключить нельзя', { exact: false })).toBeVisible();
  await expect(submissions).toHaveAttribute('aria-checked', 'false');
  await expect(submissions).toHaveAttribute('aria-busy', 'false');
  await expect(switches.nth(0)).toHaveAttribute('aria-checked', 'true');
  await expect(submissions).toBeFocused();
  expect(await enabledGroups(deployment, account)).toBe(tutorPreferences('submissions'));
});

test('settings › saving a money preference keeps focus on its switch', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Письма о балансе');
  await signInThroughTheApi(page, account);
  await page.goto('/settings/notifications');
  const lowBalance = page.getByRole('switch', { name: 'Низкий баланс' });
  await lowBalance.focus();

  await page.keyboard.press('Space');

  await expect(page.getByRole('heading', { name: 'Деньги' })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Отметки об оплате' })).toHaveAttribute('aria-checked', 'true');
  await expect(lowBalance).toHaveAccessibleDescription('Когда баланс ученика опускается ниже порога.');
  await expect(lowBalance).toHaveAttribute('aria-checked', 'false');
  await expect(lowBalance).toHaveAttribute('aria-busy', 'false');
  await expect(lowBalance).toBeFocused();
  expect(await enabledGroups(deployment, account)).toBe(tutorPreferences('low_balance'));
});

test('settings › opting in to the morning summary saves only that switch and keeps focus', async ({
  page,
  deployment,
}) => {
  const account = await seedVerifiedUser(deployment, 'Утренняя сводка');
  await signInThroughTheApi(page, account);
  await page.goto('/settings/notifications');
  const summary = page.getByRole('switch', { name: 'Утренняя сводка' });
  await summary.focus();

  await page.keyboard.press('Space');

  await expect(summary).toHaveAccessibleDescription(
    'Каждый день около 8:00: уроки на сегодня и сколько учеников ниже порога.',
  );
  await expect(summary).toHaveAttribute('aria-checked', 'true');
  await expect(summary).toHaveAttribute('aria-busy', 'false');
  await expect(summary).toBeFocused();
  expect(await enabledGroups(deployment, account)).toBe(tutorPreferences(undefined, true));
});

async function atColumnWidth(page: Page, control: Locator): Promise<boolean> {
  const column = await page.locator('main article').first().boundingBox();
  const box = await control.boundingBox();
  if (column === null || box === null) {
    throw new Error('the element has no layout box');
  }
  return Math.abs(box.width - column.width) <= 1;
}

test.describe('on a phone', () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test('unsubscribe › the page names the group and changes nothing until confirmed', async ({
    page,
    deployment,
    control,
  }) => {
    const account = await seedVerifiedUser(deployment, 'Отписка');
    const token = await unsubscribeTokenFromAReminder(deployment, control, account);
    const confirm = page.getByRole('button', { name: 'Turn off these emails' });
    const result = page.getByRole('status').filter({ hasText: 'These emails are turned off' });

    await page.goto(`/unsubscribe?token=${token}`);
    await confirm.waitFor();
    const confirmAtFullWidth = await atColumnWidth(page, confirm);
    const groupLineBeforeConfirming = await page.getByText('Emails: Lesson reminders').count();
    const preferencesBeforeConfirming = await enabledGroups(deployment, account);
    await confirm.click();
    await result.waitFor();

    expect(confirmAtFullWidth).toBe(true);
    expect(await atColumnWidth(page, page.getByRole('link', { name: 'All email settings' }))).toBe(true);
    expect(groupLineBeforeConfirming).toBe(1);
    expect(preferencesBeforeConfirming).toBe(tutorPreferences());
    await expect(result).toBeFocused();
    await expect(confirm).toHaveCount(0);
    await expect(page.getByText('Emails: Lesson reminders')).toBeVisible();
    await expect(page.getByRole('link', { name: 'All email settings' })).toHaveAttribute(
      'href',
      '/settings/notifications',
    );
    expect(await enabledGroups(deployment, account)).toBe(tutorPreferences('lesson_reminders'));
  });
});

test('unsubscribe › the token leaves the address and never appears in next', async ({ page, deployment, control }) => {
  const account = await seedVerifiedUser(deployment, 'Адрес отписки');
  const token = await unsubscribeTokenFromAReminder(deployment, control, account);
  const addresses = recordAddresses(page);
  const chunkAddresses = await recordLazyChunkAddresses(page, deployment.origin);
  const foreignRequests: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== deployment.origin) {
      foreignRequests.push(request.url());
    }
  });

  const opened = await page.goto(`/unsubscribe?token=${token}`);
  await page.getByRole('button', { name: 'Turn off these emails' }).click();
  await page.getByRole('status').filter({ hasText: 'These emails are turned off' }).waitFor();
  await page.getByRole('link', { name: 'All email settings' }).click();
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Password', { exact: true }).fill(account.password);
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL('/settings/notifications');
  await expect(page.getByRole('switch', { name: 'Напоминания об уроках' })).toHaveAttribute('aria-checked', 'false');
  expect(opened?.headers()['referrer-policy']).toBe('no-referrer');
  await expectTokenNowhere(page, token);
  const afterRemoval = addresses.slice(addresses.findIndex((address) => !address.includes(token)));
  expect(afterRemoval.map((address) => new URL(address).pathname + new URL(address).search)).toContain('/unsubscribe');
  expect(afterRemoval.filter((address) => address.includes(token))).toEqual([]);
  expect(addresses.map((address) => new URL(address).searchParams.get('next'))).toContain('/settings/notifications');
  expect(addresses.filter((address) => (new URL(address).searchParams.get('next') ?? '').includes(token))).toEqual([]);
  expect(chunkAddresses).not.toEqual([]);
  expect(chunkAddresses.filter((address) => address.includes(token))).toEqual([]);
  expect(foreignRequests).toEqual([]);
});

test('unsubscribe › an invalid link shows one message', async ({ page, context, diagnostics }) => {
  diagnostics.expectFailure({ method: 'GET', path: '/api/v1/unsubscribe/preview?token=v1.forged.link', status: 422 });
  const withoutToken = await context.newPage();

  await page.goto('/unsubscribe?token=v1.forged.link');
  await withoutToken.goto('/unsubscribe');

  for (const shown of [page, withoutToken]) {
    const alert = shown.getByRole('alert');
    await expect(alert).toHaveText('This link is no longer valid');
    await expect(alert).toBeFocused();
    await expect(shown.getByRole('button', { name: 'Turn off these emails' })).toHaveCount(0);
    await expect(shown.getByRole('link', { name: 'All email settings' })).toHaveAttribute(
      'href',
      '/settings/notifications',
    );
  }
});
