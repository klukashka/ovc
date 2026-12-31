import type { Locator, Page, Response } from '@playwright/test';

import { type TestAccount, newTestAccount, seedAccount, signInThroughTheApi, testNetAddress } from './accounts.ts';
import { expectDangerConfirmation } from './dangerActions.ts';
import type { Deployment } from './deployment.ts';
import { type TestControl, diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { HeldRequests } from './held-requests.ts';
import { apiRequestsInFlight } from './observers.ts';
import { accountId, expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { cancelThisLesson, localClock, localDate, scheduleLessonsWithIds } from './schedule.ts';
import {
  acceptSignedIn,
  accessToken,
  callApi,
  createCard,
  createGroup,
  seedActiveStudent,
  seedInvitedCards,
  signUpOnInvitation,
} from './tutoring.ts';

const payment = 'Записать оплату';
const correction = 'Корректировка';
const carry = 'Показать баланс ученику';
const fine = 'Начислить штраф';
const settings = 'Изменить цену и порог…';
const more = 'Ещё';
const entryMenu = 'Действия с записью';
const reverse = 'Отменить запись';
const undo = 'Отменить перенос';
const attendance = 'Отметить посещаемость…';
const lessonMenu = 'Действия с уроком';
const groupMenu = 'Действия с группой';
const zone = 'Europe/Moscow';

interface Card {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly id: string;
}

async function linkedCard(deployment: Deployment, withCredit = false): Promise<Card> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = await seedAccount(deployment, 'Анна Петрова', 'student', 'ru');
  const card = await createCard(deployment, tutor, 'Анна', student.email);
  if (withCredit) await privateCredit(deployment, tutor, card.id);
  await acceptSignedIn(deployment, student, card.link);
  return { tutor, student, id: card.id };
}

function finance(id: string): string {
  return `/students/${id}?tab=finance`;
}

async function visit(page: Page, account: TestAccount, path: string): Promise<void> {
  await signInThroughTheApi(page, account);
  await page.goto(path);
}

async function openCard(page: Page, deployment: Deployment, withCredit = false): Promise<Card> {
  const card = await linkedCard(deployment, withCredit);
  await visit(page, card.tutor, finance(card.id));
  return card;
}

async function financeWrite(
  deployment: Deployment,
  token: string,
  path: string,
  key: string,
  body: unknown,
  method: 'POST' | 'PUT' = 'POST',
): Promise<unknown> {
  const response = await fetch(`${deployment.apiUrl}/api/v1/finance/${path}`, {
    signal: AbortSignal.timeout(10_000),
    method,
    headers: {
      'Content-Type': 'application/json',
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${token}`,
      'Idempotency-Key': key,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`Writing finance data answered ${String(response.status)}`);
  return response.json();
}

async function postEntry(
  deployment: Deployment,
  token: string,
  path: string,
  key: string,
  body: unknown,
): Promise<unknown> {
  const result = await financeWrite(deployment, token, path, key, body);
  if (typeof result !== 'object' || result === null || !('entries' in result) || !Array.isArray(result.entries)) {
    throw new Error('Missing entries');
  }
  const entries: readonly unknown[] = result.entries;
  return entries[0];
}

async function privateCredit(deployment: Deployment, tutor: TestAccount, id: string): Promise<void> {
  await postEntry(deployment, await accessToken(deployment, tutor), `students/${id}/payments`, id, {
    amount: 150000,
    payment_date: '2030-03-10',
    destination: {
      kind: 'tutor_only',
      own_private: true,
      shared_ledger_id: null,
      recipient_account_id: null,
      student_access: false,
    },
  });
}

async function existingCredit(deployment: Deployment, card: Card, count = 1): Promise<string> {
  const token = await accessToken(deployment, card.tutor);
  const path = `students/${card.id}`;
  const { body } = await callApi(deployment, token, 'GET', `/finance/${path}`);
  if (
    typeof body !== 'object' ||
    body === null ||
    !('shared_ledger_id' in body) ||
    !('ledgers' in body) ||
    !Array.isArray(body.ledgers)
  )
    throw new Error('Missing ledgers');
  const ledgers: readonly unknown[] = body.ledgers;
  const ledger = ledgers.find(
    (item: unknown) => typeof item === 'object' && item !== null && 'kind' in item && item.kind === 'tutor_only',
  );
  if (typeof ledger !== 'object' || ledger === null || !('id' in ledger)) throw new Error('Missing private ledger');
  let id = '';
  for (let index = 0; index < count; index++) {
    const entry = await postEntry(deployment, token, `${path}/payments`, `${card.id}-${String(index)}`, {
      amount: 50000,
      payment_date: '2030-03-11',
      destination: {
        kind: 'tutor_only',
        ledger_id: ledger.id,
        shared_ledger_id: body.shared_ledger_id,
        recipient_account_id: null,
        student_access: true,
      },
    });
    if (typeof entry !== 'object' || entry === null || !('id' in entry) || typeof entry.id !== 'string')
      throw new Error('Missing payment');
    id = entry.id;
  }
  return id;
}

function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

function dialog(page: Page): Locator {
  return page.getByRole('dialog');
}

function save(page: Page): Locator {
  return button(dialog(page), 'Сохранить');
}

function amount(page: Page): Locator {
  return dialog(page).getByRole('textbox', { name: 'Сумма, ₽' });
}

function row(page: Page, text: string): Locator {
  return page.getByRole('listitem').filter({ has: page.getByText(text, { exact: true }) });
}

function status(page: Page, text: string): Locator {
  return page.getByRole('status').filter({ hasText: text });
}

async function choose(page: Page, menu: string, action: string): Promise<void> {
  await button(page, menu).click();
  await button(page, action + '…').click();
}

test('finance › opening a payment focuses the amount and identifies the recipient', async ({ page, deployment }) => {
  const { student } = await openCard(page, deployment);

  await button(page, payment).click();

  await expect(amount(page)).toBeFocused();
  await expect(dialog(page)).toContainText(student.name);
  await expect(dialog(page)).toContainText(student.email);
  await expect(dialog(page)).toContainText('Видно только вам');
});

test('finance › saving a payment updates the total, announces and returns focus', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await button(page, payment).click();
  await amount(page).fill('1 500');
  await dialog(page).getByLabel('Заметка').fill('<b>текст</b>');

  await save(page).click();

  await expect(button(page, payment)).toBeFocused();
  await expect(status(page, 'Оплата записана.')).toBeVisible();
  await expect(row(page, 'Оплата')).toContainText('<b>текст</b>');
  await expect(page.getByText('Предоплата: 1 500 ₽')).toBeVisible();
});

test('finance › a second submit while the payment is in flight sends only one write', async ({ page, deployment }) => {
  const card = await openCard(page, deployment);
  await button(page, payment).click();
  await amount(page).fill('1500');
  const address = `**/api/v1/finance/students/${card.id}/payments`;
  const held = new HeldRequests();
  const release = await held.hold(page, address);
  let sent = 0;
  page.on('request', (request) => {
    if (request.url().endsWith('/payments')) sent++;
  });
  try {
    await Promise.all([page.waitForRequest(address), save(page).click()]);
    await save(page).and(page.locator('[aria-busy=true]')).waitFor();

    await save(page).click({ force: true });
    await release();

    await expect(row(page, 'Оплата')).toHaveCount(1);
    await expect(page.getByText('Предоплата: 1 500 ₽')).toBeVisible();
    expect(sent).toBe(1);
  } finally {
    await held.releaseAll();
  }
});

test('finance › a malformed payment marks the amount invalid', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await button(page, payment).click();
  await amount(page).fill('abc');

  await save(page).click();

  await expect(amount(page)).toHaveAttribute('aria-invalid', 'true');
  await expect(dialog(page)).toContainText('Введите сумму в рублях');
});

test('finance › Escape returns focus to the payment opener', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await button(page, payment).click();
  await amount(page).waitFor();

  await page.keyboard.press('Escape');

  await expect(button(page, payment)).toBeFocused();
});

test('finance › activation during a private payment refuses the stale choice without resubmitting', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = await seedAccount(deployment, 'Анна', 'student', 'ru');
  const card = await createCard(deployment, tutor, 'Анна', student.email);
  await visit(page, tutor, finance(card.id));
  await button(page, payment).click();
  await amount(page).fill('1500');
  await acceptSignedIn(deployment, student, card.link);
  const path = `/api/v1/finance/students/${card.id}/payments`;
  diagnostics.expectFailure({ method: 'POST', path, status: 409 });
  let writes = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === path) writes++;
  });

  await save(page).click();

  await expect(status(page, 'Счёт изменился. Выберите счёт заново.')).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Записей пока нет.')).toBeVisible();
  expect(writes).toBe(1);
});

test('finance › a fresh choice after activation sends a new key to the selected ledger', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = await seedAccount(deployment, 'Анна', 'student', 'ru');
  const card = await createCard(deployment, tutor, 'Анна', student.email);
  await privateCredit(deployment, tutor, card.id);
  await visit(page, tutor, finance(card.id));
  await button(page, payment).click();
  await amount(page).fill('500');
  await acceptSignedIn(deployment, student, card.link);
  const path = `/api/v1/finance/students/${card.id}/payments`;
  diagnostics.expectFailure({ method: 'POST', path, status: 409 });
  const keys = new Set<string>();
  page.on('request', (request) => {
    const key = request.headers()['idempotency-key'];
    if (new URL(request.url()).pathname === path && key !== undefined) keys.add(key);
  });
  await save(page).click();
  await status(page, 'Счёт изменился. Выберите счёт заново.').waitFor();
  await row(page, 'Видит ученик').waitFor();
  await button(page, payment).click();
  await amount(page).fill('500');
  await dialog(page).getByRole('combobox', { name: 'Куда записать' }).selectOption({ index: 1 });

  await save(page).click();

  await expect(status(page, 'Оплата записана.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Только вы', hasNotText: 'Оплата' })).toContainText(
    '2 000 ₽',
  );
  await expect(row(page, 'Видит ученик')).toContainText('0 ₽');
  expect(keys.size).toBe(2);
});

test('finance › correction opens on direction with the linked account and disclosure off', async ({
  page,
  deployment,
}) => {
  const { student } = await openCard(page, deployment, true);

  await choose(page, more, correction);

  await expect(dialog(page).getByLabel('Уменьшить баланс')).toBeFocused();
  await expect(dialog(page)).toContainText(student.name);
  await expect(dialog(page)).toContainText(student.email);
  await expect(dialog(page).getByRole('checkbox', { name: 'Показать заметку ученику' })).not.toBeChecked();
});

test('finance › switching to private and back resets disclosure', async ({ page, deployment }) => {
  await openCard(page, deployment, true);
  await choose(page, more, correction);
  const consent = dialog(page).getByRole('checkbox', { name: 'Показать заметку ученику' });
  const target = dialog(page).getByRole('combobox', { name: 'Куда записать' });
  await consent.check();
  await target.selectOption({ index: 1 });

  await target.selectOption({ index: 0 });

  await expect(consent).toBeVisible();
  await expect(consent).not.toBeChecked();
});

test('finance › saving a correction returns focus to the balance menu', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await choose(page, more, correction);
  await amount(page).fill('500');
  await dialog(page).getByLabel('Заметка').fill('Исправление');

  await save(page).click();

  await expect(button(page, more)).toBeFocused();
  await expect(status(page, 'Корректировка записана.')).toBeVisible();
  await expect(row(page, correction)).toContainText('Исправление');
  await expect(page.getByText('Долг ученика: 500 ₽')).toBeVisible();
});

test('finance › cancelling a correction returns focus to its menu', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await choose(page, more, correction);

  await button(dialog(page), 'Отмена').click();

  await expect(button(page, more)).toBeFocused();
});

test('finance › opening settings focuses the default price', async ({ page, deployment }) => {
  await openCard(page, deployment);

  await button(page, settings).click();

  await expect(dialog(page).getByLabel('Цена урока, ₽')).toBeFocused();
});

test('finance › saving price and threshold announces and restores focus', async ({ page, deployment }) => {
  await openCard(page, deployment);
  await button(page, settings).click();
  await dialog(page).getByLabel('Цена урока, ₽').fill('1500');
  await dialog(page).getByLabel('Напомнить, когда баланс ниже').fill('300');

  await save(page).click();

  await expect(button(page, settings)).toBeFocused();
  await expect(status(page, 'Сохранено.')).toBeVisible();
  await expect(page.getByText('Цена урока: 1 500 ₽')).toBeVisible();
  await expect(page.getByText(/Напомнить, когда баланс ниже.*300\s₽/)).toBeVisible();
});

test('finance › a provisional card offers no carry-over', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = newTestAccount('Анна', 'student');
  const card = await createCard(deployment, tutor, 'Анна', student.email);
  await privateCredit(deployment, tutor, card.id);
  await signUpOnInvitation(deployment, card.link, student, 'ru');
  await visit(page, tutor, finance(card.id));

  await button(page, more).click();

  await expect(button(page, correction + '…')).toBeVisible();
  await expect(button(page, carry + '…')).toHaveCount(0);
});

async function mergeCredit(deployment: Deployment, card: Card): Promise<void> {
  const extra = await createCard(deployment, card.tutor, 'Вторая карточка', null);
  await privateCredit(deployment, card.tutor, extra.id);
  await acceptSignedIn(deployment, card.student, extra.link);
}

test('finance › a merged card labels each balance separately', async ({ page, deployment }) => {
  const card = await linkedCard(deployment);
  await mergeCredit(deployment, card);
  await signInThroughTheApi(page, card.tutor);

  await page.goto(finance(card.id));

  await expect(row(page, 'Видит ученик')).toContainText('0 ₽');
  await expect(
    row(page, 'Только вы — перенесено с объединённой карточки').filter({ hasNotText: 'Оплата' }),
  ).toContainText('1 500 ₽');
});

test('finance › carrying more than one private balance focuses the source choice', async ({ page, deployment }) => {
  const card = await linkedCard(deployment, true);
  await mergeCredit(deployment, card);
  await visit(page, card.tutor, finance(card.id));

  await choose(page, more, carry);

  await expect(dialog(page).getByRole('combobox', { name: 'Перенести со счёта' })).toBeFocused();
});

test('finance › a single source opens on Cancel and identifies the recipient', async ({ page, deployment }) => {
  const { student } = await openCard(page, deployment, true);

  await choose(page, more, carry);

  await expect(button(dialog(page), 'Отмена')).toBeFocused();
  await expect(dialog(page)).toContainText(student.name);
  await expect(dialog(page)).toContainText(student.email);
  await expect(dialog(page)).toContainText('1 500 ₽');
});

test('finance › carry-over records both legs and returns focus to the menu', async ({ page, deployment }) => {
  await openCard(page, deployment, true);
  await choose(page, more, carry);

  await button(dialog(page), carry).click();

  await expect(button(page, more)).toBeFocused();
  await expect(status(page, 'Баланс перенесён.')).toBeVisible();
  await expect(row(page, 'Перенос баланса')).toHaveCount(2);
  await expect(row(page, 'Видит ученик').filter({ hasNotText: 'Перенос баланса' })).toContainText('1 500 ₽');
  await expect(
    page.getByRole('listitem').filter({ hasText: 'Только вы', hasNotText: /Оплата|Перенос баланса/ }),
  ).toContainText('0 ₽');
});

test('finance › a newer private payment prevents carrying the wrong balance', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const card = await openCard(page, deployment, true);
  await choose(page, more, carry);
  await dialog(page).getByText('Ученик увидит эту предоплату на своём балансе.').waitFor();
  await existingCredit(deployment, card);
  diagnostics.expectFailure({ method: 'POST', path: `/api/v1/finance/students/${card.id}/carry-overs`, status: 409 });

  await button(dialog(page), carry).click();

  await expect(status(page, 'Баланс изменился. Проверьте сумму и перенесите снова.')).toBeFocused();
  await expect(dialog(page)).toHaveCount(0);
  await expect(page.getByText('Предоплата: 2 000 ₽')).toBeVisible();
  await expect(row(page, 'Перенос баланса')).toHaveCount(0);
});

test('finance › undoing a transfer opens on Cancel', async ({ page, deployment }) => {
  await openCard(page, deployment, true);
  await choose(page, more, carry);
  await button(dialog(page), carry).click();
  await dialog(page).waitFor({ state: 'hidden' });

  await button(row(page, 'Перенос баланса'), entryMenu).first().click();
  await button(page, undo + '…').click();

  await expectDangerConfirmation(dialog(page), undo, 'Отмена');
});

test('finance › reversing a payment opens on Cancel', async ({ page, deployment }) => {
  await openCard(page, deployment, true);

  await choose(page, entryMenu, reverse);

  await expectDangerConfirmation(dialog(page), reverse, 'Отмена');
});

test('finance › reversing a payment removes its menu and focuses the entries heading', async ({ page, deployment }) => {
  await openCard(page, deployment, true);
  await choose(page, entryMenu, reverse);

  await button(dialog(page), reverse).click();

  await expect(page.getByRole('heading', { name: 'Записи', exact: true })).toBeFocused();
  await expect(status(page, 'Запись отменена.')).toBeVisible();
  await expect(row(page, 'Оплата')).toContainText('отменено');
  await expect(button(row(page, 'Оплата'), entryMenu)).toHaveCount(0);
});

test('finance › a reversal elsewhere closes an obsolete confirmation onto the notice', async ({ page, deployment }) => {
  const card = await linkedCard(deployment, true);
  const id = await existingCredit(deployment, card);
  const token = await accessToken(deployment, card.tutor);
  await signInThroughTheApi(page, card.tutor);
  const traffic = trafficAfterReady(page, [`/api/v1/finance/students/${card.id}`]);
  await traffic.initialize();
  await page.goto(finance(card.id));
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await button(row(page, 'Оплата').filter({ hasNotText: /1\s500/ }), entryMenu).click();
  await button(page, reverse + '…').click();
  await dialog(page).waitFor();

  await postEntry(deployment, token, `entries/${id}/reverse`, id, {});

  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page, 'Данные изменились. Проверьте их и попробуйте снова.')).toBeFocused();
});

test('finance › showing more focuses the first entry after the initial thirty', async ({ page, deployment }) => {
  const card = await linkedCard(deployment, true);
  await existingCredit(deployment, card, 30);
  await visit(page, card.tutor, finance(card.id));

  await button(page, 'Показать ещё').click();

  await expect(row(page, 'Оплата')).toHaveCount(31);
  await expect(row(page, 'Оплата').nth(30)).toBeFocused();
});

async function groupOfTwo(deployment: Deployment, card: Card): Promise<string> {
  const second = await seedActiveStudent(deployment, card.tutor, 'Борис', 'ru');
  return createGroup(deployment, card.tutor, 'Практика', [card.id, second.cardId]);
}

async function schedule(deployment: Deployment, control: TestControl, card: Card, group?: string): Promise<string> {
  const start = (await control.now()) + 15 * 60_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, card.tutor, {
    ...(group === undefined ? { relationship_id: card.id } : { group_id: group }),
    title: 'Разговорная практика',
    date: localDate(start, zone),
    start: localClock(start, zone),
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('Missing scheduled lesson');
  return lesson.id;
}

type Stage = 'cancelled' | 'ended' | 'scheduled' | 'group';

async function pricedLesson(
  deployment: Deployment,
  control: TestControl,
  stage: Stage,
): Promise<{ card: Card; lesson: string }> {
  const card = await linkedCard(deployment);
  const group = stage === 'group' ? await groupOfTwo(deployment, card) : undefined;
  const price = { default_price: 150000, expected_default_price: null };
  const changed = await callApi(
    deployment,
    await accessToken(deployment, card.tutor),
    'PATCH',
    group === undefined ? `/finance/students/${card.id}/settings` : `/finance/groups/${group}/price`,
    group === undefined ? { ...price, low_balance_threshold: null, expected_low_balance_threshold: null } : price,
  );
  if (changed.status !== 200) throw new Error(`Setting a price answered ${String(changed.status)}`);
  const lesson = await schedule(deployment, control, card, group);
  if (stage === 'cancelled') await cancelThisLesson(deployment, card.tutor, lesson);
  if (stage === 'ended' || stage === 'group') {
    await control.advance(7200);
    await control.tick();
  }
  return { card, lesson };
}

async function lessonPage(page: Page, deployment: Deployment, control: TestControl, stage: Stage): Promise<Card> {
  const { card, lesson } = await pricedLesson(deployment, control, stage);
  await visit(page, card.tutor, `/lessons/${lesson}`);
  return card;
}

test('finance › opening the tab shows the automatic debt for a handled lesson', async ({
  page,
  deployment,
  control,
}) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'ended');
  await visit(page, card.tutor, `/students/${card.id}`);
  const tab = page.getByRole('main').getByRole('link', { name: 'Финансы', exact: true });
  await tab.focus();

  await page.keyboard.press('Enter');

  await expect(tab).toBeFocused();
  await expect(tab).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('Долг ученика: 1 500 ₽')).toBeVisible();
  await expect(row(page, 'Урок')).toContainText('автоматически');
  await expect(row(page, 'Урок').getByRole('link', { name: 'Разговорная практика' })).toHaveAttribute(
    'href',
    `/lessons/${lesson}`,
  );
});

test('finance › the charge menu offers attendance instead of reversal', async ({ page, deployment, control }) => {
  const { card } = await pricedLesson(deployment, control, 'ended');
  await visit(page, card.tutor, finance(card.id));

  await button(row(page, 'Урок'), entryMenu).click();

  await expect(button(page, 'Изменить посещаемость…')).toBeVisible();
  await expect(button(page, reverse + '…')).toHaveCount(0);
});

test('finance › an ended lesson has a locked price and no fine action', async ({ page, deployment, control }) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'ended');
  await signInThroughTheApi(page, card.tutor);

  await page.goto(`/lessons/${lesson}`);

  await expect(page.getByText('Цена урока', { exact: true })).toBeVisible();
  await expect(page.getByText(/начислено 1\s500\s₽/)).toBeVisible();
  await expect(button(page, 'Изменить…')).toHaveCount(0);
  await expect(button(page, lessonMenu)).toHaveCount(0);
  await expect(button(page, fine + '…')).toHaveCount(0);
});

test('finance › a student opens the lesson without tutor finance controls or network reads', async ({
  page,
  deployment,
  control,
}) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'ended');
  await signInThroughTheApi(page, card.student);
  let requests = 0;
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.split('/').includes('finance')) requests++;
  });

  await page.goto(`/lessons/${lesson}`);

  await expect(page.getByRole('heading', { name: 'Разговорная практика', level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Об уроке', exact: true })).toBeVisible();
  await expect(page.getByText('Посещаемость', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Цена урока', { exact: true })).toHaveCount(0);
  expect(requests).toBe(0);
});

test('finance › attendance opens on the first checked mark', async ({ page, deployment, control }) => {
  await lessonPage(page, deployment, control, 'group');

  await button(page, attendance).click();

  const first = dialog(page).getByRole('radio', { name: 'Был', exact: true }).first();
  await expect(first).toBeChecked();
  await expect(first).toBeFocused();
});

test('finance › a missed lesson disables all participant marks and offers one common reason', async ({
  page,
  deployment,
  control,
}) => {
  await lessonPage(page, deployment, control, 'group');
  await button(page, attendance).click();

  await dialog(page).getByRole('checkbox', { name: 'Урок не состоялся' }).check();

  await expect(dialog(page).getByRole('radio', { disabled: true })).toHaveCount(6);
  await expect(dialog(page).getByRole('combobox', { name: 'Причина' })).toBeEnabled();
});

test('finance › attendance writes only the changed mark and reverses its charge', async ({
  page,
  deployment,
  control,
}) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'group');
  await visit(page, card.tutor, `/lessons/${lesson}`);
  await button(page, attendance).click();
  const participant = dialog(page).getByRole('group', { name: 'Анна' });
  await participant.getByRole('radio', { name: 'Не был, без оплаты' }).check();
  await participant.getByRole('combobox', { name: 'Причина' }).selectOption('student_skip');
  const changes: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (request.method() === 'PUT' && path.includes('/attendance/')) changes.push(path);
  });

  await save(page).click();

  await expect(button(page, attendance)).toBeFocused();
  await expect(status(page, 'Посещаемость сохранена.')).toBeVisible();
  expect(changes).toEqual([`/api/v1/finance/lessons/${lesson}/attendance/${card.id}`]);
  await page.goto(finance(card.id));
  await expect(row(page, 'Урок')).toContainText('отменено');
  await expect(page.getByText('Баланс: 0 ₽')).toBeVisible();
});

test('finance › marking a lesson not held saves every participant with a separate key', async ({
  page,
  deployment,
  control,
}) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'group');
  const token = await accessToken(deployment, card.tutor);
  await visit(page, card.tutor, `/lessons/${lesson}`);
  await button(page, attendance).click();
  await dialog(page).getByRole('checkbox', { name: 'Урок не состоялся' }).check();
  await dialog(page).getByRole('combobox', { name: 'Причина' }).selectOption('holiday');
  const keys = new Set<string>();
  const paths: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'PUT' && request.url().includes('/attendance/')) {
      const key = request.headers()['idempotency-key'];
      if (key !== undefined) keys.add(key);
      paths.push(new URL(request.url()).pathname);
    }
  });

  await save(page).click();

  await expect(status(page, 'Посещаемость сохранена.')).toBeVisible();
  expect(keys.size).toBe(2);
  expect(paths).toHaveLength(2);
  expect(new Set(paths).size).toBe(2);
  const saved = await callApi(deployment, token, 'GET', `/finance/lessons/${lesson}`);
  expect(saved.status).toBe(200);
  expect(saved.body).toMatchObject({
    attendance: [
      { mark: 'not_held', reason: 'holiday' },
      { mark: 'not_held', reason: 'holiday' },
    ],
  });
});

test('finance › lesson price opens on the inherited option', async ({ page, deployment, control }) => {
  await lessonPage(page, deployment, control, 'scheduled');

  await button(page, 'Изменить…').click();

  await expect(dialog(page).getByRole('radio', { name: 'По цене ученика или группы' })).toBeFocused();
});

test('finance › saving a lesson price restores focus to its opener', async ({ page, deployment, control }) => {
  await lessonPage(page, deployment, control, 'scheduled');
  await button(page, 'Изменить…').click();
  await dialog(page).getByRole('radio', { name: 'Своя цена' }).check();
  await dialog(page).getByLabel('Цена, ₽').fill('550');

  await save(page).click();

  await expect(button(page, 'Изменить…')).toBeFocused();
  await expect(status(page, 'Сохранено.')).toBeVisible();
  await expect(page.getByText('550 ₽')).toBeVisible();
});

test('finance › a concurrent price edit closes the stale lesson dialog onto the notice', async ({
  page,
  deployment,
  control,
  diagnostics,
}) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'scheduled');
  const lessonPath = `/api/v1/finance/lessons/${lesson}`;
  await signInThroughTheApi(page, card.tutor);
  const traffic = trafficAfterReady(page, [lessonPath]);
  await traffic.initialize();
  await page.goto(`/lessons/${lesson}`);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await button(page, 'Изменить…').click();
  await dialog(page).getByRole('radio', { name: 'Бесплатно' }).check();
  const path = `/finance/lessons/${lesson}/price`;
  const address = `**/api/v1${path}`;
  const reads: Response[] = [];
  const collectRead = (response: Response): void => {
    if (response.request().method() === 'GET' && new URL(response.url()).pathname === lessonPath) {
      reads.push(response);
    }
  };
  page.on('response', collectRead);
  diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1${path}`, status: 409 });
  try {
    const changed = await callApi(deployment, await accessToken(deployment, card.tutor), 'PATCH', path, {
      price_override: 55000,
      expected_price_override: null,
      free: false,
      expected_free: false,
    });
    if (changed.status !== 200) throw new Error(`Updating the price answered ${String(changed.status)}`);

    const [stale] = await Promise.all([page.waitForResponse(address), save(page).click()]);
    expect(stale.request().method()).toBe('PATCH');
    expect(stale.status()).toBe(409);
    await expect(dialog(page)).toHaveCount(0);
    await expect(status(page, 'Этот урок тем временем изменился. Проверьте данные.')).toBeFocused();
    await expect(page.getByText('550 ₽', { exact: true })).toBeVisible();
    const prices: unknown[] = await Promise.all(
      reads.filter((read) => read.status() === 200).map((read) => read.json()),
    );
    expect(prices).toContainEqual(expect.objectContaining({ price_override: 55000, free: false }));
  } finally {
    page.off('response', collectRead);
  }
});

test('finance › the worker handles a free lesson without a charge', async ({ page, deployment, control }) => {
  const { card, lesson } = await pricedLesson(deployment, control, 'scheduled');
  await visit(page, card.tutor, `/lessons/${lesson}`);
  await button(page, 'Изменить…').click();
  await dialog(page).getByRole('radio', { name: 'Бесплатно' }).check();
  await save(page).click();
  await dialog(page).waitFor({ state: 'hidden' });
  await page.goto('/favicon.svg');
  await control.advance(7200);

  await control.tick();

  const token = await accessToken(deployment, card.tutor);
  const handled = await callApi(deployment, token, 'GET', `/finance/lessons/${lesson}`);
  expect(handled.body).toMatchObject({ free: true, attendance: [{ handled: true, charge_entry_id: null }] });
  const entries = await callApi(deployment, token, 'GET', `/finance/students/${card.id}/entries`);
  expect(entries.body).toMatchObject({ entries: [] });
});

test('finance › editing a group opens on its name', async ({ page, deployment }) => {
  const card = await linkedCard(deployment);
  const group = await groupOfTwo(deployment, card);
  await visit(page, card.tutor, `/groups/${group}`);

  await choose(page, groupMenu, 'Название и цвет');

  await expect(dialog(page).getByRole('textbox', { name: 'Название', exact: true })).toBeFocused();
});

test('finance › saving only the group price announces and returns focus to the menu', async ({ page, deployment }) => {
  const card = await linkedCard(deployment);
  const group = await groupOfTwo(deployment, card);
  await visit(page, card.tutor, `/groups/${group}`);
  await choose(page, groupMenu, 'Название и цвет');
  await dialog(page).getByLabel('Цена урока, ₽').fill('800');

  await save(page).click();

  await expect(button(page, groupMenu)).toBeFocused();
  await expect(status(page, 'Сохранено.')).toBeVisible();
});

test('finance › a saved group price applies to the next group lesson', async ({ page, deployment, control }) => {
  const card = await linkedCard(deployment);
  const group = await groupOfTwo(deployment, card);
  await visit(page, card.tutor, `/groups/${group}`);
  await choose(page, groupMenu, 'Название и цвет');
  await dialog(page).getByLabel('Цена урока, ₽').fill('800');
  await save(page).click();
  await dialog(page).waitFor({ state: 'hidden' });
  await page.goto('/favicon.svg');
  await schedule(deployment, control, card, group);
  await control.advance(7200);

  await control.tick();

  await page.goto(finance(card.id));
  await expect(row(page, 'Урок')).toContainText('800 ₽');
  await expect(page.getByText('Долг ученика: 800 ₽')).toBeVisible();
});

test('finance › opening the cancelled lesson menu offers only a fine', async ({ page, deployment, control }) => {
  await lessonPage(page, deployment, control, 'cancelled');

  await button(page, lessonMenu).click();

  const menu = page.locator(`[id="${(await button(page, lessonMenu).getAttribute('aria-controls')) ?? ''}"]`);
  await expect(menu.getByRole('button')).toHaveText([fine + '…']);
  await expect(button(page, 'Изменить…')).toHaveCount(0);
  await expect(button(page, fine + '…')).toBeVisible();
  await expect(button(page, 'Отменить урок')).toHaveCount(0);
  await expect(button(page, 'Завершить эту серию и создать новую')).toHaveCount(0);
});

test('finance › opening a cancellation fine focuses the lesson price', async ({ page, deployment, control }) => {
  await lessonPage(page, deployment, control, 'cancelled');

  await choose(page, lessonMenu, fine);

  await expect(amount(page)).toBeFocused();
  await expect(amount(page)).toHaveValue('1500');
  await expect(dialog(page)).toContainText('Ученик увидит причину штрафа.');
});

test('finance › saving the default fine returns focus to the lesson menu and debits the card', async ({
  page,
  deployment,
  control,
}) => {
  const card = await lessonPage(page, deployment, control, 'cancelled');
  await choose(page, lessonMenu, fine);
  await dialog(page).getByRole('combobox', { name: 'Причина' }).selectOption('student_skip');

  await save(page).click();

  await expect(button(page, lessonMenu)).toBeFocused();
  await expect(status(page, 'Штраф начислен.')).toBeVisible();
  await page.goto(finance(card.id));
  await expect(row(page, 'Штраф')).toContainText('1 500 ₽');
  await expect(page.getByText('Долг ученика: 1 500 ₽')).toBeVisible();
});

test('finance › opening a card fine focuses the cancelled lesson choice', async ({ page, deployment, control }) => {
  const { card } = await pricedLesson(deployment, control, 'cancelled');
  await visit(page, card.tutor, finance(card.id));

  await choose(page, more, fine);

  await expect(dialog(page).getByRole('combobox', { name: 'Урок' })).toBeFocused();
});

test('finance › saving a card fine restores focus to the balance menu', async ({ page, deployment, control }) => {
  const { card } = await pricedLesson(deployment, control, 'cancelled');
  await visit(page, card.tutor, finance(card.id));
  await choose(page, more, fine);
  await dialog(page).getByRole('combobox', { name: 'Причина' }).selectOption('illness');

  await save(page).click();

  await expect(button(page, more)).toBeFocused();
  await expect(status(page, 'Штраф начислен.')).toBeVisible();
  await expect(row(page, 'Штраф')).toContainText('1 500 ₽');
});

test('finance › an outstanding fine excludes the participant from another fine', async ({
  page,
  deployment,
  control,
}) => {
  const card = await lessonPage(page, deployment, control, 'cancelled');
  await choose(page, lessonMenu, fine);
  await dialog(page).getByRole('combobox', { name: 'Причина' }).selectOption('illness');
  await save(page).click();
  await dialog(page).waitFor({ state: 'hidden' });
  await page.goto(finance(card.id));

  await choose(page, more, fine);

  await expect(dialog(page)).toContainText('Штраф уже начислен: 1 500 ₽');
  await expect(dialog(page).getByRole('option', { name: /Разговорная практика/ })).toHaveJSProperty('disabled', true);
  await expect(save(page)).toHaveCount(0);
});

async function balanceList(page: Page, deployment: Deployment): Promise<void> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const anna = await createCard(deployment, tutor, 'Анна', null);
  const ivan = await createCard(deployment, tutor, 'Иван', null);
  await privateCredit(deployment, tutor, anna.id);
  await postEntry(deployment, await accessToken(deployment, tutor), `students/${ivan.id}/corrections`, ivan.id, {
    amount: 50000,
    direction: 'down',
    note: 'Занятие',
    destination: {
      kind: 'tutor_only',
      own_private: true,
      shared_ledger_id: null,
      recipient_account_id: null,
      student_access: false,
    },
  });
  await visit(page, tutor, '/finances');
  await page.getByText('Показано: 2').waitFor();
}

