import type { Page, Response } from '@playwright/test';

import { signInThroughTheApi } from './accounts.ts';
import type { TestAccount } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { expectDangerConfirmation, expectLastDangerItem, openedMenu } from './dangerActions.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { busyControls, recordBusyControls } from './observers.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { visibleLabelLines } from './textLines.ts';
import { accessToken, callApi, deleteAccount, seedBlockedStudent, seedBlockedStudents, tutorCode } from './tutoring.ts';

const codePattern = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;
const dailyRegenerations = 10;
const pageSize = 30;
const blockedQueryPaths = ['/api/v1/tutor/blocked-requesters'];
const codeDialogName = 'Обновить код репетитора?';

async function openCodeDialog(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Действия с кодом', exact: true }).click();
  await openedMenu(page).getByRole('button', { name: 'Обновить код', exact: true }).click();
}

async function regenerateThroughTheDialog(page: Page): Promise<void> {
  await openCodeDialog(page);
  await page
    .getByRole('dialog', { name: codeDialogName })
    .getByRole('button', { name: 'Обновить код', exact: true })
    .click();
}

const blockedRequesters = '**/api/v1/tutor/blocked-requesters**';

function isUnblockAnswer(response: Response): boolean {
  return response.request().method() === 'DELETE' && response.url().includes('/api/v1/tutor/blocked-requesters/');
}

async function holdBlockedListReadsUntilTheNextUnblockAnswers(page: Page): Promise<void> {
  const answered = page.waitForResponse(isUnblockAnswer);
  await page.route(blockedRequesters, async (route) => {
    if (route.request().method() === 'GET') {
      await answered;
    }
    await route.continue();
  });
}

async function unblockThroughTheApi(deployment: Deployment, tutor: TestAccount, name: string): Promise<string> {
  const token = await accessToken(deployment, tutor);
  const listed = await callApi(deployment, token, 'GET', '/tutor/blocked-requesters');
  const items: unknown =
    typeof listed.body === 'object' && listed.body !== null && 'items' in listed.body ? listed.body.items : [];
  const found: unknown = (Array.isArray(items) ? items : []).find(
    (item: unknown) => typeof item === 'object' && item !== null && 'name' in item && item.name === name,
  );
  const id =
    typeof found === 'object' && found !== null && 'student_id' in found && typeof found.student_id === 'string'
      ? found.student_id
      : '';
  expect((await callApi(deployment, token, 'DELETE', `/tutor/blocked-requesters/${id}`)).status).toBe(204);
  return id;
}

test.use({ locale: 'ru-RU' });

