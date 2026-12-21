import type { Locator, Page } from '@playwright/test';

import { type TestAccount, emailedLinkTo, signInThroughTheApi } from './accounts.ts';
import { charge, dueLesson, paidLesson, price, writeFinance, zone } from './finance.ts';
import { type SentMail, type TestControl, diagnosedTest as test, expect } from './fixtures.ts';
import { accountId } from './realtime.ts';
import { localDate } from './schedule.ts';
import { confirmInTheOwnBrowser, sendInvitation, signUpOnInvitation } from './tutoring.ts';

test.use({ locale: 'ru-RU', timezoneId: zone });

function cardPath(id: string): string {
  return '/students/' + id + '?tab=finance';
}

async function openCard(page: Page, control: TestControl, tutor: TestAccount, id: string): Promise<void> {
  await page.clock.install({ time: await control.now() });
  await signInThroughTheApi(page, tutor);
  await page.goto(cardPath(id));
}

function row(page: Page, label: string): Locator {
  return page.getByRole('listitem').filter({ has: page.getByText(label, { exact: true }) });
}

function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole('button', { name, exact: true });
}

async function accept(page: Page, control: TestControl, student: TestAccount, link: string): Promise<void> {
  await page.goto(link);
  await button(page, 'Создать аккаунт').click();
  const form = page.getByRole('form', { name: 'Создать аккаунт' });
  await form.getByLabel('Имя', { exact: true }).fill(student.name);
  await form.getByLabel('Email', { exact: true }).fill(student.email);
  await form.getByLabel('Пароль', { exact: true }).fill(student.password);
  await form.getByLabel('Я даю согласие на').check();
  await button(form, 'Создать аккаунт и присоединиться').click();
  await page.waitForURL('/home');
  await page.getByRole('list', { name: 'Репетиторы' }).getByRole('listitem').filter({ hasText: 'Мария' }).waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await control.tick();
  await page.goto(emailedLinkTo(await control.mail(student.email), '/verify-email'));
  await page.getByRole('status').filter({ hasText: 'Теперь вы занимаетесь с репетитором.' }).waitFor();
}

async function studentHistory(page: Page, tutorId: string, tab: 'payments' | 'lessons' = 'payments'): Promise<unknown> {
  const response = page.waitForResponse(
    (result) =>
      new URL(result.url()).pathname === '/api/v1/me/finance/tutors/' + tutorId && result.request().method() === 'GET',
  );
  await page.goto('/tutors/' + tutorId + '/payments?tab=' + tab);
  return (await response).json();
}

async function switchToStudent(page: Page, student: TestAccount, notice: string): Promise<void> {
  await page.getByRole('status').filter({ hasText: notice }).waitFor();
  await page.goto('about:blank');
  await signInThroughTheApi(page, student);
}

test('finance › step 1 a lesson charges the card before acceptance', async ({ page, deployment, control }) => {
  const card = await dueLesson(deployment, control);

  await charge(deployment, control, card);

  await openCard(page, control, card.tutor, card.cardId);
  await expect(row(page, 'Урок')).toHaveCount(1);
  await expect(row(page, 'Урок')).toContainText('-1 500 ₽');
  await expect(page.getByRole('heading', { name: 'Долг ученика: 1 500 ₽', exact: true })).toBeVisible();
});

test('finance › step 2 the tutor records a payment against the charge', async ({ page, deployment, control }) => {
  const card = await dueLesson(deployment, control);
  await charge(deployment, control, card);
  await openCard(page, control, card.tutor, card.cardId);
  await button(page, 'Записать оплату').click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Сумма, ₽' }).fill('1500');

  await button(dialog, 'Сохранить').click();

  await expect(row(page, 'Оплата')).toContainText('+1 500 ₽');
  await expect(page.getByRole('heading', { name: 'Баланс: 0 ₽', exact: true })).toBeVisible();
});