test('balances › the debt chip keeps the summary across all students', async ({ page, deployment }) => {
  await balanceList(page, deployment);

  await button(page, 'С долгом').click();

  await expect(page.getByText('Показано: 1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Иван' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Анна' })).toHaveCount(0);
  await expect(page.getByText('Долг всего: 500 ₽ у 1 ученика')).toBeVisible();
  await expect(page.getByText('Предоплата всего: 1 500 ₽')).toBeVisible();
  await expect(page).toHaveURL(/\/finances\?debt=1$/);
});

test('balances › Back restores the debtor and the prepaid student', async ({ page, deployment }) => {
  await balanceList(page, deployment);
  await button(page, 'С долгом').click();
  await page.getByText('Показано: 1').waitFor();

  await page.goBack();

  await expect(page.getByText('Показано: 2')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Анна' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Иван' })).toBeVisible();
  await expect(page).toHaveURL(/\/finances$/);
});

test('balances › name search keeps the query out of addresses and preserves global totals', async ({
  page,
  deployment,
}) => {
  await balanceList(page, deployment);
  const addresses: string[] = [];
  page.on('request', (request) => {
    addresses.push(decodeURIComponent(request.url()));
  });

  await page.getByRole('searchbox', { name: 'Поиск по имени' }).fill('Анна');

  await expect(page.getByText('Показано: 1')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Анна' })).toBeVisible();
  await expect(page.getByText('Долг всего: 500 ₽ у 1 ученика')).toBeVisible();
  await expect(page).toHaveURL(/\/finances$/);
  expect(addresses.some((address) => address.endsWith('/finance/balances/search'))).toBe(true);
  expect(addresses.some((address) => address.includes('Анна'))).toBe(false);
});

test('balances › a withdrawn invitation retains only a read-only anonymous balance', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const card = await createCard(deployment, tutor, 'Анна', null);
  await privateCredit(deployment, tutor, card.id);
  const token = await accessToken(deployment, tutor);
  await signInThroughTheApi(page, tutor);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await page.goto('/finances');
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await page.getByRole('link', { name: 'Анна' }).waitFor();

  const withdrawn = await callApi(deployment, token, 'DELETE', `/students/${card.id}`);

  expect(withdrawn.status).toBe(204);
  await expect(page.getByRole('heading', { name: 'Бывшие ученики' })).toBeVisible();
  await expect(page.getByText('Приглашение отозвано')).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText('Анна');
  await expect(page.locator('main a[href*="/students/"]')).toHaveCount(0);
});

