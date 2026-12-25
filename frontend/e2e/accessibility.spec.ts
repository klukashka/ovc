import type { Locator, Page } from '@playwright/test';

import { type TestAccount, newTestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import { trafficAfterReady, expectRefetchedAfterTheSocketIsReady } from './realtime.ts';
import { channelOf, postMessage } from './messages.ts';
import { seedPanelWidths } from './preferences.ts';
import {
  accessToken,
  callApi,
  createCard,
  createGroup,
  registerStudentWithCode,
  seedActiveStudent,
  tutorCode,
} from './tutoring.ts';
import { addDays, localDate, setTimezone, slotTextPattern } from './schedule.ts';

test.use({ locale: 'ru-RU' });

for (const theme of ['light', 'dark'] as const) {
  test(`the quick create dialog is a named non-modal dialog with its slot in text and a keyboard path back to the draft in the ${theme} theme`, async ({
    page,
    deployment,
    control,
  }): Promise<void> => {
    const tutor = await seedVerifiedUser(deployment, 'Мария');
    await seedActiveStudent(deployment, tutor, 'Анна', 'ru');
    await setTimezone(deployment, tutor, 'Europe/Moscow');
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('schedule theme was not saved');
    const date = addDays(localDate(await control.now(), 'Europe/Moscow'), 1);
    await page.setViewportSize({ width: 1280, height: 720 });
    await signInThroughTheApi(page, tutor);
    await page.goto(`/schedule?view=week&date=${date}`);

    await page.locator(`[data-slot="${date}T14:30"]`).click({ position: { x: 8, y: 2 } });
    const dialog = page.getByRole('dialog', { name: 'Новый урок', exact: true });
    await dialog.getByRole('searchbox').waitFor();
    const startedInSearch = await dialog
      .getByRole('searchbox')
      .evaluate((node): boolean => node === document.activeElement);
    await dialog.getByRole('button', { name: 'Анна', exact: true }).click();
    await dialog.getByRole('button', { name: 'К расписанию' }).click();
    const returned = await page
      .getByRole('button', { name: 'Новый урок', exact: true })
      .evaluate((node): boolean => node === document.activeElement);

    await page.keyboard.press('Enter');

    expect(startedInSearch).toBe(true);
    expect(returned).toBe(true);
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAccessibleDescription(slotTextPattern(date, '14:30'));
    expect(await dialog.evaluate((element): boolean => element.matches(':modal'))).toBe(false);
    await expect(dialog.getByRole('button', { name: 'Изменить', exact: true })).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  });
}

const heldRequests: (() => Promise<void>)[] = [];

test.afterEach(async () => {
  for (const releaseHeld of heldRequests.splice(0)) {
    await releaseHeld();
  }
});

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

async function signedInAt(page: Page, account: TestAccount, address: string): Promise<void> {
  await signInThroughTheApi(page, account);
  await page.goto(address);
}

function signUpLanguage(page: Page): ReturnType<Page['locator']> {
  return page.locator('select[name="language"]');
}

test('after asking for a reset link the notice takes focus', async ({ page }) => {
  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill('nobody@example.test');

  await page.getByRole('button', { name: 'Отправить ссылку' }).click();

  await expect(page.getByRole('status')).toBeFocused();
});

test('the Back button of the forgot-password page is a named link with a hidden arrow and no underline at rest', async ({
  page,
}) => {
  await page.goto('/forgot-password');
  const back = page.getByRole('link', { name: 'Вернуться ко входу' });
  await expect(back).toBeVisible();

  const drawn = await back.evaluate((link) => ({
    decoration: getComputedStyle(link).textDecorationLine,
    iconHidden: link.querySelector('svg')?.getAttribute('aria-hidden') ?? null,
  }));

  expect(drawn).toEqual({ decoration: 'none', iconHidden: 'true' });
});

test('a legal link inside the sign-up consent sentence stays underlined', async ({ page }) => {
  await page.goto('/signup/tutor');
  const consent = page.getByRole('link', { name: /^обработку моих персональных данных/ });
  await expect(consent).toBeVisible();

  const decoration = await consent.evaluate((link) => getComputedStyle(link).textDecorationLine);

  expect(decoration).toBe('underline');
});

test("the sign-in page's standalone links have no underline at rest", async ({ page }): Promise<void> => {
  await page.goto('/login');
  await page.getByRole('link', { name: 'Забыли пароль?' }).waitFor();

  const decorations = await page.evaluate((): readonly string[] =>
    ['main a[href="/forgot-password"]', 'main a[href="/signup"]'].map((selector): string => {
      const link = document.querySelector(selector);
      if (link === null) throw new Error('the sign-in link is missing');
      return getComputedStyle(link).textDecorationLine;
    }),
  );

  expect(decorations).toEqual(['none', 'none']);
});

test('a standalone sign-in link underlines on hover', async ({ page }): Promise<void> => {
  await page.goto('/login');
  const link = page.getByRole('link', { name: 'Забыли пароль?' });
  await link.waitFor();

  await link.hover();

  await expect
    .poll((): Promise<string> => link.evaluate((element): string => getComputedStyle(element).textDecorationLine))
    .toBe('underline');
});

test("the invitation's privacy policy link has no underline at rest while the consent link keeps it", async ({
  page,
  deployment,
}): Promise<void> => {
  const maria = await seedVerifiedUser(deployment, 'Мария', 'ru');
  const card = await createCard(deployment, maria, 'Борис', null);
  await page.goto(card.link);
  await page.waitForURL('**/invite');
  await page.getByRole('button', { name: 'Создать аккаунт', exact: true }).click();
  await page.getByRole('link', { name: /^обработку моих персональных данных/ }).waitFor();
  interface Drawn {
    readonly decoration: string;
    readonly target: string | null;
    readonly rel: string | null;
  }

  const drawn = await page.evaluate((): { readonly policy: Drawn; readonly consent: Drawn } => {
    function readLink(selector: string): Drawn {
      const link = document.querySelector(selector);
      if (link === null) throw new Error('the invitation legal link is missing');
      return {
        decoration: getComputedStyle(link).textDecorationLine,
        target: link.getAttribute('target'),
        rel: link.getAttribute('rel'),
      };
    }
    return { policy: readLink('main a[href="/privacy"]'), consent: readLink('main a[href="/consent"]') };
  });

  expect(drawn).toEqual({
    policy: { decoration: 'none', target: '_blank', rel: 'noopener noreferrer' },
    consent: { decoration: 'underline', target: '_blank', rel: 'noopener noreferrer' },
  });
});

test.describe('student confirmation on a phone', (): void => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("the student confirmation banner's Send button starts flush with the banner text", async ({
    page,
    deployment,
  }): Promise<void> => {
    const maria = await seedVerifiedUser(deployment, 'Мария', 'ru');
    const boris = newTestAccount('Борис', 'student');
    await registerStudentWithCode(deployment, boris, await tutorCode(deployment, maria), 'ru');
    await signInThroughTheApi(page, boris);
    await page.goto('/home');
    const banner = page.getByRole('region', { name: 'Подтверждение email' });
    await banner.getByRole('button', { name: 'Отправить ссылку ещё раз' }).waitFor();

    const starts = await banner.evaluate((section): { readonly textStart: number; readonly labelStart: number } => {
      const paragraph = section.querySelector('p');
      const button = section.querySelector('button');
      if (paragraph === null || button === null) throw new Error('the confirmation banner content is missing');
      return {
        textStart: paragraph.getBoundingClientRect().left,
        labelStart: button.getBoundingClientRect().left,
      };
    });

    expect(Math.abs(starts.labelStart - starts.textStart)).toBeLessThanOrEqual(1);
  });
});

