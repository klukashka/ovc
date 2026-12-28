import { assignmentTitleField, renameAssignment, renameAssignmentButton } from './homework.ts';
import type { Locator, Page, Request, Response } from '@playwright/test';

import { type TestAccount, signInThroughTheApi } from './accounts.ts';
import {
  type SeededTemplate,
  type SharedBank,
  createInstructionTemplate,
  createOwnChoiceTask,
  createOwnPictureTask,
  createOwnTask,
  ownPictureName,
  pickIntoTemplate,
  retitleTemplate,
  seedSharedBank,
  sharedTaskOnLine,
  templateBlocks,
} from './bank.ts';
import {
  BankPictureTransition,
  bankPictureOutage,
  expectRecoveredBankPicture,
  holdBankPicture,
  ownPictureSearchPath,
  removedBankPicture,
  trackBankSearches,
  waitForFailedBankPicture,
} from './bank-picture-outage.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser, testControl } from './fixtures.ts';
import { HeldRequests } from './held-requests.ts';

const seededBanks = new WeakMap<Deployment, Promise<SharedBank>>();
const sharedTaskCount = 23;
const addressLifetimeMilliseconds = 11 * 60_000;
const held = new HeldRequests();

test.afterEach(async () => {
  await held.releaseAll();
});

async function sharedBank(deployment: Deployment): Promise<SharedBank> {
  const known = seededBanks.get(deployment);
  if (known !== undefined) {
    return known;
  }
  const seeding = seedVerifiedUser(deployment, 'Оператор').then((operator) => seedSharedBank(deployment, operator));
  seededBanks.set(deployment, seeding);
  return seeding;
}

function picksPath(templateId: string): string {
  return `/api/v1/bank/templates/${templateId}/bank-picks`;
}

function requestsTo(page: Page, path: string, method: string): Request[] {
  const sent: Request[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === path && request.method() === method) {
      sent.push(request);
    }
  });
  return sent;
}

function isTemplateSave(response: Response, templateId: string): boolean {
  return (
    response.request().method() === 'PUT' &&
    new URL(response.url()).pathname === `/api/v1/library/templates/${templateId}`
  );
}

async function openBuilder(page: Page, tutor: TestAccount, templateId: string): Promise<void> {
  await signInThroughTheApi(page, tutor);
  await page.goto(`/homework/templates/${templateId}`);
  await renameAssignmentButton(page, 'ru').waitFor();
  await page.getByRole('button', { name: 'Добавить блок', exact: true }).click();
}

function entry(page: Page): Locator {
  return page.getByRole('button', { name: 'Из банка заданий', exact: true });
}

function sheet(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Из банка заданий' });
}

function searchField(page: Page): Locator {
  return sheet(page).getByRole('searchbox', { name: 'Поиск по тексту заданий' });
}

function task(page: Page, number: number): Locator {
  return sheet(page).getByRole('checkbox', { name: `Задание ${String(number)}`, exact: true });
}

function block(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

function bankSearched(page: Page): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      /^\/api\/v1\/bank\/(shared|own)\/search$/.test(new URL(response.url()).pathname),
  );
}

async function openSheet(page: Page): Promise<void> {
  const searched = bankSearched(page);
  await entry(page).click();
  await searchField(page).waitFor();
  await searched;
}

async function chooseOwnBank(page: Page): Promise<void> {
  const searched = bankSearched(page);
  await sheet(page).getByRole('button', { name: 'Мой банк', exact: true }).click();
  await searched;
}

async function openSheetWithLongMetadata(page: Page, deployment: Deployment): Promise<Locator> {
  const bank = await sharedBank(deployment);
  const tutor = await seedVerifiedUser(deployment, 'Павел');
  const title = 'Сравнение строения растительной и животной клетки по изображениям органоидов';
  await createOwnTask(deployment, tutor, title, bank, 1);
  const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
  await openBuilder(page, tutor, template.id);
  await openSheet(page);
  await chooseOwnBank(page);
  const metadata = sheet(page).getByText(title);
  await metadata.waitFor();
  return metadata;
}

async function choose(scope: Locator, label: string, option: string): Promise<void> {
  await scope.getByLabel(label, { exact: true }).selectOption({ label: option });
}