test('finance › step 3 accepting the invitation leaves prior entries private', async ({
  page,
  deployment,
  control,
}) => {
  const { student, tutor, cardId } = await paidLesson(deployment, control);
  const tutorId = await accountId(deployment, tutor);
  await sendInvitation(deployment, tutor, cardId);
  await control.tick();
  const link = emailedLinkTo(await control.mail(student.email), '/invite');
  await page.clock.install({ time: await control.now() });

  await accept(page, control, student, link);

  expect(await studentHistory(page, tutorId)).toMatchObject({ entries: [], balance: 0 });
  await expect(page.getByText('За этот период записей нет.')).toBeVisible();
  await expect(page.getByText('Баланс 0 ₽', { exact: true })).toBeVisible();
});

test('finance › step 4 carrying over private credit shares just the balance', async ({ page, deployment, control }) => {
  const { student, tutor, cardId, link } = await paidLesson(deployment, control, 35000);
  const tutorId = await accountId(deployment, tutor);
  await signUpOnInvitation(deployment, link, student, 'ru');
  await confirmInTheOwnBrowser(deployment, control, student);
  await openCard(page, control, tutor, cardId);
  await button(page, 'Ещё').click();
  await button(page, 'Показать баланс ученику…').click();

  await button(page.getByRole('dialog'), 'Показать баланс ученику').click();

  await switchToStudent(page, student, 'Баланс перенесён.');
  expect(await studentHistory(page, tutorId, 'lessons')).toMatchObject({
    entries: [{ kind: 'carried_over', amount: 35000 }],
  });
  await expect(row(page, 'Перенос баланса')).toHaveCount(1);
  await expect(page.getByText('Баланс +350 ₽', { exact: true })).toBeVisible();
});

test('finance › step 5 the tutor confirms a student payment mark', async ({ page, deployment, control }) => {
  const card = await dueLesson(deployment, control, true);
  await charge(deployment, control, card);
  const tutorId = await accountId(deployment, card.tutor);
  await writeFinance(deployment, card.student, '/me/finance/tutors/' + tutorId + '/marks', {
    amount: price,
    paid_on: localDate(await control.now(), zone),
    note: null,
    receipt_upload_id: null,
  });
  await openCard(page, control, card.tutor, card.cardId);
  await button(page, 'Подтвердить').click();

  await button(page.getByRole('dialog'), 'Подтвердить').click();

  await switchToStudent(page, card.student, 'Оплата записана.');
  expect(await studentHistory(page, tutorId)).toMatchObject({
    marks: [{ state: 'confirmed', amount: price }],
    balance: 0,
  });
  await expect(row(page, 'Оплата')).toContainText('+1 500 ₽');
  await expect(page.getByText('Ожидает подтверждения')).toHaveCount(0);
});

test('finance › step 6 a charge crossing the threshold emails the tutor without amounts', async ({
  deployment,
  control,
}) => {
  const card = await dueLesson(deployment, control, true);
  const reminders = async (): Promise<SentMail[]> =>
    (await control.mail(card.tutor.email)).filter((message) => message.subject === 'Низкий баланс');

  await expect
    .poll(async () => {
      await control.tick();
      return (await reminders()).length;
    })
    .toBeGreaterThan(0);

  const messages = await reminders();
  expect(messages).toHaveLength(1);
  const text = messages[0]?.text ?? '';
  expect(text).toContain(card.student.name);
  expect(text).toContain(deployment.origin + cardPath(card.cardId));
  expect(text.replace(/https?:\/\/\S+/gu, '')).not.toMatch(/[0-9₽]/u);
});

test('finance › step 7 the monthly report combines lesson payments and other income', async ({
  page,
  deployment,
  control,
}) => {
  const { tutor, date } = await paidLesson(deployment, control);
  await writeFinance(deployment, tutor, '/finance/records', {
    kind: 'income',
    amount: 12000,
    occurred_on: date,
    category: 'Материалы',
  });
  await page.clock.install({ time: await control.now() });
  await signInThroughTheApi(page, tutor);

  await page.goto('/finances?tab=report&month=' + date.slice(0, 7));

  for (const [name, value] of [
    ['Заработано', '1 500 ₽'],
    ['Получено', '1 500 ₽'],
    ['Прочие доходы', '120 ₽'],
    ['Итого', '1 620 ₽'],
  ] as const) {
    const tile = page.locator('dl > div').filter({ has: page.getByText(name, { exact: true }) });
    await expect(tile.locator('dd > span').first()).toHaveText(value);
  }
});