test('the skip link is the first stop and moves focus to the main content', async ({ page, browserName }) => {
  await page.goto('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();

  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  const skipLink = page.getByRole('link', { name: 'Перейти к содержимому' });
  const firstStop = await skipLink.evaluate((element) => element === document.activeElement);
  await page.keyboard.press('Enter');

  expect(firstStop).toBe(true);
  await expect(page.locator('main')).toBeFocused();
});

test('signing out from an unknown address returns to sign-in', async ({ page, tutor }) => {
  const traffic = trafficAfterReady(page, ['/api/v1/join-requests/count', '/api/v1/channels/unread']);
  await traffic.initialize();
  await signedInAt(page, tutor, '/no/such/page');
  await expect(page.getByRole('heading', { level: 1, name: 'Страница не найдена' })).toBeVisible();
  await expectRefetchedAfterTheSocketIsReady(traffic);

  await page.getByRole('button', { name: /Меню аккаунта/ }).click();
  await page.getByRole('button', { name: 'Выйти' }).click();

  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { level: 1, name: 'Вход' })).toBeVisible();
});

test('the sign-up language follows the interface while the person has not chosen one', async ({ page }) => {
  await page.goto('/signup/tutor');
  await expect(signUpLanguage(page)).toHaveValue('ru');

  await page.getByRole('button', { name: 'English' }).click();

  await expect(signUpLanguage(page)).toHaveValue('en');
});