test('balances › a student has no tutor section or balances request', async ({ page, deployment }) => {
  const card = await linkedCard(deployment);
  const reads: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/finance/balances')) reads.push(request.method());
  });

  await visit(page, card.student, '/finances');

  await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Финансы' })).toHaveCount(0);
  expect(reads).toEqual([]);
});

test('balances › a short name has a 44 px target on a phone', async ({ page, deployment }) => {
  await page.setViewportSize({ width: 320, height: 780 });
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  await createCard(deployment, tutor, 'Ян', null);

  await visit(page, tutor, '/finances');

  const name = page.getByRole('link', { name: 'Ян', exact: true });
  await expect(name).toBeVisible();
  const box = await name.boundingBox();
  expect(box?.width).toBeGreaterThanOrEqual(44);
  expect(box?.height).toBeGreaterThanOrEqual(44);
});

test('balances › More focuses the current Finances link on a phone', async ({ page, deployment }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await balanceList(page, deployment);

  await page.getByRole('navigation', { name: 'Основная навигация' }).getByRole('button', { name: 'Ещё' }).click();

  await expect(dialog(page).getByRole('link', { name: 'Финансы' })).toBeFocused();
});

test('balances › Show more focuses the first former student after thirty current cards', async ({
  page,
  deployment,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const card = await createCard(deployment, tutor, 'Анна', null);
  await privateCredit(deployment, tutor, card.id);
  await callApi(deployment, await accessToken(deployment, tutor), 'DELETE', `/students/${card.id}`);
  await seedInvitedCards(deployment, tutor, 30);
  await visit(page, tutor, '/finances');

  await button(page, 'Показать ещё').click();

  await expect(page.getByText('Показано: 31')).toBeVisible();
  await expect(page.getByText('Приглашение отозвано')).toBeFocused();
});

function identifier(value: unknown, key: string): string {
  if (typeof value === 'object' && value !== null && key in value) {
    const id = (value as Record<string, unknown>)[key];
    if (typeof id === 'string') return id;
  }
  throw new Error(`Missing finance field ${key}`);
}

async function seedReport(
  deployment: Deployment,
  control: TestControl,
): Promise<{ tutor: TestAccount; month: string; previous: string }> {
  const now = await control.now();
  const end = new Date(localDate(now, zone) + 'T12:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  if (end.getTime() - now < 60000) end.setUTCMonth(end.getUTCMonth() + 2, 0);
  const previous = [
    'январе',
    'феврале',
    'марте',
    'апреле',
    'мае',
    'июне',
    'июле',
    'августе',
    'сентябре',
    'октябре',
    'ноябре',
    'декабре',
  ][end.getUTCMonth()];
  if (previous === undefined) throw new Error('Invalid month');
  await control.advance(Math.floor((end.getTime() - now) / 1000));
  const last = localDate(end.getTime(), zone);
  const first = localDate(end.getTime() + 86400000, zone);
  const card = await linkedCard(deployment);
  const { tutor, id } = card;
  const path = `students/${id}`;
  const price = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', `/finance/${path}/settings`, {
    default_price: 35000,
    expected_default_price: null,
    low_balance_threshold: null,
    expected_low_balance_threshold: null,
  });
  if (price.status !== 200) throw new Error('Cannot set the report lesson price');
  async function lesson(date: string, start: string): Promise<string> {
    const [result] = await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: id,
      title: 'Практика',
      date,
      start,
      duration_minutes: 60,
    });
    if (result === undefined) throw new Error('Missing report lesson');
    return result.id;
  }
  const old = await lesson(last, '18:00');
  await lesson(first, '00:00');
  const missed = await lesson(first, '02:00');
  const cancelled = await lesson(first, '05:00');
  await cancelThisLesson(deployment, tutor, cancelled);
  await control.advance(5 * 3600);
  await control.tick();
  await control.advance(8 * 3600);
  await control.tick();
  const token = await accessToken(deployment, tutor);
  for (const [lessonId, mark] of [
    [old, 'absent_free'],
    [missed, 'not_held'],
  ] as const) {
    await financeWrite(
      deployment,
      token,
      `lessons/${lessonId}/attendance/${id}`,
      lessonId,
      { mark, reason: 'illness' },
      'PUT',
    );
  }
  const { body } = await callApi(deployment, token, 'GET', `/finance/${path}`);
  const shared_ledger_id = identifier(body, 'shared_ledger_id');
  const destination = { kind: 'tutor_only', shared_ledger_id, recipient_account_id: null, student_access: true };
  const paid = await postEntry(deployment, token, `${path}/payments`, 'payment', {
    amount: 57283619,
    payment_date: first,
    destination: { ...destination, own_private: true },
  });
  const ledger_id = identifier(paid, 'ledger_id');
  await postEntry(deployment, token, `${path}/carry-overs`, 'transfer', {
    source_ledger_id: ledger_id,
    shared_ledger_id,
    recipient_account_id: await accountId(deployment, card.student),
    expected_balance: 57283619,
  });
  const adjusted = await postEntry(deployment, token, `${path}/corrections`, 'adjust', {
    amount: 57283619,
    direction: 'down',
    note: 'Ошибка',
    destination: { ...destination, ledger_id },
  });
  await postEntry(deployment, token, `entries/${identifier(adjusted, 'id')}/reverse`, 'reverse', {});
  await postEntry(deployment, token, `lessons/${cancelled}/fines`, 'fine', {
    participant_relationship_id: id,
    reason: 'illness',
    amount: 23186745,
  });
  await financeWrite(deployment, token, 'records', 'income', {
    kind: 'income',
    amount: 12000,
    occurred_on: first,
    category: 'Материалы',
  });
  await financeWrite(deployment, token, 'records', 'expense', {
    kind: 'expense',
    amount: 90000000,
    occurred_on: first,
    category: 'Аренда',
  });
  return { tutor, month: first.slice(0, 7), previous };
}