test('teaching settings › after the code is copied, regenerating it shows a new code and its notice takes focus', async ({
  page,
  browserName,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const before = await tutorCode(deployment, maria);
  if (browserName === 'chromium') {
    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  }
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Код репетитора' });
  await expect(section.getByText(codePattern)).toHaveText(before);
  await section.getByRole('button', { name: 'Скопировать код' }).click();
  await expect(section.getByRole('status')).toHaveText('Код скопирован.');
  await expect(section.getByRole('status')).toBeFocused();
  if (browserName === 'chromium') {
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(before);
  }

  await regenerateThroughTheDialog(page);

  await expect(section.getByRole('status')).toHaveText('Создан новый код. Старый больше не работает.');
  await expect(section.getByRole('status')).toBeFocused();
  const after = await section.getByText(codePattern).textContent();
  expect(after).not.toBe(before);
  expect(await tutorCode(deployment, maria)).toBe(after);
});

test('teaching settings › the daily regeneration limit is explained', async ({ page, deployment, diagnostics }) => {
  diagnostics.expectFailure({ method: 'POST', path: '/api/v1/tutor/code/regenerate', status: 429 });
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const token = await accessToken(deployment, maria);
  for (let attempt = 0; attempt < dailyRegenerations; attempt += 1) {
    expect((await callApi(deployment, token, 'POST', '/tutor/code/regenerate')).status).toBe(200);
  }
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Код репетитора' });

  await regenerateThroughTheDialog(page);

  await expect(section.getByRole('alert')).toHaveText(
    'На сегодня достигнут предел обновлений кода. Попробуйте завтра.',
  );
  await expect(section.getByRole('alert')).toBeFocused();
});

test('teaching settings › a student blocked meanwhile appears after a reload and unblocking empties the list', async ({
  page,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  await recordBusyControls(page);
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Заблокированные ученики' });
  await expect(section.getByText('Вы никого не заблокировали.')).toBeVisible();
  const blocked = await seedBlockedStudent(deployment, maria, 'Назойливый ученик');
  await page.reload();
  await expect(section.getByText(blocked.name)).toBeVisible();

  await section.getByRole('button', { name: `Разблокировать: ${blocked.name}` }).click();

  await expect(section.getByRole('status')).toHaveText('Ученик разблокирован.');
  await expect(section.getByRole('status')).toBeFocused();
  await expect(section.getByText('Вы никого не заблокировали.')).toBeVisible();
  expect(await busyControls(page)).toEqual([[`Разблокировать: ${blocked.name}`]]);
});

test('teaching settings › an unblock of a student unblocked meanwhile is refused with an alert that takes focus', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const first = await seedBlockedStudent(deployment, maria, 'Первый разблокированный ученик');
  await seedBlockedStudent(deployment, maria, 'Второй разблокированный ученик');
  await signInThroughTheApi(page, maria);
  const traffic = trafficAfterReady(page, blockedQueryPaths);
  await traffic.initialize();
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Заблокированные ученики' });
  await expect(section.getByRole('button', { name: /^Разблокировать: / })).toHaveCount(2);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await holdBlockedListReadsUntilTheNextUnblockAnswers(page);
  const firstId = await unblockThroughTheApi(deployment, maria, first.name);
  diagnostics.expectFailure({ method: 'DELETE', path: `/api/v1/tutor/blocked-requesters/${firstId}`, status: 404 });

  await section.getByRole('button', { name: `Разблокировать: ${first.name}` }).click();

  await expect(section.getByRole('alert')).toHaveText('Этот ученик уже не заблокирован. Список обновлён.');
  await expect(section.getByRole('alert')).toBeFocused();
  await expect(section.getByRole('button', { name: /^Разблокировать: / })).toHaveCount(1);
});

test('teaching settings › a second refused unblock while the alert shows takes focus again', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const first = await seedBlockedStudent(deployment, maria, 'Первый разблокированный ученик');
  const second = await seedBlockedStudent(deployment, maria, 'Второй разблокированный ученик');
  await signInThroughTheApi(page, maria);
  const traffic = trafficAfterReady(page, blockedQueryPaths);
  await traffic.initialize();
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Заблокированные ученики' });
  const alert = section.getByRole('alert');
  await expect(section.getByRole('button', { name: /^Разблокировать: / })).toHaveCount(2);
  await expectRefetchedAfterTheSocketIsReady(traffic);
  await holdBlockedListReadsUntilTheNextUnblockAnswers(page);
  const firstId = await unblockThroughTheApi(deployment, maria, first.name);
  diagnostics.expectFailure({ method: 'DELETE', path: `/api/v1/tutor/blocked-requesters/${firstId}`, status: 404 });
  await section.getByRole('button', { name: `Разблокировать: ${first.name}` }).click();
  await expect(section.getByRole('button', { name: /^Разблокировать: / })).toHaveCount(1);
  await holdBlockedListReadsUntilTheNextUnblockAnswers(page);
  const secondId = await unblockThroughTheApi(deployment, maria, second.name);
  diagnostics.expectFailure({ method: 'DELETE', path: `/api/v1/tutor/blocked-requesters/${secondId}`, status: 404 });

  await section.getByRole('button', { name: `Разблокировать: ${second.name}` }).click();

  await expect(alert).toHaveText('Этот ученик уже не заблокирован. Список обновлён.');
  await expect(alert).toBeFocused();
  await expect(section.getByText('Вы никого не заблокировали.')).toBeVisible();
  await expect(section.getByRole('status')).toHaveCount(0);
});