test('the sign-up language stops following the interface once the person chooses one', async ({ page }) => {
  await page.goto('/signup/tutor');
  await page.getByRole('button', { name: 'English' }).click();
  await expect(signUpLanguage(page)).toHaveValue('en');
  await signUpLanguage(page).selectOption('ru');

  await page.getByRole('button', { name: 'Русский' }).click();
  await page.getByRole('button', { name: 'English' }).click();

  await expect(signUpLanguage(page)).toHaveValue('ru');
});

test('the language switch of a signed-in person is saved to the account', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Язык в аккаунте');
  await signedInAt(page, account, '/privacy');
  const saved = page.waitForResponse(
    (response) => new URL(response.url()).pathname === '/api/v1/users/me' && response.request().method() === 'PATCH',
  );

  await page.getByRole('button', { name: 'English' }).click();
  const answer = await saved;
  await page.reload();

  expect(answer.status()).toBe(200);
  await expect(page.getByRole('button', { name: 'English' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('a tutor sees the subjects normalised after saving them', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Предметы без мусора');
  await signedInAt(page, account, '/settings/profile');
  const details = page.getByRole('form', { name: 'Имя и описание' });
  const subjects = details.getByLabel('Предметы');
  await subjects.fill(' Английский ,, Немецкий ');

  await subjects.press('Enter');

  await expect(details.getByRole('status')).toHaveText('Сохранено.');
  await expect(subjects).toHaveValue('Английский, Немецкий');
  await expect(subjects).toBeFocused();
});

test('an avatar saved while another field has focus leaves the focus there', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Фокус остаётся в поле');
  await signedInAt(page, account, '/settings/profile');
  const name = page.getByRole('form', { name: 'Имя и описание' }).getByLabel('Имя');
  await name.focus();

  await page
    .getByLabel('Загрузить фото')
    .setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: onePixelPng });

  await expect(page.getByRole('img', { name: 'Фото: Фокус остаётся в поле' })).toBeVisible();
  await expect(page.getByText('Фото обновлено.')).toBeVisible();
  await expect(name).toBeFocused();
});

test('a busy preferences save keeps focus on its button', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Фокус на кнопке сохранения');
  await signedInAt(page, account, '/settings/account');
  const preferences = page.getByRole('form', { name: 'Язык, часовой пояс и тема' });
  const save = preferences.getByRole('button', { name: 'Сохранить' });
  await save.focus();

  await page.keyboard.press('Enter');

  await expect(preferences.getByRole('status')).toHaveText('Сохранено.');
  await expect(save).toBeFocused();
});

test('a busy password change keeps focus on its button', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Фокус на кнопке смены пароля');
  await signedInAt(page, account, '/settings/account');
  await page.getByRole('main').getByRole('button', { name: 'Сменить пароль' }).click();
  const password = page.getByRole('form', { name: 'Сменить пароль' });
  const change = password.getByRole('button', { name: 'Сменить пароль' });
  await password.getByLabel('Текущий пароль').fill(account.password);
  await password.getByLabel('Новый пароль').fill(`${account.password} changed`);
  await change.focus();
  let release: () => void = () => undefined;
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/v1/auth/password/change', async (route) => {
    await resumed;
    await route.continue();
  });
  heldRequests.push(async () => {
    const changed = page.waitForResponse('**/api/v1/auth/password/change');
    release();
    await changed;
    await page.unroute('**/api/v1/auth/password/change');
  });

  await page.keyboard.press('Enter');

  await expect(change).toHaveAttribute('aria-busy', 'true');
  await expect(change).toBeFocused();
});