const monthBoundaryTest = test.extend({ clockMovedFarAhead: true });

monthBoundaryTest(
  'report › each figure compares the mixed month to the preceding month',
  async ({ page, deployment, control }) => {
    const { tutor, month, previous } = await seedReport(deployment, control);
    await signInThroughTheApi(page, tutor);

    await page.goto(`/finances?tab=report&month=${month}`);

    await expect(page.getByText('меньше нуля', { exact: true })).toBeVisible();
    const same = `Столько же, сколько в ${previous}`;
    for (const [name, value, change] of [
      ['Заработано', '232 217,45 ₽', `На 232 217,45 ₽ больше, чем в ${previous}`],
      ['Получено', '572 836,19 ₽', `На 572 836,19 ₽ больше, чем в ${previous}`],
      ['Прочие доходы', '120 ₽', `На 120 ₽ больше, чем в ${previous}`],
      ['Расходы', '900 000 ₽', `На 900 000 ₽ больше, чем в ${previous}`],
      ['Итого', '-327 043,81 ₽', `На 327 043,81 ₽ меньше, чем в ${previous}`],
      ['Проведено уроков', '1', same],
      ['Отменено', '1', `На 1 больше, чем в ${previous}`],
      ['Нагрузка, ч', '1,0', same],
      ['Корректировки вверх', '0 ₽', same],
      ['Корректировки вниз', '0 ₽', same],
    ] as const) {
      const tile = page.locator('dl > div').filter({ has: page.getByText(name, { exact: true }) });
      await expect(tile.locator('dd > span')).toHaveText([value, change]);
    }
  },
);

