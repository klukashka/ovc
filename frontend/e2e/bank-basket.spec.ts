import type { Locator, Page, Request } from '@playwright/test';

import { type TestAccount, signInThroughTheApi } from './accounts.ts';
import {
  type SharedBank,
  buildFromBasket,
  collectTask,
  copyToOwnBank,
  createOwnTask,
  seedSharedBank,
  sharedTaskIds,
  sharedTaskOnLine,
  unpublish,
} from './bank.ts';
import type { Deployment } from './deployment.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import {
  afterTwoFrames,
  boxOf,
  liftByHandle,
  movePointerTo,
  placeholderOf,
  placeholderTopReaches,
  tallViewport,
} from './pointerDrag.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { HeldRequests } from './held-requests.ts';

const basketPath = '/api/v1/bank/basket';
const buildPath = '/api/v1/bank/basket/build';
const seededBanks = new WeakMap<Deployment, Promise<SharedBank>>();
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

async function freshBank(deployment: Deployment): Promise<SharedBank> {
  return seedSharedBank(deployment, await seedVerifiedUser(deployment, 'Оператор'));
}

async function choose(scope: Page | Locator, label: string, option: string): Promise<void> {
  await scope.getByLabel(label, { exact: true }).selectOption({ label: option });
}

async function showChoiceTask(page: Page, tutor: TestAccount, bank: SharedBank): Promise<void> {
  await signInThroughTheApi(page, tutor);
  await page.goto('/bank');
  await filterChoiceTask(page, bank);
}

async function filterChoiceTask(page: Page, bank: SharedBank): Promise<void> {
  await page.getByRole('heading', { level: 1, name: 'Банк заданий' }).waitFor();
  await page.getByText(/^Найдено \d/).waitFor();
  await choose(page, 'Предмет', bank.subject.name);
  await choose(page, 'Экзамен', bank.exam.name);
  await page
    .getByLabel('Линия', { exact: true })
    .locator('option', { hasText: new RegExp(`^Линия ${String(bank.choice.line)}$`) })
    .waitFor({ state: 'attached' });
  await choose(page, 'Линия', `Линия ${String(bank.choice.line)}`);
  await page.getByRole('search').getByRole('button', { name: 'Показать' }).click();
  await page.getByText('Найдено 1 задание').waitFor();
}

function basketButton(page: Page): Locator {
  return page.getByRole('button', { name: 'В подборку: задание 1', exact: true });
}

async function collected(deployment: Deployment, tutor: TestAccount, count: number): Promise<readonly string[]> {
  const bank = await sharedBank(deployment);
  const ids = await sharedTaskIds(deployment, tutor, bank.subject);
  const entries: string[] = [];
  for (const id of ids.slice(0, count)) {
    entries.push(await collectTask(deployment, tutor, 'shared', id));
  }
  return entries;
}

async function openBasket(page: Page, tutor: TestAccount, entries: number): Promise<void> {
  await signInThroughTheApi(page, tutor);
  await page.goto('/bank/basket');
  await page.getByRole('heading', { level: 1, name: 'Подборка' }).waitFor();
  await page
    .getByText(entries === 0 ? 'Подборка пуста' : `Задание ${String(entries)}`, { exact: true })
    .first()
    .waitFor();
}

function entry(page: Page, position: number): Locator {
  return page.getByRole('region', { name: `Задание ${String(position)}`, exact: true });
}

async function removeEntry(page: Page, position: number): Promise<void> {
  await entry(page, position)
    .getByRole('button', { name: `Действия с заданием ${String(position)}`, exact: true })
    .click();
  await entry(page, position).getByRole('button', { name: 'Убрать', exact: true }).click();
}

async function openVariantDialog(page: Page): Promise<Locator> {
  const nodes = page.waitForEvent('requestfinished', {
    predicate: (request) => request.method() === 'GET' && new URL(request.url()).pathname === '/api/v1/bank/nodes',
  });
  await page.getByRole('button', { name: 'Создать вариант', exact: true }).click();
  await nodes;
  const dialog = page.getByRole('dialog', { name: 'Создать вариант' });
  await dialog.waitFor();
  return dialog;
}