test('a changed password closes its dialog onto the notice', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Уведомление о смене пароля');
  await signedInAt(page, account, '/settings/account');
  await page.getByRole('main').getByRole('button', { name: 'Сменить пароль' }).click();
  const password = page.getByRole('form', { name: 'Сменить пароль' });
  await password.getByLabel('Текущий пароль').fill(account.password);
  await password.getByLabel('Новый пароль').fill(`${account.password} changed`);

  await password.getByLabel('Новый пароль').press('Enter');

  await expect(page.getByRole('main').getByText('Пароль изменён.')).toBeFocused();
  await expect(password).toHaveCount(0);
});

test('the resend button keeps focus while it waits', async ({ page }) => {
  const account = newTestAccount('Фокус на повторной отправке');
  await page.clock.install();
  await page.goto('/signup/tutor');
  await page.getByLabel('Имя').fill(account.name);
  await page.getByLabel('Email').fill(account.email);
  await page.getByLabel('Пароль', { exact: true }).fill(account.password);
  await page.getByLabel(/^Я даю согласие на обработку моих персональных данных/).check();
  await page.getByRole('button', { name: 'Зарегистрироваться' }).click();
  const resend = page.getByRole('button', { name: 'Отправить ещё раз' });
  await expect(resend).toBeDisabled();
  await page.clock.runFor('01:01');
  await expect(resend).toBeEnabled();

  await resend.focus();
  await page.keyboard.press('Enter');

  await expect(page.getByRole('status')).toHaveText('Письмо отправлено ещё раз.');
  await expect(resend).toBeDisabled();
  await expect(resend).toBeFocused();
});