const forecast = 'Прогноз до конца месяца';
const previousMonth = 'Предыдущий месяц';

async function currentReport(page: Page, deployment: Deployment, control: TestControl): Promise<string> {
  const month = localDate(await control.now(), zone).slice(0, 7);
  await visit(page, await seedVerifiedUser(deployment, 'Мария'), `/finances?tab=report&month=${month}`);
  await page.getByRole('heading', { name: forecast }).waitFor();
  return month;
}

test('report › switching to the past announces the month, keeps focus and hides the forecast', async ({
  page,
  deployment,
  control,
}) => {
  const month = await currentReport(page, deployment, control);
  const past = new Date(month + '-01T12:00:00Z');
  past.setUTCDate(0);
  const label = new Intl.DateTimeFormat('ru', { month: 'long', timeZone: 'UTC' }).format(past);

  await button(page, previousMonth).click();

  await expect(button(page, previousMonth)).toBeFocused();
  await expect(page).toHaveURL(`/finances?tab=report&month=${past.toISOString().slice(0, 7)}`);
  await expect(page.locator('h2[aria-live=polite]')).toHaveText(`${label} ${String(past.getUTCFullYear())}`);
  await expect(page.getByText('За этот месяц нет записей.')).toBeVisible();
  await expect(page.getByRole('heading', { name: forecast })).toHaveCount(0);
});

