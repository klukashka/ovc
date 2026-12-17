import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Locator, Page, Request } from '@playwright/test';

import {
  type TestAccount,
  newTestAccount,
  registerTutor,
  seedAccount,
  signInThroughTheApi,
  testNetAddress,
} from './accounts.ts';
import { pictureFile } from './assignment.ts';
import {
  type OwnTaskPlace,
  type SharedBank,
  createOwnPictureTask,
  createOwnTask,
  ownPictureName,
  renameOwnTask,
  seedOwnTaskPlace,
  seedSharedBank,
  sharedDocumentText,
  unpublish,
} from './bank.ts';
import {
  BankPictureTransition,
  bankPictureOutage,
  expectFailedBankPicture,
  expectRecoveredBankPicture,
  holdBankPicture,
  holdBankRefresh,
  ownPictureSearchPath,
  removedBankPicture,
  waitForFailedBankPicture,
  trackBankSearches,
} from './bank-picture-outage.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser, testControl } from './fixtures.ts';
import { HeldRequests } from './held-requests.ts';
import {
  afterTwoFrames,
  boxOf,
  liftByHandle,
  liftDistance,
  movePointerTo,
  placeholderOf,
  placeholderTopReaches,
  tallViewport,
} from './pointerDrag.ts';
import { accessToken } from './tutoring.ts';

const searchPath = '/api/v1/bank/shared/search';
const ownSearchPath = '/api/v1/bank/own/search';
const ownSearch = '**/api/v1/bank/own/search';
const sharedSearch = '**/api/v1/bank/shared/search';
const addressLifetimeMilliseconds = 11 * 60_000;
const seededBanks = new WeakMap<Deployment, Promise<SharedBank>>();
const held = new HeldRequests();

test.use({ bankPictureRelay: true, trace: 'off' });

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

function ownPlace(bank: SharedBank): OwnTaskPlace {
  return { subject: bank.subject, section: bank.section, topic: bank.topic };
}

function editorBlock(page: Page, name: string): Locator {
  return page.getByRole('region', { name, exact: true });
}

function addBar(page: Page): Locator {
  return page.getByRole('region', { name: 'Добавить блок', exact: true });
}

async function chooseBlockAction(page: Page, name: string, action: string): Promise<void> {
  const region = editorBlock(page, name);
  await region.getByRole('button', { name: `Действия с блоком ${name}`, exact: true }).click();
  await region.getByRole('button', { name: action, exact: true }).click();
}

function showButton(page: Page): Locator {
  return page.getByRole('search').getByRole('button', { name: 'Показать' });
}

async function openBank(
  page: Page,
  tutor: TestAccount,
  address = '/bank',
  heading = 'Банк заданий',
  waitUntil: 'load' | 'domcontentloaded' = 'load',
): Promise<void> {
  await signInThroughTheApi(page, tutor);
  await page.goto(address, { waitUntil });
  await page.getByRole('heading', { level: 1, name: heading }).waitFor();
}

async function openSharedBank(page: Page, tutor: TestAccount): Promise<void> {
  await openBank(page, tutor);
  await page.getByText(/^Найдено \d/).waitFor({ state: 'attached' });
}

async function choose(page: Page, label: string, option: string): Promise<void> {
  await page.getByLabel(label, { exact: true }).selectOption({ label: option });
}

async function chooseLine(page: Page, bank: SharedBank, line: number): Promise<void> {
  await choose(page, 'Предмет', bank.subject.name);
  await choose(page, 'Экзамен', bank.exam.name);
  await page
    .getByLabel('Линия', { exact: true })
    .locator('option', { hasText: new RegExp(`^Линия ${String(line)}$`) })
    .waitFor({
      state: 'attached',
    });
  await choose(page, 'Линия', `Линия ${String(line)}`);
}

async function showLine(page: Page, bank: SharedBank, line: number): Promise<void> {
  await chooseLine(page, bank, line);
  await showButton(page).click();
  await page.getByText('Найдено 1 задание').waitFor();
}

const searchWord = 'органоид';

function removeChip(page: Page, name: string): Locator {
  return page.getByRole('button', { name: `Убрать фильтр: ${name}`, exact: true });
}

function resetFilters(page: Page): Locator {
  return page.getByRole('button', { name: 'Сбросить фильтры', exact: true });
}

function clearSearch(page: Page): Locator {
  return page.getByRole('button', { name: 'Очистить поиск', exact: true });
}

async function showSubjectTypeAndWord(page: Page, bank: SharedBank): Promise<void> {
  await choose(page, 'Предмет', bank.subject.name);
  await choose(page, 'Тип блока', 'Один вариант');
  await page.getByRole('search').getByRole('searchbox').fill(searchWord);
  const answer = page.waitForResponse(
    (response) => response.url().endsWith(searchPath) && response.request().method() === 'POST',
  );
  await showButton(page).click();
  await answer;
  await removeChip(page, `«${searchWord}»`).waitFor();
}

function firstTaskId(body: unknown): string {
  if (typeof body !== 'object' || body === null || !('items' in body) || !Array.isArray(body.items)) {
    throw new Error('the search answer has no items');
  }
  const first: unknown = body.items[0];
  if (typeof first !== 'object' || first === null || !('id' in first) || typeof first.id !== 'string') {
    throw new Error('the search answer has no first task');
  }
  return first.id;
}

async function startPictureWindow(page: Page, deployment: Deployment): Promise<void> {
  const control = testControl(deployment);
  await control.advance(5 * 60);
  await page.clock.setSystemTime(await control.now());
}

async function showLineOfOneTask(page: Page, bank: SharedBank, line: number): Promise<string> {
  await chooseLine(page, bank, line);
  const answer = page.waitForResponse(
    (response) => response.url().endsWith(searchPath) && response.request().method() === 'POST',
  );
  await showButton(page).click();
  const id = firstTaskId(await (await answer).json());
  await page.getByText('Найдено 1 задание').waitFor();
  return id;
}

function taskSection(page: Page, number: number): Locator {
  return page.getByRole('region', { name: `Задание ${String(number)}`, exact: true });
}

function checkButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Проверить: вопрос 1, задание 1' });
}

function solutionButton(page: Page): Locator {
  return page.getByRole('button', { name: 'Решение: задание 1' });
}

async function storedBankData(page: Page, bank: SharedBank): Promise<boolean> {
  const stored = await page.evaluate(() => {
    const values = (storage: Storage): (string | null)[] =>
      Array.from({ length: storage.length }, (_, index) => storage.key(index)).flatMap((key) =>
        key === null ? [] : [key, storage.getItem(key)],
      );
    return JSON.stringify({ local: values(globalThis.localStorage), session: values(globalThis.sessionStorage) });
  });
  return [bank.choice.explanation, bank.choice.right, bank.subject.id, bank.exam.id].some((text) =>
    stored.includes(text),
  );
}