for (const theme of ['light', 'dark'] as const) {
  test(`the chat filters are a named group of pressed-state buttons in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор фильтров', 'ru');
    const member = await seedActiveStudent(deployment, tutor, 'Ученик фильтров', 'ru');
    await createGroup(deployment, tutor, 'Группа фильтров', [member.cardId]);
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('chat filter theme was not saved');
    await signInThroughTheApi(page, tutor);
    const ready = trafficAfterReady(page, ['/api/v1/channels']);
    await ready.initialize();
    await page.goto('/messages');
    await expectRefetchedAfterTheSocketIsReady(ready);
    const chats = page.getByRole('region', { name: 'Чаты', exact: true }).getByRole('link');
    await chats.first().waitFor();
    const filters = page.getByRole('group', { name: 'Фильтр чатов', exact: true });
    const groups = filters.getByRole('button', { name: 'Группы', exact: true });

    await groups.click();

    await page.waitForURL('/messages?filter=group');
    await expect(chats).toHaveCount(1);
    await expect(chats.first()).toContainText('Группа фильтров');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(filters.getByRole('button')).toHaveText(['Все', 'Ученики', 'Группы']);
    expect(
      await filters
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-pressed'))),
    ).toEqual(['false', 'false', 'true']);
    expect(
      new Set(
        await filters
          .getByRole('button')
          .evaluateAll((buttons) => buttons.map((button) => button.getBoundingClientRect().top)),
      ).size,
    ).toBe(1);
    await expect(groups).toBeFocused();
  });
}

async function openConversationWithOneMessage(
  page: Page,
  deployment: Deployment,
  theme: 'light' | 'dark',
): Promise<void> {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор', 'ru');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик', 'ru');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  await postMessage(deployment, tutor, channel, 'Сообщение для проверки', null);
  const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
  if (saved.status !== 200) throw new Error('theme was not saved');
  await signedInAt(page, tutor, `/messages/${channel}`);
  await page
    .getByRole('list', { name: 'Сообщения', exact: true })
    .getByText('Сообщение для проверки', { exact: true })
    .waitFor();
}

for (const theme of ['light', 'dark'] as const) {
  test(`the message menu's reaction row is a named group of six named pressed-state buttons before Reply in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    await openConversationWithOneMessage(page, deployment, theme);

    await page.getByRole('button', { name: 'Действия с сообщением', exact: true }).click();

    const row = page.getByRole('group', { name: 'Реакции', exact: true });
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    expect(
      await row
        .getByRole('button')
        .evaluateAll((buttons) =>
          buttons.map((button) => [button.getAttribute('aria-label'), button.getAttribute('aria-pressed')]),
        ),
    ).toEqual([
      ['Нравится', 'false'],
      ['Сердце', 'false'],
      ['Смешно', 'false'],
      ['Удивление', 'false'],
      ['Грустно', 'false'],
      ['Готово', 'false'],
    ]);
    await expect(page.getByRole('button', { name: 'Ответить', exact: true })).toBeFocused();
  });

  test(`the emoji picker is a named group of named buttons with one tab stop in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    await openConversationWithOneMessage(page, deployment, theme);

    await page.getByRole('button', { name: 'Эмодзи', exact: true }).click();

    const picker = page.getByRole('group', { name: 'Эмодзи', exact: true });
    const choices = picker.getByRole('button');
    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(choices).toHaveCount(40);
    await expect(choices.first()).toHaveAccessibleName('Улыбающееся лицо');
    await expect(choices.first()).toBeFocused();
    expect(
      await choices.evaluateAll(
        (buttons) => buttons.filter((button) => button.getAttribute('tabindex') !== '-1').length,
      ),
    ).toBe(1);
  });
}

test.describe('the chat filters at 1280 px', () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test('the three chat filters fit on one line of the narrowest chat list', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор вкладок', 'ru');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Ученик вкладок', 'ru');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await postMessage(deployment, student, channel, 'Непрочитанное сообщение', null);
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '232', '280');
    const ready = trafficAfterReady(page, ['/api/v1/channels']);
    await ready.initialize();

    await page.goto('/messages');

    await expectRefetchedAfterTheSocketIsReady(ready);
    const filters = page.getByRole('group', { name: 'Фильтр чатов', exact: true });
    await expect(filters.getByRole('button')).toHaveText(['Все', 'Ученики', 'Группы']);
    expect((await page.locator('#messages-list').boundingBox())?.width).toBe(280);
    const list = await page.locator('#messages-list').boundingBox();
    const boxes = await filters.getByRole('button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const box = button.getBoundingClientRect();
        return { top: box.top, right: box.right };
      }),
    );
    expect(new Set(boxes.map((box) => box.top)).size).toBe(1);
    expect(boxes.every((box) => box.right <= (list?.x ?? 0) + (list?.width ?? 0))).toBe(true);
    for (const button of await filters.getByRole('button').all()) await expect(button).toBeInViewport({ ratio: 1 });
  });
});

for (const theme of ['light', 'dark'] as const) {
  test(`the conversation header names Chat actions and its menu items in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор меню', 'ru');
    const member = await seedActiveStudent(deployment, tutor, 'Ученик меню', 'ru');
    const group = await createGroup(deployment, tutor, 'Группа меню', [member.cardId]);
    const channel = await channelOf(deployment, tutor, `/groups/${group}`);
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('chat menu theme was not saved');
    await signInThroughTheApi(page, tutor);
    await page.goto(`/messages/${channel}`);
    const actions = page.getByRole('button', { name: 'Действия чата', exact: true });
    await actions.waitFor();

    await actions.click();

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(actions).toHaveAttribute('aria-expanded', 'true');
    const menu = page.locator(`[id="${(await actions.getAttribute('aria-controls')) ?? ''}"]`);
    await expect(menu.getByRole('link', { name: 'Карточка группы', exact: true })).toBeFocused();
    await expect(menu.getByRole('link', { name: 'Карточка группы', exact: true })).toHaveAttribute(
      'href',
      `/groups/${group}`,
    );
    await expect(menu.getByRole('button', { name: 'Участники', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Группа', exact: true })).toHaveAttribute('href', `/groups/${group}`);
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`the schedule toolbar names its views group of three pressed-state buttons and its period heading in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор расписания', 'ru');
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('schedule theme was not saved');

    await signedInAt(page, tutor, '/schedule?view=list');

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const toolbar = page.getByRole('group', { name: 'Расписание: вид и период', exact: true });
    const views = toolbar.getByRole('group', { name: 'Вид календаря', exact: true });
    await expect(views.getByRole('button')).toHaveText(['Неделя', 'Месяц', 'Список']);
    expect(
      await views
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((button) => [button.textContent, button.getAttribute('aria-pressed')])),
    ).toEqual([
      ['Неделя', 'false'],
      ['Месяц', 'false'],
      ['Список', 'true'],
    ]);
    await expect(toolbar.getByRole('heading', { level: 2 })).toHaveCount(1);
    await expect(page.getByRole('main').getByText('В этом периоде нет уроков', { exact: true })).toBeVisible();
  });

  test(`the student list filters are a named group of pressed-state buttons beside a labelled group choice in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор фильтров', 'ru');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик фильтров', 'ru');
    await createGroup(deployment, tutor, 'Вечерняя группа', [cardId]);
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('student list theme was not saved');

    await signedInAt(page, tutor, '/students');

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    const filters = page.getByRole('group', { name: 'Фильтры', exact: true });
    await expect(filters.getByRole('button')).toHaveText(['Есть открытые задания', 'Нет урока']);
    expect(
      await filters
        .getByRole('button')
        .evaluateAll((buttons) => buttons.map((button) => [button.textContent, button.getAttribute('aria-pressed')])),
    ).toEqual([
      ['Есть открытые задания', 'false'],
      ['Нет урока', 'false'],
    ]);
    await expect(page.getByRole('combobox', { name: 'Группа', exact: true })).toHaveValue('');
    await expect(page.getByRole('main').getByRole('status').first()).toBeAttached();
  });
}