async function show(page: Page, found: string): Promise<void> {
  const searched = bankSearched(page);
  await sheet(page).getByRole('search').getByRole('button', { name: 'Показать' }).click();
  await searched;
  await sheet(page).getByText(found, { exact: true }).waitFor();
}

async function showLine(page: Page, bank: SharedBank, line: number): Promise<void> {
  await choose(sheet(page), 'Предмет', bank.subject.name);
  await choose(sheet(page), 'Экзамен', bank.exam.name);
  await sheet(page)
    .getByLabel('Линия', { exact: true })
    .locator('option', { hasText: new RegExp(`^Линия ${String(line)}$`) })
    .waitFor({ state: 'attached' });
  await choose(sheet(page), 'Линия', `Линия ${String(line)}`);
  await show(page, 'Найдено 1 задание');
}

async function showSubject(page: Page, bank: SharedBank): Promise<void> {
  await choose(sheet(page), 'Предмет', bank.subject.name);
  await show(page, `Найдено ${String(sharedTaskCount)} задания`);
}

async function builderWithLinkedBlock(
  deployment: Deployment,
  tutor: TestAccount,
  bank: SharedBank,
): Promise<SeededTemplate> {
  const template = await createInstructionTemplate(deployment, tutor, 'Вариант с банком', 1);
  const choiceId = await sharedTaskOnLine(deployment, tutor, bank, bank.choice.line);
  return pickIntoTemplate(deployment, tutor, template, [{ bank: 'shared', taskId: choiceId }]);
}

async function duplicateSecondBlock(page: Page): Promise<void> {
  await block(page, '2. Один вариант')
    .getByRole('button', { name: 'Действия с блоком 2. Один вариант', exact: true })
    .click();
  await block(page, '2. Один вариант').getByRole('button', { name: 'Дублировать', exact: true }).click();
}

test.use({ bankPictureRelay: true, trace: 'off', viewport: { width: 1280, height: 900 } });