async function chooseDrawScope(dialog: Locator, bank: SharedBank): Promise<void> {
  await dialog.getByText('Набрать по линии или теме', { exact: true }).click();
  await choose(dialog, 'Предмет', bank.subject.name);
  await choose(dialog, 'Экзамен', bank.exam.name);
  await dialog.getByText(`Линия ${String(bank.choice.line)}`, { exact: true }).waitFor();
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

async function storedText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const values = (storage: Storage): (string | null)[] =>
      Array.from({ length: storage.length }, (_, index) => storage.key(index)).flatMap((key) =>
        key === null ? [] : [key, storage.getItem(key)],
      );
    return JSON.stringify({ local: values(globalThis.localStorage), session: values(globalThis.sessionStorage) });
  });
}

test.describe('сбор заданий', () => {
  test('«В подборку» presses the button, keeps focus on it and counts the task in the header', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);

    await basketButton(page).click();

    await expect(basketButton(page)).toHaveAttribute('aria-pressed', 'true');
    await expect(basketButton(page)).toHaveText('В подборке');
    await expect(basketButton(page)).toBeFocused();
    await expect(page.getByRole('link', { name: 'Подборка, 1 задание', exact: true })).toBeVisible();
  });

  test('the selection button shows the count as a badge and is named with it', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await signInThroughTheApi(page, tutor);

    await page.goto('/bank');

    const selection = page.getByRole('link', { name: 'Подборка, 3 задания', exact: true });
    await expect(selection).toBeVisible();
    await expect(selection.locator('[data-count-badge]')).toHaveText('3');
  });

  test('a second press takes the task out of the selection and keeps focus', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    await basketButton(page).click();
    await page.getByRole('link', { name: 'Подборка, 1 задание', exact: true }).waitFor();

    await basketButton(page).click();

    await expect(basketButton(page)).toHaveAttribute('aria-pressed', 'false');
    await expect(basketButton(page)).toHaveText('В подборку');
    await expect(basketButton(page)).toBeFocused();
    await expect(page.getByRole('link', { name: 'Подборка, 0 заданий', exact: true })).toBeVisible();
  });

  test('«В мой банк» announces the copy with Open and keeps focus on the button', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    const button = page.getByRole('button', { name: 'В мой банк: задание 1', exact: true });

    await button.click();

    await expect(page.getByText('Добавлено в ваш банк: Задание 1.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Открыть', exact: true })).toHaveAttribute(
      'href',
      /^\/bank\/tasks\/[0-9a-f-]{36}$/,
    );
    await expect(button).toBeFocused();
  });

  test('a delayed copy stays locked across a new search and resolves once', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    const button = page.getByRole('button', { name: 'В мой банк: задание 1', exact: true });
    const first = await button.elementHandle();
    const copies: Request[] = [];
    page.on('request', (request) => {
      if (request.method() === 'POST' && request.url().endsWith('/copy')) copies.push(request);
    });
    const source = await sharedTaskOnLine(deployment, tutor, bank, bank.choice.line);
    const path = `/api/v1/bank/shared/tasks/${source}`;
    const release = await held.hold(page, `**${path}/copy`);
    const pending = page.waitForRequest(`**${path}/copy`);
    const verified = page.waitForResponse((r) => r.request().method() === 'GET' && r.url().endsWith(path));

    await button.click();
    await pending;
    await page.getByRole('search').getByRole('button', { name: 'Показать' }).click();
    await first.waitForElementState('hidden');
    await button.press('Enter');
    const busy = await button.getAttribute('aria-busy');
    const disabled = await button.getAttribute('aria-disabled');
    await release();
    const response = await verified;

    expect(busy).toBe('true');
    expect(disabled).toBe('true');
    expect(response.status()).toBe(200);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('link', { name: 'Открыть', exact: true })).toBeVisible();
    await expect(button).toBeFocused();
    expect(copies).toHaveLength(1);
  });

  test('unlisting during bookmark verification makes the task unavailable', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await freshBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    const source = await sharedTaskOnLine(deployment, tutor, bank, bank.choice.line);
    const path = `/api/v1/bank/shared/tasks/${source}`;
    diagnostics.expectFailure({ method: 'GET', path, status: 404 });
    const route = `**${path}`;
    const release = await held.hold(page, route);
    const read = page.waitForRequest(route);

    await page.getByRole('button', { name: 'В мой банк: задание 1', exact: true }).click();
    await read;
    unpublish(deployment, bank.choice);
    await release();

    await expect(page.getByText('Это задание больше недоступно.')).toBeFocused();
    await expect(page.getByRole('link', { name: 'Открыть', exact: true })).toHaveCount(0);
  });

  test('leaving aborts bookmark verification and a different tutor reads their own state', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const first = await seedVerifiedUser(deployment, 'Павел');
    const second = await seedVerifiedUser(deployment, 'Анна');
    await showChoiceTask(page, first, bank);
    const button = page.getByRole('button', { name: 'В мой банк: задание 1', exact: true });
    const route = '**/api/v1/bank/shared/tasks/*';
    let resume = (): void => undefined;
    const pending = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(route, async (request) => {
      await pending;
      await request.continue();
    });
    const reading = page.waitForRequest(route);
    diagnostics.expectAbortedRequest(/^\/api\/v1\/bank\/shared\/tasks\/[0-9a-f-]+$/);

    try {
      await button.click();
      const request = await reading;
      const aborted = page.waitForEvent('requestfailed', { predicate: (failed) => failed === request });
      await page.getByRole('link', { name: 'Подборка, 0 заданий', exact: true }).click();
      await page.getByRole('heading', { level: 1, name: 'Подборка' }).waitFor();
      resume();
      await aborted;
    } finally {
      resume();
      await page.unroute(route);
    }
    await showChoiceTask(page, second, bank);
    const secondPressed = await button.getAttribute('aria-pressed');
    const secondLinks = await page.getByRole('link', { name: 'Открыть', exact: true }).count();
    await showChoiceTask(page, first, bank);

    expect(secondPressed).toBe('false');
    expect(secondLinks).toBe(0);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
  });

  test('a saved bookmark can be removed after reloading the bank', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    const button = page.getByRole('button', { name: 'В мой банк: задание 1', exact: true });
    await button.click();
    const open = page.getByRole('link', { name: 'Открыть', exact: true });
    await open.waitFor();
    const copy = (await open.getAttribute('href'))?.split('/').at(-1);
    if (!copy) throw new Error('Expected the bookmarked copy link');
    await collectTask(deployment, tutor, 'own', copy);
    await page.reload();
    await filterChoiceTask(page, bank);
    await page.getByRole('link', { name: 'Подборка, 1 задание', exact: true }).waitFor();
    await page.getByRole('button', { name: 'В мой банк: задание 1', exact: true, pressed: true }).waitFor();

    await button.press('Enter');

    await expect(page.getByText('Копия удалена из вашего банка.')).toBeVisible();
    await expect(page.getByRole('link', { name: 'Подборка, 0 заданий', exact: true })).toBeVisible();
    await expect(button).toHaveAttribute('aria-pressed', 'false');
    await expect(button).toBeFocused();
  });

  test('declining removal preserves an edited bookmark', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await showChoiceTask(page, tutor, bank);
    const bankUrl = page.url();
    const button = page.getByRole('button', { name: 'В мой банк: задание 1', exact: true });
    await button.click();
    await page.getByRole('link', { name: 'Открыть', exact: true }).click();
    await page.getByLabel('Название', { exact: true }).fill('Мой вариант');
    const saved = page.waitForResponse(
      (r) => r.request().method() === 'PUT' && r.url().includes('/bank/own/tasks/') && r.ok(),
    );
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await saved;
    await page.goto(bankUrl);
    await filterChoiceTask(page, bank);
    await button.waitFor();
    let declined = false;
    page.once('dialog', async (dialog) => {
      declined = dialog.type() === 'confirm';
      await dialog.dismiss();
    });

    await button.click();

    expect(declined).toBe(true);
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(button).toBeFocused();
  });

  test('at 100 entries an unpressed «В подборку» is unavailable, says why and sends nothing', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const place = { subject: bank.subject, section: bank.section, topic: bank.topic };
    const shared = await sharedTaskIds(deployment, tutor, bank.subject);
    for (const id of shared) {
      await collectTask(deployment, tutor, 'shared', id);
    }
    for (let index = shared.length; index < 100; index += 1) {
      const task = await createOwnTask(deployment, tutor, `Задача ${String(index).padStart(3, '0')}`, place, 1);
      await collectTask(deployment, tutor, 'own', task.id);
    }
    await createOwnTask(deployment, tutor, '0 Свободная', place, 1);
    await signInThroughTheApi(page, tutor);
    await page.goto('/bank?bank=own');
    await page.getByText(/^Найдено \d/).waitFor();
    await page.getByRole('link', { name: 'Подборка, 100 заданий', exact: true }).waitFor();
    await page.getByRole('search').getByRole('button', { name: 'Показать' }).click();
    await page.getByText('0 Свободная').waitFor();
    const adds = requestsTo(page, basketPath, 'POST');

    await basketButton(page).press('Enter');

    await expect(basketButton(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(basketButton(page)).toHaveAccessibleDescription('В подборке не больше 100 заданий.');
    await expect(page.getByRole('link', { name: 'Подборка, 100 заданий', exact: true })).toBeVisible();
    expect(adds).toHaveLength(0);
  });
});