for (const theme of ['light', 'dark'] as const) {
  test(`at 360 px the student card's tiles are headed in reading order and Card actions lists Messages and Issue assignment first in the ${theme} theme`, async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор карточки', 'ru');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик карточки', 'ru');
    const saved = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', '/users/me', { theme });
    if (saved.status !== 200) throw new Error('student card theme was not saved');
    await page.setViewportSize({ width: 360, height: 780 });
    await signedInAt(page, tutor, `/students/${cardId}`);
    const menuButton = page.getByRole('button', { name: 'Действия с карточкой', exact: true });

    await menuButton.click();

    await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    await expect(page.locator('[data-part="card-tiles"]').getByRole('heading', { level: 2 })).toHaveText([
      'Урок',
      'Задания',
      'Группы',
    ]);
    await expect(
      page.locator(`#${(await menuButton.getAttribute('aria-controls')) ?? ''}`).getByRole('button'),
    ).toHaveText(['Сообщения', 'Выдать задание', 'Имя и email…', 'Завершить занятия']);
  });
}

async function openCollapsedRail(page: Page, account: TestAccount, address = '/today'): Promise<void> {
  await signInThroughTheApi(page, account);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(address);
  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();
  await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();
}

function railTip(page: Page): ReturnType<Page['locator']> {
  return page.locator('[data-rail-tip]');
}