test.describe('лист «Из банка заданий» в конструкторе', () => {
  test('«Из банка заданий» opens the sheet on its search field', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);

    await entry(page).click();

    await expect(sheet(page)).toBeVisible();
    await expect(searchField(page)).toBeFocused();
  });

  test('the sheet opens with two complete results above the footer at 1280 × 800', async ({ page, deployment }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    const results = sheet(page).getByRole('list', { name: 'Задания', exact: true });
    const rows = results.locator(':scope > li');
    const add = sheet(page).getByRole('button', { name: 'Добавить 0', exact: true });

    await openSheet(page);

    await expect(rows.first()).toBeInViewport({ ratio: 1 });
    await expect(rows.nth(1)).toBeInViewport({ ratio: 1 });
    await expect(add).toBeInViewport({ ratio: 1 });
    const bottom = await rows.nth(1).evaluate((row) => row.getBoundingClientRect().bottom);
    expect(bottom).toBeLessThanOrEqual(await add.evaluate((button) => button.getBoundingClientRect().top));
    const scroll = await results.evaluate((list) => {
      let offset = 0;
      for (let node = list.parentElement; node !== null; node = node.parentElement) {
        offset += node.scrollTop;
        if (node instanceof HTMLDialogElement) break;
      }
      return offset;
    });
    expect(scroll).toBe(0);
  });

  test('Escape closes the sheet and returns focus to «Из банка заданий»', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    const picks = requestsTo(page, picksPath(template.id), 'POST');
    await openBuilder(page, tutor, template.id);
    await openSheet(page);

    await page.keyboard.press('Escape');

    await expect(sheet(page)).toBeHidden();
    await expect(entry(page)).toBeFocused();
    expect(picks).toEqual([]);
  });

  test('Close returns focus to «Из банка заданий»', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    const picks = requestsTo(page, picksPath(template.id), 'POST');
    await openBuilder(page, tutor, template.id);
    await openSheet(page);

    await sheet(page).getByRole('button', { name: 'Закрыть', exact: true }).click();

    await expect(sheet(page)).toBeHidden();
    await expect(entry(page)).toBeFocused();
    expect(picks).toEqual([]);
  });

  test('adding two tasks inserts them at the end and focuses the first one', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showLine(page, bank, bank.choice.line);
    await task(page, 1).check();
    await choose(sheet(page), 'Линия', `Линия ${String(bank.vanishing.line)}`);
    await sheet(page).getByRole('search').getByRole('button', { name: 'Показать' }).click();
    await sheet(page).getByText(bank.vanishing.prompt, { exact: true }).waitFor();
    await task(page, 1).check();

    await sheet(page).getByRole('button', { name: 'Добавить 2', exact: true }).click();

    await expect(sheet(page)).toBeHidden();
    await expect(block(page, '2. Один вариант').getByRole('heading', { level: 2 })).toBeFocused();
    await expect(page.getByText('Добавлено заданий: 2', { exact: true })).toBeVisible();
    await expect(block(page, '2. Один вариант').getByRole('textbox', { name: 'Вопрос', exact: true })).toHaveValue(
      bank.choice.prompt,
    );
    await expect(block(page, '3. Один вариант').getByRole('textbox', { name: 'Вопрос', exact: true })).toHaveValue(
      bank.vanishing.prompt,
    );
    const saved = await templateBlocks(deployment, tutor, template.id);
    expect(saved.map((stored) => [stored.text, stored.bankLinked])).toEqual([
      ['Шаг 1.', false],
      [bank.choice.prompt, true],
      [bank.vanishing.prompt, true],
    ]);
  });

  test('the first added task is focused clear of the add bar', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 4);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showLine(page, bank, bank.choice.line);
    await task(page, 1).check();

    await sheet(page).getByRole('button', { name: 'Добавить 1', exact: true }).click();

    const heading = block(page, '5. Один вариант').getByRole('heading', { level: 2 });
    await expect(heading).toBeFocused();
    const headingBox = await heading.boundingBox();
    const barBox = await page.getByRole('region', { name: 'Добавить блок', exact: true }).boundingBox();
    expect(headingBox).not.toBeNull();
    expect(barBox).not.toBeNull();
    expect((headingBox?.y ?? 0) + (headingBox?.height ?? 0)).toBeLessThanOrEqual(barBox?.y ?? 0);
    expect(headingBox?.y ?? -1).toBeGreaterThanOrEqual(0);
  });

  test('collapsing a task limits long metadata to one line with an ellipsis', async ({ page, deployment }) => {
    const metadata = await openSheetWithLongMetadata(page, deployment);
    await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();

    await sheet(page).getByRole('button', { name: 'Скрыть задание 1', exact: true }).click();

    await expect(metadata).toHaveCSS('text-overflow', 'ellipsis');
    await expect(metadata).toHaveCSS('white-space', 'nowrap');
    await expect(metadata).toHaveCSS('overflow', 'hidden');
    expect(await metadata.evaluate((line) => line.scrollWidth > line.clientWidth)).toBe(true);
  });

  test('expanding a task wraps the complete metadata', async ({ page, deployment }) => {
    const metadata = await openSheetWithLongMetadata(page, deployment);

    await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();

    await expect(metadata).toBeVisible();
    const fits = await metadata.evaluate((line) => ({
      wrapped: line.clientHeight > Number.parseFloat(getComputedStyle(line).lineHeight),
      unclipped: line.scrollWidth <= line.clientWidth && line.scrollHeight <= line.clientHeight,
    }));
    expect(fits).toEqual({ wrapped: true, unclipped: true });
  });

  test('«Показать задание» expands a shared task without its key or explanation', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showLine(page, bank, bank.choice.line);

    await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();

    await expect(sheet(page).getByRole('button', { name: 'Скрыть задание 1', exact: true })).toHaveAttribute(
      'aria-expanded',
      'true',
    );
    await expect(sheet(page).getByText(bank.choice.right, { exact: true })).toBeVisible();
    await expect(sheet(page).getByText(bank.choice.wrong, { exact: true })).toBeVisible();
    await expect(sheet(page)).not.toContainText(bank.choice.explanation);
    await expect(sheet(page)).not.toContainText('Верный');
  });

  test('«Показать задание» expands an own task without its correct mark or explanation', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const own = {
      prompt: 'Какой органоид хранит наследственную информацию?',
      right: 'Ядро',
      wrong: 'Вакуоль',
      explanation: 'Наследственная информация хранится в ядре, своё пояснение.',
    };
    await createOwnChoiceTask(deployment, tutor, bank, own);
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();

    await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();

    await expect(sheet(page).getByText(own.right, { exact: true })).toBeVisible();
    await expect(sheet(page).getByText(own.wrong, { exact: true })).toBeVisible();
    await expect(sheet(page)).not.toContainText(own.explanation);
    await expect(sheet(page)).not.toContainText('Верный');
  });

  test('the sheet keeps its bank and filters between openings', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await choose(sheet(page), 'Предмет', bank.subject.name);
    const shown = bankSearched(page);
    await sheet(page).getByRole('search').getByRole('button', { name: 'Показать' }).click();
    await shown;
    await sheet(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
    await sheet(page).waitFor({ state: 'hidden' });

    await entry(page).click();

    await expect(searchField(page)).toBeFocused();
    await expect(sheet(page).getByRole('button', { name: 'Мой банк', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(sheet(page).getByLabel('Предмет', { exact: true })).toHaveValue(bank.subject.id);
  });

  test('a pick that does not fit shows the sheet alert and sends nothing', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnTask(deployment, tutor, 'Два шага', bank, 2);
    const template = await createInstructionTemplate(deployment, tutor, 'Длинный вариант', 99);
    const picks = requestsTo(page, picksPath(template.id), 'POST');
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();
    await task(page, 1).check();

    await sheet(page).getByRole('button', { name: 'Добавить 1', exact: true }).click();

    await expect(
      sheet(page).getByText('Задания не добавлены: в задании не больше 100 блоков, выбранные добавят 2 блока.', {
        exact: true,
      }),
    ).toBeFocused();
    await expect(sheet(page).getByText('Поместится ещё 1 блок', { exact: true })).toBeVisible();
    await expect(task(page, 1)).toBeChecked();
    expect(picks).toEqual([]);
  });

  test('at 20 checked tasks an unchecked task is unavailable and says why', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showSubject(page, bank);
    await sheet(page).getByRole('button', { name: 'Показать ещё', exact: true }).click();
    await task(page, 21).waitFor();
    for (let number = 1; number < 20; number += 1) {
      await task(page, number).check();
    }

    await task(page, 20).check();

    await expect(task(page, 21)).toHaveAttribute('aria-disabled', 'true');
    await expect(task(page, 21)).toHaveAccessibleDescription('Не больше 20 заданий за раз.');
    await expect(task(page, 21)).not.toBeChecked();
    await expect(sheet(page).getByRole('button', { name: 'Добавить 20', exact: true })).toBeVisible();
  });

  test('a template changed elsewhere shows the conflict in the sheet', async ({ page, deployment, diagnostics }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showLine(page, bank, bank.choice.line);
    await task(page, 1).check();
    await retitleTemplate(deployment, tutor, template, 'Вариант с другого устройства');
    diagnostics.expectFailure({
      method: 'POST',
      path: `/api/v1/bank/templates/${template.id}/bank-picks`,
      status: 409,
    });

    await sheet(page).getByRole('button', { name: 'Добавить 1', exact: true }).click();

    await expect(sheet(page).getByText('Задание изменили в другом месте', { exact: true })).toBeFocused();
    await expect(task(page, 1)).toBeChecked();
  });

  test('«Обновить» in the sheet reloads the builder with the other device’s title', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await showLine(page, bank, bank.choice.line);
    await task(page, 1).check();
    await retitleTemplate(deployment, tutor, template, 'Вариант с другого устройства');
    diagnostics.expectFailure({
      method: 'POST',
      path: `/api/v1/bank/templates/${template.id}/bank-picks`,
      status: 409,
    });
    await sheet(page).getByRole('button', { name: 'Добавить 1', exact: true }).click();
    await sheet(page).getByText('Задание изменили в другом месте', { exact: true }).waitFor();

    await sheet(page).getByRole('button', { name: 'Обновить', exact: true }).click();

    await expect(sheet(page)).toBeHidden();
    await expect(renameAssignmentButton(page, 'ru')).toBeFocused();
    await expect(
      page.getByRole('heading', { level: 1, name: 'Вариант с другого устройства', exact: true }),
    ).toBeVisible();
  });
});