test('report › Back restores the current month and forecast', async ({ page, deployment, control }) => {
  const month = await currentReport(page, deployment, control);
  await button(page, previousMonth).click();
  await page.getByRole('heading', { name: forecast }).waitFor({ state: 'hidden' });
  await page.getByText('За этот месяц нет записей.', { exact: true }).waitFor();

  await page.goBack();

  await expect(page).toHaveURL(`/finances?tab=report&month=${month}`);
  await expect(page.getByRole('heading', { name: forecast })).toBeVisible();
});

const addRecord = 'Добавить запись';
const recordChanged = 'Данные изменились. Проверьте их и попробуйте снова.';
const recordCategory = 'Материалы';

async function openRecords(
  page: Page,
  deployment: Deployment,
  control: TestControl,
): Promise<{
  token: string;
  path: string;
  body: { occurred_on: string; kind: string; category: string; amount: number };
}> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const token = await accessToken(deployment, tutor);
  const now = await control.now();
  await page.clock.install({ time: now });
  const occurred_on = localDate(now, zone);
  const body = { occurred_on, kind: 'expense', category: recordCategory, amount: 25000 };
  const record = await financeWrite(deployment, token, 'records', 'materials', body);
  const path = `/finance/records/${identifier(record, 'id')}`;
  await signInThroughTheApi(page, tutor);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  await page.goto(`/finances?tab=records&month=${occurred_on.slice(0, 7)}`);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await button(page, entryMenu).waitFor();
  return { token, path, body };
}

