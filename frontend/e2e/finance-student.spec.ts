import type { Locator, Page, Route } from '@playwright/test';

import { type TestAccount, signInThroughTheApi, testNetAddress } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type TestControl, diagnosedTest as test, expect, seedVerifiedUser, testControl } from './fixtures.ts';
import { accountId, expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { cancelThisLesson, editThisLesson, localClock, localDate, scheduleLessonsWithIds } from './schedule.ts';
import {
  acceptSignedIn,
  accessToken,
  callApi,
  createCard,
  createGroup,
  endRelationship,
  seedActiveStudent,
} from './tutoring.ts';

const mark = 'Отметить оплату';
const pending = 'Ожидает подтверждения';
const remove = 'Удалить отметку…';
const period = 'Период…';
const empty = 'За этот период записей нет.';
const zone = 'Europe/Moscow';
const secret = 'Только для репетитора';
const picture = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const receipt = { name: 'receipt.png', mimeType: 'image/png', buffer: Buffer.concat([picture], 200 * 1024) };

interface Pair {
  readonly deployment: Deployment;
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly cardId: string;
  readonly path: string;
  readonly api: string;
}

async function pair(deployment: Deployment): Promise<Pair> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Анна', 'ru');
  const id = await accountId(deployment, tutor);
  return { deployment, tutor, student, cardId, path: `/tutors/${id}/payments`, api: `/me/finance/tutors/${id}` };
}

function field(value: unknown, key: string): string {
  if (typeof value !== 'object' || value === null || !(key in value)) throw new Error(`Missing ${key}`);
  const item = (value as Record<string, unknown>)[key];
  if (typeof item !== 'string') throw new Error(`Expected string ${key}`);
  return item;
}