async function downloadAndPlay(
  page: Page,
  mutePlayer: boolean,
): Promise<{ filename: string; text: string; played: boolean; focused: boolean }> {
  const downloadButton = page.getByRole('button', { name: 'Скачать resource-1.txt', exact: true });
  const [download] = await Promise.all([page.waitForEvent('download'), downloadButton.click()]);
  const text = await readFile(await download.path(), 'utf8');
  const load = page.getByRole('button', { name: 'Загрузить аудио', exact: true });
  await load.focus();
  await load.press('Enter');
  const audio = page.locator('audio[controls]');
  const focused = await audio.evaluate((element) => document.activeElement === element);
  await audio.evaluate(async (element, muted) => {
    if (!(element instanceof HTMLAudioElement)) throw new Error('missing native audio control');
    if (muted) element.muted = true;
    await element.play();
  }, mutePlayer);
  await page.waitForFunction(() => {
    const element = document.querySelector('audio[controls]');
    return element instanceof HTMLAudioElement && (element.ended || element.error !== null);
  });
  const played = await audio.evaluate(
    (element) =>
      element instanceof HTMLAudioElement &&
      element.currentSrc.startsWith('blob:') &&
      element.ended &&
      element.error === null &&
      element.currentTime > 0,
  );
  return { filename: download.suggestedFilename(), text, played, focused };
}

