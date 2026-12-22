import type { Locator, Page, Request } from '@playwright/test';

import { type TestAccount, seedAccount, signInThroughTheApi, testNetAddress } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type TestControl, diagnosedTest as test, expect, seedVerifiedUser, testControl } from './fixtures.ts';
import { accountId, expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { localDate } from './schedule.ts';
import { acceptSignedIn, accessToken, callApi, createCard, deleteAccount, endRelationship } from './tutoring.ts';

const note = '<b>Перевод</b>';
const reason = 'Неверная сумма';
const rejected = 'Отклонённые (1)';
const confirm = 'Подтвердить';
const reject = 'Отклонить…';
const attach = 'Прикрепить чек…';
const receipt = {
  name: 'receipt.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
    'base64',
  ),
};

interface Pair {
  readonly deployment: Deployment;
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly id: string;
  readonly tutorId: string;
}

async function pair(deployment: Deployment): Promise<Pair> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = await seedAccount(deployment, 'Анна Петрова', 'student', 'ru');
  const card = await createCard(deployment, tutor, 'Анна', student.email);
  await acceptSignedIn(deployment, student, card.link);
  return { deployment, tutor, student, id: card.id, tutorId: await accountId(deployment, tutor) };
}

function field(value: unknown, key: string): string {
  if (typeof value !== 'object' || value === null || !(key in value)) throw new Error(`Missing ${key}`);
  const item = (value as Record<string, unknown>)[key];
  if (typeof item !== 'string') throw new Error(`Expected string ${key}`);
  return item;
}

async function write(deployment: Deployment, token: string, path: string, body: unknown): Promise<unknown> {
  const response = await fetch(deployment.apiUrl + '/api/v1' + path, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      Origin: deployment.origin,
      'Content-Type': 'application/json',
      'X-Forwarded-For': testNetAddress(),
      Authorization: 'Bearer ' + token,
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Finance write answered ' + String(response.status));
  return response.json();
}

async function upload({ deployment, id }: Pair, token: string): Promise<string> {
  const body = new FormData();
  body.append('file', new Blob([new Uint8Array(receipt.buffer)], { type: receipt.mimeType }), receipt.name);
  const response = await fetch(deployment.apiUrl + '/api/v1/uploads?context=receipt&scope=relationship:' + id, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: { Origin: deployment.origin, 'X-Forwarded-For': testNetAddress(), Authorization: 'Bearer ' + token },
    body,
  });
  if (!response.ok) throw new Error('Uploading receipt answered ' + String(response.status));
  return field(await response.json(), 'id');
}

async function mark(p: Pair, withReceipt = false): Promise<string> {
  const token = await accessToken(p.deployment, p.student);
  const answer = await write(p.deployment, token, '/me/finance/tutors/' + p.tutorId + '/marks', {
    amount: 150000,
    paid_on: localDate(await testControl(p.deployment).now(), 'Europe/Moscow'),
    note,
    receipt_upload_id: withReceipt ? await upload(p, token) : null,
  });
  return field(answer, 'id');
}

async function decided(p: Pair, decision: 'confirm' | 'reject', withReceipt = false): Promise<void> {
  const id = await mark(p, withReceipt);
  await write(
    p.deployment,
    await accessToken(p.deployment, p.tutor),
    '/finance/marks/' + id + '/' + decision,
    decision === 'confirm' ? {} : { reason },
  );
}

async function visit(page: Page, p: Pair): Promise<void> {
  await signInThroughTheApi(page, p.tutor);
  await page.goto('/students/' + p.id + '?tab=finance');
}

async function pending(page: Page, deployment: Deployment): Promise<Pair> {
  const p = await pair(deployment);
  await mark(p);
  await visit(page, p);
  return p;
}

async function history(page: Page, p: Pair): Promise<void> {
  await page.clock.install({ time: await testControl(p.deployment).now() });
  await signInThroughTheApi(page, p.student);
  await page.goto('/tutors/' + p.tutorId + '/payments');
}