test.describe('подборка', () => {
  test('Move down moves the entry and keeps focus on the pressed button', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await openBasket(page, tutor, 3);

    await page.getByRole('button', { name: 'Ниже: задание 1', exact: true }).click();

    await expect(entry(page, 2)).toContainText(bank.choice.prompt);
    await expect(entry(page, 1)).toContainText(bank.vanishing.prompt);
    await expect(page.getByRole('button', { name: 'Ниже: задание 2', exact: true })).toBeFocused();
  });

  test('Move up moves the entry and keeps focus on the pressed button', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await openBasket(page, tutor, 3);

    await page.getByRole('button', { name: 'Выше: задание 2', exact: true }).click();

    await expect(entry(page, 1)).toContainText(bank.vanishing.prompt);
    await expect(page.getByRole('button', { name: 'Выше: задание 1', exact: true })).toBeFocused();
  });

  test('Move up and Move down are arrow icon buttons hinted by their names', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);

    await openBasket(page, tutor, 2);

    const moveUp = page.getByRole('button', { name: 'Выше: задание 2', exact: true });
    const moveDown = page.getByRole('button', { name: 'Ниже: задание 1', exact: true });
    await expect(moveUp).toHaveAttribute('data-hint', 'Выше: задание 2');
    await expect(moveDown).toHaveAttribute('data-hint', 'Ниже: задание 1');
    await expect(moveUp).toHaveText('');
    await expect(moveDown).toHaveText('');
    await expect(moveUp.locator('svg[data-outline-icon]')).toHaveCount(1);
    await expect(moveDown.locator('svg[data-outline-icon]')).toHaveCount(1);
    await expect(page.getByRole('button', { name: 'Выше: задание 1', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(page.getByRole('button', { name: 'Ниже: задание 2', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(moveUp).toHaveAttribute('aria-disabled', 'false');
  });

  test('dragging entry 3 between entries 1 and 2 reorders the basket and focuses the moved entry heading', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await page.setViewportSize(tallViewport);
    await openBasket(page, tutor, 3);
    const movedPrompt = await entry(page, 3).locator('.line-clamp-2').innerText();
    const first = await boxOf(entry(page, 1));
    const second = await boxOf(entry(page, 2));
    const handle = await liftByHandle(page, entry(page, 3).locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + first.height);
    await placeholderTopReaches(page, second.y);

    await page.mouse.up();

    await expect(entry(page, 2)).toContainText(movedPrompt);
    await expect(entry(page, 2).getByRole('heading')).toBeFocused();
    await expect(placeholderOf(page)).toBeHidden();
  });

  test('a dragged entry refused for a basket changed elsewhere shows the new basket and focuses the moved entry heading', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await page.setViewportSize(tallViewport);
    await signInThroughTheApi(page, tutor);
    const traffic = trafficAfterReady(page, ['/api/v1/bank/basket']);
    await traffic.initialize();
    await page.goto('/bank/basket');
    await entry(page, 3).waitFor();
    await expectRefetchedAfterTheSocketIsReady(traffic);
    const [, , , elsewhere] = await sharedTaskIds(deployment, tutor, bank.subject);
    if (elsewhere === undefined) {
      throw new Error('the shared bank has fewer than four tasks');
    }
    await collectTask(deployment, tutor, 'shared', elsewhere);
    diagnostics.expectFailure({ method: 'PATCH', path: '/api/v1/bank/basket', status: 409 });
    const first = await boxOf(entry(page, 1));
    const second = await boxOf(entry(page, 2));
    const handle = await liftByHandle(page, entry(page, 3).locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + first.height);
    await placeholderTopReaches(page, second.y);

    await page.mouse.up();

    await expect(page.getByText('Подборку изменили в другом месте. Она обновлена.', { exact: true })).toBeVisible();
    await expect(entry(page, 4)).toBeVisible();
    await expect(entry(page, 3).getByRole('heading')).toBeFocused();
  });

  test('Escape during an entry drag reorders nothing', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await page.setViewportSize(tallViewport);
    await openBasket(page, tutor, 3);
    const reorders: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && new URL(request.url()).pathname === '/api/v1/bank/basket') {
        reorders.push(request.url());
      }
    });
    const first = await boxOf(entry(page, 1));
    const second = await boxOf(entry(page, 2));
    const handle = await liftByHandle(page, entry(page, 3).locator('[data-drag-handle]'));
    await movePointerTo(page, handle, first.y + first.height);
    await placeholderTopReaches(page, second.y);

    await page.keyboard.press('Escape');
    await afterTwoFrames(page);

    await expect(placeholderOf(page)).toBeHidden();
    await expect(entry(page, 2)).toHaveAttribute('style', '');
    await expect(entry(page, 3)).not.toHaveAttribute('data-lifted');
    expect(reorders).toEqual([]);
  });

  test('Remove of a middle entry moves focus to the next entry heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 3);
    await openBasket(page, tutor, 3);

    await removeEntry(page, 2);

    await expect(entry(page, 3)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Задание 2', exact: true })).toBeFocused();
  });

  test('Remove of the last entry moves focus to the previous entry heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await openBasket(page, tutor, 2);

    await removeEntry(page, 2);

    await expect(entry(page, 2)).toHaveCount(0);
    await expect(page.getByRole('heading', { level: 2, name: 'Задание 1', exact: true })).toBeFocused();
  });

  test('Remove of the only entry moves focus to the page heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 1);
    await openBasket(page, tutor, 1);

    await removeEntry(page, 1);

    await expect(page.getByRole('heading', { level: 1, name: 'Подборка', exact: true })).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Подборка пуста', exact: true })).toBeVisible();
  });

  test('Clear the selection opens its confirmation on Cancel', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await openBasket(page, tutor, 2);
    await page.getByRole('button', { name: 'Ещё действия с подборкой', exact: true }).click();

    await page.getByRole('button', { name: 'Очистить подборку', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Очистить подборку?' });
    await expect(dialog).toContainText('2 задания уйдут из подборки на всех устройствах. В банке задания останутся.');
    await expect(dialog.getByRole('button', { name: 'Отмена', exact: true })).toBeFocused();
  });

  test('clearing shows the empty selection with focus on its heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await openBasket(page, tutor, 2);
    await page.getByRole('button', { name: 'Ещё действия с подборкой', exact: true }).click();
    await page.getByRole('button', { name: 'Очистить подборку', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Очистить подборку?' });

    await dialog.getByRole('button', { name: 'Очистить', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Подборка пуста', exact: true })).toBeFocused();
    await expect(page.getByRole('link', { name: 'Открыть банк', exact: true })).toBeVisible();
  });

  test('a collected task that is no longer listed is dropped with one notice', async ({ page, deployment }) => {
    const bank = await freshBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const ids = await sharedTaskIds(deployment, tutor, bank.subject);
    for (const id of ids.slice(0, 2)) {
      await collectTask(deployment, tutor, 'shared', id);
    }
    unpublish(deployment, bank.vanishing);
    await signInThroughTheApi(page, tutor);

    await page.goto('/bank/basket');

    await expect(page.getByText('1 задание удалено, потому что оно больше недоступно')).toBeVisible();
    await expect(entry(page, 1)).toContainText(bank.choice.prompt);
    await expect(entry(page, 2)).toHaveCount(0);
  });

  test('a collected own copy shows no key in the page and nothing is stored in the browser', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const [choiceId] = await sharedTaskIds(deployment, tutor, bank.subject);
    if (choiceId === undefined) {
      throw new Error('the shared bank has no tasks');
    }
    await collectTask(deployment, tutor, 'own', await copyToOwnBank(deployment, tutor, choiceId));
    await signInThroughTheApi(page, tutor);

    await page.goto('/bank/basket');

    await expect(entry(page, 1)).toContainText(bank.choice.prompt);
    const content = await page.content();
    expect(content).not.toContain(bank.choice.explanation);
    expect(content).not.toContain(bank.choice.right);
    const stored = await storedText(page);
    expect(stored).not.toContain(bank.choice.explanation);
    expect(stored).not.toContain(bank.choice.prompt);
  });
});

test.describe('вариант', () => {
  test('«Создать вариант» opens the dialog on its first mode', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 1);
    await openBasket(page, tutor, 1);

    await openVariantDialog(page);

    await expect(page.getByRole('radio', { name: 'Из подборки', exact: true })).toBeFocused();
    await expect(page.getByRole('radio', { name: 'Из подборки', exact: true })).toBeChecked();
  });

  test('Escape closes the dialog and returns focus to «Создать вариант»', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 1);
    await openBasket(page, tutor, 1);
    await openVariantDialog(page);

    await page.keyboard.press('Escape');

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Создать вариант', exact: true })).toBeFocused();
  });

  test('Cancel closes the dialog and returns focus to «Создать вариант»', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 1);
    await openBasket(page, tutor, 1);
    const dialog = await openVariantDialog(page);

    await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Создать вариант', exact: true })).toBeFocused();
  });

  test('«Создать вариант» is unavailable while a reorder is saving and opens no dialog', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await openBasket(page, tutor, 2);
    await held.hold(page, '**/api/v1/bank/basket');
    await page.getByRole('button', { name: 'Ниже: задание 1', exact: true }).click();

    await page.getByRole('button', { name: 'Создать вариант', exact: true }).press('Enter');

    await expect(page.getByRole('button', { name: 'Создать вариант', exact: true })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    await expect(page.getByRole('dialog')).toHaveCount(0);
  });

  test('«Обновить» after a selection changed elsewhere reloads it and focuses the dialog heading', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await signInThroughTheApi(page, tutor);
    const traffic = trafficAfterReady(page, [basketPath]);
    await traffic.initialize();
    await page.goto('/bank/basket');
    await entry(page, 2).waitFor();
    await expectRefetchedAfterTheSocketIsReady(traffic);
    const dialog = await openVariantDialog(page);
    const [, , elsewhere] = await sharedTaskIds(deployment, tutor, bank.subject);
    if (elsewhere === undefined) {
      throw new Error('the shared bank has fewer than three tasks');
    }
    await collectTask(deployment, tutor, 'shared', elsewhere);
    diagnostics.expectFailure({ method: 'POST', path: buildPath, status: 409 });
    await dialog.getByRole('button', { name: 'Создать вариант из 2 заданий', exact: true }).click();
    await dialog.getByRole('button', { name: 'Обновить', exact: true }).waitFor();

    await dialog.getByRole('button', { name: 'Обновить', exact: true }).click();

    await expect(dialog.getByRole('heading', { name: 'Создать вариант', exact: true })).toBeFocused();
    await expect(dialog.getByRole('button', { name: 'Создать вариант из 3 заданий', exact: true })).toBeVisible();
  });

  test('a variant from the selection opens in the builder with its notice and the heading focused', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await collected(deployment, tutor, 2);
    await openBasket(page, tutor, 2);
    const dialog = await openVariantDialog(page);

    await dialog.getByRole('button', { name: 'Создать вариант из 2 заданий', exact: true }).click();

    await expect(page).toHaveURL(/\/homework\/templates\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Вариант от / })).toBeFocused();
    await expect(page.getByText('Вариант создан из 2 заданий.')).toBeVisible();
    await expect(page.getByRole('region', { name: '2. Один вариант', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '3. Один вариант', exact: true })).toHaveCount(0);
  });

  test('a draw of two tasks from one line creates a variant of two blocks', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBasket(page, tutor, 0);
    const dialog = await openVariantDialog(page);
    await chooseDrawScope(dialog, bank);
    const more = dialog.getByRole('button', { name: 'Больше: Линия 1', exact: true });
    await more.click();
    await more.click();

    await dialog.getByRole('button', { name: 'Создать вариант из 2 заданий', exact: true }).click();

    await expect(page.getByText('Вариант создан из 2 заданий.')).toBeVisible();
    await expect(page.getByRole('region', { name: '2. Короткий ответ', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: '3. Короткий ответ', exact: true })).toHaveCount(0);
  });

  test('a draw above the available tasks shows the error summary, which takes focus, and sends nothing', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBasket(page, tutor, 0);
    const dialog = await openVariantDialog(page);
    await chooseDrawScope(dialog, bank);
    const more = dialog.getByRole('button', { name: `Больше: Линия ${String(bank.choice.line)}`, exact: true });
    await more.click();
    await more.click();
    const builds = requestsTo(page, buildPath, 'POST');

    await dialog.getByRole('button', { name: 'Создать вариант из 2 заданий', exact: true }).click();

    await expect(dialog.getByRole('alert').filter({ hasText: 'Доступно только 1.' })).toBeFocused();
    await expect(dialog.getByText('Доступно только 1.', { exact: true })).toBeVisible();
    expect(builds).toHaveLength(0);
  });

  test('«по 1 из каждой линии» sets every line of the part to one', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBasket(page, tutor, 0);
    const dialog = await openVariantDialog(page);
    await chooseDrawScope(dialog, bank);

    await dialog.getByRole('button', { name: 'по 1 из каждой линии: Часть 1', exact: true }).click();

    await expect(dialog.getByRole('button', { name: 'Создать вариант из 3 заданий', exact: true })).toBeVisible();
    await expect(dialog.getByRole('spinbutton', { name: 'Сколько заданий: Линия 1', exact: true })).toHaveValue('1');
  });

  test('«по 1» disappears once every line of the part has one and focuses the first line', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBasket(page, tutor, 0);
    const dialog = await openVariantDialog(page);
    await chooseDrawScope(dialog, bank);

    await dialog.getByRole('button', { name: 'по 1 из каждой линии: Часть 1', exact: true }).click();

    await expect(dialog.getByRole('button', { name: 'по 1 из каждой линии: Часть 1', exact: true })).toHaveCount(0);
    await expect(dialog.getByRole('spinbutton', { name: 'Сколько заданий: Линия 1', exact: true })).toBeFocused();
  });
});