test.describe('общий банк', () => {
  test('a shared task and its own copy after unlisting download the same document and play the recording', async ({
    browserName,
    page,
    deployment,
  }) => {
    const bank = await seedSharedBank(deployment, await seedVerifiedUser(deployment, 'Оператор'), 'resources');
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    const expected = { filename: 'resource-1.txt', text: sharedDocumentText, played: true, focused: true };

    const shared = await downloadAndPlay(page, browserName === 'firefox');
    await page.getByRole('button', { name: 'В мой банк: задание 1', exact: true }).click();
    const openCopy = page.getByRole('link', { name: 'Открыть', exact: true });
    await openCopy.waitFor();
    unpublish(deployment, bank.choice);
    await openCopy.click();
    await page.waitForURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    const copy = await downloadAndPlay(page, browserName === 'firefox');

    expect(shared).toEqual(expected);
    expect(copy).toEqual(expected);
  });

  test('the icon-only search submit shows its accessible name on hover', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    const submit = showButton(page);

    await submit.hover();

    await expect(submit).toHaveText('');
    await expect(submit.locator('svg[data-outline-icon]')).toHaveCount(1);
    await expect(page.locator('[data-tooltip]')).toHaveText('Показать');
  });

  test('a search by subject, exam and line shows only the matching task, announces the count and keeps focus on «Показать»', async ({
    page,
    deployment,
  }) => {
    const operator = await seedVerifiedUser(deployment, 'Оператор');
    const bank = await seedSharedBank(deployment, operator);
    unpublish(deployment, bank.vanishing);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await chooseLine(page, bank, bank.choice.line);

    await showButton(page).click();

    await expect(page.getByLabel('Линия', { exact: true }).locator('option:not([value=""])')).toHaveText([
      'Линия 1',
      'Линия 3',
    ]);
    await expect(page.getByText('Найдено 1 задание')).toBeVisible();
    await expect(taskSection(page, 1)).toContainText(bank.choice.prompt);
    await expect(taskSection(page, 1)).toContainText(`Линия ${String(bank.choice.line)}`);
    await expect(taskSection(page, 1)).toContainText(bank.sourceName);
    await expect(taskSection(page, 2)).toHaveCount(0);
    await expect(showButton(page)).toBeFocused();
    await expect(page).toHaveURL(/\/bank$/);
    expect(await page.content()).not.toContain(bank.choice.explanation);
  });

  test('a wrong answer shows «Неверно» beside Check, which keeps focus', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    await taskSection(page, 1).getByLabel(bank.choice.wrong).check();

    await checkButton(page).click();

    await expect(taskSection(page, 1).getByRole('status')).toHaveText(/Неверно/);
    await expect(checkButton(page)).toBeFocused();
    expect(await page.content()).not.toContain(bank.choice.explanation);
  });

  test('a right answer shows «Верно»', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    await taskSection(page, 1).getByLabel(bank.choice.right).check();

    await checkButton(page).click();

    await expect(taskSection(page, 1).getByRole('status')).toHaveText(/Верно/);
    await expect(taskSection(page, 1).getByRole('status')).not.toHaveText(/Неверно/);
  });

  test('opening Solution fetches the keys and explanation once and keeps focus on the button', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    const solutionRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/solution')) {
        solutionRequests.push(request.url());
      }
    });

    await solutionButton(page).click();

    const panel = page.getByRole('region', { name: 'Решение задания 1' });
    await expect(panel).toContainText(bank.choice.explanation);
    await expect(panel).toContainText(bank.choice.right);
    await expect(solutionButton(page)).toHaveAttribute('aria-expanded', 'true');
    await expect(solutionButton(page)).toBeFocused();
    expect(solutionRequests).toHaveLength(1);
  });

  test('closing and reopening Solution sends no second request and leaves no bank data in browser storage', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    await solutionButton(page).click();
    const panel = page.getByRole('region', { name: 'Решение задания 1' });
    await panel.getByText(bank.choice.explanation).waitFor();
    await solutionButton(page).click();
    await panel.waitFor({ state: 'hidden' });
    const solutionRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/solution')) {
        solutionRequests.push(request.url());
      }
    });

    await solutionButton(page).click();

    await expect(panel).toContainText(bank.choice.explanation);
    expect(solutionRequests).toHaveLength(0);
    expect(await storedBankData(page, bank)).toBe(false);
  });

  test('removing a chip searches without that filter and focuses the next chip', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showSubjectTypeAndWord(page, bank);

    await removeChip(page, 'Один вариант').click();

    await expect(
      page
        .getByRole('main')
        .getByText(/^Назовите органоид номер \d+, набор /)
        .first(),
    ).toBeVisible();
    await expect(removeChip(page, `«${searchWord}»`)).toBeFocused();
    await expect(removeChip(page, 'Один вариант')).toHaveCount(0);
  });

  test('removing the last chip focuses the previous chip', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showSubjectTypeAndWord(page, bank);

    await removeChip(page, `«${searchWord}»`).click();

    await expect(removeChip(page, 'Один вариант')).toBeFocused();
    await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue('');
  });

  test('removing the only chip hides Reset and focuses the search field', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await choose(page, 'Предмет', bank.subject.name);
    await showButton(page).click();
    await removeChip(page, bank.subject.name).waitFor();

    await removeChip(page, bank.subject.name).click();

    await expect(page.getByRole('search').getByRole('searchbox')).toBeFocused();
    await expect(resetFilters(page)).toHaveCount(0);
    await expect(page.getByLabel('Предмет', { exact: true })).toHaveValue('');
  });

  test('removing a parent chip removes its children and focuses the previous chip', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.choice.line);
    await removeChip(page, `Линия ${String(bank.choice.line)}`).waitFor();

    await removeChip(page, bank.exam.name).click();

    await expect(removeChip(page, bank.subject.name)).toBeFocused();
    await expect(removeChip(page, `Линия ${String(bank.choice.line)}`)).toHaveCount(0);
    await expect(page.getByLabel('Экзамен', { exact: true })).toHaveValue('');
  });

  test('«Сбросить» after a search without results clears the filters and focuses the search field', async ({
    page,
    deployment,
  }) => {
    await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await page.getByRole('search').getByRole('searchbox').fill('щъщъщъ');
    await showButton(page).click();
    await page.getByRole('heading', { name: 'Ничего не найдено', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Сбросить', exact: true }).click();

    await expect(page.getByRole('search').getByRole('searchbox')).toBeFocused();
    await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue('');
    await expect(page.getByRole('heading', { name: 'Ничего не найдено', exact: true })).toHaveCount(0);
  });

  test('Reset filters is absent while a chosen filter has not been shown', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);

    await choose(page, 'Предмет', bank.subject.name);

    await expect(page.getByLabel('Предмет', { exact: true })).not.toHaveValue('');
    await expect(resetFilters(page)).toHaveCount(0);
  });

  test('Reset filters clears every filter and focuses the search field', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await choose(page, 'Коллекция', 'Не проверено');
    await choose(page, 'Сортировка', 'Сначала ФИПИ');
    await showSubjectTypeAndWord(page, bank);
    await removeChip(page, 'Не проверено').waitFor();
    await removeChip(page, 'Сначала ФИПИ').waitFor();

    await resetFilters(page).click();

    await expect(page.getByRole('search').getByRole('searchbox')).toBeFocused();
    await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue('');
    await expect(page.getByLabel('Коллекция', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Сортировка', { exact: true })).toHaveValue('');
    await expect(page.getByLabel('Предмет', { exact: true })).toHaveValue('');
    await expect(page.getByRole('list', { name: 'Выбранные фильтры' })).toHaveCount(0);
    await expect(resetFilters(page)).toHaveCount(0);
  });

  test("the search field's clear button empties it, keeps focus in the field and then hides", async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await page.getByRole('search').getByRole('searchbox').fill(searchWord);

    await clearSearch(page).click();

    await expect(page.getByRole('search').getByRole('searchbox')).toHaveValue('');
    await expect(page.getByRole('search').getByRole('searchbox')).toBeFocused();
    await expect(clearSearch(page)).toHaveCount(0);
  });

  test('the count above "Show more" says how many of the found tasks are shown', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await choose(page, 'Предмет', bank.subject.name);

    await showButton(page).click();

    await expect(page.getByText(`Показано 20 из ${String(bank.fillerCount + 2)}`, { exact: true })).toBeVisible();
  });

  test('"Show more" loads the next page and moves focus to the first new task heading', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await choose(page, 'Предмет', bank.subject.name);
    await showButton(page).click();
    await page.getByText(`Найдено ${String(bank.fillerCount + 2)} задания`).waitFor();

    await page.getByRole('button', { name: 'Показать ещё' }).click();

    await expect(page.getByRole('heading', { level: 2, name: 'Задание 21', exact: true })).toBeFocused();
    await expect(
      page.getByRole('heading', { level: 2, name: `Задание ${String(bank.fillerCount + 2)}` }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Показать ещё' })).toHaveCount(0);
  });

  test('after a refused chip removal, a search that changes the chips leaves focus on «Показать»', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await seedSharedBank(deployment, await seedVerifiedUser(deployment, 'Оператор'));
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    await showSubjectTypeAndWord(page, bank);
    deployment.administer(['bank', 'nodes', 'retire', bank.subject.id]);
    diagnostics.expectFailure({ method: 'POST', path: searchPath, status: 404 });
    const refused = page.waitForResponse(
      (response) => response.url().endsWith(searchPath) && response.status() === 404,
    );
    await removeChip(page, 'Один вариант').click();
    await refused;
    await removeChip(page, 'Один вариант').waitFor();
    await choose(page, 'Предмет', 'Любой предмет');

    await showButton(page).click();

    await expect(removeChip(page, bank.subject.name)).toHaveCount(0);
    await expect(removeChip(page, `«${searchWord}»`)).toBeVisible();
    await expect(showButton(page)).toBeFocused();
  });

  test('a task taken down between the list and Check is replaced by a notice that takes focus', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const operator = await seedVerifiedUser(deployment, 'Оператор');
    const bank = await seedSharedBank(deployment, operator);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openSharedBank(page, tutor);
    const taskId = await showLineOfOneTask(page, bank, bank.vanishing.line);
    await taskSection(page, 1).getByLabel(bank.vanishing.right).check();
    unpublish(deployment, bank.vanishing);
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/bank/shared/tasks/${taskId}/check`, status: 404 });

    await checkButton(page).click();

    const notice = page.getByText('Это задание больше недоступно.');
    await expect(notice).toBeFocused();
    await expect(taskSection(page, 1)).toHaveCount(0);
  });
});

test.describe('доступ к банку', () => {
  test('an unconfirmed tutor sees the confirmation prompt and sends no search', async ({ page, deployment }) => {
    const tutor = newTestAccount('Павел');
    await registerTutor(deployment, tutor, 'ru');
    const searches: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/v1/bank/')) {
        searches.push(request.url());
      }
    });

    await openBank(page, tutor);

    await expect(page.getByText('Подтвердите адрес почты, чтобы открыть банк заданий.')).toBeVisible();
    await expect(page.getByRole('search')).toHaveCount(0);
    expect(searches.filter((address) => address.includes(searchPath))).toEqual([]);
  });

  test('a student gets Not found on the bank page', async ({ page, deployment }) => {
    const student = await seedAccount(deployment, 'Анна', 'student', 'ru');
    await signInThroughTheApi(page, student);

    await page.goto('/bank');

    await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
  });
});

interface PendingCreation {
  readonly title: Locator;
  readonly text: Locator;
  readonly next: OwnTaskPlace;
  readonly writes: readonly string[];
  readonly path: string;
  readonly release: () => Promise<void>;
}

interface HeldCreation extends PendingCreation {
  readonly request: Request;
  readonly tutor: TestAccount;
  readonly bank: SharedBank;
}

async function holdCreation(
  page: Page,
  deployment: Deployment,
  action: string,
  block: 'Инструкция' | 'Файл' = 'Инструкция',
): Promise<HeldCreation> {
  const bank = await sharedBank(deployment);
  const tutor = await seedVerifiedUser(deployment, 'Павел');
  const next = await seedOwnTaskPlace(deployment, tutor);
  await openBank(page, tutor, '/bank/tasks/new', 'Новое задание');
  const title = page.getByLabel('Название', { exact: true });
  await title.fill('Клетка');
  await choose(page, 'Предмет', bank.subject.name);
  await choose(page, 'Раздел', bank.section.name);
  await choose(page, 'Тема', bank.topic.name);
  await addBar(page).getByRole('button', { name: 'Добавить блок', exact: true }).click();
  await addBar(page).getByRole('button', { name: block, exact: true }).click();
  const text = editorBlock(page, `1. ${block}`).getByRole('textbox', {
    name: block === 'Файл' ? 'Вопрос' : 'Текст',
    exact: true,
  });
  await text.fill('Прочитайте параграф.');
  const path = '/api/v1/bank/own/tasks';
  const release = await held.hold(page, `**${path}`);
  const writes: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith(path) && ['POST', 'PUT'].includes(request.method())) {
      writes.push(`${request.method()} ${url.pathname}`);
    }
  });
  const creating = page.waitForRequest(`**${path}`);
  await page.getByRole('button', { name: action, exact: true }).click();
  const request = await creating;
  return { title, text, next, writes, path, release, request, tutor, bank };
}

async function editDuringCreation(page: Page, deployment: Deployment, action: string): Promise<PendingCreation> {
  const pending = await holdCreation(page, deployment, action);
  const { title, text, next } = pending;
  await title.fill('Уравнения');
  await text.fill('Решите уравнение.');
  await choose(page, 'Предмет', next.subject.name);
  await choose(page, 'Раздел', next.section.name);
  await choose(page, 'Тема', next.topic.name);
  return pending;
}

async function holdReplayedCreation(
  page: Page,
  deployment: Deployment,
  action = 'Сохранить',
): Promise<HeldCreation & { readonly id: string; readonly version: number }> {
  const pending = await holdCreation(page, deployment, action);
  const key = pending.request.headers()['idempotency-key'];
  if (key === undefined) throw new Error('Missing creation key');
  const prior = await fetch(`${deployment.apiUrl}${pending.path}`, {
    method: 'POST',
    signal: AbortSignal.timeout(10_000),
    headers: {
      'Content-Type': 'application/json',
      Origin: deployment.origin,
      'X-Forwarded-For': testNetAddress(),
      Authorization: `Bearer ${await accessToken(deployment, pending.tutor)}`,
      'Idempotency-Key': key,
    },
    body: JSON.stringify({
      title: 'Первая версия',
      folder_id: null,
      subject_id: pending.bank.subject.id,
      section_id: pending.bank.section.id,
      topic_id: pending.bank.topic.id,
      blocks: [{ id: randomUUID(), type: 'instruction', text: 'Первый текст.' }],
    }),
  });
  if (prior.status !== 201) throw new Error(`Prior creation returned ${String(prior.status)}`);
  const task: unknown = await prior.json();
  if (
    typeof task !== 'object' ||
    task === null ||
    !('id' in task) ||
    typeof task.id !== 'string' ||
    !('version' in task) ||
    typeof task.version !== 'number'
  ) {
    throw new Error('Missing created task identity');
  }
  return { ...pending, id: task.id, version: task.version };
}

async function expectLocalTask(page: Page, pending: PendingCreation): Promise<void> {
  await expect(pending.title).toHaveValue('Уравнения');
  await expect(pending.text).toHaveValue('Решите уравнение.');
  await expect(page.getByLabel('Предмет', { exact: true })).toHaveValue(pending.next.subject.id);
  await expect(page.getByLabel('Раздел', { exact: true })).toHaveValue(pending.next.section.id);
  await expect(page.getByLabel('Тема', { exact: true })).toHaveValue(pending.next.topic.id);
}

test.describe('мой банк', () => {
  test('"Новое задание" on My bank opens the editor', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBank(page, tutor, '/bank?bank=own');
    await page.getByRole('heading', { level: 2, name: 'Ваш банк пуст' }).waitFor();

    await page.getByRole('link', { name: 'Новое задание' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Новое задание' })).toBeVisible();
    await expect(page.getByRole('group', { name: 'Место в банке' })).toBeVisible();
    await expect(page.getByText('0 из 10')).toBeVisible();
  });

  test('a tutor can attach and detach a prompt picture while choosing the allowed answer files', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBank(page, tutor, '/bank/tasks/new', 'Новое задание');
    await addBar(page).getByRole('button', { name: 'Добавить блок', exact: true }).click();
    await addBar(page).getByRole('button', { name: 'Файл', exact: true }).click();
    const question = editorBlock(page, '1. Файл');
    const answerFiles = question.getByRole('group', {
      name: 'Какие файлы ученик может прикрепить к ответу',
      exact: true,
    });
    const audio = answerFiles.getByRole('button', { name: 'Аудио', exact: true });
    await expect(audio).toHaveAttribute('aria-pressed', 'false');
    await audio.click();
    const text = question.getByRole('checkbox', { name: 'Разрешить ответ текстом', exact: true });
    await expect(text).not.toBeChecked();
    await text.click();
    await expect(text).toBeChecked();
    await text.click();
    await expect(text).not.toBeChecked();
    const add = question.getByRole('button', { name: 'Добавить изображение к условию', exact: true });
    const chooser = page.waitForEvent('filechooser');
    await add.click();
    await (await chooser).setFiles(pictureFile);

    const detach = question.getByRole('button', { name: `Открепить изображение ${pictureFile.name}`, exact: true });
    await detach.waitFor();
    const target = await boxOf(detach);

    await detach.press('Enter');

    expect(target.width).toBeGreaterThanOrEqual(44);
    expect(target.height).toBeGreaterThanOrEqual(44);
    await expect(detach).toHaveCount(0);
    await expect(add).toBeFocused();
    await expect(audio).toHaveAttribute('aria-pressed', 'true');
    await audio.click();
    await expect(audio).toHaveAttribute('aria-pressed', 'false');
  });

  test('Save without a topic shows the error summary, which takes focus', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBank(page, tutor, '/bank/tasks/new', 'Новое задание');
    await page.getByLabel('Название', { exact: true }).fill('Органоиды клетки');
    await choose(page, 'Предмет', bank.subject.name);
    await choose(page, 'Раздел', bank.section.name);
    await addBar(page).getByRole('button', { name: 'Добавить блок', exact: true }).click();
    await addBar(page).getByRole('button', { name: 'Инструкция', exact: true }).click();

    await page.getByRole('button', { name: 'Сохранить' }).click();

    const summary = page.getByRole('alert').filter({ hasText: 'Выберите тему.' });
    await expect(summary).toBeFocused();
    await expect(page).toHaveURL(/\/bank\/tasks\/new$/);
  });

  test('a complete Save of a new task replaces the address and moves focus to the page heading', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBank(page, tutor, '/bank/tasks/new', 'Новое задание');
    await page.getByLabel('Название', { exact: true }).fill('Органоиды клетки');
    await choose(page, 'Предмет', bank.subject.name);
    await choose(page, 'Раздел', bank.section.name);
    await choose(page, 'Тема', bank.topic.name);
    await addBar(page).getByRole('button', { name: 'Добавить блок', exact: true }).click();
    await addBar(page).getByRole('button', { name: 'Инструкция', exact: true }).click();
    await page.keyboard.type('Прочитайте параграф.');

    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page).toHaveURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Органоиды клетки' })).toBeFocused();
  });

  test('creating a task keeps later edits without announcing them as saved', async ({ page, deployment }) => {
    const pending = await editDuringCreation(page, deployment, 'Сохранить');

    await pending.release();

    await expect(page).toHaveURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Клетка' })).toBeFocused();
    await expectLocalTask(page, pending);
    await afterTwoFrames(page);
    await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toHaveCount(0);
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  test('creation keeps a pending picture without announcing a save', async ({ page, deployment }) => {
    const pending = await holdCreation(page, deployment, 'Сохранить', 'Файл');
    const question = editorBlock(page, '1. Файл');
    const upload = '**/api/v1/uploads?context=prompt_image';
    const releaseUpload = await held.hold(page, upload);
    const started = page.waitForRequest(upload);
    const chooser = page.waitForEvent('filechooser');
    await question.getByRole('button', { name: 'Добавить изображение к условию', exact: true }).click();
    await (await chooser).setFiles(pictureFile);
    await started;
    const saved = page.getByRole('status').filter({ hasText: 'Сохранено' });

    await pending.release();
    await page.waitForURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    await page.getByRole('heading', { level: 1, name: 'Клетка', exact: true }).waitFor();
    await afterTwoFrames(page);
    const announcements = await saved.count();
    await releaseUpload();

    expect(announcements).toBe(0);
    await expect(
      question.getByRole('button', { name: `Открепить изображение ${pictureFile.name}`, exact: true }),
    ).toBeVisible();
    await afterTwoFrames(page);
    await expect(saved).toHaveCount(0);
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  test('a replayed creation keeps the draft without confirming it', async ({ page, deployment }) => {
    const pending = await holdReplayedCreation(page, deployment);
    const saved = page.getByRole('status').filter({ hasText: 'Сохранено' });

    await pending.release();

    await expect(page.getByRole('heading', { level: 1, name: 'Первая версия' })).toBeFocused();
    await expect(pending.title).toHaveValue('Клетка');
    await expect(pending.text).toHaveValue('Прочитайте параграф.');
    await afterTwoFrames(page);
    await expect(saved).toHaveCount(0);
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  for (const action of ['Сохранить', 'Предпросмотр']) {
    test(`a replay after another edit blocks ${action} and keeps the local draft`, async ({ page, deployment }) => {
      const pending = await holdReplayedCreation(page, deployment, action);
      await renameOwnTask(deployment, pending.tutor, pending, 'Чужой вариант', ownPlace(pending.bank), 1);

      await pending.release();

      await expect(page).toHaveURL((url) => url.pathname === `/bank/tasks/${pending.id}`);
      await expect(page.getByText('Задание изменили в другом месте. Обновите его, чтобы продолжить.')).toBeFocused();
      await expect(pending.title).toHaveValue('Клетка');
      await expect(pending.text).toHaveValue('Прочитайте параграф.');
      await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeDisabled();
      await expect(page.getByRole('button', { name: 'Предпросмотр', exact: true })).toBeDisabled();
      await afterTwoFrames(page);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toHaveCount(0);
      expect(pending.writes).toEqual([`POST ${pending.path}`]);
    });
  }

  test('reloading after a replay preserves the other edit without writing', async ({ page, deployment }) => {
    const pending = await holdReplayedCreation(page, deployment);
    await renameOwnTask(deployment, pending.tutor, pending, 'Чужой вариант', ownPlace(pending.bank), 1);
    await pending.release();
    await page.waitForURL(`**/bank/tasks/${pending.id}`);

    await page.getByRole('button', { name: 'Обновить', exact: true }).click();

    await expect(pending.title).toHaveValue('Чужой вариант');
    await expect(page.getByRole('heading', { level: 1, name: 'Чужой вариант', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Сохранить', exact: true })).toBeEnabled();
    await expect(page.getByRole('button', { name: 'Предпросмотр', exact: true })).toBeEnabled();
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  test('saving after a replay updates the original task with the retained draft', async ({ page, deployment }) => {
    const pending = await holdReplayedCreation(page, deployment);
    await pending.release();
    await page.getByRole('heading', { level: 1, name: 'Первая версия' }).waitFor();
    const taskPath = new URL(page.url()).pathname.replace('/bank/tasks/', `${pending.path}/`);
    const updated = page.waitForResponse(
      (response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === taskPath,
    );

    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    const response = await updated;
    await page.getByRole('status').filter({ hasText: 'Сохранено' }).waitFor();
    await page.reload();

    expect(response.status()).toBe(200);
    await expect(pending.title).toHaveValue('Клетка');
    await expect(pending.text).toHaveValue('Прочитайте параграф.');
    expect(pending.writes).toEqual([`POST ${pending.path}`, `PUT ${taskPath}`]);
  });

  test('preview during creation shows only the saved task', async ({ page, deployment }) => {
    const pending = await editDuringCreation(page, deployment, 'Предпросмотр');
    const dialog = page.getByRole('dialog');

    await pending.release();

    await expect(page).toHaveURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    await expect(dialog.getByRole('heading', { name: 'Клетка', exact: true })).toBeVisible();
    await expect(dialog.getByText('Прочитайте параграф.', { exact: true })).toBeVisible();
    await expect(dialog.getByText('Решите уравнение.', { exact: true })).toHaveCount(0);
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  test('closing preview returns focus and keeps the latest edits', async ({ page, deployment }) => {
    const pending = await editDuringCreation(page, deployment, 'Предпросмотр');
    await pending.release();
    await page.waitForURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Компьютер', exact: true }).focus();

    await page.keyboard.press('Escape');

    await expect(dialog).toBeHidden();
    await expect(page.getByRole('button', { name: 'Предпросмотр', exact: true })).toBeFocused();
    await expectLocalTask(page, pending);
    await afterTwoFrames(page);
    await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toHaveCount(0);
    expect(pending.writes).toEqual([`POST ${pending.path}`]);
  });

  for (const action of ['Сохранить', 'Предпросмотр']) {
    test(`the next save after ${action} updates the created task once`, async ({ page, deployment }) => {
      const pending = await editDuringCreation(page, deployment, action);
      await pending.release();
      await page.waitForURL(/\/bank\/tasks\/[0-9a-f-]{36}$/);
      if (action === 'Предпросмотр') {
        const dialog = page.getByRole('dialog');
        await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
        await dialog.waitFor({ state: 'hidden' });
      }
      const taskPath = new URL(page.url()).pathname.replace('/bank/tasks/', `${pending.path}/`);
      const updated = page.waitForResponse(
        (response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === taskPath,
      );

      await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
      const response = await updated;
      await page.getByRole('status').filter({ hasText: 'Сохранено' }).waitFor();
      await page.reload();

      expect(response.status()).toBe(200);
      await expectLocalTask(page, pending);
      expect(pending.writes).toEqual([`POST ${pending.path}`, `PUT ${taskPath}`]);
    });
  }

  test('saving an existing task keeps focus on Save and announces «Сохранено»', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Клетка', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Клетка');
    await page.getByLabel('Название', { exact: true }).fill('Клетка и органоиды');
    const save = page.getByRole('button', { name: 'Сохранить' });

    await save.click();

    await expect(page.getByRole('status').filter({ hasText: 'Сохранено' })).toBeVisible();
    await expect(save).toBeFocused();
  });

  test('adding the tenth block makes every add button unavailable and shows «10 из 10»', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Девять шагов', ownPlace(bank), 9);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Девять шагов');
    const bar = addBar(page);
    await bar.getByText('9 из 10').waitFor();

    await bar.getByRole('button', { name: 'Добавить блок', exact: true }).click();
    await bar.getByRole('button', { name: 'Инструкция', exact: true }).click();

    await expect(bar).toContainText('10 из 10');
    await expect(bar).toContainText('В задании банка не больше 10 блоков.');
    for (const button of await bar.getByRole('button').all()) {
      await expect(button).toHaveAttribute('aria-disabled', 'true');
    }
  });

  test('at ten blocks Duplicate is unavailable in the block menu', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Десять шагов', ownPlace(bank), 10);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Десять шагов');

    await editorBlock(page, '1. Инструкция')
      .getByRole('button', { name: 'Действия с блоком 1. Инструкция', exact: true })
      .click();

    await expect(page.getByRole('button', { name: 'Дублировать', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  test('a new block takes focus on its first field', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Порядок', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Порядок');

    await addBar(page).getByRole('button', { name: 'Добавить блок', exact: true }).click();
    await addBar(page).getByRole('button', { name: 'Инструкция', exact: true }).click();

    await expect(editorBlock(page, '2. Инструкция').getByRole('textbox', { name: 'Текст', exact: true })).toBeFocused();
  });

  test('dragging block 2 by its handle past the middle of block 1 places it first in the editor', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Порядок', ownPlace(bank), 2);
    await page.setViewportSize(tallViewport);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Порядок');
    const first = await boxOf(editorBlock(page, '1. Инструкция'));
    const handle = await liftByHandle(page, editorBlock(page, '2. Инструкция').locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + liftDistance);
    await placeholderTopReaches(page, first.y);

    await page.mouse.up();

    await expect(editorBlock(page, '1. Инструкция').getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue(
      'Шаг 2.',
    );
    await expect(placeholderOf(page)).toBeHidden();
  });

  test('Move down keeps focus on the pressed button, also when it becomes unavailable at the bottom', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Порядок', ownPlace(bank), 2);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Порядок');
    await editorBlock(page, '1. Инструкция').getByRole('button', { name: 'Ниже', exact: true }).focus();

    await page.keyboard.press('Enter');

    const atBottom = editorBlock(page, '2. Инструкция').getByRole('button', { name: 'Ниже', exact: true });
    await expect(atBottom).toBeFocused();
    await expect(atBottom).toHaveAttribute('aria-disabled', 'true');
    await expect(editorBlock(page, '2. Инструкция').getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue(
      'Шаг 1.',
    );
  });

  test('Duplicate focuses the first field of the copy', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Копии', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Копии');

    await chooseBlockAction(page, '1. Инструкция', 'Дублировать');

    await expect(editorBlock(page, '2. Инструкция').getByRole('textbox', { name: 'Текст', exact: true })).toBeFocused();
  });

  test('Delete focuses the heading of the block that took its place', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Удаление', ownPlace(bank), 3);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Удаление');
    await chooseBlockAction(page, '2. Инструкция', 'Удалить');

    await page.getByRole('dialog').getByRole('button', { name: 'Удалить блок', exact: true }).click();

    await expect(editorBlock(page, '2. Инструкция').getByRole('heading', { level: 2 })).toBeFocused();
    await expect(editorBlock(page, '2. Инструкция').getByRole('textbox', { name: 'Текст', exact: true })).toHaveValue(
      'Шаг 3.',
    );
  });

  test("deleting the only block focuses the add bar's heading", async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Удаление', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Удаление');
    await chooseBlockAction(page, '1. Инструкция', 'Удалить');

    await page.getByRole('dialog').getByRole('button', { name: 'Удалить блок', exact: true }).click();

    await expect(addBar(page).getByRole('button', { name: 'Добавить блок', exact: true })).toBeFocused();
  });

  test('a stale version shows the conflict notice with «Обновить» and keeps the unsaved title', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Клетка', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Клетка');
    await page.getByLabel('Название', { exact: true }).fill('Мой вариант');
    await renameOwnTask(deployment, tutor, task, 'Чужой вариант', ownPlace(bank), 1);
    diagnostics.expectFailure({ method: 'PUT', path: `/api/v1/bank/own/tasks/${task.id}`, status: 409 });

    await page.getByRole('button', { name: 'Сохранить' }).click();

    await expect(page.getByText('Задание изменили в другом месте. Обновите его, чтобы продолжить.')).toBeFocused();
    await expect(page.getByRole('button', { name: 'Обновить' })).toBeVisible();
    await expect(page.getByLabel('Название', { exact: true })).toHaveValue('Мой вариант');
  });

  test('a successful «Обновить» after a conflict loads the other version and focuses the page heading', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Клетка', ownPlace(bank), 1);
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Клетка');
    await page.getByLabel('Название', { exact: true }).fill('Мой вариант');
    await renameOwnTask(deployment, tutor, task, 'Чужой вариант', ownPlace(bank), 1);
    diagnostics.expectFailure({ method: 'PUT', path: `/api/v1/bank/own/tasks/${task.id}`, status: 409 });
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await page.getByRole('button', { name: 'Обновить' }).waitFor();

    await page.getByRole('button', { name: 'Обновить' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Чужой вариант', exact: true })).toBeFocused();
    await expect(page.getByLabel('Название', { exact: true })).toHaveValue('Чужой вариант');
  });

  test('a second successful «Обновить» also focuses the page heading', async ({ page, deployment, diagnostics }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const task = await createOwnTask(deployment, tutor, 'Клетка', ownPlace(bank), 1);
    const path = `/api/v1/bank/own/tasks/${task.id}`;
    await openBank(page, tutor, `/bank/tasks/${task.id}`, 'Клетка');
    await renameOwnTask(deployment, tutor, task, 'Первый чужой', ownPlace(bank), 1);
    diagnostics.expectFailure({ method: 'PUT', path, status: 409 });
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await page.getByRole('button', { name: 'Обновить' }).click();
    await page.getByRole('heading', { level: 1, name: 'Первый чужой', exact: true }).waitFor();
    await diagnostics.finishHttpPhase();
    await testControl(deployment).advance(1);
    await renameOwnTask(
      deployment,
      tutor,
      { id: task.id, version: task.version + 1 },
      'Второй чужой',
      ownPlace(bank),
      1,
    );
    diagnostics.expectFailure({ method: 'PUT', path, status: 409 });
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await page.getByRole('button', { name: 'Обновить' }).waitFor();

    await page.getByRole('button', { name: 'Обновить' }).click();

    await expect(page.getByRole('heading', { level: 1, name: 'Второй чужой', exact: true })).toBeFocused();
  });
});

test.describe('переключение банка', () => {
  function bankButton(page: Page, name: string): Locator {
    return page.getByRole('group', { name: 'Банк', exact: true }).getByRole('button', { name, exact: true });
  }

  function waitingList(page: Page): Locator {
    return page.locator('div[inert][aria-busy="true"]');
  }

  async function sharedListScrolled(page: Page, deployment: Deployment): Promise<number> {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnTask(deployment, tutor, 'Своё задание', ownPlace(bank), 1);
    await openSharedBank(page, tutor);
    await taskSection(page, 20).waitFor();
    await page.evaluate(() => {
      window.scrollTo(0, 100);
    });
    return page.evaluate(() => window.scrollY);
  }

  test('switching the bank keeps the previous list on the page, busy and inert, until the other bank answers', async ({
    page,
    deployment,
  }) => {
    const scrolled = await sharedListScrolled(page, deployment);
    await held.hold(page, ownSearch);

    await bankButton(page, 'Мой банк').click();

    await expect(waitingList(page)).toContainText('Задание 20');
    await expect(bankButton(page, 'Мой банк')).toBeFocused();
    expect(await page.evaluate(() => window.scrollY)).toBe(scrolled);
  });

  test('once the other bank answers, its list replaces the previous one and is no longer inert', async ({
    page,
    deployment,
  }) => {
    await sharedListScrolled(page, deployment);

    await bankButton(page, 'Мой банк').click();

    await expect(page.getByText('Найдено 1 задание')).toBeVisible();
    await expect(taskSection(page, 1)).toContainText('Шаг 1.');
    await expect(taskSection(page, 2)).toHaveCount(0);
    await expect(page.locator('div[inert]')).toHaveCount(0);
    await expect(bankButton(page, 'Мой банк')).toBeFocused();
  });

  test('switching from an empty own bank keeps «Ваш банк пуст» on the page, busy and inert, until the shared bank answers', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBank(page, tutor, '/bank?bank=own');
    await page.getByRole('heading', { level: 2, name: 'Ваш банк пуст' }).waitFor();
    await held.hold(page, sharedSearch);

    await bankButton(page, 'Общий банк').click();

    await expect(waitingList(page)).toContainText('Ваш банк пуст');
    await expect(bankButton(page, 'Общий банк')).toBeFocused();
  });
});

test.describe('адреса картинок', () => {
  function picture(page: Page): Locator {
    return taskSection(page, 1).getByRole('img', { name: ownPictureName, exact: true });
  }

  async function pictureLoaded(page: Page): Promise<void> {
    await expect
      .poll(() => picture(page).evaluate((image) => image instanceof HTMLImageElement && image.naturalWidth))
      .toBe(1);
  }

  async function openOwnBankOnTheSharedClock(
    page: Page,
    deployment: Deployment,
    tutor: TestAccount,
    pictureHeld = false,
  ): Promise<void> {
    await page.clock.install({ time: await testControl(deployment).now() });
    await openBank(page, tutor, '/bank?bank=own', 'Банк заданий', pictureHeld ? 'domcontentloaded' : 'load');
  }

  test('an own task picture shows from this site without a referrer', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', ownPlace(bank));

    await openBank(page, tutor, '/bank?bank=own');

    await pictureLoaded(page);
    await expect(picture(page)).toHaveAttribute('referrerpolicy', 'no-referrer');
    const address = await picture(page).getAttribute('src');
    expect(new URL(address ?? '', page.url()).origin).toBe(new URL(page.url()).origin);
  });

  test('Retry reloads a failed picture at the same address and preserves the solution', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', ownPlace(bank));
    const transition = new BankPictureTransition();
    await transition.observe(page, await testControl(deployment).now(), async () => {
      const pending = await holdBankPicture(page, transition);
      let outage: ReturnType<typeof bankPictureOutage> | undefined;
      await transition.run(
        async () => {
          await openBank(page, tutor, '/bank?bank=own', 'Банк заданий', 'domcontentloaded');
          await transition.waitForSocket();
          const request = await pending.requested;
          const address = (await picture(page).getAttribute('src')) ?? '';
          await solutionButton(page).click();
          await solutionButton(page).and(page.locator('[aria-expanded="true"]')).waitFor();
          transition.watchSearch();
          outage = bankPictureOutage(page, diagnostics, deployment.bankApiRelay, request, 1);
          const failedSearch = page.waitForEvent('requestfinished', {
            predicate: (failed) => new URL(failed.url()).pathname === ownPictureSearchPath,
          });
          transition.expectSameSocket();
          transition.record('fault_armed');
          await pending.release();
          await failedSearch;
          await waitForFailedBankPicture(picture(page));
          await outage.close();
          transition.record('fault_disarmed');
          const retry = page.getByRole('button', { name: 'Повторить', exact: true });
          await retry.waitFor();

          await retry.click();

          await expectRecoveredBankPicture(picture(page), address);
          await expect(retry).toHaveCount(0);
          await expect(solutionButton(page)).toHaveAttribute('aria-expanded', 'true');
          await expect(page.getByRole('heading', { level: 1, name: 'Банк заданий' })).toBeFocused();
        },
        async () => {
          outage?.cancel();
          transition.record('fault_disarmed');
          await pending.release();
        },
      );
    });
  });

  for (const scenario of ['automatic', 'repeated', 'manual-after-repeated'] as const) {
    const names = {
      automatic: 'automatic refresh reloads a failed same-address picture once and preserves focus',
      repeated: 'a repeated same-address picture failure leaves manual Retry without an automatic loop',
      'manual-after-repeated': 'manual Retry recovers the same address after the automatic image retry also fails',
    };
    test(names[scenario], async ({ page, deployment, diagnostics }) => {
      const bank = await sharedBank(deployment);
      const tutor = await seedVerifiedUser(deployment, 'Павел');
      await createOwnPictureTask(deployment, tutor, 'Картинка', ownPlace(bank));
      const transition = new BankPictureTransition();
      await transition.observe(page, await testControl(deployment).now(), async () => {
        const initial = await holdBankPicture(page, transition);
        let outage: ReturnType<typeof bankPictureOutage> | undefined;
        let searches: ReturnType<typeof trackBankSearches> | undefined;
        let repeated: Awaited<ReturnType<typeof holdBankPicture>> | undefined;
        let refreshHeld: Awaited<ReturnType<typeof holdBankRefresh>> | undefined;
        await transition.run(
          async () => {
            await openBank(page, tutor, '/bank?bank=own', 'Банк заданий', 'domcontentloaded');
            await transition.waitForSocket();
            const request = await initial.requested;
            const address = (await picture(page).getAttribute('src')) ?? '';
            const focusedSolution = solutionButton(page);
            await focusedSolution.click();
            await focusedSolution.and(page.locator('[aria-expanded="true"]')).waitFor();
            outage = bankPictureOutage(page, diagnostics, deployment.bankApiRelay, request, 0);
            searches = trackBankSearches(page);
            transition.watchSearch();
            refreshHeld = await holdBankRefresh(page, transition);
            const releaseRefresh = refreshHeld.release;
            const refreshRequested = refreshHeld.requested;
            transition.expectSameSocket();
            transition.record('fault_armed');
            await initial.release();
            const refresh = await refreshRequested;
            await waitForFailedBankPicture(picture(page));
            await outage.close();
            transition.record('fault_disarmed');
            if (scenario === 'automatic') {
              transition.record('release_requested', refresh);
              await releaseRefresh();
              transition.record('release_completed', refresh);

              await expectRecoveredBankPicture(picture(page), address);
              await expect(focusedSolution).toHaveAttribute('aria-expanded', 'true');
              await expect(focusedSolution).toBeFocused();
              await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toHaveCount(0);
              expect(searches.requests).toHaveLength(1);
            } else {
              repeated = await holdBankPicture(page, transition);
              transition.record('release_requested', refresh);
              await releaseRefresh();
              transition.record('release_completed', refresh);
              const next = await repeated.requested;
              const sameAddress = next.url() === request.url();
              outage = bankPictureOutage(page, diagnostics, deployment.bankApiRelay, next, 0);
              const failed = page.waitForEvent('requestfinished', { predicate: (sent) => sent === next });
              transition.expectSameSocket();
              transition.record('fault_armed');
              const retry = page.getByRole('button', { name: 'Повторить', exact: true });
              if (scenario === 'repeated') {
                await repeated.release();
                await failed;
                await outage.close();
                transition.record('fault_disarmed');
                await page.clock.runFor(1000);

                await expectFailedBankPicture(picture(page));
                await expect(retry).toBeVisible();
                expect(searches.requests).toHaveLength(1);
              } else {
                await repeated.release();
                await failed;
                await waitForFailedBankPicture(picture(page));
                await outage.close();
                transition.record('fault_disarmed');
                await retry.waitFor();

                await retry.click();

                await expectRecoveredBankPicture(picture(page), address);
                await expect(retry).toHaveCount(0);
                expect(searches.requests).toHaveLength(2);
              }
              expect(sameAddress).toBe(true);
              await expect(focusedSolution).toHaveAttribute('aria-expanded', 'true');
            }
          },
          async () => {
            try {
              outage?.cancel();
              transition.record('fault_disarmed');
              await initial.release();
              await repeated?.release();
              await refreshHeld?.release();
            } finally {
              searches?.dispose();
            }
          },
        );
      });
    });
  }

  test('same-address picture Retry preserves a shared answer, check result and expanded solution', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const operator = await seedVerifiedUser(deployment, 'Оператор');
    const bank = await seedSharedBank(deployment, operator, 'picture');
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const transition = new BankPictureTransition();
    await transition.observe(page, await testControl(deployment).now(), async () => {
      await openSharedBank(page, tutor);
      await transition.waitForSocket();
      await showLine(page, bank, bank.vanishing.line);
      await startPictureWindow(page, deployment);
      const pending = await holdBankPicture(page, transition);
      let outage: ReturnType<typeof bankPictureOutage> | undefined;
      await transition.run(
        async () => {
          await showLine(page, bank, bank.choice.line);
          const request = await pending.requested;
          const image = taskSection(page, 1).getByRole('img', { name: 'image-1.png', exact: true });
          const address = (await image.getAttribute('src')) ?? '';
          await taskSection(page, 1).getByLabel(bank.choice.right).check();
          await checkButton(page).click();
          await taskSection(page, 1).getByRole('status').filter({ hasText: /Верно/ }).waitFor();
          await solutionButton(page).click();
          await page
            .getByRole('region', { name: 'Решение задания 1' })
            .getByText(bank.choice.explanation, { exact: true })
            .waitFor();
          transition.watchSearch(searchPath);
          outage = bankPictureOutage(page, diagnostics, deployment.bankApiRelay, request, 1, searchPath);
          const failedSearch = page.waitForEvent('requestfinished', {
            predicate: (failed) => new URL(failed.url()).pathname === searchPath,
          });
          transition.expectSameSocket();
          transition.record('fault_armed');
          await pending.release();
          await failedSearch;
          await waitForFailedBankPicture(image);
          await outage.close();
          transition.record('fault_disarmed');
          const retry = page.getByRole('button', { name: 'Повторить', exact: true });
          await retry.waitFor();

          await retry.click();

          await expectRecoveredBankPicture(image, address);
          await expect(taskSection(page, 1).getByLabel(bank.choice.right)).toBeChecked();
          await expect(taskSection(page, 1).getByRole('status')).toHaveText(/Верно/);
          await expect(solutionButton(page)).toHaveAttribute('aria-expanded', 'true');
          await expect(page.getByRole('region', { name: 'Решение задания 1' })).toContainText(bank.choice.explanation);
          await expect(retry).toHaveCount(0);
        },
        async () => {
          outage?.cancel();
          transition.record('fault_disarmed');
          await pending.release();
        },
      );
    });
  });

  test('an old picture terminal after switching banks leaves the new results and focus intact', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', ownPlace(bank));
    const pending = await holdBankPicture(page);
    let terminal: ReturnType<typeof removedBankPicture> | undefined;
    let searches: ReturnType<typeof trackBankSearches> | undefined;
    try {
      await openOwnBankOnTheSharedClock(page, deployment, tutor, true);
      terminal = removedBankPicture(page, diagnostics, await pending.requested);
      const shared = page.getByRole('button', { name: 'Общий банк', exact: true });
      searches = trackBankSearches(page);
      const switched = page.waitForResponse(sharedSearch);

      await shared.click();
      await switched;
      await picture(page).waitFor({ state: 'detached' });
      await pending.release();
      await terminal.finish();

      await expect(shared).toHaveAttribute('aria-pressed', 'true');
      await expect(shared).toBeFocused();
      await expect(page.getByText(/^Найдено \d+ задани/)).toBeVisible();
      await expect(picture(page)).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Повторить', exact: true })).toHaveCount(0);
      expect(searches.requests).toEqual(['POST']);
    } finally {
      try {
        await pending.release();
        await terminal?.finish();
      } finally {
        searches?.dispose();
      }
    }
  });

  test('an old picture terminal after its task becomes unavailable preserves the removal notice', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await seedSharedBank(deployment, await seedVerifiedUser(deployment, 'Оператор'), 'picture');
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await page.clock.install({ time: await testControl(deployment).now() });
    await openSharedBank(page, tutor);
    await showLine(page, bank, bank.vanishing.line);
    await startPictureWindow(page, deployment);
    const pending = await holdBankPicture(page);
    let terminal: ReturnType<typeof removedBankPicture> | undefined;
    let searches: ReturnType<typeof trackBankSearches> | undefined;
    try {
      const id = await showLineOfOneTask(page, bank, bank.choice.line);
      terminal = removedBankPicture(page, diagnostics, await pending.requested, 'unpublished_picture');
      await taskSection(page, 1).getByLabel(bank.choice.right).check();
      searches = trackBankSearches(page);
      unpublish(deployment, bank.choice);
      diagnostics.expectFailure({ method: 'POST', path: `/api/v1/bank/shared/tasks/${id}/check`, status: 404 });
      const notice = page.getByText('Это задание больше недоступно.');

      await checkButton(page).click();
      await notice.waitFor();
      await diagnostics.finishHttpPhase();
      await pending.release();
      await terminal.finish();

      await expect(notice).toBeFocused();
      await expect(taskSection(page, 1)).toHaveCount(0);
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

  test('the address refresh after the server passes the address lifetime shows the picture at a new address', async ({
    page,
    deployment,
    control,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, 'Картинка', ownPlace(bank));
    await openOwnBankOnTheSharedClock(page, deployment, tutor);
    await pictureLoaded(page);
    const expired = new URL((await picture(page).getAttribute('src')) ?? '', page.url()).href;
    await control.advance(addressLifetimeMilliseconds / 1000);
    const searched = page.waitForResponse(
      (response) => response.url().endsWith(ownSearchPath) && response.request().method() === 'POST',
    );
    const renewed = page.waitForResponse(
      (response) =>
        response.request().method() === 'GET' &&
        new URL(response.url()).pathname.startsWith('/api/v1/files/') &&
        response.url() !== expired,
    );

    await page.clock.fastForward(addressLifetimeMilliseconds);

    expect((await searched).status()).toBe(200);
    const download = await renewed;
    expect(download.status()).toBe(200);
    await expect
      .poll(() =>
        picture(page).evaluate(
          (image, address) => image instanceof HTMLImageElement && image.complete && image.currentSrc === address,
          download.url(),
        ),
      )
      .toBe(true);
    await pictureLoaded(page);
    await expect(picture(page)).toHaveAttribute('referrerpolicy', 'no-referrer');
  });

  test('an address refresh during «Показать ещё» lets it finish and focus the first new task', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await createOwnPictureTask(deployment, tutor, '0 Картинка', ownPlace(bank));
    for (let index = 1; index <= 20; index += 1) {
      await createOwnTask(deployment, tutor, `Задача ${String(index).padStart(2, '0')}`, ownPlace(bank), 1);
    }
    await openOwnBankOnTheSharedClock(page, deployment, tutor);
    await pictureLoaded(page);
    const releaseMore = await held.hold(page, ownSearch);
    await page.getByRole('button', { name: 'Показать ещё' }).click();
    await page.clock.fastForward(addressLifetimeMilliseconds);

    await releaseMore();

    await expect(page.getByRole('heading', { level: 2, name: 'Задание 21', exact: true })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Показать ещё' })).toHaveCount(0);
  });
});