function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}
function marks(page: Page): Locator {
  return page.getByRole('heading', { name: 'Отметки ученика', exact: true });
}
function status(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}
function file(page: Page): Locator {
  return dialog(page).locator('input[type=file]');
}
function payment(page: Page): Locator {
  return page.getByRole('listitem').filter({ has: page.getByText('Оплата', { exact: true }) });
}
function link(page: Page): Locator {
  return payment(page).getByRole('link', { name: 'Чек', exact: true });
}

test('tutor marks › a payment update opens the card’s Finances tab', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await mark(p);
  await signInThroughTheApi(page, p.tutor);
  await page.goto('/today');
  const updates = page.getByRole('region', { name: 'Последние события' });

  await updates.getByRole('link', { name: /Анна: отметка об оплате/ }).click();

  await expect(page).toHaveURL('/students/' + p.id + '?tab=finance');
  await expect(marks(page)).toBeVisible();
  await expect(button(page, confirm)).toBeVisible();
});

test('tutor marks › pending comments are literal text', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await mark(p, true);

  await visit(page, p);

  await expect(marks(page)).toBeVisible();
  const pendingRow = page.getByRole('listitem').filter({ has: button(page, confirm) });
  await expect(pendingRow).toContainText(note);
  await expect(pendingRow.getByRole('link', { name: 'Чек' })).toHaveAttribute('target', '_blank');
});

for (const deleted of [false, true]) {
  test(
    'tutor marks › confirmation identifies ' + (deleted ? 'deleted account' : 'paused access'),
    async ({ page, deployment }) => {
      const p = await pair(deployment);
      await mark(p);
      if (deleted) await deleteAccount(deployment, p.student);
      else await endRelationship(deployment, p.tutor, p.id);
      await visit(page, p);

      await button(page, confirm).click();

      await expect(dialog(page)).toContainText(deleted ? 'Ученик удалил аккаунт' : 'доступ приостановлен');
      await expect(dialog(page)).not.toContainText('который видит ученик');
    },
  );
}

test('tutor marks › confirmation identifies the account and focuses Cancel', async ({ page, deployment }) => {
  const { student } = await pending(page, deployment);

  await button(page, confirm).click();

  await expect(dialog(page)).toHaveAccessibleName('Подтвердить оплату?');
  await expect(button(dialog(page), 'Отмена')).toBeFocused();
  await expect(dialog(page)).toContainText(student.name);
  await expect(dialog(page)).toContainText(student.email);
});

for (const previous of [false, true]) {
  test(
    'tutor marks › confirming books the amount and focuses ' + (previous ? 'marks' : 'entries'),
    async ({ page, deployment }) => {
      const p = await pair(deployment);
      if (previous) await decided(p, 'reject');
      await mark(p);
      await visit(page, p);
      if (previous) await button(page, rejected).waitFor();
      await button(page, confirm).click();

      await button(dialog(page), confirm).click();

      await expect(status(page, 'Оплата записана.')).toBeVisible();
      await expect(previous ? marks(page) : page.getByRole('heading', { name: 'Записи', exact: true })).toBeFocused();
      await expect(button(page, confirm)).toHaveCount(0);
      await expect(payment(page)).toHaveCount(1);
      await expect(payment(page)).toContainText('1 500 ₽');
    },
  );
}

test('tutor marks › the student sees the replacement payment with its receipt', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await decided(p, 'confirm', true);

  await history(page, p);

  await expect(payment(page)).toContainText('1 500 ₽');
  await expect(page.getByText('Ожидает подтверждения')).toHaveCount(0);
  await expect(link(page)).toBeVisible();
  await expect(link(page)).toHaveAttribute('target', '_blank');
  await expect(link(page)).toHaveAttribute('rel', 'noopener noreferrer');
});

test('tutor marks › rejection opens on the reason', async ({ page, deployment }) => {
  await pending(page, deployment);

  await button(page, reject).click();

  await expect(dialog(page)).toHaveAccessibleName('Отклонить отметку');
  await expect(dialog(page).getByRole('textbox', { name: 'Причина' })).toBeFocused();
});