test('the sidebar separator’s handle appears on hover', async ({ page, tutor }): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today');
  const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });

  await separator.hover();

  await expect(separator.locator('[data-panel-handle]')).toBeVisible();
});
test('the sidebar separator’s handle appears on keyboard focus', async ({ page, tutor }): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today');
  await page.getByRole('navigation').getByRole('link', { name: 'Настройки', exact: true }).focus();

  await page.keyboard.press('Tab');

  const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
  await expect(separator).toBeFocused();
  await expect(separator.locator('[data-panel-handle]')).toBeVisible();
});
async function clickSidebarSeparatorAndCloseItsMenu(page: Page, account: TestAccount): Promise<Locator> {
  await signInThroughTheApi(page, account);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today');
  const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
  const widthMenu = page.getByRole('group', { name: 'Ширина боковой панели' });
  await separator.click();
  await widthMenu.waitFor();
  await page.keyboard.press('Escape');
  await widthMenu.waitFor({ state: 'hidden' });
  return separator;
}
test('the sidebar separator’s handle is hidden after a click once the pointer moves away', async ({
  page,
  tutor,
}): Promise<void> => {
  const separator = await clickSidebarSeparatorAndCloseItsMenu(page, tutor);

  await page.mouse.move(900, 450);

  await expect(separator).toBeFocused();
  await expect(separator.locator('[data-panel-handle]')).toBeHidden();
});
test('pressing an arrow key on a sidebar separator focused by a click shows its handle', async ({
  page,
  tutor,
}): Promise<void> => {
  const separator = await clickSidebarSeparatorAndCloseItsMenu(page, tutor);
  await page.mouse.move(900, 450);

  await page.keyboard.press('ArrowRight');

  await expect(separator.locator('[data-panel-handle]')).toBeVisible();
});
test('scrolling the rail hides its tooltip', async ({ page, tutor }): Promise<void> => {
  await openCollapsedRail(page, tutor);
  await page.setViewportSize({ width: 1440, height: 360 });
  await page.getByRole('navigation').getByRole('link', { name: 'Сегодня', exact: true }).hover();
  await railTip(page).waitFor();

  await page.locator('[data-frame-scroll]').evaluate((element): void => {
    element.scrollTop = element.scrollHeight;
  });

  await expect(railTip(page)).toHaveCount(0);
});
for (const rail of [true, false]) {
  test(
    rail
      ? 'scrolling the rail with focus in its account menu closes it and moves focus to the account button'
      : 'scrolling the expanded sidebar with focus in its account menu closes it and moves focus to the account button',
    async ({ page, tutor }): Promise<void> => {
      if (rail) await openCollapsedRail(page, tutor);
      else {
        await signInThroughTheApi(page, tutor);
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.goto('/today');
      }
      await page.setViewportSize({ width: 1440, height: rail ? 360 : 320 });
      const account = page.getByRole('button', { name: /Меню аккаунта/ });
      await account.click();
      await page.locator('[data-account-menu]').getByRole('link', { name: 'Настройки' }).focus();

      await page.locator('[data-frame-scroll]').evaluate((element): void => {
        element.scrollTop = element.scrollHeight;
      });

      await expect(page.locator('[data-account-menu]')).toHaveCount(0);
      await expect(account).toBeFocused();
      await expect(account).toBeInViewport();
    },
  );
}
test('resizing the window with focus in the expanded sidebar’s account menu closes it and moves focus to the account button', async ({
  page,
  tutor,
}): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today');
  const account = page.getByRole('button', { name: /Меню аккаунта/ });
  await account.click();
  await page.locator('[data-account-menu]').getByRole('link', { name: 'Настройки' }).focus();

  await page.setViewportSize({ width: 1300, height: 900 });

  await expect(page.locator('[data-account-menu]')).toHaveCount(0);
  await expect(account).toBeFocused();
});
test('after a click on Collapse sidebar the focused Expand sidebar shows no tooltip', async ({
  page,
  tutor,
}): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/today');

  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

  await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  await expect(railTip(page)).toHaveCount(0);
});
test('a click outside the automatic-rail overlay returns focus to Expand sidebar without its tooltip', async ({
  page,
  tutor,
}): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto('/today');
  const expand = page.getByRole('button', { name: 'Развернуть боковую панель' });
  await expand.click();
  await page.getByRole('dialog').waitFor();

  await page.mouse.click(900, 450);

  await expect(expand).toBeFocused();
  await expect(railTip(page)).toHaveCount(0);
});
test('the automatic-rail overlay has no sidebar separator', async ({ page, tutor }): Promise<void> => {
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1100, height: 900 });
  await page.goto('/today');
  const expand = page.getByRole('button', { name: 'Развернуть боковую панель' });

  await expand.click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('separator', { name: 'Ширина боковой панели' })).toHaveCount(0);
});
test('Shift+Tab from the account menu to Expand sidebar on the rail shows its tooltip', async ({
  page,
  tutor,
  browserName,
}): Promise<void> => {
  await openCollapsedRail(page, tutor);
  await page.getByRole('button', { name: /Меню аккаунта/ }).focus();
  await page.keyboard.press('Escape');

  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Shift+Tab' : 'Shift+Tab');

  await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  await expect(railTip(page)).toHaveText('Развернуть боковую панель');
});

test('a rail item’s tooltip shows its label on hover', async ({ page, tutor }) => {
  await openCollapsedRail(page, tutor);

  await page.getByRole('navigation').getByRole('link', { name: 'Расписание' }).hover();

  await expect(railTip(page)).toHaveText('Расписание');
});