test('records › opening a new record focuses the income radio', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  await signInThroughTheApi(page, tutor);
  const traffic = trafficAfterReady(page, []);
  await traffic.initialize();
  const inFlight = apiRequestsInFlight(page);
  await page.goto('/finances');
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await page.getByText('Учеников пока нет.', { exact: true }).waitFor();
  await expect.poll(inFlight).toBe(0);
  await page.getByRole('link', { name: 'Доходы и расходы' }).click();

  await button(page, addRecord).click();

  await expect(dialog(page).getByRole('radio', { name: 'Доход' })).toBeFocused();
});

test('records › saving an expense returns focus and displays its receipt and literal category', async ({
  page,
  deployment,
  control,
}) => {
  const date = localDate(await control.now(), zone);
  await visit(page, await seedVerifiedUser(deployment, 'Мария'), `/finances?tab=records&month=${date.slice(0, 7)}`);
  await button(page, addRecord).click();
  await dialog(page).getByRole('radio', { name: 'Расход' }).check();
  await amount(page).fill('250');
  await dialog(page).getByLabel('Дата', { exact: true }).fill(date);
  await dialog(page).getByLabel('Категория').fill('<b>x</b>');
  await dialog(page).getByLabel('Заметка').fill('<i>текст</i>');
  await dialog(page)
    .locator('input[type=file]')
    .setInputFiles({
      name: 'receipt.png',
      mimeType: 'image/png',
      buffer: Buffer.from(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
        'base64',
      ),
    });

  await save(page).click();

  await expect(button(page, addRecord)).toBeFocused();
  await expect(status(page, 'Запись сохранена.')).toBeVisible();
  const expense = page.getByRole('row').filter({ hasText: '<b>x</b>' });
  await expect(expense).toContainText('−250 ₽');
  await expect(expense).toContainText('<i>текст</i>');
  await expect(expense.getByRole('link', { name: 'Чек' })).toBeVisible();
});

test('records › editing an expense focuses its selected kind', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);

  await choose(page, entryMenu, 'Изменить');

  await expect(dialog(page).getByRole('radio', { name: 'Расход' })).toBeFocused();
});

test('records › saving an edit focuses the updated row menu', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  await choose(page, entryMenu, 'Изменить');
  await dialog(page).getByLabel('Категория').fill('Аренда');

  await save(page).click();

  await expect(status(page, 'Сохранено.')).toBeVisible();
  await expect(button(page.getByRole('row').filter({ hasText: 'Аренда' }), entryMenu)).toBeFocused();
});

test('records › deletion opens on Cancel', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);

  await choose(page, entryMenu, 'Удалить');

  await expect(button(dialog(page), 'Отмена')).toBeFocused();
});

test('records › confirming deletion removes the row and focuses the heading', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  await choose(page, entryMenu, 'Удалить');

  await button(dialog(page), 'Удалить').click();

  await expect(page.getByRole('heading', { name: 'Записи', exact: true })).toBeFocused();
  await expect(status(page, 'Запись удалена.')).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: recordCategory })).toHaveCount(0);
});

for (const action of [addRecord, 'Изменить', 'Удалить']) {
  for (const dismiss of ['Escape', 'Отмена']) {
    test(`records › ${dismiss} in ${action} returns to the opener`, async ({ page, deployment, control }) => {
      await openRecords(page, deployment, control);
      if (action === addRecord) await button(page, addRecord).click();
      else await choose(page, entryMenu, action);
      await dialog(page).waitFor();

      if (dismiss === 'Escape') await page.keyboard.press('Escape');
      else await button(dialog(page), 'Отмена').click();

      await expect(button(page, action === addRecord ? addRecord : entryMenu)).toBeFocused();
      await expect(dialog(page)).toHaveCount(0);
    });
  }
}