test('tutor marks › rejection returns to the marks heading with reasons collapsed', async ({ page, deployment }) => {
  await pending(page, deployment);
  await button(page, reject).click();
  await dialog(page).getByRole('textbox', { name: 'Причина' }).fill(reason);

  await button(dialog(page), 'Отклонить').click();

  await expect(status(page, 'Отметка отклонена.')).toBeVisible();
  await expect(marks(page)).toBeFocused();
  await expect(button(page, rejected)).toHaveAttribute('aria-expanded', 'false');
  await expect(page.getByText(reason)).toHaveCount(0);
  await expect(button(page, confirm)).toHaveCount(0);
});

test('tutor marks › a rejected mark shows its reason to the student', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await decided(p, 'reject');

  await history(page, p);

  await expect(page.getByText('Отклонено', { exact: true })).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Отклонено' })).toContainText(reason);
});

for (const expand of [true, false]) {
  test(
    'tutor marks › focus stays on rejected marks when ' + (expand ? 'opening' : 'closing'),
    async ({ page, deployment }) => {
      const p = await pair(deployment);
      await page.clock.install({ time: await testControl(deployment).now() });
      await decided(p, 'reject');
      await visit(page, p);
      const toggle = button(page, rejected);
      if (!expand) await toggle.click();

      await toggle.click();

      await expect(toggle).toBeFocused();
      await expect(toggle).toHaveAttribute('aria-expanded', String(expand));
      await expect(page.getByText(reason, { exact: true })).toHaveCount(expand ? 1 : 0);
    },
  );
}

test('tutor marks › student deletion closes confirmation live and focuses the conflict', async ({
  page,
  deployment,
}) => {
  const p = await pair(deployment);
  const id = await mark(p);
  const token = await accessToken(deployment, p.student);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await visit(page, p);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await button(page, confirm).click();
  await dialog(page).waitFor();

  const response = await callApi(deployment, token, 'DELETE', '/me/finance/marks/' + id);

  expect(response.status).toBe(204);
  await expect(dialog(page)).toBeHidden();
  await expect(status(page, 'Данные изменились. Проверьте их и попробуйте снова.')).toBeFocused();
  await expect(button(page, confirm)).toHaveCount(0);
});
async function entryMenu(page: Page, deployment: Deployment): Promise<void> {
  const p = await pair(deployment);
  await decided(p, 'confirm');
  await visit(page, p);
  await button(payment(page), 'Действия с записью').click();
}

test('tutor marks › reversal preserves a receipt without an attachment action', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await decided(p, 'confirm', true);
  await visit(page, p);
  await button(payment(page), 'Действия с записью').click();
  await button(page, 'Отменить запись…').click();

  await button(dialog(page), 'Отменить запись').click();

  await expect(status(page, 'Запись отменена.')).toBeVisible();
  await expect(payment(page)).toContainText('отменено');
  await expect(button(payment(page), 'Действия с записью')).toHaveCount(0);
  await expect(link(page)).toBeVisible();
});

test('tutor marks › attaching a receipt opens on the file control', async ({ page, deployment }) => {
  await entryMenu(page, deployment);

  await button(page, attach).click();

  await expect(dialog(page)).toHaveAccessibleName('Прикрепить чек');
  await expect(file(page)).toBeFocused();
});

test('tutor marks › attaching to an existing payment focuses its receipt link', async ({ page, deployment }) => {
  await entryMenu(page, deployment);
  await button(page, attach).click();
  await file(page).setInputFiles(receipt);

  await button(dialog(page), 'Прикрепить').click();

  await expect(status(page, 'Чек прикреплён.')).toBeVisible();
  await expect(link(page)).toBeFocused();
  await expect(payment(page)).toHaveCount(1);
});

async function draft(page: Page, p: Pair): Promise<void> {
  await visit(page, p);
  await button(page, 'Записать оплату').click();
  await dialog(page).getByRole('textbox', { name: 'Сумма, ₽' }).fill('1500');
}

test('tutor marks › saving a payment with a picture links it to the new entry', async ({ page, deployment }) => {
  await draft(page, await pair(deployment));
  await file(page).setInputFiles(receipt);

  await button(dialog(page), 'Сохранить').click();

  await expect(status(page, 'Оплата записана.')).toBeVisible();
  await expect(payment(page)).toHaveCount(1);
  await expect(link(page)).toBeVisible();
  await expect(link(page)).toHaveAttribute('target', '_blank');
  await expect(link(page)).toHaveAttribute('rel', 'noopener noreferrer');
});