async function write(
  deployment: Deployment,
  token: string,
  path: string,
  key: string,
  body: unknown,
  method: 'POST' | 'PUT' = 'POST',
): Promise<unknown> {
  const response = await fetch(`${deployment.apiUrl}/api/v1${path}`, {
    method,
    signal: AbortSignal.timeout(10_000),
    headers: {
      Origin: deployment.origin,
      'Content-Type': 'application/json',
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Finance write answered ${String(response.status)}`);
  return response.json();
}

async function debit({ deployment, tutor, cardId }: Pair): Promise<void> {
  const token = await accessToken(deployment, tutor);
  const path = `/finance/students/${cardId}`;
  const { body } = await callApi(deployment, token, 'GET', path);
  const ledger = field(body, 'shared_ledger_id');
  await write(deployment, token, path + '/corrections', cardId, {
    amount: 240000,
    direction: 'down',
    note: secret,
    note_visible: false,
    destination: {
      kind: 'shared',
      ledger_id: ledger,
      shared_ledger_id: ledger,
      recipient_account_id: field(body, 'recipient_account_id'),
      student_access: true,
    },
  });
}

async function seedMarks(
  { deployment, student, api, cardId }: Pair,
  control: TestControl,
  count = 1,
  daysAgo = 0,
): Promise<void> {
  const token = await accessToken(deployment, student);
  const paidOn = localDate((await control.now()) - daysAgo * 86400000, zone);
  for (let index = 0; index < count; index++) {
    const created = await write(deployment, token, api + '/marks', `${cardId}-${String(index)}`, {
      amount: 150000,
      paid_on: paidOn,
    });
    if (count === 10) {
      const deleted = await callApi(deployment, token, 'DELETE', '/me/finance/marks/' + field(created, 'id'));
      if (deleted.status !== 204) throw new Error('Cannot remove mark');
    }
  }
}

function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function amount(page: Page): Locator {
  return dialog(page).getByRole('textbox', { name: 'Сумма, ₽' });
}

function file(page: Page): Locator {
  return dialog(page).locator('input[type=file]');
}

function checkLink(page: Page): Locator {
  return page.getByRole('link', { name: 'Чек', exact: true });
}

function status(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}

async function signInStudent(page: Page, p: Pair): Promise<void> {
  await page.clock.install({ time: await testControl(p.deployment).now() });
  await signInThroughTheApi(page, p.student);
}

async function open(page: Page, p: Pair): Promise<void> {
  await signInStudent(page, p);
  await page.goto(p.path);
  await button(page, mark).waitFor();
}

async function draft(page: Page, p: Pair): Promise<void> {
  await open(page, p);
  await button(page, mark).click();
  await amount(page).fill('1 500');
}

async function withReceipt(page: Page, p: Pair): Promise<void> {
  await draft(page, p);
  await file(page).setInputFiles(receipt);
}

test('student finance › My tutors links the signed balance only for active relationships', async ({
  page,
  deployment,
}) => {
  const p = await pair(deployment);
  await debit(p);
  const other = await seedVerifiedUser(deployment, 'Дарья');
  const card = await createCard(deployment, other, 'Анна', p.student.email);
  await acceptSignedIn(deployment, p.student, card.link);
  await endRelationship(deployment, other, card.id);
  await signInStudent(page, p);

  await page.goto('/tutors');

  const active = page.getByRole('row').filter({ hasText: p.tutor.name });
  const former = page.getByRole('row').filter({ hasText: other.name });
  await expect(active).toContainText('Баланс: −2 400 ₽');
  await expect(active.getByRole('link', { name: 'Оплаты' })).toHaveAttribute('href', p.path);
  await expect(former).toBeVisible();
  await expect(former).not.toContainText('Баланс:');
  await expect(former.getByRole('link', { name: 'Оплаты' })).toHaveCount(0);
});

test('student finance › navigation keeps tutor routes private and explains the debt', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await debit(p);
  const paths: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path.startsWith('/api/v1/finance/')) paths.push(path);
  });
  await signInStudent(page, p);
  await page.goto('/tutors');

  await page.getByRole('link', { name: 'Оплаты' }).click();

  await expect(page.getByRole('heading', { name: p.tutor.name, level: 1 })).toBeVisible();
  await expect(page.locator('[aria-label*="минус" i]')).toContainText('−2 400 ₽');
  await expect(page.getByText('Минус — сумма к оплате, плюс — оплачено вперёд.')).toBeVisible();
  expect(paths).toEqual([]);
});

test('student finance › a tutor cannot reach the student page', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await signInThroughTheApi(page, p.tutor);
  const reads: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/me/finance/')) reads.push(request.method());
  });

  await page.goto(p.path);

  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  expect(reads).toEqual([]);
});

test('student finance › a correction hides the private note', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await debit(p);
  await open(page, p);

  await page.getByRole('link', { name: 'Занятия' }).click();

  await expect(page).toHaveURL(/tab=lessons/);
  await expect(page.getByText('Корректировка', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(secret);
});

async function olderMark(page: Page, deployment: Deployment, control: TestControl): Promise<void> {
  const p = await pair(deployment);
  await seedMarks(p, control, 1, 55);
  await open(page, p);
  await page.getByText(empty).waitFor();
}

test('student finance › 90 days includes an older mark and announces the count', async ({
  page,
  deployment,
  control,
}) => {
  await olderMark(page, deployment, control);

  await button(page, '90 дней').click();

  await expect(button(page, '90 дней')).toBeFocused();
  await expect(button(page, '90 дней')).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/range=90/);
  await expect(status(page, 'Показано: 1')).toBeVisible();
  await expect(page.getByText(pending)).toBeVisible();
});

test('student finance › Back restores the default thirty days', async ({ page, deployment, control }) => {
  await olderMark(page, deployment, control);
  await button(page, '90 дней').click();
  await page.getByText(pending).waitFor();

  await page.goBack();

  await expect(button(page, '30 дней')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText(empty)).toBeVisible();
  await expect(page.getByText(pending)).toHaveCount(0);
});

test('student finance › the period opens on the first date', async ({ page, deployment }) => {
  await open(page, await pair(deployment));

  await button(page, period).click();

  await expect(dialog(page).getByLabel('С', { exact: true })).toBeFocused();
});

test('student finance › applying dates returns focus and announces the count', async ({
  page,
  deployment,
  control,
}) => {
  await olderMark(page, deployment, control);
  const now = await control.now();
  const from = localDate(now - 60 * 86400000, zone);
  const to = localDate(now, zone);
  await button(page, period).click();
  await dialog(page).getByLabel('С', { exact: true }).fill(from);
  await dialog(page).getByLabel('По', { exact: true }).fill(to);

  await button(dialog(page), 'Применить').click();

  await expect(button(page, period)).toBeFocused();
  await expect(status(page, 'Показано: 1')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('from')).toBe(from);
  expect(new URL(page.url()).searchParams.get('to')).toBe(to);
});

test('student finance › an ended relationship has no payments page', async ({ page, deployment, diagnostics }) => {
  const p = await pair(deployment);
  await endRelationship(deployment, p.tutor, p.cardId);
  await signInStudent(page, p);
  const periodQuery = '?from=2030-03-01&to=2030-03-30';
  diagnostics.expectFailure({ method: 'GET', path: '/api/v1' + p.api + periodQuery, status: 404 });

  await page.goto(p.path + periodQuery);

  await expect(page.getByRole('heading', { name: 'Страница не найдена' })).toBeVisible();
  await expect(button(page, mark)).toHaveCount(0);
});

test('student finance › opening a mark focuses the amount', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await open(page, p);

  await button(page, mark).click();

  await expect(amount(page)).toBeFocused();
  await expect(dialog(page)).toContainText(p.tutor.name);
});

test('student finance › Escape returns to the opener', async ({ page, deployment }) => {
  await draft(page, await pair(deployment));

  await page.keyboard.press('Escape');

  await expect(button(page, mark)).toBeFocused();
});

test('student finance › a pending mark does not change the balance', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await debit(p);
  await draft(page, p);
  await dialog(page).getByLabel('Комментарий для репетитора').fill('<b>x</b>');

  await button(dialog(page), 'Отправить').click();

  await expect(button(page, mark)).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page, 'Отметка отправлена репетитору.')).toBeVisible();
  const row = page.getByRole('listitem').filter({ hasText: pending });
  await expect(row).toContainText('1 500 ₽');
  await expect(row).toContainText('<b>x</b>');
  await expect(page.getByRole('main')).toContainText('−2 400 ₽');
});

test('student finance › a 200 KiB PNG appears on the pending mark', async ({ page, deployment }) => {
  await withReceipt(page, await pair(deployment));

  await button(dialog(page), 'Отправить').click();

  await expect(page.getByText(pending)).toBeVisible();
  await expect(checkLink(page)).toHaveAttribute('target', '_blank');
  await expect(checkLink(page)).toHaveAttribute('rel', /noopener/);
  await expect(checkLink(page)).toHaveAttribute('rel', /noreferrer/);
});

test('student finance › submitting during an upload waits for the receipt', async ({ page, deployment }) => {
  const p = await pair(deployment);
  await draft(page, p);
  const uploads = '**/api/v1/uploads?context=receipt*';
  let release: () => void = () => undefined;
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const hold = async (route: Route): Promise<void> => {
    await resumed;
    await route.continue();
  };
  await page.route(uploads, hold);
  const submit = button(dialog(page), 'Отправить');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/v1' + p.api + '/marks') writes.push(request.method());
  });
  try {
    await Promise.all([page.waitForRequest(uploads), file(page).setInputFiles(receipt)]);
    await dialog(page).getByRole('progressbar').waitFor();

    await submit.click();
    await submit.and(page.locator('[aria-busy=true]')).waitFor();
    const beforeUpload = writes.length;
    const replies = Promise.all([
      page.waitForResponse(uploads, { timeout: 5000 }),
      page.waitForResponse(
        (response) =>
          response.request().method() === 'POST' && new URL(response.url()).pathname === '/api/v1' + p.api + '/marks',
        { timeout: 5000 },
      ),
    ]);
    release();

    const [[uploaded, recorded]] = await Promise.all([replies, expect(checkLink(page)).toBeVisible()]);
    expect(beforeUpload).toBe(0);
    expect(uploaded.ok()).toBe(true);
    expect(recorded.ok()).toBe(true);
    expect(writes).toEqual(['POST']);
  } finally {
    release();
    await page.unroute(uploads, hold);
  }
});

async function sent(page: Page, p: Pair): Promise<void> {
  await withReceipt(page, p);
  await button(dialog(page), 'Отправить').click();
  await checkLink(page).waitFor();
}

test('student finance › a receipt link targets a separate tab and serves the protected picture', async ({
  page,
  deployment,
}) => {
  await sent(page, await pair(deployment));
  const link = checkLink(page);

  const result = await link.evaluate(async (element) => {
    if (!(element instanceof HTMLAnchorElement)) throw new Error('Expected a receipt link');
    const address = new URL(element.href);
    if (address.origin !== location.origin || !address.pathname.startsWith('/api/v1/files/'))
      throw new Error('Unexpected receipt origin or path');
    const response = await fetch(address, { credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
    const data = new Uint8Array(await response.arrayBuffer());
    return {
      status: response.status,
      same: response.url === address.href,
      signature: Array.from(data.slice(0, 8)),
      type: response.headers.get('content-type'),
      disposition: response.headers.get('content-disposition'),
      policy: response.headers.get('content-security-policy'),
      referrer: response.headers.get('referrer-policy'),
      cache: response.headers.get('cache-control'),
      protection: response.headers.get('x-content-type-options'),
    };
  });

  expect(result).toEqual({
    status: 200,
    same: true,
    signature: [137, 80, 78, 71, 13, 10, 26, 10],
    type: 'image/png',
    disposition: 'inline',
    policy: "default-src 'none'; sandbox; frame-ancestors 'none'",
    referrer: 'no-referrer',
    cache: 'private, no-store',
    protection: 'nosniff',
  });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
});

test('student finance › rejection shows the literal reason and removes the receipt live', async ({
  page,
  deployment,
}) => {
  const p = await pair(deployment);
  const token = await accessToken(deployment, p.tutor);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await draft(page, p);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await file(page).setInputFiles(receipt);
  await button(dialog(page), 'Отправить').click();
  await checkLink(page).waitFor();
  const { body } = await callApi(deployment, token, 'GET', `/finance/students/${p.cardId}/marks`);
  if (typeof body !== 'object' || body === null || !('marks' in body) || !Array.isArray(body.marks))
    throw new Error('Missing marks');
  const marks: readonly unknown[] = body.marks;
  const id = field(marks[0], 'id');

  await write(deployment, token, `/finance/marks/${id}/reject`, id, { reason: '<b>x</b>' });

  await expect(page.getByText('Отклонено', { exact: true })).toBeVisible();
  await expect(page.getByRole('main')).toContainText('<b>x</b>');
  await expect(checkLink(page)).toHaveCount(0);
  await expect(page.getByText(pending)).toHaveCount(0);
});

test('student finance › removing a receipt focuses the file control', async ({ page, deployment }) => {
  await withReceipt(page, await pair(deployment));
  await dialog(page).getByText(receipt.name).waitFor();
  await dialog(page).getByRole('progressbar').waitFor({ state: 'hidden' });

  await button(dialog(page), 'Убрать').click();

  await expect(file(page)).toBeFocused();
  await expect(dialog(page)).not.toContainText(receipt.name);
});

for (const [name, mimeType, size, message] of [
  ['large.png', 'image/png', 6 * 1024 * 1024, 'Файл больше 5 МБ.'],
  ['document.pdf', 'application/pdf', 1024, 'Можно приложить JPEG, PNG или WebP.'],
] as const) {
  test(`student finance › refusing ${name} focuses the field error`, async ({ page, deployment }) => {
    await draft(page, await pair(deployment));

    await file(page).setInputFiles({ name, mimeType, buffer: Buffer.alloc(size) });

    await expect(file(page)).toHaveAttribute('aria-invalid', 'true');
    await expect(dialog(page).getByRole('alert').filter({ hasText: message })).toBeFocused();
  });
}

for (const [count, code, message] of [
  [5, 409, 'У вас уже 5 отметок ждут подтверждения. Дождитесь ответа репетитора.'],
  [10, 429, 'Сегодня можно отметить не больше 10 оплат.'],
] as const) {
  test(`student finance › the limit after ${String(count)} marks focuses the alert`, async ({
    page,
    deployment,
    control,
    diagnostics,
  }) => {
    const p = await pair(deployment);
    await seedMarks(p, control, count);
    await draft(page, p);
    diagnostics.expectFailure({ method: 'POST', path: '/api/v1' + p.api + '/marks', status: code });

    await button(dialog(page), 'Отправить').click();

    await expect(dialog(page).getByRole('alert').filter({ hasText: message })).toBeFocused();
  });
}

test('student finance › deleting a pending mark opens on Cancel', async ({ page, deployment, control }) => {
  const p = await pair(deployment);
  await seedMarks(p, control);
  await open(page, p);

  await button(page, remove).click();

  await expect(button(dialog(page), 'Отмена')).toBeFocused();
});

test('student finance › cancelling deletion returns focus to the pending mark', async ({
  page,
  deployment,
  control,
}) => {
  const p = await pair(deployment);
  await seedMarks(p, control);
  await open(page, p);
  const opener = button(page, remove);
  await opener.click();

  await button(dialog(page), 'Отмена').click();

  await expect(opener).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText(pending)).toBeVisible();
});

test('student finance › deletion focuses the payments heading and announces removal', async ({
  page,
  deployment,
  control,
}) => {
  const p = await pair(deployment);
  await seedMarks(p, control);
  await open(page, p);
  await button(page, remove).click();

  await button(dialog(page), 'Удалить').click();

  await expect(page.getByRole('heading', { name: 'Оплаты', exact: true })).toBeFocused();
  await expect(status(page, 'Отметка удалена.')).toBeVisible();
  await expect(page.getByText(empty)).toBeVisible();
  await expect(page.getByText(pending)).toHaveCount(0);
});

async function schedule(p: Pair, control: TestControl, group?: string): Promise<string> {
  const start = (await control.now()) + 15 * 60000;
  const [lesson] = await scheduleLessonsWithIds(p.deployment, p.tutor, {
    ...(group === undefined ? { relationship_id: p.cardId } : { group_id: group }),
    title: 'Разговорная практика',
    date: localDate(start, zone),
    start: localClock(start, zone),
    duration_minutes: 60,
  });
  if (!lesson) throw new Error('Missing lesson');
  return lesson.id;
}

test('student finance › a renamed lesson shows its final title and individual absence reason', async ({
  page,
  deployment,
  control,
}) => {
  const p = await pair(deployment);
  const price = {
    default_price: 150000,
    expected_default_price: null,
    low_balance_threshold: null,
    expected_low_balance_threshold: null,
  };
  const changed = await callApi(
    deployment,
    await accessToken(deployment, p.tutor),
    'PATCH',
    `/finance/students/${p.cardId}/settings`,
    price,
  );
  if (changed.status !== 200) throw new Error('Cannot set lesson price');
  const lesson = await schedule(p, control);
  await editThisLesson(deployment, p.tutor, lesson, { title: 'Новая тема' });
  await control.advance(7200);
  await control.tick();
  await write(
    deployment,
    await accessToken(deployment, p.tutor),
    `/finance/lessons/${lesson}/attendance/${p.cardId}`,
    lesson,
    { mark: 'absent_charged', reason: 'illness' },
    'PUT',
  );
  await open(page, p);

  await page.getByRole('link', { name: 'Занятия' }).click();

  const charge = page.getByRole('listitem').filter({ hasText: 'Новая тема' });
  await expect(charge).toHaveCount(2);
  for (const row of [charge.first(), charge.last()]) {
    await expect(row).toContainText('Отсутствие с оплатой');
    await expect(row).toContainText('Болезнь');
    await expect(row).toContainText('−1 500 ₽');
  }
  await expect(page.getByRole('listitem').filter({ hasText: 'Отмена записи' })).toContainText('+1 500 ₽');
  await expect(page.getByRole('main')).not.toContainText('Разговорная практика');
});

test('student finance › a group fine hides the reason and other participants', async ({
  page,
  deployment,
  control,
}) => {
  const p = await pair(deployment);
  const other = await seedActiveStudent(deployment, p.tutor, 'Борис', 'ru');
  const group = await createGroup(deployment, p.tutor, 'Практика', [p.cardId, other.cardId]);
  const lesson = await schedule(p, control, group);
  await cancelThisLesson(deployment, p.tutor, lesson);
  await write(deployment, await accessToken(deployment, p.tutor), `/finance/lessons/${lesson}/fines`, lesson, {
    participant_relationship_id: p.cardId,
    amount: 80000,
    reason: 'illness',
  });
  await open(page, p);

  await page.getByRole('link', { name: 'Занятия' }).click();

  const fine = page.getByRole('listitem').filter({ hasText: 'Штраф' });
  await expect(fine).toContainText('−800 ₽');
  await expect(fine).not.toContainText('Болезнь');
  await expect(fine).not.toContainText(other.student.name);
});

test('student finance › renaming a future lesson refetches the open lessons tab live', async ({
  page,
  deployment,
  control,
}) => {
  const p = await pair(deployment);
  const lesson = await schedule(p, control);
  const path = '/api/v1' + p.api;
  await signInStudent(page, p);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await page.goto(p.path + '?tab=lessons');
  await page.getByText(empty).waitFor();
  await expectRefetchedAfterTheSocketIsReady(traffic);
  const read = page.waitForResponse(
    (response) => new URL(response.url()).pathname === path && response.request().method() === 'GET',
  );

  await editThisLesson(deployment, p.tutor, lesson, { title: 'Новая тема' });

  expect((await read).status()).toBe(200);
  await expect(page.getByRole('link', { name: 'Занятия' })).toHaveAttribute('aria-current', 'page');
});