test.describe('сохранение блока в банк', () => {
  function builderTitle(page: Page): Locator {
    return page.getByRole('textbox', { name: 'Название', exact: true });
  }

  async function openBuilderOfOneBlock(page: Page, deployment: Deployment, tutor: TestAccount): Promise<void> {
    const [entryId] = await collected(deployment, tutor, 1);
    if (entryId === undefined) {
      throw new Error('nothing was collected');
    }
    const templateId = await buildFromBasket(deployment, tutor, [entryId]);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/homework/templates/${templateId}`);
    await builderTitle(page).waitFor();
  }

  async function openBlockMenu(page: Page): Promise<void> {
    await page.getByRole('button', { name: 'Действия с блоком 1. Один вариант', exact: true }).click();
  }

  async function openBuilderMenu(page: Page, deployment: Deployment, tutor: TestAccount): Promise<void> {
    await openBuilderOfOneBlock(page, deployment, tutor);
    await openBlockMenu(page);
  }

  function saveDialog(page: Page): Locator {
    return page.getByRole('dialog', { name: 'Сохранить блок 1 в ваш банк' });
  }

  test('«Сохранить в банк» opens its dialog on the title, prefilled from the prompt', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBuilderMenu(page, deployment, tutor);

    await page.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();

    const title = saveDialog(page).getByLabel('Название', { exact: true });
    await expect(title).toBeFocused();
    await expect(title).toHaveValue(bank.choice.prompt);
  });

  test('«Сохранить в банк» with a blank title keeps the dialog closed and focuses the title', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBuilderOfOneBlock(page, deployment, tutor);
    await builderTitle(page).fill('');
    await openBlockMenu(page);

    await page.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();

    await expect(builderTitle(page)).toBeFocused();
    await expect(saveDialog(page)).toHaveCount(0);
  });

  test('a save without a place focuses the subject field and sends nothing', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBuilderMenu(page, deployment, tutor);
    await page.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();
    await saveDialog(page).getByLabel('Предмет', { exact: true }).waitFor();

    await saveDialog(page).getByRole('button', { name: 'Сохранить в банк', exact: true }).click();

    await expect(saveDialog(page).getByLabel('Предмет', { exact: true })).toBeFocused();
    await expect(saveDialog(page).getByText('Выберите тему.')).toBeVisible();
  });

  test('saving closes the dialog, announces the task and returns focus to the block menu', async ({
    page,
    deployment,
  }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBuilderMenu(page, deployment, tutor);
    await page.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();
    const dialog = saveDialog(page);
    await choose(dialog, 'Предмет', bank.subject.name);
    await choose(dialog, 'Раздел', bank.section.name);
    await choose(dialog, 'Тема', bank.topic.name);

    await dialog.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    const notice = page
      .getByRole('region', { name: '1. Один вариант', exact: true })
      .getByRole('status')
      .filter({ hasText: 'Сохранено в ваш банк' });
    await expect(notice.getByText(`Сохранено в ваш банк: ${bank.choice.prompt}`, { exact: true })).toBeVisible();
    await expect(notice.getByRole('link', { name: 'Открыть', exact: true })).toBeVisible();
    await expect(notice).toBeInViewport();
    await expect(page.getByRole('button', { name: 'Действия с блоком 1. Один вариант', exact: true })).toBeFocused();
  });

  test('Cancel closes the dialog and returns focus to the block menu', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    await openBuilderMenu(page, deployment, tutor);
    await page.getByRole('button', { name: 'Сохранить в банк', exact: true }).click();
    await saveDialog(page).getByLabel('Предмет', { exact: true }).waitFor();

    await saveDialog(page).getByRole('button', { name: 'Отмена', exact: true }).click();

    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Действия с блоком 1. Один вариант', exact: true })).toBeFocused();
  });
});

test.describe('предупреждение при выдаче', () => {
  async function issueBuiltVariant(page: Page, deployment: Deployment, tutor: TestAccount): Promise<string> {
    const [entryId] = await collected(deployment, tutor, 1);
    if (entryId === undefined) {
      throw new Error('nothing was collected');
    }
    const templateId = await buildFromBasket(deployment, tutor, [entryId]);
    await signInThroughTheApi(page, tutor);
    return templateId;
  }

  test('a template with a copied scored block warns on the Issuing page and links the block', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const templateId = await issueBuiltVariant(page, deployment, tutor);

    await page.goto(`/homework/issue?template=${templateId}`);

    await expect(
      page.getByText(
        '1 блок скопирован из общего банка и по-прежнему принимает его опубликованные ответы. Их видит любой репетитор, так что ученик может их найти.',
      ),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: 'Блок 1', exact: true })).toBeVisible();
  });

  test('the warning link opens the builder with focus on the block heading', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const templateId = await issueBuiltVariant(page, deployment, tutor);
    await page.goto(`/homework/issue?template=${templateId}`);
    await page.getByRole('link', { name: 'Блок 1', exact: true }).waitFor();

    await page.getByRole('link', { name: 'Блок 1', exact: true }).click();

    await expect(page).toHaveURL(new RegExp(`/homework/templates/${templateId}$`));
    await expect(page.getByRole('heading', { level: 2, name: '1. Один вариант', exact: true })).toBeFocused();
  });

  test('a template of own tasks shows no warning', async ({ page, deployment }) => {
    const bank = await sharedBank(deployment);
    const tutor = await seedVerifiedUser(deployment, 'Павел');
    const own = await createOwnTask(
      deployment,
      tutor,
      'Своя задача',
      { subject: bank.subject, section: bank.section, topic: bank.topic },
      1,
    );
    const templateId = await buildFromBasket(deployment, tutor, [await collectTask(deployment, tutor, 'own', own.id)]);
    await signInThroughTheApi(page, tutor);
    const warnings = page.waitForResponse((response) =>
      response.url().endsWith(`/bank/templates/${templateId}/bank-warning`),
    );

    await page.goto(`/homework/issue?template=${templateId}`);

    await warnings;
    await expect(page.getByRole('link', { name: 'Блок 1', exact: true })).toHaveCount(0);
  });
});