test('tutor marks › balances count outstanding marks on the student row', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await mark(p);
  await signInThroughTheApi(page, p.tutor);

  await page.goto('/finances');

  await expect(
    page.getByRole('row').filter({ has: page.getByRole('link', { name: 'Анна', exact: true }) }),
  ).toContainText('Ждут подтверждения: 1');
});

async function expireReceipt(page: Page, p: Pair, control: TestControl): Promise<void> {
  const now = await control.now();
  await page.clock.install({ time: now });
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await draft(page, p);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  const date = localDate(now, 'Europe/Moscow');
  const dateField = dialog(page).locator('input[data-finance-date]');
  await dateField.fill(date);
  await dateField.blur();
  await expect(dateField).toHaveValue(date.split('-').reverse().join('.'));
  const uploaded = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/uploads' && response.ok(),
  );
  await file(page).setInputFiles(receipt);
  await (await uploaded).finished();
  const path = '/api/v1/finance/students/' + p.id;
  const reads = ['/entries', '/marks?state=pending', '/marks?state=rejected'].map(async (suffix) => {
    const response = await page.waitForResponse(
      (candidate) => candidate.url() === p.deployment.origin + path + suffix && candidate.ok(),
    );
    await response.finished();
  });
  await page.clock.fastForward('10:00');
  await Promise.all(reads);
  const proactive = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/auth/refresh' && response.ok(),
  );
  await control.advance(24 * 60 * 60 + 60);
  await page.clock.fastForward('02:00');
  await (await proactive).finished();
  await page.getByRole('button', { name: /Меню аккаунта/, includeHidden: true }).waitFor({ timeout: 5000 });
  await page.waitForFunction(
    (chosen) =>
      document.querySelector<HTMLInputElement>('dialog[open] input[data-finance-date]')?.value ===
      chosen.split('-').reverse().join('.'),
    date,
    { timeout: 5000 },
  );
}

function paymentId(body: unknown): string {
  if (
    typeof body !== 'object' ||
    body === null ||
    !('entries' in body) ||
    !Array.isArray(body.entries) ||
    body.entries.length !== 1
  )
    throw new Error('Expected one payment');
  const entries: readonly unknown[] = body.entries;
  return field(entries[0], 'id');
}

test('tutor marks › an expired receipt preserves one payment and focuses the warning', async ({
  page,
  deployment,
  control,
  diagnostics,
}) => {
  const p = await pair(deployment);
  await expireReceipt(page, p, control);
  const payments = '/api/v1/finance/students/' + p.id + '/payments';
  const posted = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === payments && response.request().method() === 'POST' && response.ok(),
  );
  const bindings: string[] = [];
  const observe = (request: Request): void => {
    const url = new URL(request.url());
    if (
      request.method() === 'POST' &&
      url.origin === deployment.origin &&
      url.search === '' &&
      /^\/api\/v1\/finance\/entries\/[\da-f-]{36}\/receipt$/u.test(url.pathname)
    ) {
      bindings.push(url.pathname);
      if (bindings.length === 1) diagnostics.expectFailure({ method: 'POST', path: url.pathname, status: 404 });
    }
  };
  page.context().prependListener('request', observe);

  try {
    await button(dialog(page), 'Сохранить').click();

    await expect(status(page, 'Оплата записана, чек не прикреплён.')).toBeFocused();
    const id = paymentId(await (await posted).json());
    expect(bindings).toEqual(['/api/v1/finance/entries/' + id + '/receipt']);
    await expect(payment(page)).toHaveCount(1);
    await expect(payment(page)).toContainText('1 500 ₽');
    await expect(link(page)).toHaveCount(0);
    const entries = await callApi(
      deployment,
      await accessToken(deployment, p.tutor),
      'GET',
      '/finance/students/' + p.id + '/entries',
    );
    expect(entries.body).toMatchObject({ entries: [{ id, kind: 'payment', receipt: null, signed_amount: 150000 }] });
  } finally {
    page.context().off('request', observe);
  }
});