test('records › a concurrent edit preserves the dialog version and focuses the conflict notice', async ({
  page,
  deployment,
  control,
  diagnostics,
}) => {
  const { token, path, body } = await openRecords(page, deployment, control);
  await choose(page, entryMenu, 'Изменить');
  await amount(page).fill('350');
  const changed = await callApi(deployment, token, 'PATCH', path, { ...body, category: 'Аренда', version: 1 });
  if (changed.status !== 200) throw new Error(`Changing a record answered ${String(changed.status)}`);
  await page.getByRole('row', { includeHidden: true }).filter({ hasText: 'Аренда' }).waitFor({ state: 'attached' });
  diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1${path}`, status: 409 });

  const [response, refreshed] = await Promise.all([
    page.waitForResponse(`**/api/v1${path}`),
    page.waitForResponse(
      (read) => read.request().method() === 'GET' && new URL(read.url()).pathname === '/api/v1/finance/records',
    ),
    save(page).click(),
  ]);

  expect(response.status()).toBe(409);
  expect(refreshed.status()).toBe(200);
  await expect(dialog(page)).toHaveCount(0);
  await expect(status(page, recordChanged)).toBeFocused();
  await expect(page.getByRole('row').filter({ hasText: 'Аренда' })).toContainText('−250 ₽');
});

for (const action of ['Изменить', 'Удалить']) {
  test(`records › live removal during ${action} focuses the changed notice`, async ({ page, deployment, control }) => {
    const { token, path } = await openRecords(page, deployment, control);
    await choose(page, entryMenu, action);
    await dialog(page).waitFor();

    const removed = await callApi(deployment, token, 'DELETE', `${path}?version=1`);

    expect(removed.status).toBe(204);
    await expect(dialog(page)).toHaveCount(0);
    await expect(status(page, recordChanged)).toBeFocused();
    await expect(page.getByRole('row').filter({ hasText: recordCategory })).toHaveCount(0);
  });
}

test('records › changing the kind under an expense filter focuses the heading when the row leaves', async ({
  page,
  deployment,
  control,
}) => {
  await openRecords(page, deployment, control);
  await button(page, 'Расходы').click();
  await choose(page, entryMenu, 'Изменить');
  await dialog(page).getByRole('radio', { name: 'Доход', exact: true }).check();

  await save(page).click();

  await expect(status(page, 'Сохранено.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Записи', exact: true })).toBeFocused();
  await expect(page.getByRole('row').filter({ hasText: recordCategory })).toHaveCount(0);
});

test('records › old months remain editable outside the report window', async ({ page, deployment, control }) => {
  const { token, body } = await openRecords(page, deployment, control);
  await financeWrite(deployment, token, 'records', 'old', { ...body, occurred_on: '2001-03-04', category: 'Архив' });
  const field = page.getByLabel('Месяц записей', { exact: true });
  await field.focus();
  await field.fill('2001-03');
  await field.blur();
  await page.getByRole('row').filter({ hasText: 'Архив' }).waitFor();

  await choose(page, entryMenu, 'Изменить');
  await dialog(page).getByLabel('Категория').fill('Исправлено');

  await save(page).click();

  await expect(page.getByRole('row').filter({ hasText: 'Исправлено' })).toContainText('−250 ₽');
});

test('records › Enter keeps focus on the selected month', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  const field = page.getByLabel('Месяц записей', { exact: true });
  await field.focus();
  await field.fill('2001-03');

  await field.press('Enter');

  await expect(page).toHaveURL('/finances?tab=records&month=2001-03');
  await expect(field).toBeFocused();
});

test('records › leaving an archived month returns to the current report', async ({ page, deployment, control }) => {
  const { body } = await openRecords(page, deployment, control);
  const field = page.getByLabel('Месяц записей', { exact: true });
  await field.focus();
  await field.fill('2001-03');
  await field.blur();
  await page.getByText('За этот месяц нет записей.', { exact: true }).waitFor();
  await button(page, previousMonth).click();
  await page.waitForURL('**/*month=2001-02');
  await page.getByText('За этот месяц нет записей.', { exact: true }).waitFor();

  await page.getByRole('link', { name: 'Отчёт', exact: true }).click();

  await expect(page).toHaveURL('/finances?tab=report&month=' + body.occurred_on.slice(0, 7));
});

function writeBarrier(): { wait: Promise<void>; release: () => void } {
  let release: () => void = () => undefined;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { wait, release };
}

test('records › an earlier create reply cannot clear the next pending retry', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  const address = '**/api/v1/finance/records';
  const firstWrite = writeBarrier();
  const nextWrite = writeBarrier();
  const keys: string[] = [];
  const refreshed = (): Promise<Response> =>
    page.waitForResponse(
      (reply) => reply.request().method() === 'GET' && new URL(reply.url()).pathname === '/api/v1/finance/records',
    );
  for (const label of ['Следующий месяц', previousMonth]) {
    await Promise.all([refreshed(), button(page, label).click()]);
  }
  await page.route(address, async (route) => {
    const key = route.request().headers()['idempotency-key'];
    if (key !== undefined) {
      keys.push(key);
      if (keys.length === 1) await firstWrite.wait;
      else if (keys.length === 3) await nextWrite.wait;
    }
    await route.continue();
  });
  async function startCreate(category: string): Promise<void> {
    await button(page, addRecord).click();
    await amount(page).fill('100');
    await dialog(page).getByLabel('Категория').fill(category);
    await Promise.all([page.waitForRequest(address), save(page).click()]);
  }
  async function reopen(): Promise<void> {
    await Promise.all([refreshed(), page.goBack()]);
    await button(page, addRecord).click();
  }
  try {
    await startCreate('Первая');
    await reopen();
    await button(dialog(page), 'Повторить').click();
    await dialog(page).waitFor({ state: 'hidden' });
    await startCreate('Вторая');

    const afterFirst = refreshed();
    firstWrite.release();
    await afterFirst;
    await reopen();

    await button(dialog(page), 'Повторить').waitFor();
    const restoredCategory = await dialog(page).getByLabel('Категория').inputValue();
    await button(dialog(page), 'Повторить').click();
    await dialog(page).waitFor({ state: 'hidden' });
    const last = page.waitForResponse(address);
    nextWrite.release();
    await last;

    expect(restoredCategory).toBe('Вторая');
    expect(keys).toHaveLength(4);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).toBe(keys[3]);
    expect(keys[0]).not.toBe(keys[2]);
    for (const label of ['Первая', 'Вторая'])
      await expect(page.getByRole('row').filter({ hasText: label })).toHaveCount(1);
  } finally {
    firstWrite.release();
    nextWrite.release();
    await page.unroute(address);
  }
});

test('records › the month chooser keeps the locale and returns focus', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  const field = page.getByLabel('Месяц записей', { exact: true });
  await field.focus();
  await field.fill('2001-03');
  await field.blur();
  await page.waitForURL('**/*month=2001-03');
  const trigger = button(page, 'Календарь · Месяц записей');
  await trigger.click();

  await button(page, 'апрель').click();

  await expect(page).toHaveURL('/finances?tab=records&month=2001-04');
  await expect(trigger).toBeFocused();
  await expect(field).toHaveValue('апрель 2001');
});

test('records › keyboard selects leap day inside the record form', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  await button(page, addRecord).click();
  const field = page.getByLabel('Дата', { exact: true });
  await field.fill('28.02.2024');
  const trigger = button(page, 'Календарь · Дата');
  await trigger.click();
  await page.getByRole('button', { name: /^28 февраля 2024/u }).press('ArrowRight');

  await page.keyboard.press('Enter');

  await expect(field).toHaveValue('29.02.2024');
  await expect(trigger).toBeFocused();
});

test('records › Escape closes only the calendar and restores the button', async ({ page, deployment, control }) => {
  await openRecords(page, deployment, control);
  await button(page, addRecord).click();
  const field = page.getByLabel('Дата', { exact: true });
  await field.fill('28.02.2024');
  const trigger = button(page, 'Календарь · Дата');
  await trigger.click();
  await page.getByRole('button', { name: /^28 февраля 2024/u }).waitFor();

  await page.keyboard.press('Escape');

  await expect(trigger).toBeFocused();
  await expect(field).toHaveValue('28.02.2024');
});

test('report › the last available year keeps focus on its next arrow', async ({ page, deployment, control }) => {
  await currentReport(page, deployment, control);
  await button(page, 'Календарь · Месяц отчёта').click();
  const next = button(page, 'Следующий год');

  await next.press('Enter');

  await expect(next).toBeFocused();
  await expect(next).toHaveAttribute('aria-disabled', 'true');
});