test('teaching settings › at 800 px the Unblock button keeps its label on one line', async ({ page, deployment }) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const blocked = await seedBlockedStudent(deployment, maria, 'Ученик с довольно длинным именем и фамилией');
  await signInThroughTheApi(page, maria);
  await page.setViewportSize({ width: 800, height: 1000 });

  await page.goto('/settings/teaching');

  const unblock = page
    .getByRole('region', { name: 'Заблокированные ученики' })
    .getByRole('button', { name: `Разблокировать: ${blocked.name}` });
  await expect(unblock).toBeVisible();
  expect(await visibleLabelLines(unblock)).toBe(1);
});

test('teaching settings › a blocked student who deleted their account is listed without the account', async ({
  page,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const blocked = await seedBlockedStudent(deployment, maria, 'Удаливший аккаунт ученик');
  await deleteAccount(deployment, blocked);
  await signInThroughTheApi(page, maria);

  await page.goto('/settings/teaching');

  const section = page.getByRole('region', { name: 'Заблокированные ученики' });
  await expect(section.getByText('Удалённый аккаунт')).toBeVisible();
  await expect(section.getByText(blocked.name)).toHaveCount(0);
  await expect(
    section.getByRole('button', { name: /^Разблокировать удалённый аккаунт, заблокированный \d{1,2} \S+ \d{4}/ }),
  ).toBeVisible();
});

test('teaching settings › show more moves focus to the first new blocked student', async ({ page, deployment }) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  await seedBlockedStudents(deployment, maria, pageSize + 1);
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Заблокированные ученики' });
  const unblockButtons = section.getByRole('button', { name: /^Разблокировать: / });
  await expect(unblockButtons).toHaveCount(pageSize);

  await section.getByRole('button', { name: 'Показать ещё' }).click();

  await expect(unblockButtons).toHaveCount(pageSize + 1);
  await expect(unblockButtons.nth(pageSize)).toBeFocused();
  await expect(section.getByRole('button', { name: 'Показать ещё' })).toHaveCount(0);
});

test('teaching settings › Regenerate code is the dangerous item of Code actions and asks first, opening on Cancel', async ({
  page,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const before = await tutorCode(deployment, maria);
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const section = page.getByRole('region', { name: 'Код репетитора' });
  await expect(section.getByText(codePattern)).toHaveText(before);
  await expect(section.getByRole('button', { name: 'Обновить код', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Действия с кодом', exact: true }).click();
  await expectLastDangerItem(page, 'Обновить код', false);

  await openedMenu(page).getByRole('button', { name: 'Обновить код', exact: true }).click();

  const dialog = page.getByRole('dialog', { name: codeDialogName });
  await expectDangerConfirmation(dialog, 'Обновить код', 'Отмена');
  await expect(dialog).toContainText('Уже отправленные и ожидающие заявки это не затронет');
  expect(await tutorCode(deployment, maria)).toBe(before);
});

test('teaching settings › Cancel and Escape close the code dialog onto Code actions and keep the code', async ({
  page,
  deployment,
}) => {
  const maria = await seedVerifiedUser(deployment, 'Мария');
  const before = await tutorCode(deployment, maria);
  await signInThroughTheApi(page, maria);
  await page.goto('/settings/teaching');
  const menu = page.getByRole('button', { name: 'Действия с кодом', exact: true });
  const dialog = page.getByRole('dialog', { name: codeDialogName });

  await openCodeDialog(page);
  await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
  await openCodeDialog(page);
  await page.keyboard.press('Escape');

  await expect(dialog).toBeHidden();
  await expect(menu).toBeFocused();
  expect(await tutorCode(deployment, maria)).toBe(before);
});