test('a rail item’s tooltip stays visible while the pointer moves onto it', async ({ page, tutor }) => {
  await openCollapsedRail(page, tutor);
  const item = page.getByRole('navigation').getByRole('link', { name: 'Расписание' });
  await item.hover();
  await railTip(page).waitFor();
  const itemBox = await item.boundingBox();
  const tipBox = await railTip(page).boundingBox();
  if (itemBox === null || tipBox === null) throw new Error('the rail item or its tooltip has no box');

  await page.mouse.move(tipBox.x + tipBox.width / 2, tipBox.y + tipBox.height / 2, { steps: 12 });

  await expect(railTip(page)).toBeVisible();
  await expect(railTip(page)).toHaveText('Расписание');
  expect(itemBox.x + itemBox.width).toBeLessThan(tipBox.x);
});

test('a rail item’s tooltip shows its label on keyboard focus', async ({ page, tutor, browserName }) => {
  await openCollapsedRail(page, tutor);
  await page.getByRole('button', { name: /Меню аккаунта/ }).focus();
  await page.keyboard.press('Escape');

  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');

  await expect(railTip(page)).toHaveText('Сегодня');
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Сегодня' })).toBeFocused();
});

test('Escape dismisses a rail tooltip without moving focus', async ({ page, tutor, browserName }) => {
  await openCollapsedRail(page, tutor);
  const item = page.getByRole('navigation').getByRole('link', { name: 'Расписание' });
  await page.getByRole('button', { name: /Меню аккаунта/ }).focus();
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
  await railTip(page).waitFor();

  await page.keyboard.press('Escape');

  await expect(railTip(page)).toHaveCount(0);
  await expect(item).toBeFocused();
});

test('the account tooltip shows a name with markup as literal text', async ({ page, deployment }) => {
  const name = '<b>Bold</b> Репетитор';
  const account = await seedVerifiedUser(deployment, name);
  await openCollapsedRail(page, account);

  await page.getByRole('button', { name: /Меню аккаунта/ }).hover();

  await expect(railTip(page)).toHaveText(name);
  await expect(railTip(page).locator('b')).toHaveCount(0);
});

test('under reduced motion collapsing the sidebar has no transition', async ({ page, tutor }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await signInThroughTheApi(page, tutor);
  await page.goto('/today');

  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

  await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();
  const durations = await page.evaluate(() =>
    ['aside[data-frame-only]', '[data-frame-content]', 'main [data-page-width]'].map((selector) => {
      const element = document.querySelector(selector);
      return element === null ? null : getComputedStyle(element).transitionDuration;
    }),
  );
  expect(durations).toEqual(['0s', '0s', '0s']);
});

test('collapsing the sidebar keeps the Messages draft and the conversation’s scroll position', async ({
  page,
  deployment,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор с черновиком');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик с перепиской');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  const tutorToken = await accessToken(deployment, tutor);
  const lines = Array.from({ length: 5 }, (_, line) => `Строка ${String(line + 1)} длинного сообщения`).join('\n');
  for (let index = 1; index <= 12; index += 1) {
    const sent = await callApi(deployment, tutorToken, 'POST', `/channels/${channel}/messages`, {
      body: `${lines}\nСообщение истории ${String(index)}`,
      attachment_ids: [],
    });
    expect(sent.status).toBe(201);
  }
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`/messages/${channel}`);
  const composer = page.locator('textarea');
  await page.waitForFunction(() => document.querySelector('textarea')?.readOnly === false);
  await page.waitForFunction(() => (document.querySelector('[data-history-pane]')?.scrollTop ?? 0) > 0);
  await composer.fill('Черновик до сворачивания');
  const before = await page.evaluate(() => document.querySelector('[data-history-pane]')?.scrollTop ?? null);

  await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

  await page.getByRole('button', { name: 'Развернуть боковую панель' }).waitFor();
  await expect(composer).toHaveValue('Черновик до сворачивания');
  expect(await page.evaluate(() => document.querySelector('[data-history-pane]')?.scrollTop ?? null)).toBe(before);
});