test.describe('открытие листа и картинки в нём', () => {
  test('«Из банка заданий» stays busy while the bank places load', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await held.hold(page, '**/api/v1/bank/nodes');

    const nodesRequested = page.waitForRequest('**/api/v1/bank/nodes');

    await entry(page).click();

    await nodesRequested;
    await expect(entry(page)).toHaveAttribute('aria-busy', 'true');
    await expect(sheet(page)).toHaveCount(0);
  });

  test('collapsing the add section cancels a pending bank sheet and returns focus to the plus', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    const release = await held.hold(page, '**/api/v1/bank/nodes');
    const nodesRequested = page.waitForRequest('**/api/v1/bank/nodes');
    await entry(page).click();
    await nodesRequested;

    await entry(page).press('Escape');
    await release();

    const plus = page.getByRole('button', { name: 'Добавить блок', exact: true });
    await expect(plus).toBeFocused();
    await expect(plus).toHaveAttribute('aria-expanded', 'false');
    await expect(sheet(page)).toHaveCount(0);
  });

  test('an empty rename keeps the bank drawer closed and the title focused', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await renameAssignment(page, '', 'ru');

    await expect(assignmentTitleField(page, 'ru')).toBeFocused();
    await expect(sheet(page)).toHaveCount(0);
  });

  test('«Показать задание» shows an own task picture from this site without a referrer', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', bank);
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();

    await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();

    const picture = sheet(page).getByRole('img', { name: ownPictureName, exact: true });
    await expect
      .poll(() => picture.evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth))
      .toBe(1);
    await expect(picture).toHaveAttribute('referrerpolicy', 'no-referrer');
    const address = await picture.getAttribute('src');
    expect(new URL(address ?? '', page.url()).origin).toBe(new URL(page.url()).origin);
  });

  for (const moveFocus of [false, true]) {
    test(
      moveFocus
        ? 'Retry reloads a failed sheet picture at the same address and preserves picks and disclosure'
        : 'Retry reloads a failed sheet picture at the same address and focuses the open sheet heading',
      async ({ page, deployment, diagnostics }) => {
        const bank = await sharedBank(deployment);
        const tutor = await seedVerifiedUser(deployment, 'Павел');
        await createOwnPictureTask(deployment, tutor, 'Картинка', bank);
        const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
        const transition = new BankPictureTransition();
        await transition.observe(page, await testControl(deployment).now(), async () => {
          await openBuilder(page, tutor, template.id);
          await transition.waitForSocket();
          await openSheet(page);
          await chooseOwnBank(page);
          await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();
          await task(page, 1).check();
          const pending = await holdBankPicture(page, transition);
          let outage: ReturnType<typeof bankPictureOutage> | undefined;
          let recovery: Awaited<ReturnType<typeof holdBankPicture>> | undefined;
          await transition.run(
            async () => {
              await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();
              const request = await pending.requested;
              const picture = sheet(page).getByRole('img', { name: ownPictureName, exact: true });
              const address = (await picture.getAttribute('src')) ?? '';
              transition.watchSearch();
              outage = bankPictureOutage(page, diagnostics, deployment.bankApiRelay, request, 1);
              const failedSearch = page.waitForEvent('requestfinished', {
                predicate: (failed) => new URL(failed.url()).pathname === ownPictureSearchPath,
              });
              transition.expectSameSocket();
              transition.record('fault_armed');
              await pending.release();
              await failedSearch;
              await waitForFailedBankPicture(picture);
              await outage.close();
              transition.record('fault_disarmed');
              const retry = sheet(page).getByRole('button', { name: 'Повторить', exact: true });
              await retry.waitFor();
              recovery = await holdBankPicture(page, transition);

              await retry.click();
              await recovery.requested;
              if (moveFocus) await searchField(page).focus();
              await recovery.release();

              await expectRecoveredBankPicture(picture, address);
              await expect(retry).toHaveCount(0);
              await expect(task(page, 1)).toBeChecked();
              await expect(sheet(page).getByRole('button', { name: 'Скрыть задание 1', exact: true })).toHaveAttribute(
                'aria-expanded',
                'true',
              );
              await expect(sheet(page).getByRole('button', { name: 'Добавить 1', exact: true })).toBeVisible();
              if (moveFocus) {
                await expect(searchField(page)).toBeFocused();
              } else {
                await expect(sheet(page).getByRole('heading', { name: 'Из банка заданий', exact: true })).toBeFocused();
              }
            },
            async () => {
              outage?.cancel();
              transition.record('fault_disarmed');
              await pending.release();
              await recovery?.release();
            },
          );
        });
      },
    );
  }

  test('a picture terminal after closing the sheet does not refresh its unmounted content', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', bank);
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await page.clock.install({ time: await testControl(deployment).now() });
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();
    const pending = await holdBankPicture(page);
    let terminal: ReturnType<typeof removedBankPicture> | undefined;
    let searches: ReturnType<typeof trackBankSearches> | undefined;
    try {
      await sheet(page).getByRole('button', { name: 'Показать задание 1', exact: true }).click();
      terminal = removedBankPicture(page, diagnostics, await pending.requested);
      searches = trackBankSearches(page);

      await sheet(page).getByRole('button', { name: 'Закрыть', exact: true }).click();
      await sheet(page).waitFor({ state: 'hidden' });
      await pending.release();
      await terminal.finish();

      await expect(sheet(page)).toBeHidden();
      await expect(entry(page)).toBeFocused();
      await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toHaveCount(0);
      expect(searches.requests).toEqual([]);
    } finally {
      try {
        await pending.release();
        await terminal?.finish();
      } finally {
        searches?.dispose();
      }
    }
  });

  test('an address refresh due during a switch of bank leaves the other bank listed', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', bank);
    const template = await createInstructionTemplate(deployment, tutor, 'Вариант', 1);
    await page.clock.install({ time: await testControl(deployment).now() });
    await openBuilder(page, tutor, template.id);
    await openSheet(page);
    await chooseOwnBank(page);
    await sheet(page).getByText('Найдено 1 задание', { exact: true }).waitFor();
    const releaseShared = await held.hold(page, '**/api/v1/bank/shared/search');
    await sheet(page).getByRole('button', { name: 'Общий банк', exact: true }).click();
    await page.clock.fastForward(addressLifetimeMilliseconds);

    await releaseShared();

    await expect(sheet(page).getByText(/^Найдено \d+ задани/)).toBeVisible();
    await expect(task(page, 1)).toBeVisible();
    await expect(sheet(page)).not.toContainText('Что на картинке?');
  });
});

test.describe('связь скопированного блока с банком', () => {
  test('Duplicate of a linked block keeps its link', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await builderWithLinkedBlock(deployment, tutor, bank);
    await openBuilder(page, tutor, template.id);
    const saved = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await duplicateSecondBlock(page);
    const answer = await saved;

    expect(answer.status()).toBe(200);
    const blocks = await templateBlocks(deployment, tutor, template.id);
    expect(blocks.map((stored) => [stored.text, stored.bankLinked])).toEqual([
      ['Шаг 1.', false],
      [bank.choice.prompt, true],
      [bank.choice.prompt, true],
    ]);
  });

  test('a later edit of the duplicate still saves', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const template = await builderWithLinkedBlock(deployment, tutor, bank);
    await openBuilder(page, tutor, template.id);
    const duplicated = page.waitForResponse((response) => isTemplateSave(response, template.id));
    await duplicateSecondBlock(page);
    await duplicated;
    const edited = page.waitForResponse((response) => isTemplateSave(response, template.id));

    await block(page, '3. Один вариант')
      .getByRole('textbox', { name: 'Вопрос', exact: true })
      .fill('Какой органоид делит клетку?');
    const answer = await edited;

    expect(answer.status()).toBe(200);
    const blocks = await templateBlocks(deployment, tutor, template.id);
    expect(blocks.map((stored) => [stored.text, stored.bankLinked])).toEqual([
      ['Шаг 1.', false],
      [bank.choice.prompt, true],
      ['Какой органоид делит клетку?', true],
    ]);
  });
});
