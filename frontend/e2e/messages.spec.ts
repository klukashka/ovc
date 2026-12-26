import type { BrowserContext, Locator, Page, Request, Response } from '@playwright/test';

import type { ObservedBrowser } from './browser-diagnostics.ts';

import { type TestAccount, newTestAccount, signInThroughTheApi } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type Diagnostics, diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import {
  channelOf,
  channelUnread,
  messages,
  openSettledConversation,
  postMessage,
  send,
  settledComposer,
} from './messages.ts';
import { backgroundOf, transparent } from './dangerActions.ts';
import { accountId, waitForSockets, expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import {
  accessToken,
  archiveGroup,
  callApi,
  createCard,
  createGroup,
  seedActiveStudent,
  signUpOnInvitation,
} from './tutoring.ts';
import { beginPanelDrag, seedPanelWidths } from './preferences.ts';
import { paneLayoutCases } from '../src/components/frame/panelWidths.ts';

async function paneFixture(
  page: Page,
  deployment: Deployment,
  width = 1440,
  language: 'ru' | 'en' = 'ru',
  history = false,
): Promise<{ readonly channel: string; readonly tutor: TestAccount; readonly cardId: string }> {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор', language);
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик');
  const channel = await channelOf(deployment, tutor, '/students/' + cardId);
  if (history) {
    for (let index = 0; index < 25; index += 1)
      await postMessage(deployment, tutor, channel, 'Строка ' + String(index), null);
  }
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize({ width, height: 900 });
  await page.goto('/messages/' + channel);
  await page.getByRole('textbox', { name: language === 'en' ? 'Message' : 'Сообщение', exact: true }).waitFor();
  await settledComposer(page);
  if (width >= 824) await page.locator('#messages-list [data-row]').first().waitFor();
  return { channel, tutor, cardId };
}

function listSeparator(page: Page): Locator {
  return page.getByRole('separator', { name: 'Ширина списка чатов', exact: true });
}

test.describe('Messages panes', (): void => {
  test.use({ locale: 'ru-RU', viewport: { width: 1440, height: 900 } });

  test('dragging the chat list separator to 420 px widens the list and saves 420', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment);

    await beginPanelDrag(page, listSeparator(page), 80);
    await page.mouse.up();

    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '420');
    expect((await page.locator('#messages-list').boundingBox())?.width).toBe(420);
    expect(await page.evaluate((): string | null => localStorage.getItem('ovc.chatListWidth'))).toBe('420');
  });
  test('a saved 480 px list narrows to fit the window and the saved width is unchanged', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment);
    await seedPanelWidths(page, '296', '480');
    await page.reload();
    await listSeparator(page).waitFor();

    await page.setViewportSize({ width: 1280, height: 900 });

    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '456');
    expect((await page.locator('#messages-list').boundingBox())?.width).toBe(456);
    expect(await page.evaluate((): string | null => localStorage.getItem('ovc.chatListWidth'))).toBe('480');
  });
  test('End on the chat list separator selects the largest width the window allows', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 1280);
    await seedPanelWidths(page, '296', '340');
    await page.reload();
    await listSeparator(page).waitFor();

    await settledComposer(page);
    await expect(listSeparator(page)).toHaveAttribute('aria-valuemax', '456');
    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '340');

    await listSeparator(page).press('End');

    await expect(listSeparator(page)).toHaveAttribute('aria-valuemax', '456');
    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '456');
    expect((await page.locator('#messages-list').boundingBox())?.width).toBe(456);
  });
  test('a double click on the chat list separator resets it to 340 px', async ({ page, deployment }): Promise<void> => {
    await paneFixture(page, deployment);
    await listSeparator(page).press('End');

    await listSeparator(page).dblclick();

    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '340');
    expect(await page.evaluate((): string | null => localStorage.getItem('ovc.chatListWidth'))).toBe('340');
  });
  test('Enter on a chat list separator clamped by the window saves the 340 px default', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 840);
    await seedPanelWidths(page, '232', '300');
    await page.reload();
    await settledComposer(page);
    await expect(page.getByRole('heading', { level: 2, name: 'Ученик', exact: true })).toBeFocused();
    await expect(listSeparator(page)).toHaveAttribute('aria-valuemax', '296');

    await listSeparator(page).press('Enter');

    await expect
      .poll(async (): Promise<string | null> =>
        page.evaluate((): string | null => localStorage.getItem('ovc.chatListWidth')),
      )
      .toBe('340');
    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '296');
  });
  test('at 900 px the chat list separator widens the list to the largest width the window allows', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900);

    await listSeparator(page).press('ArrowRight');

    await expect(listSeparator(page)).toHaveAttribute('aria-valuenow', '356');
    await expect(listSeparator(page)).toHaveAttribute('aria-valuemax', '356');
    expect((await page.locator('#messages-list').boundingBox())?.width).toBe(356);
  });
  test('narrowing below the panel minima shows the open conversation alone and keeps its draft, focus and scroll position', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900, 'ru', true);
    const composer = page.getByRole('textbox', { name: 'Сообщение', exact: true });
    await composer.fill('Черновик');
    const history = page.getByRole('list', { name: 'Сообщения', exact: true });
    await history.evaluate((element): void => {
      let scroller = element.parentElement;
      while (scroller !== null && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      if (scroller === null) throw new Error('missing_history_scroller');
      scroller.scrollTop = scroller.scrollHeight;
    });
    await composer.focus();

    await page.setViewportSize({ width: 800, height: 900 });

    await expect(composer).toHaveValue('Черновик');
    await expect(composer).toBeFocused();
    await expect(page.locator('#messages-list')).toHaveAttribute('hidden', '');
    await expect(page.locator('#messages-list')).toBeHidden();
    expect(await page.locator('#messages-list').evaluate((element): number => element.getClientRects().length)).toBe(0);
    await expect
      .poll(async (): Promise<number> =>
        history.evaluate((element): number => {
          let scroller = element.parentElement;
          while (scroller !== null && getComputedStyle(scroller).overflowY !== 'auto')
            scroller = scroller.parentElement;
          if (scroller === null) throw new Error('missing_history_scroller');
          return Math.abs(scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop);
        }),
      )
      .toBeLessThanOrEqual(1);
  });
  test('narrowing to one pane keeps an anchored message’s offset within 1 px', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900, 'ru', true);
    const history = page.getByRole('list', { name: 'Сообщения', exact: true });
    const anchor = await history.evaluate((element): { readonly id: string; readonly offset: number } => {
      let scroller = element.parentElement;
      while (scroller !== null && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
      if (scroller === null) throw new Error('missing_history_scroller');
      if (scroller.scrollHeight <= scroller.clientHeight) throw new Error('history_does_not_scroll');
      scroller.scrollTop = Math.floor((scroller.scrollHeight - scroller.clientHeight) / 2);
      const top = scroller.getBoundingClientRect().top;
      const row = [...element.querySelectorAll<HTMLElement>('[data-row]')].find(
        (candidate): boolean => candidate.getBoundingClientRect().top >= top,
      );
      const id = row?.getAttribute('data-row');
      if (row === undefined || id === null || id === undefined) throw new Error('missing_visible_message');
      return { id, offset: row.getBoundingClientRect().top - top };
    });
    await page.evaluate(
      (): Promise<void> =>
        new Promise((resolve): void => {
          requestAnimationFrame((): void => {
            requestAnimationFrame((): void => {
              resolve();
            });
          });
        }),
    );

    await page.setViewportSize({ width: 800, height: 900 });

    await expect(page.locator('[data-messages-layout]')).toHaveAttribute('data-messages-layout', 'one');
    await expect
      .poll(async (): Promise<number> =>
        history.evaluate((element, { id, offset }): number => {
          let scroller = element.parentElement;
          while (scroller !== null && getComputedStyle(scroller).overflowY !== 'auto')
            scroller = scroller.parentElement;
          if (scroller === null) throw new Error('missing_history_scroller');
          const row = element.querySelector<HTMLElement>(`[data-row="${CSS.escape(id)}"]`);
          if (row === null) throw new Error('missing_anchored_message');
          return Math.abs(row.getBoundingClientRect().top - scroller.getBoundingClientRect().top - offset);
        }, anchor),
      )
      .toBeLessThanOrEqual(1);
  });
  for (const source of ['separator', 'row', 'search'] as const) {
    const title =
      source === 'separator'
        ? 'narrowing to one pane moves focus from the chat list separator to Back to the list'
        : source === 'row'
          ? 'narrowing to one pane moves focus from a chat row to Back to the list'
          : 'narrowing to one pane moves focus from the search field to Back to the list';
    test(title, async ({ page, deployment }): Promise<void> => {
      await paneFixture(page, deployment, 900);
      const target =
        source === 'separator'
          ? listSeparator(page)
          : source === 'row'
            ? page.locator('#messages-list [data-row] a').first()
            : page.getByRole('searchbox');
      await target.focus();

      await page.setViewportSize({ width: 800, height: 900 });

      await expect(page.getByRole('link', { name: 'К списку чатов', exact: true })).toBeFocused();
    });
  }
  test('narrowing to one pane with no chat open moves focus from the chat list separator to the pressed filter', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900);
    await page.goto('/messages');
    await listSeparator(page).focus();

    await page.setViewportSize({ width: 800, height: 900 });

    await expect(page.locator('#messages-list button[aria-pressed="true"]')).toBeFocused();
  });
  test('widening to two panes moves focus from Back to the list to the open chat’s row', async ({
    page,
    deployment,
  }): Promise<void> => {
    const { tutor, channel, cardId } = await paneFixture(page, deployment, 900);
    for (let index = 0; index < 18; index += 1) {
      const group = await createGroup(deployment, tutor, 'Группа ' + String(index), [cardId]);
      const other = await channelOf(deployment, tutor, '/groups/' + group);
      await postMessage(deployment, tutor, other, 'Новое сообщение', null);
    }
    await page.reload();
    const row = page.locator('#messages-list [data-row="' + channel + '"] a');
    await row.scrollIntoViewIfNeeded();
    await row.focus();
    await page.setViewportSize({ width: 800, height: 900 });
    await page.getByRole('link', { name: 'К списку чатов', exact: true }).focus();

    await page.setViewportSize({ width: 900, height: 900 });

    await expect(row).toBeFocused();
    await expect(row).toBeInViewport();
  });
  test.describe('in English', (): void => {
    test.use({ locale: 'en-GB' });

    test('Enter sends a message in one-pane Messages at 800 px', async ({ page, deployment }): Promise<void> => {
      await paneFixture(page, deployment, 800, 'en');
      const composer = page.getByRole('textbox', { name: 'Message', exact: true });
      await composer.fill('Sent with Enter');

      await composer.press('Enter');

      await expect(messages(page).filter({ hasText: 'Sent with Enter' })).toBeVisible();
      await expect(composer).toHaveValue('');
      await expect(composer).toBeFocused();
    });
  });
  for (const { width, panes } of paneLayoutCases) {
    test(
      'the pane layout follows its shared case at a ' + String(width) + ' px window',
      async ({ page, deployment }): Promise<void> => {
        await paneFixture(page, deployment, 900);

        await page.setViewportSize({ width, height: 900 });

        await expect(page.locator('[data-messages-layout]')).toHaveAttribute('data-messages-layout', panes);
        if (panes === 'one')
          await expect(page.getByRole('link', { name: 'К списку чатов', exact: true })).toBeVisible();
        else await expect(listSeparator(page)).toBeVisible();
      },
    );
  }
  test('resizing the window with focus in the chat list width menu closes it and returns focus to the separator', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment);
    await listSeparator(page).click();
    await page
      .getByRole('group', { name: 'Ширина списка чатов' })
      .getByRole('button', { name: 'Шире', exact: true })
      .focus();

    await page.setViewportSize({ width: 1280, height: 900 });

    await expect(page.getByRole('group', { name: 'Ширина списка чатов' })).toHaveCount(0);
    await expect(listSeparator(page)).toBeFocused();
  });
  test('widening to two panes with the open chat not in the list moves focus from Back to the conversation heading', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900);
    await page.getByRole('searchbox').fill('Не найден');
    await page.locator('#messages-list [data-row]').waitFor({ state: 'detached' });
    await page.setViewportSize({ width: 800, height: 900 });
    await page.getByRole('link', { name: 'К списку чатов', exact: true }).focus();

    await page.setViewportSize({ width: 900, height: 900 });

    await expect(page.getByRole('heading', { level: 2, name: 'Ученик', exact: true })).toBeFocused();
    await expect(page.getByRole('searchbox')).toHaveValue('Не найден');
  });
  test('in one-pane mode Shift+Tab from Back to the list does not reach a list control', async ({
    page,
    deployment,
  }): Promise<void> => {
    await paneFixture(page, deployment, 900);
    await page.setViewportSize({ width: 800, height: 900 });
    await page.getByRole('link', { name: 'К списку чатов', exact: true }).focus();

    await page.keyboard.press('Shift+Tab');

    await expect(page.getByRole('link', { name: 'К списку чатов', exact: true })).not.toBeFocused();
    expect(
      await page.locator('#messages-list').evaluate((element): boolean => element.contains(document.activeElement)),
    ).toBe(false);
  });
});

async function holdListUntilChannelDenial(page: Page, channel: string): Promise<() => Promise<boolean>> {
  let reached = (): void => {
    throw new Error('list barrier is not initialized');
  };
  let release = (): void => {
    throw new Error('list release is not initialized');
  };
  let complete = (): void => {
    throw new Error('list completion is not initialized');
  };
  let fail: (error: unknown) => void = (): void => {
    throw new Error('list failure is not initialized');
  };
  const started = new Promise<void>((resolve) => {
    reached = resolve;
  });
  const resumed = new Promise<void>((resolve) => {
    release = resolve;
  });
  const completed = new Promise<void>((resolve, reject) => {
    complete = resolve;
    fail = reject;
  });
  let held: Request | null = null;
  let aborted = false;
  const finished = (request: Request): void => {
    if (request === held) complete();
  };
  const failed = (request: Request): void => {
    if (request === held) {
      aborted = true;
      complete();
    }
  };
  page.on('requestfinished', finished);
  page.on('requestfailed', failed);
  await page.route(/\/api\/v1\/channels\?/, async (route) => {
    held ??= route.request();
    reached();
    await resumed;
    try {
      await route.continue();
    } catch (error) {
      fail(error);
      throw error;
    }
  });
  await page.route(`**/api/v1/channels/${channel}`, async (route) => {
    await started;
    await route.continue();
  });
  return async (): Promise<boolean> => {
    release();
    await completed;
    page.off('requestfinished', finished);
    page.off('requestfailed', failed);
    await page.unroute(/\/api\/v1\/channels\?/);
    await page.unroute(`**/api/v1/channels/${channel}`);
    return aborted;
  };
}

async function studentContext(browser: ObservedBrowser, deployment: Deployment): Promise<BrowserContext> {
  return browser.newContext({
    baseURL: deployment.origin,
    ignoreHTTPSErrors: true,
    locale: 'en-GB',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 360, height: 780 },
  });
}

function readWriteAnswered(page: Page, channel: string): Promise<Response> {
  return page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/v1/channels/${channel}/read`,
  );
}

test.describe('text messages', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('messages › a tutor and a student exchange messages live, with unread state, header links and focus, also at 360 px with Back to the list', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(studentPage, student);
    await page.goto('/today');
    const studentTraffic = trafficAfterReady(studentPage, ['/api/v1/channels']);
    await studentTraffic.initialize();
    await studentPage.goto('/messages');

    await expectRefetchedAfterTheSocketIsReady(studentTraffic);
    await studentPage.getByRole('region', { name: 'Chats', exact: true }).getByRole('link').click();
    const studentHeading = studentPage.getByRole('heading', { level: 2, name: 'Pavel', exact: true });
    await studentHeading.waitFor();
    const studentOpeningFocus = await studentHeading.evaluate((element) => element === document.activeElement);
    const listHidden = await studentPage.getByRole('searchbox', { name: 'Search chats' }).isHidden();
    const studentReadOfTheQuestion = readWriteAnswered(studentPage, channel);
    await send(studentPage, 'A question before our lesson');
    const studentFocusAfterSend = await studentPage
      .getByRole('textbox', { name: 'Message', exact: true })
      .evaluate((element) => element === document.activeElement);
    const unreadLink = page.getByRole('link', { name: 'Messages, 1 unread chats', exact: true });
    await unreadLink.waitFor();
    const unreadName = await unreadLink.getAttribute('aria-label');
    await unreadLink.click();
    await page.getByRole('region', { name: 'Chats', exact: true }).getByRole('link').click();
    await messages(page).filter({ hasText: 'A question before our lesson' }).waitFor();
    const openingFocus = await page
      .getByRole('heading', { level: 2, name: 'Anna', exact: true })
      .evaluate((element) => element === document.activeElement);
    await studentReadOfTheQuestion;
    const studentReadOfTheReply = readWriteAnswered(studentPage, channel);
    await send(page, 'Let us discuss it together');
    await messages(studentPage).filter({ hasText: 'Let us discuss it together' }).waitFor();
    await studentReadOfTheReply;
    const frameInConversation = await studentPage.locator('[data-frame-only]').count();
    const back = studentPage.getByRole('link', { name: 'Back to the list', exact: true });
    const backShown = await back.isVisible();
    await back.focus();
    await studentPage.setViewportSize({ width: 1024, height: 780 });
    await studentPage.getByRole('region', { name: 'Chats', exact: true }).waitFor();
    const focusAfterWidening = await studentHeading.evaluate((element) => element === document.activeElement);
    await studentPage.setViewportSize({ width: 360, height: 780 });
    await back.click();
    await studentPage.waitForURL((url) => url.pathname === '/messages');

    expect(listHidden).toBe(true);
    expect(studentFocusAfterSend).toBe(true);
    expect(unreadName).toBe('Messages, 1 unread chats');
    expect(openingFocus).toBe(true);
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveValue('');
    expect(frameInConversation).toBe(0);
    expect(backShown).toBe(true);
    expect(studentOpeningFocus).toBe(true);
    expect(focusAfterWidening).toBe(true);
    await expect(studentPage.getByRole('heading', { level: 1, name: 'Chats', exact: true })).toBeFocused();
    await expect(studentPage.getByRole('navigation', { name: 'Main navigation', exact: true })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Student card', exact: true })).toHaveAttribute(
      'href',
      `/students/${cardId}`,
    );
    await expect.poll(() => channelUnread(deployment, student, channel)).toBe(0);
    await expect(page.getByRole('link', { name: 'Messages', exact: true })).toBeVisible();
    await diagnostics.closeContext(context);
  });

  test('messages › editing and deleting own messages, and the tutor deleting a member’s message', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(studentPage, student);
    await openSettledConversation(page, channel, 'with the chat list');
    await openSettledConversation(studentPage, channel, 'conversation only');
    await send(studentPage, 'Please correct this');
    await send(page, 'First version');
    const own = messages(page).filter({ hasText: 'First version' });
    const member = messages(page).filter({ hasText: 'Please correct this' });

    await own.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const editFocus = await page
      .getByRole('textbox', { name: 'Message', exact: true })
      .evaluate((element) => element === document.activeElement);
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('Corrected version');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const corrected = messages(page).filter({ hasText: 'Corrected version' });
    await corrected.waitFor();
    await settledComposer(page);
    const savedFocus = await corrected.evaluate((element) => element === document.activeElement);
    const ownId = await corrected.getAttribute('data-row');
    await corrected.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Delete this message?' })
      .getByRole('button', { name: 'Delete message', exact: true })
      .click();
    await page
      .locator(`[data-row="${ownId ?? ''}"]`)
      .getByText('Message deleted', { exact: true })
      .waitFor();
    await settledComposer(page);
    const deletedFocus = await page
      .waitForFunction((rowId) => document.activeElement?.getAttribute('data-row') === rowId, ownId ?? '', {
        timeout: 5000,
      })
      .then(
        () => true,
        () => false,
      );
    const memberId = await member.getAttribute('data-row');
    await member.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Delete this message?' })
      .getByRole('button', { name: 'Delete message', exact: true })
      .click();

    expect(editFocus).toBe(true);
    expect(savedFocus).toBe(true);
    expect(deletedFocus).toBe(true);
    await expect(page.locator(`[data-row="${memberId ?? ''}"]`)).toBeFocused();
    await expect(messages(page).filter({ hasText: 'Message deleted' })).toHaveCount(2);
    await expect(messages(studentPage).filter({ hasText: 'Message deleted' })).toHaveCount(2);
    await diagnostics.closeContext(context);
  });

  test('messages › Delete is the last item of the message menu after a separator and asks first, opening on Cancel', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    await send(page, 'Something to delete');
    const own = messages(page).filter({ hasText: 'Something to delete' });
    await own.getByRole('button', { name: 'Message actions', exact: true }).click();
    const menu = own.locator('[aria-expanded="true"] + div');
    const lastItem = menu.locator('[data-menu-actions] > button:last-child');
    const order = await menu.getByRole('button').allTextContents();
    const separatorCount = await menu.locator('[data-menu-actions] > hr').count();
    const destructiveClass = await lastItem.getAttribute('class');
    const warningIcons = await lastItem.locator('svg').count();

    await lastItem.click();

    expect(order).toEqual(['👍', '❤️', '😂', '😮', '😢', '✅', 'Reply', 'Copy text', 'Edit', 'Pin', 'Delete']);
    expect(separatorCount).toBe(1);
    expect(destructiveClass).toMatch(/text-danger/);
    expect(warningIcons).toBe(1);
    const dialog = page.getByRole('dialog', { name: 'Delete this message?' });
    await expect(dialog.getByRole('button', { name: 'Cancel', exact: true })).toBeFocused();
    await expect(dialog.getByRole('button')).toHaveText(['Delete message', 'Cancel']);
    expect(await backgroundOf(dialog.getByRole('button', { name: 'Delete message', exact: true }))).not.toBe(
      transparent,
    );
    await expect(dialog).toContainText('its attachments are removed. It cannot be undone.');
  });

  test('messages › Cancel and Escape close the deletion dialog onto the message menu and keep the message', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    await send(page, 'Something to keep');
    const own = messages(page).filter({ hasText: 'Something to keep' });
    const opener = own.getByRole('button', { name: 'Message actions', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Delete this message?' });

    await opener.click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await opener.click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page.keyboard.press('Escape');

    await expect(dialog).toBeHidden();
    await expect(opener).toBeFocused();
    await expect(own).not.toContainText('Message deleted');
  });

  test('messages › a message deleted elsewhere while its deletion dialog is open closes it onto the placeholder without a request', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    await send(page, 'Deleted in another tab');
    const own = messages(page).filter({ hasText: 'Deleted in another tab' });
    const ownId = (await own.getAttribute('data-row')) ?? '';
    let deletions = 0;
    page.on('request', (sent) => {
      if (sent.method() === 'DELETE' && new URL(sent.url()).pathname === `/api/v1/messages/${ownId}`) {
        deletions += 1;
      }
    });
    await own.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Delete this message?' });
    await expect(dialog).toBeVisible();

    await callApi(deployment, await accessToken(deployment, tutor), 'DELETE', `/messages/${ownId}`);

    await expect(dialog).toBeHidden();
    await expect(page.locator(`[data-row="${ownId}"]`)).toContainText('Message deleted');
    await expect(page.locator(`[data-row="${ownId}"]`)).toBeFocused();
    expect(deletions).toBe(0);
  });

  test('messages › a stale edit explicitly keeps local text before a separate save', async ({
    page,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const otherClient = await accessToken(deployment, tutor);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/messages/${channel}`);
    await send(page, 'Original version');
    const row = messages(page).filter({ hasText: 'Original version' });
    const id = await row.getAttribute('data-row');
    if (id === null) throw new Error('The message identifier is missing');
    await row.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });
    await composer.fill('Retained local text');
    const concurrent = await callApi(deployment, otherClient, 'PATCH', `/messages/${id}`, {
      body: 'Text saved by another client',
      version: 1,
    });
    if (concurrent.status !== 200) throw new Error('The concurrent edit failed');
    diagnostics.expectFailure({ method: 'PATCH', path: `/api/v1/messages/${id}`, status: 409 });
    let patches = 0;
    const countPatch = (request: Request): void => {
      if (request.method() === 'PATCH' && new URL(request.url()).pathname === `/api/v1/messages/${id}`) patches += 1;
    };
    page.on('request', countPatch);

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const keep = page.getByRole('button', { name: 'Keep my text', exact: true });
    await keep.waitFor();
    const retained = await composer.inputValue();
    const currentText = await page.getByRole('region', { name: 'Current saved text' }).textContent();
    await keep.click();
    const choiceFocus = await composer.evaluate((element) => element === document.activeElement);
    const patchesBeforeSave = patches;
    const beforeSave = await callApi(deployment, otherClient, 'GET', `/channels/${channel}/messages`);
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await messages(page).filter({ hasText: 'Retained local text' }).waitFor();
    await settledComposer(page);
    const afterSave = await callApi(deployment, otherClient, 'GET', `/channels/${channel}/messages`);
    page.off('request', countPatch);

    expect(retained).toBe('Retained local text');
    expect(currentText).toContain('Text saved by another client');
    expect(choiceFocus).toBe(true);
    expect(patchesBeforeSave).toBe(1);
    expect(patches).toBe(2);
    expect(beforeSave.status).toBe(200);
    expect(beforeSave.body).toMatchObject({ items: [{ id, version: 2, body: 'Text saved by another client' }] });
    expect(afterSave.status).toBe(200);
    expect(afterSave.body).toMatchObject({ items: [{ id, version: 3, body: 'Retained local text' }] });
    await expect(page.locator(`[data-row="${id}"]`)).toBeFocused();
    await expect(composer).toHaveValue('');
  });

  test('messages › a channel outside the caller’s chats shows Not found for another tutor and a removed member', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const other = await seedVerifiedUser(deployment, 'Olga', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const group = await createGroup(deployment, tutor, 'Private group', [cardId]);
    const channel = await channelOf(deployment, tutor, `/groups/${group}`);
    const removed = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', `/groups/${group}`, {
      remove: [cardId],
    });
    if (removed.status !== 200) {
      throw new Error(`removing the group member answered ${String(removed.status)}`);
    }
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    const watched = await diagnostics.watch(studentPage);
    watched.expectFailure({ method: 'GET', path: `/api/v1/channels/${channel}`, status: 404 });
    diagnostics.expectFailure({ method: 'GET', path: `/api/v1/channels/${channel}`, status: 404 });
    await signInThroughTheApi(page, other);
    await signInThroughTheApi(studentPage, student);
    const releaseList = await holdListUntilChannelDenial(page, channel);

    await page.goto(`/messages/${channel}`);
    await studentPage.goto(`/messages/${channel}`);

    await expect(page.getByRole('main').getByText('Not found', { exact: true })).toBeVisible();
    await expect(studentPage.getByRole('main').getByText('Not found', { exact: true })).toBeVisible();
    await expect(page.getByRole('main').getByText('Not found', { exact: true })).toBeFocused();
    await expect(studentPage.getByRole('main').getByText('Not found', { exact: true })).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    await expect(studentPage.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('Private group');
    await expect(studentPage.getByRole('main')).not.toContainText('Private group');
    if (await releaseList()) diagnostics.expectAbortedRequest(/^\/api\/v1\/channels$/);
    await expect(page.getByRole('main').getByText('Not found', { exact: true })).toBeFocused();
    await expect(studentPage.getByRole('main').getByText('Not found', { exact: true })).toBeFocused();
    await expect(page.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    await expect(studentPage.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    await expect(page.getByRole('main')).not.toContainText('Private group');
    await expect(studentPage.getByRole('main')).not.toContainText('Private group');
    await diagnostics.closeContext(context);
  });

  test('messages › an unconfirmed student cannot open Chats and the tutor sees no presence', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const student = newTestAccount('Unconfirmed learner', 'student');
    const card = await createCard(deployment, tutor, 'Anna', student.email);
    await signUpOnInvitation(deployment, card.link, student, 'en');
    const channel = await channelOf(deployment, tutor, `/students/${card.id}`);
    await createGroup(deployment, tutor, 'Other group', []);
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(studentPage, student);
    await studentPage.goto('/home');
    await waitForSockets(deployment, await accountId(deployment, student), 1);
    await page.goto('/messages/' + channel);
    await page
      .getByRole('region', { name: 'Chats', exact: true })
      .getByText('Email not confirmed', { exact: true })
      .waitFor();
    await page.locator('[data-chat-header]').waitFor();
    const online = await page.locator('[data-chat-header] [data-header-line]').filter({ hasText: 'online' }).count();

    await studentPage.goto('/messages');

    await expect(studentPage).toHaveURL('/verify-email');
    await expect(studentPage.getByRole('heading', { level: 1, name: 'Check your email' })).toBeFocused();
    await expect(studentPage.getByRole('region', { name: 'Chats', exact: true })).toHaveCount(0);
    await expect(studentPage.getByRole('textbox', { name: 'Message', exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('region', { name: 'Chats', exact: true }).getByText('Email not confirmed', { exact: true }),
    ).toHaveCount(1);
    expect(online).toBe(0);
    await expect(page.getByRole('main')).not.toContainText('Unconfirmed learner');
    await diagnostics.closeContext(context);
  });
});

const paginationTest = test.extend<
  { diagnostics: Diagnostics },
  { paginationActors: { readonly tutor: TestAccount; readonly student: TestAccount } }
>({
  paginationActors: [
    async ({ deployment }, use): Promise<void> => {
      const tutor = await seedVerifiedUser(deployment, 'Pagination tutor', 'en');
      const member = await seedActiveStudent(deployment, tutor, 'Pagination student', 'en');
      for (let index = 0; index < 60; index += 1) {
        await createGroup(deployment, tutor, `Pagination group ${String(index)}`, [member.cardId]);
      }
      await use({ tutor, student: member.student });
    },
    { scope: 'worker' },
  ],
});

paginationTest.describe('channel pagination', () => {
  paginationTest.describe.configure({ mode: 'default' });
  paginationTest.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow' });
  for (const role of ['tutor', 'student'] as const) {
    for (const profile of [
      { language: 'en', theme: 'light', width: 1280, list: 'Chats', more: 'Show more' },
      { language: 'ru', theme: 'dark', width: 360, list: 'Чаты', more: 'Показать ещё' },
    ] as const) {
      for (const final of [false, true]) {
        paginationTest(
          `${role} ${profile.language} ${profile.theme} ${String(profile.width)}px focuses its first new channel on the ${final ? 'final' : 'intermediate'} page`,
          async ({ page, deployment, paginationActors }) => {
            const account = paginationActors[role];
            const saved = await callApi(deployment, await accessToken(deployment, account), 'PATCH', '/users/me', {
              language: profile.language,
              theme: profile.theme,
            });
            if (saved.status !== 200) throw new Error('pagination preferences were not saved');
            await page.setViewportSize({ width: profile.width, height: 800 });
            await signInThroughTheApi(page, account);
            const traffic = trafficAfterReady(page, ['/api/v1/channels']);
            await traffic.initialize();
            await page.goto('/messages');
            await expectRefetchedAfterTheSocketIsReady(traffic);
            const links = page.getByRole('region', { name: profile.list, exact: true }).getByRole('link');
            const more = page.getByRole('button', { name: profile.more, exact: true });
            if (final) {
              await more.click();
              await links.nth(30).waitFor();
            }

            await more.focus();
            await more.press('Enter');

            await expect(links.nth(final ? 60 : 30)).toBeFocused();
            await expect(more).toHaveCount(final ? 0 : 1);
          },
        );
      }
    }
  }
});

async function longHistory(
  deployment: Deployment,
): Promise<{ readonly tutor: TestAccount; readonly studentToken: string; readonly channel: string }> {
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  const senders = [await accessToken(deployment, student), await accessToken(deployment, tutor)];
  for (let index = 1; index <= 12; index += 1) {
    const lines = Array.from({ length: 5 }, (_, line) => `Line ${String(line + 1)} of a long message`).join('\n');
    const sent = await callApi(deployment, senders[index % 2] ?? '', 'POST', `/channels/${channel}/messages`, {
      body: `${lines}\nHistory message ${String(index)}`,
      attachment_ids: [],
    });
    expect(sent.status).toBe(201);
  }
  return { tutor, studentToken: senders[0] ?? '', channel };
}

const historyTest = test.extend<
  { diagnostics: Diagnostics },
  { sharedHistory: { readonly tutor: TestAccount; readonly channel: string } }
>({
  sharedHistory: [
    async ({ deployment }, use): Promise<void> => {
      const { tutor, channel } = await longHistory(deployment);
      await use({ tutor, channel });
    },
    { scope: 'worker' },
  ],
});

historyTest.describe('Messages on a computer, with one long history shared by the tests below', () => {
  historyTest.describe.configure({ mode: 'default' });
  historyTest.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1440, height: 900 } });

  historyTest(
    "at 1440 × 900 the composer's bottom edge stays inside the window with a long history, which shows its latest message with the heading focused",
    async ({ page, sharedHistory }) => {
      const { tutor, channel } = sharedHistory;
      await signInThroughTheApi(page, tutor);

      await page.goto(`/messages/${channel}`);
      await messages(page)
        .getByText(/History message 12$/)
        .waitFor();

      const composerBox = await page.getByRole('textbox', { name: 'Message', exact: true }).boundingBox();
      const pageScrolls = await page.evaluate(
        () => document.documentElement.scrollHeight > document.documentElement.clientHeight,
      );
      expect(composerBox).not.toBeNull();
      expect((composerBox?.y ?? 0) + (composerBox?.height ?? 0)).toBeLessThanOrEqual(900);
      expect(pageScrolls).toBe(false);
      await expect(messages(page).getByText(/History message 12$/)).toBeInViewport();
      await expect(page.getByRole('heading', { level: 2, name: 'Anna', exact: true })).toBeFocused();
    },
  );

  historyTest(
    'a history shown at its bottom stays at its bottom when the window gets shorter',
    async ({ page, sharedHistory }) => {
      const { tutor, channel } = sharedHistory;
      await signInThroughTheApi(page, tutor);
      await page.goto(`/messages/${channel}`);
      await expect(messages(page).getByText(/History message 12$/)).toBeInViewport();

      await page.setViewportSize({ width: 1440, height: 600 });

      await expect(messages(page).getByText(/History message 12$/)).toBeInViewport();
    },
  );
});

test.describe('Messages on a computer', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1440, height: 900 } });

  function isChannelRead(request: Request): boolean {
    return request.method() === 'POST' && /\/channels\/[^/]+\/read$/.test(new URL(request.url()).pathname);
  }

  function channelReads(page: Page): { readonly count: number } {
    const reads = { count: 0 };
    page.on('request', (request) => {
      if (isChannelRead(request)) reads.count += 1;
    });
    return reads;
  }

  async function scrollHistory(page: Page, lastRowBelowPaneEdge: number): Promise<void> {
    await page.getByRole('list', { name: 'Messages', exact: true }).evaluate((list, below) => {
      let pane = list.parentElement;
      while (pane !== null && getComputedStyle(pane).overflowY !== 'auto') pane = pane.parentElement;
      if (pane === null) throw new Error('the history has no scroll pane');
      pane.scrollTop = pane.scrollHeight;
      if (below > 0) {
        pane.scrollTop -= pane.getBoundingClientRect().bottom + below - list.getBoundingClientRect().bottom;
      }
      pane.dispatchEvent(new Event('scroll'));
    }, lastRowBelowPaneEdge);
  }

  test('a message that arrives below the history pane edge stays unread until it is scrolled into view', async ({
    page,
    deployment,
    control,
  }) => {
    const { tutor, studentToken, channel } = await longHistory(deployment);
    await page.clock.install({ time: await control.now() });
    const reads = channelReads(page);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/messages/${channel}`);
    await expect(messages(page).getByText(/History message 12$/)).toBeInViewport();
    await page.clock.runFor(2000);
    await expect.poll(() => reads.count).toBeGreaterThan(0);
    await scrollHistory(page, 40);
    const readsBeforeArrival = reads.count;

    const sent = await callApi(deployment, studentToken, 'POST', `/channels/${channel}/messages`, {
      body: 'Arrived out of view',
      attachment_ids: [],
    });
    await messages(page).getByText('Arrived out of view').waitFor({ state: 'attached' });
    await page.clock.runFor(2000);
    const readsBeforeScrolling = reads.count;
    const unreadBeforeScrolling = await channelUnread(deployment, tutor, channel);
    await scrollHistory(page, 0);
    await page.clock.runFor(2000);

    expect(sent.status).toBe(201);
    expect(readsBeforeScrolling).toBe(readsBeforeArrival);
    expect(unreadBeforeScrolling).toBe(1);
    await expect.poll(() => channelUnread(deployment, tutor, channel)).toBe(0);
  });

  test('the composer grows with its text up to eight lines', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);
    await page.goto(`/messages/${channel}`);
    const field = page.getByRole('textbox', { name: 'Message', exact: true });
    await settledComposer(page);
    const oneLine = await field.evaluate((element) => (element instanceof HTMLTextAreaElement ? element.rows : -1));

    await field.fill(['one', 'two', 'three', 'four'].join('\n'));
    const fourLines = await field.evaluate((element) => (element instanceof HTMLTextAreaElement ? element.rows : -1));
    await field.fill(Array.from({ length: 12 }, (_, index) => `line ${String(index)}`).join('\n'));
    const manyLines = await field.evaluate((element) => (element instanceof HTMLTextAreaElement ? element.rows : -1));

    expect(oneLine).toBe(1);
    expect(fourLines).toBe(4);
    expect(manyLines).toBe(8);
  });

  test('the chat search clear button empties the field, keeps focus in it and then hides', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const anna = await seedActiveStudent(deployment, tutor, 'Anna');
    const boris = await seedActiveStudent(deployment, tutor, 'Boris');
    const channel = await channelOf(deployment, tutor, `/students/${anna.cardId}`);
    await channelOf(deployment, tutor, `/students/${boris.cardId}`);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    const list = page.locator('#messages-list');
    const chats = page.getByRole('region', { name: 'Chats', exact: true });
    const field = list.getByRole('searchbox', { name: 'Search chats', exact: true });
    await field.fill('Boris');
    await chats.getByRole('link').filter({ hasText: 'Anna' }).waitFor({ state: 'detached' });

    await list.getByRole('button', { name: 'Clear the search', exact: true }).click();

    await expect(field).toHaveValue('');
    await expect(field).toBeFocused();
    await expect(list.getByRole('button', { name: 'Clear the search', exact: true })).toHaveCount(0);
    await expect(chats.getByRole('link').filter({ hasText: 'Anna' })).toHaveCount(1);
  });

  test('Send is the primary action and attach is a named icon button', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });
    const sendButton = page.getByRole('button', { name: 'Send', exact: true });
    const fine = await page.evaluate(() => matchMedia('(pointer: fine)').matches);

    await composer.fill('Round send');

    await expect(sendButton).toBeVisible();
    const attach = page.getByRole('button', { name: 'Attach files', exact: true });
    await expect(attach).toBeVisible();
    await expect(attach).toHaveText('');
    await expect(sendButton).toHaveText('');
    await expect(sendButton).toHaveClass(/rounded-full/);
    await expect(sendButton).toHaveClass(/bg-accent/);
    const box = await sendButton.boundingBox();
    expect(box?.width).toBe(fine ? 40 : 44);
    expect(box?.height).toBe(fine ? 40 : 44);
  });
});

test.describe('the messenger layout on a computer', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  async function bubbleColours(page: Page): Promise<{ readonly own: string[]; readonly others: string[] }> {
    return page.getByRole('list', { name: 'Messages', exact: true }).evaluate((list) => {
      const probe = document.createElement('span');
      probe.style.background = 'var(--color-mine)';
      document.body.append(probe);
      const mine = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const colours = (own: boolean): string[] =>
        Array.from(list.querySelectorAll<HTMLElement>(own ? 'li[data-own]' : 'li:not([data-own])')).map((row) => {
          const bubble = row.querySelector('[data-bubble]');
          return bubble === null ? 'none' : getComputedStyle(bubble).backgroundColor === mine ? 'mine' : 'other';
        });
      return { own: colours(true), others: colours(false) };
    });
  }

  async function scrollHistoryTo(page: Page, end: 'top' | 'bottom'): Promise<void> {
    await page.getByRole('list', { name: 'Messages', exact: true }).evaluate((list, target) => {
      let pane = list.parentElement;
      while (pane !== null && getComputedStyle(pane).overflowY !== 'auto') pane = pane.parentElement;
      if (pane === null) throw new Error('the history has no scroll pane');
      pane.scrollTop = target === 'top' ? 0 : pane.scrollHeight;
      pane.dispatchEvent(new Event('scroll'));
    }, end);
  }

  test('bubbles mark own messages, every message offers its actions by Tab, Enter sends, and Jump to latest counts arrivals', async ({
    page,
    deployment,
    browserName,
  }) => {
    const { tutor, studentToken, channel } = await longHistory(deployment);
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    await expect(messages(page).getByText(/History message 12$/)).toBeInViewport();
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });
    await settledComposer(page);

    const colours = await bubbleColours(page);
    const rows = await messages(page).count();
    const reachedByTab: boolean[] = [];
    for (let index = 0; index < rows; index += 1) {
      const row = messages(page).nth(index);
      await row.focus();
      await page.keyboard.press(browserName === 'webkit' ? 'Alt+Tab' : 'Tab');
      reachedByTab.push(
        await row.getByRole('button', { name: 'Message actions', exact: true }).evaluate((button) => {
          return button === document.activeElement;
        }),
      );
    }
    await composer.fill('Sent with Enter');
    const sent = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' && /\/channels\/[^/]+\/messages$/.test(new URL(response.url()).pathname),
    );
    await composer.press('Enter');
    const sentStatus = (await sent).status();
    await messages(page).filter({ hasText: 'Sent with Enter' }).waitFor();
    await settledComposer(page);
    const sendsBeforeShiftEnter = await messages(page).count();
    await composer.press('a');
    await composer.press('Shift+Enter');
    await composer.press('b');
    const twoLines = await composer.inputValue();
    await composer.fill('');
    await scrollHistoryTo(page, 'top');
    const arrivals: number[] = [];
    for (const body of ['First while away', 'Second while away']) {
      const arrived = await callApi(deployment, studentToken, 'POST', `/channels/${channel}/messages`, {
        body,
        attachment_ids: [],
      });
      arrivals.push(arrived.status);
    }
    const jump = page.getByRole('button', { name: 'Jump to latest, 2 new', exact: true });
    await jump.waitFor();
    const badge = await jump.textContent();
    await jump.click();
    const focusAfterJump = await composer.evaluate((element) => element === document.activeElement);
    const latestAfterJump = await messages(page)
      .getByText('Second while away')
      .evaluate((element) => {
        const box = element.getBoundingClientRect();
        return box.top >= 0 && box.bottom <= window.innerHeight;
      });
    await scrollHistoryTo(page, 'top');
    const third = await callApi(deployment, studentToken, 'POST', `/channels/${channel}/messages`, {
      body: 'Third while away',
      attachment_ids: [],
    });
    arrivals.push(third.status);
    const oneNew = page.getByRole('button', { name: 'Jump to latest, 1 new', exact: true });
    await oneNew.focus();
    await scrollHistoryTo(page, 'bottom');

    expect(
      await channelRows(page).evaluateAll((links) =>
        links.every((link) => link.getBoundingClientRect().height >= 56 && link.scrollWidth <= link.clientWidth),
      ),
    ).toBe(true);
    expect(sentStatus).toBe(201);
    expect(arrivals).toEqual([201, 201, 201]);
    expect(latestAfterJump).toBe(true);
    expect(focusAfterJump).toBe(true);
    expect(badge).toBe('2');
    expect(colours.own).toEqual(Array.from({ length: 6 }, () => 'mine'));
    expect(colours.others).toEqual(Array.from({ length: 6 }, () => 'other'));
    expect(reachedByTab).toEqual(Array.from({ length: rows }, () => true));
    expect(twoLines).toBe('a\nb');
    expect(await messages(page).count()).toBe(sendsBeforeShiftEnter + 3);
    await expect(messages(page).getByText('Third while away')).toBeInViewport();
    await expect(composer).toBeFocused();
    await expect(page.getByRole('button', { name: /^Jump to latest/ })).toHaveCount(0);
  });
});

test.describe('replies and the pinned message', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('a student replies to an earlier message, the tutor jumps to it from the quote, and a pin reaches the student live until its message is deleted', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const tutorToken = await accessToken(deployment, tutor);
    for (const body of ['The question to answer', 'Another note', 'Something to pin']) {
      const seeded = await callApi(deployment, tutorToken, 'POST', `/channels/${channel}/messages`, {
        body,
        attachment_ids: [],
      });
      expect(seeded.status).toBe(201);
    }
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(studentPage, student);
    await openSettledConversation(studentPage, channel, 'conversation only');
    await openSettledConversation(page, channel, 'with the chat list');
    await settledComposer(studentPage);

    const pinned = messages(page).filter({ hasText: 'Something to pin' });
    await pinned.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Pin', exact: true }).click();
    const studentBar = studentPage.getByRole('region', { name: 'Pinned message', exact: true });
    await studentBar.waitFor();
    const barText = await studentBar.textContent();
    const studentUnpins = await studentBar.getByRole('button', { name: 'Unpin', exact: true }).count();
    await pinned.getByRole('button', { name: 'Message actions', exact: true }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Delete this message?' })
      .getByRole('button', { name: 'Delete message', exact: true })
      .click();
    await studentBar.waitFor({ state: 'detached' });
    const question = messages(studentPage).filter({ hasText: 'The question to answer' });
    await question.focus();
    await question.getByRole('button', { name: 'Message actions', exact: true }).click();
    await studentPage.getByRole('button', { name: 'Reply', exact: true }).click();
    await send(studentPage, 'Here is my answer');
    const reply = messages(page).filter({ hasText: 'Here is my answer' });
    await reply.waitFor();
    await reply.getByRole('button', { name: /The question to answer/ }).click();

    expect(barText).toContain('Something to pin');
    expect(studentUnpins).toBe(0);
    await expect(
      messages(page).filter({ hasText: 'The question to answer' }).filter({ hasNotText: 'Here is my answer' }),
    ).toBeFocused();
    await diagnostics.closeContext(context);
  });
});

async function openQuotedConversationAsTutor(page: Page, deployment: Deployment): Promise<QuotedConversation> {
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  const question = await postMessage(deployment, student, channel, 'A question from the student', null);
  const answer = await postMessage(deployment, tutor, channel, 'An answer from the tutor', question);
  await postMessage(deployment, student, channel, 'A thank-you from the student', answer);
  await signInThroughTheApi(page, tutor);
  return { channel };
}

interface QuotedConversation {
  readonly channel: string;
}

function ownAnswer(page: Page): Locator {
  return messages(page)
    .filter({ hasText: 'An answer from the tutor' })
    .filter({ hasNotText: 'A thank-you from the student' });
}

function othersThanks(page: Page): Locator {
  return messages(page).filter({ hasText: 'A thank-you from the student' });
}

test.describe('secondary text inside the bubbles', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'light',
  });

  test("the time and quoted snippet of one's own and another's message both use the muted colour in the light theme", async ({
    page,
    deployment,
  }) => {
    const { channel } = await openQuotedConversationAsTutor(page, deployment);

    await openSettledConversation(page, channel, 'with the chat list');

    await expect(ownAnswer(page).locator('time')).toHaveCSS('color', 'rgb(99, 93, 81)');
    await expect(ownAnswer(page).getByText('A question from the student')).toHaveCSS('color', 'rgb(99, 93, 81)');
    await expect(othersThanks(page).locator('time')).toHaveCSS('color', 'rgb(99, 93, 81)');
    await expect(othersThanks(page).getByText('An answer from the tutor')).toHaveCSS('color', 'rgb(99, 93, 81)');
  });
});

test.describe('secondary text inside the bubbles with the dark colour scheme', () => {
  test.use({
    locale: 'en-GB',
    timezoneId: 'Europe/Moscow',
    viewport: { width: 1280, height: 800 },
    colorScheme: 'dark',
  });

  test("the time and quoted snippet of one's own message keep the muted colour", async ({ page, deployment }) => {
    const { channel } = await openQuotedConversationAsTutor(page, deployment);

    await openSettledConversation(page, channel, 'with the chat list');

    await expect(ownAnswer(page).locator('time')).toHaveCSS('color', 'rgb(188, 179, 161)');
    await expect(ownAnswer(page).getByText('A question from the student')).toHaveCSS('color', 'rgb(188, 179, 161)');
  });
});

interface PinnedChatWorld {
  readonly tutorToken: string;
  readonly student: TestAccount;
  readonly channel: string;
  readonly message: string;
}

const chatsBeyondTheFirstPage = 31;

async function studentWithTwoListPages(deployment: Deployment): Promise<PinnedChatWorld> {
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  const tutorToken = await accessToken(deployment, tutor);
  const seeded = await callApi(deployment, tutorToken, 'POST', `/channels/${channel}/messages`, {
    body: 'Something to pin',
    attachment_ids: [],
  });
  expect(seeded.status).toBe(201);
  const message = (seeded.body as { readonly id?: unknown }).id;
  if (typeof message !== 'string') throw new Error('the seeded message has no identifier');
  for (let index = 1; index <= chatsBeyondTheFirstPage; index += 1) {
    await createGroup(deployment, tutor, `Group ${String(index)}`, [cardId]);
  }
  return { tutorToken, student, channel, message };
}

async function openBothListPages(page: Page, world: PinnedChatWorld): Promise<Locator> {
  await signInThroughTheApi(page, world.student);
  await openSettledConversation(page, world.channel, 'with the chat list');
  const list = page.getByRole('region', { name: 'Chats', exact: true });
  const rows = list.getByRole('link');
  await expect(rows).toHaveCount(30);
  await list.getByRole('button', { name: 'Show more', exact: true }).click();
  await expect(rows).toHaveCount(chatsBeyondTheFirstPage + 1);
  return rows;
}

test.describe('pin changes and the chat list', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('a pin by the tutor shows the student the pinned bar and keeps the student’s second list page', async ({
    page,
    deployment,
  }) => {
    const world = await studentWithTwoListPages(deployment);
    const rows = await openBothListPages(page, world);
    const bar = page.getByRole('region', { name: 'Pinned message', exact: true });

    const pinned = await callApi(deployment, world.tutorToken, 'PUT', `/channels/${world.channel}/pin`, {
      message_id: world.message,
    });

    expect(pinned.status).toBe(204);
    await expect(bar).toContainText('Something to pin');
    await expect(rows).toHaveCount(chatsBeyondTheFirstPage + 1);
  });

  test('an unpin by the tutor removes the student’s pinned bar and keeps the student’s second list page', async ({
    page,
    deployment,
  }) => {
    const world = await studentWithTwoListPages(deployment);
    const pinned = await callApi(deployment, world.tutorToken, 'PUT', `/channels/${world.channel}/pin`, {
      message_id: world.message,
    });
    expect(pinned.status).toBe(204);
    const rows = await openBothListPages(page, world);
    const bar = page.getByRole('region', { name: 'Pinned message', exact: true });
    await bar.waitFor();

    const unpinned = await callApi(deployment, world.tutorToken, 'DELETE', `/channels/${world.channel}/pin`);

    expect(unpinned.status).toBe(204);
    await expect(bar).toHaveCount(0);
    await expect(rows).toHaveCount(chatsBeyondTheFirstPage + 1);
  });
});

test.describe('read ticks in a direct chat', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('a tutor sees one tick on a sent message and two once the student opens the chat, without a reload', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const context = await studentContext(browser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(studentPage, student);
    await openSettledConversation(page, channel, 'with the chat list');
    await send(page, 'Did you read this?');
    const sent = messages(page).filter({ hasText: 'Did you read this?' });
    await expect(sent.getByText('Sent', { exact: true })).toBeAttached();

    await openSettledConversation(studentPage, channel, 'conversation only');

    await expect(sent.getByText('Read', { exact: true })).toBeAttached();
    await expect(sent.getByText('Sent', { exact: true })).toHaveCount(0);
    await diagnostics.closeContext(context);
  });
});

test.describe('search in a conversation', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('a tutor searches a Russian chat on Enter, opens the match focused in the history, and the address holds no term', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Anna');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const tutorToken = await accessToken(deployment, tutor);
    for (const body of ['Домашнее задание на среду', 'Обычное сообщение', 'Вопрос про тест']) {
      const seeded = await callApi(deployment, tutorToken, 'POST', `/channels/${channel}/messages`, {
        body,
        attachment_ids: [],
      });
      expect(seeded.status).toBe(201);
    }
    await signInThroughTheApi(page, tutor);
    await openSettledConversation(page, channel, 'with the chat list');
    await page.getByRole('button', { name: 'Search in this chat', exact: true }).click();
    const field = page.getByRole('searchbox', { name: 'Search messages', exact: true });
    await expect(field).toBeFocused();

    await field.fill('ДОМАШНЕЕ');
    await field.press('Enter');
    const results = page.getByRole('list', { name: 'Search results', exact: true });
    await expect(results.getByRole('button')).toHaveCount(1);
    await results.getByRole('button').click();

    await expect(messages(page).filter({ hasText: 'Домашнее задание на среду' })).toBeFocused();
    expect(page.url()).not.toContain(encodeURIComponent('ДОМАШНЕЕ'));
    expect(page.url().toLowerCase()).not.toContain('домашнее');
  });
});

test('time shares the last row of wrapped reactions when the row has room', async ({ page, deployment }) => {
  await page.setViewportSize({ width: 390, height: 812 });
  const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
  const students = await Promise.all(
    ['Anna', 'Boris', 'Clara', 'David', 'Eva'].map((name) => seedActiveStudent(deployment, tutor, name)),
  );
  const group = await createGroup(
    deployment,
    tutor,
    'Reading group',
    students.map(({ cardId }) => cardId),
  );
  const channel = await channelOf(deployment, tutor, `/groups/${group}`);
  const body = 'The six reactions below take more than one visible row.';
  const id = await postMessage(deployment, tutor, channel, body, null);
  const accounts = [tutor, ...students.map(({ student }) => student)];
  const reactions = ['thumbs_up', 'heart', 'joy', 'wow', 'sad', 'check'];
  for (const [index, reaction] of reactions.entries()) {
    const account = accounts[index];
    if (account === undefined) throw new Error('each reaction needs a distinct account');
    const answer = await callApi(
      deployment,
      await accessToken(deployment, account),
      'PUT',
      `/messages/${id}/reaction`,
      {
        reaction,
      },
    );
    if (answer.status !== 204) throw new Error(`seeding a reaction answered ${String(answer.status)}`);
  }
  await signInThroughTheApi(page, tutor);
  await page.goto(`/messages/${channel}`);
  const row = messages(page).filter({ hasText: body });
  const chips = row.locator('[data-reaction]');
  await chips.nth(5).waitFor();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const first = await chips.first().boundingBox();
  const last = await chips.last().boundingBox();
  const time = await row.locator('time').boundingBox();
  if (first === null || last === null || time === null) throw new Error('reaction layout has no visible geometry');
  await expect(chips).toHaveCount(6);
  expect(last.y).toBeGreaterThan(first.y);
  expect(time.y).toBeLessThan(last.y + last.height);
  expect(time.y + time.height).toBeGreaterThan(last.y);
  expect(time.x).toBeGreaterThan(last.x + last.width);
});

test.describe('reactions in a group chat', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('a student reacts from the menu, the tutor sees who reacted live, and the other student sees only the count', async ({
    page,
    observedBrowser: browser,
    deployment,
    diagnostics,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Pavel', 'en');
    const first = await seedActiveStudent(deployment, tutor, 'Anna');
    const second = await seedActiveStudent(deployment, tutor, 'Boris');
    const group = await createGroup(deployment, tutor, 'Reading group', [first.cardId, second.cardId]);
    const channel = await channelOf(deployment, tutor, `/groups/${group}`);
    const seeded = await callApi(
      deployment,
      await accessToken(deployment, tutor),
      'POST',
      `/channels/${channel}/messages`,
      {
        body: 'Who finished the chapter?',
        attachment_ids: [],
      },
    );
    expect(seeded.status).toBe(201);
    const firstContext = await studentContext(browser, deployment);
    const firstPage = await firstContext.newPage();
    await diagnostics.watch(firstPage);
    const secondContext = await studentContext(browser, deployment);
    const secondPage = await secondContext.newPage();
    await diagnostics.watch(secondPage);
    await signInThroughTheApi(page, tutor);
    await signInThroughTheApi(firstPage, first.student);
    await signInThroughTheApi(secondPage, second.student);
    await openSettledConversation(page, channel, 'with the chat list');
    await openSettledConversation(firstPage, channel, 'conversation only');
    await openSettledConversation(secondPage, channel, 'conversation only');

    const asked = messages(firstPage).filter({ hasText: 'Who finished the chapter?' });
    await asked.getByRole('button', { name: 'Message actions', exact: true }).click();
    await firstPage.getByRole('button', { name: 'Thumbs up', exact: true }).click();

    const tutorChip = messages(page)
      .filter({ hasText: 'Who finished the chapter?' })
      .getByRole('listitem')
      .filter({ hasText: '1' });
    await expect(tutorChip).toContainText('Anna');
    const secondChip = messages(secondPage)
      .filter({ hasText: 'Who finished the chapter?' })
      .getByRole('list', { name: 'Reactions' });
    await expect(secondChip).toContainText('1');
    await expect(secondChip).not.toContainText('Anna');
    await diagnostics.closeContext(firstContext);
    await diagnostics.closeContext(secondContext);
  });
});

interface FilterActors {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly direct: string;
  readonly groups: readonly string[];
}

async function seedFilterActors(deployment: Deployment, count = 1): Promise<FilterActors> {
  const tutor = await seedVerifiedUser(deployment, 'Filter tutor', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Filter student', 'en');
  const direct = await channelOf(deployment, tutor, `/students/${cardId}`);
  const token = await accessToken(deployment, student);
  const additional = count > 30 ? await seedActiveStudent(deployment, tutor, 'Other sender', 'en') : null;
  const additionalToken = additional === null ? token : await accessToken(deployment, additional.student);
  const groups: string[] = [];
  for (let index = 1; index <= count; index += 1) {
    const group = await createGroup(
      deployment,
      tutor,
      `Filter group ${String(index)}`,
      additional === null ? [cardId] : [cardId, additional.cardId],
    );
    const channel = await channelOf(deployment, tutor, `/groups/${group}`);
    const sent = await callApi(
      deployment,
      index > 30 ? additionalToken : token,
      'POST',
      `/channels/${channel}/messages`,
      {
        body: `Filter message ${String(index)}`,
        attachment_ids: [],
      },
    );
    if (sent.status !== 201) throw new Error('filter seed message failed');
    groups.unshift(channel);
  }
  const listed = await callApi(
    deployment,
    await accessToken(deployment, tutor),
    'GET',
    '/channels?filter=group&limit=100',
  );
  const body = listed.body;
  if (
    listed.status !== 200 ||
    typeof body !== 'object' ||
    body === null ||
    !('items' in body) ||
    !Array.isArray(body.items)
  )
    throw new Error('filter seed list failed');
  const ordered = body.items.map((item: unknown) => {
    if (
      typeof item !== 'object' ||
      item === null ||
      !('id' in item) ||
      typeof item.id !== 'string' ||
      !groups.includes(item.id)
    )
      throw new Error('filter seed returned an unexpected channel');
    return item.id;
  });
  if (ordered.length !== groups.length) throw new Error('filter seed list is incomplete');
  return { tutor, student, direct, groups: ordered };
}

function filterButtons(page: Page): Locator {
  return page.getByRole('group', { name: 'Chat filters', exact: true });
}

function channelRows(page: Page): Locator {
  return page.getByRole('region', { name: 'Chats', exact: true }).getByRole('link');
}

async function openFilterList(page: Page, account: TestAccount, filter = ''): Promise<void> {
  await signInThroughTheApi(page, account);
  const ready = trafficAfterReady(page, ['/api/v1/channels']);
  await ready.initialize();
  await page.goto(`/messages${filter}`);
  await expectRefetchedAfterTheSocketIsReady(ready);
  await channelRows(page).first().waitFor();
}

const filterTest = test.extend<{ diagnostics: Diagnostics }, { filterActors: FilterActors }>({
  filterActors: [
    async ({ deployment }, use): Promise<void> => {
      await use(await seedFilterActors(deployment, 31));
    },
    { scope: 'worker' },
  ],
});

filterTest.describe('chat list filters and rows', () => {
  filterTest.describe.configure({ mode: 'default' });
  filterTest.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  filterTest('choosing Groups lists only group chats and keeps focus on the filter', async ({ page, filterActors }) => {
    await openFilterList(page, filterActors.tutor);
    const groups = filterButtons(page).getByRole('button', { name: 'Groups', exact: true });

    await groups.click();

    await expect(groups).toBeFocused();
    await expect(groups).toHaveAttribute('aria-pressed', 'true');
    await expect(channelRows(page)).toHaveCount(30);
    expect(await channelRows(page).evaluateAll((rows) => rows.map((row) => row.getAttribute('href')))).toEqual(
      filterActors.groups.slice(0, 30).map((id) => `/messages/${id}?filter=group`),
    );
  });

  filterTest('Show more under Groups focuses the first new group chat', async ({ page, filterActors }) => {
    await openFilterList(page, filterActors.tutor, '?filter=group');
    const more = page.getByRole('button', { name: 'Show more', exact: true });

    await more.click();

    await expect(channelRows(page).nth(30)).toBeFocused();
    await expect(channelRows(page)).toHaveCount(31);
    await expect(channelRows(page).nth(30)).toHaveAttribute(
      'href',
      `/messages/${filterActors.groups[30] ?? ''}?filter=group`,
    );
    await expect(more).toHaveCount(0);
  });

  filterTest(
    'a student sees All, Tutors and Groups, and a group row shows no tick and no member name beyond the last sender',
    async ({ page, filterActors }) => {
      await signInThroughTheApi(page, filterActors.student);

      await page.goto('/messages?filter=group');
      await channelRows(page).first().waitFor();

      expect(await filterButtons(page).getByRole('button').allTextContents()).toEqual(['All', 'Tutors', 'Groups']);
      await expect(channelRows(page)).toHaveCount(30);
      await expect(page.getByRole('region', { name: 'Chats', exact: true }).locator('[data-ticks]')).toHaveCount(0);
      await expect(channelRows(page).first()).toContainText('Filter tutor');
      await expect(channelRows(page).first()).toContainText(/(?:You|Other sender): Filter message/);
      await expect(page.getByRole('region', { name: 'Chats', exact: true })).not.toContainText('Filter student');
    },
  );

  filterTest('the Groups filter makes only its listed requests', async ({ page, filterActors }) => {
    await signInThroughTheApi(page, filterActors.tutor);
    const requests: string[] = [];
    page.on('request', (request) => {
      const url = new URL(request.url());
      if (
        url.pathname.startsWith('/api/v1/') &&
        url.pathname !== '/api/v1/ws' &&
        !url.pathname.startsWith('/api/v1/auth/')
      )
        requests.push(`${request.method()} ${url.pathname}${url.search}`);
    });
    const ready = trafficAfterReady(page, ['/api/v1/channels']);
    await ready.initialize();

    await page.goto('/messages?filter=group');

    await expectRefetchedAfterTheSocketIsReady(ready);
    await channelRows(page).nth(29).waitFor();

    const paths = requests.map((entry) => entry.split('?')[0]);
    expect([...new Set(paths)].sort()).toEqual(
      [
        'GET /api/v1/channels',
        'GET /api/v1/channels/unread',
        'GET /api/v1/join-requests/count',
        'GET /api/v1/review-queue',
        'GET /api/v1/users/me',
      ].sort(),
    );
    expect(
      requests
        .filter((entry) => entry.startsWith('GET /api/v1/channels?'))
        .every((entry) => new URL(entry.slice(4), 'https://ovc.invalid').searchParams.get('filter') === 'group'),
    ).toBe(true);
    expect(requests.some((entry) => entry.includes('/api/v1/avatars/'))).toBe(false);
  });

  filterTest(
    'each unread row shows the dot and is named Unread, and the read direct row shows neither',
    async ({ page, filterActors }) => {
      await openFilterList(page, filterActors.tutor);

      await page.getByRole('button', { name: 'Show more', exact: true }).click();
      await expect(channelRows(page)).toHaveCount(33);

      const rowWith = (id: string): Locator => channelRows(page).and(page.locator(`[href="/messages/${id}"]`));
      const dotted = await channelRows(page).evaluateAll((rows) =>
        rows
          .filter((row) => {
            const dot = row.querySelector('[data-unread]')?.getBoundingClientRect();
            return dot !== undefined && dot.width >= 8 && dot.height >= 8;
          })
          .map((row) => row.getAttribute('href')),
      );
      expect(dotted.sort()).toEqual(filterActors.groups.map((id) => `/messages/${id}`).sort());
      for (const id of filterActors.groups) await expect(rowWith(id)).toHaveAccessibleName(/Unread/);
      await expect(rowWith(filterActors.direct).locator('[data-unread]')).toHaveCount(0);
      await expect(rowWith(filterActors.direct)).not.toHaveAccessibleName(/Unread/);
    },
  );

  filterTest('an old Unread address opens Messages on All', async ({ page, filterActors }) => {
    await signInThroughTheApi(page, filterActors.tutor);

    await page.goto('/messages?filter=unread');
    await channelRows(page).first().waitFor();

    await expect(filterButtons(page).getByRole('button', { name: 'All', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(filterButtons(page).getByRole('button')).toHaveCount(3);
    await expect(page).toHaveURL('/messages?filter=unread');
  });
});

test.describe('chat list filters over their own chats', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  for (const width of [360, 800, 1280]) {
    test(`returning to Groups keeps the list divider stable while loading at ${String(width)}px`, async ({
      page,
      deployment,
    }) => {
      await page.setViewportSize({ width, height: 850 });
      const actors = await seedFilterActors(deployment);
      await openFilterList(page, actors.tutor, '?filter=group');
      const list = page.getByRole('region', { name: 'Chats', exact: true });
      const groups = filterButtons(page).getByRole('button', { name: 'Groups', exact: true });
      await filterButtons(page).getByRole('button', { name: 'All', exact: true }).click();
      await expect(channelRows(page)).toHaveCount(2);
      const firstTop = await channelRows(page)
        .first()
        .evaluate((row) => row.getBoundingClientRect().top);
      const checkDivider = async (): Promise<void> => {
        await expect(list).toHaveCSS('border-top-width', '1px');
        expect(await list.evaluate((node) => node.getBoundingClientRect().top)).toBe(firstTop - 1);
      };
      await checkDivider();
      let release = (): void => {
        throw new Error('missing release');
      };
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      const groupRequest = (url: URL): boolean =>
        url.pathname === '/api/v1/channels' && url.searchParams.get('filter') === 'group';
      await page.route(groupRequest, async (route) => {
        await pending;
        await route.continue();
      });
      try {
        await groups.click();

        await expect(list.getByRole('status')).toBeVisible();
        await expect(list.getByText('No group chats')).toHaveCount(0);
        await expect(channelRows(page)).toHaveCount(0);
        await expect(groups).toBeFocused();
        const loadingTop = await list.getByRole('status').evaluate((node) => node.getBoundingClientRect().top);
        expect(loadingTop).toBe(firstTop);
        await checkDivider();
      } finally {
        release();
      }
      await expect(channelRows(page)).toHaveCount(1);
      await page.unroute(groupRequest);
      await checkDivider();
      await expect(channelRows(page).first()).toContainText('Filter group 1');
      expect(
        await channelRows(page)
          .first()
          .evaluate((row) => row.getBoundingClientRect().top),
      ).toBe(firstTop);
    });
  }

  test('opening a chat under Groups keeps Groups pressed and the list filtered', async ({ page, deployment }) => {
    const actors = await seedFilterActors(deployment);
    await openFilterList(page, actors.tutor, '?filter=group');

    await channelRows(page).first().click();

    await expect(page.getByRole('heading', { level: 2, name: 'Filter group 1', exact: true })).toBeFocused();
    await expect(filterButtons(page).getByRole('button', { name: 'Groups', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(channelRows(page)).toHaveCount(1);
    await expect(page).toHaveURL(`/messages/${actors.groups[0] ?? ''}?filter=group`);
  });

  test('Back restores the previous filter', async ({ page, deployment }) => {
    const actors = await seedFilterActors(deployment);
    await openFilterList(page, actors.tutor);
    await filterButtons(page).getByRole('button', { name: 'Groups', exact: true }).click();
    await channelRows(page).first().waitFor();
    await filterButtons(page).getByRole('button', { name: 'Students', exact: true }).click();
    await page.getByRole('link', { name: 'Filter student', exact: true }).waitFor();
    await channelRows(page).first().focus();

    await page.goBack();

    await expect(filterButtons(page).getByRole('button', { name: 'Groups', exact: true })).toBeFocused();
    await expect(filterButtons(page).getByRole('button', { name: 'Groups', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(channelRows(page)).toHaveCount(1);
    await expect(channelRows(page).first()).toContainText('Filter group 1');
  });

  test('reload keeps the filter', async ({ page, deployment }) => {
    const actors = await seedFilterActors(deployment);
    await openFilterList(page, actors.tutor, '?filter=group');

    await page.reload();

    await expect(filterButtons(page).getByRole('button', { name: 'Groups', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(channelRows(page)).toHaveCount(1);
    await expect(channelRows(page).first()).toHaveAttribute('href', `/messages/${actors.groups[0] ?? ''}?filter=group`);
  });

  test('Back to the list at 360 px keeps the filter', async ({ page, deployment }) => {
    const actors = await seedFilterActors(deployment);
    await page.setViewportSize({ width: 360, height: 780 });
    await openFilterList(page, actors.tutor, '?filter=group');
    const read = readWriteAnswered(page, actors.groups[0] ?? '');
    await channelRows(page).first().click();
    await page.getByRole('heading', { level: 2, name: 'Filter group 1', exact: true }).waitFor();
    await read;

    await page.getByRole('link', { name: 'Back to the list', exact: true }).click();

    await expect(page).toHaveURL('/messages?filter=group');
    await expect(filterButtons(page).getByRole('button', { name: 'Groups', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(channelRows(page)).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'Chats', exact: true })).toBeFocused();
  });

  test("the tutor's own last message in a direct row shows Read after the student opens the chat", async ({
    page,
    deployment,
    observedBrowser,
    diagnostics,
  }) => {
    const actors = await seedFilterActors(deployment);
    const sent = await callApi(
      deployment,
      await accessToken(deployment, actors.tutor),
      'POST',
      `/channels/${actors.direct}/messages`,
      { body: 'Please read this', attachment_ids: [] },
    );
    if (sent.status !== 201) throw new Error('tick seed failed');
    await openFilterList(page, actors.tutor, '?filter=direct');
    const row = channelRows(page).first();
    await row.locator('[data-ticks="sent"]').waitFor();
    const context = await studentContext(observedBrowser, deployment);
    const studentPage = await context.newPage();
    await diagnostics.watch(studentPage);
    await signInThroughTheApi(studentPage, actors.student);

    await studentPage.goto(`/messages/${actors.direct}`);

    await expect(row.locator('[data-ticks="read"]')).toContainText('Read');
    await expect(row.locator('[data-ticks="sent"]')).toHaveCount(0);
    await diagnostics.closeContext(context);
  });
});

async function actionsChat(
  page: Page,
  deployment: Deployment,
  asStudent = false,
): Promise<{
  readonly tutor: TestAccount;
  readonly channel: string;
  readonly group: string;
  readonly message: string;
}> {
  const tutor = await seedVerifiedUser(deployment, 'Menu tutor', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Menu student', 'en');
  const group = await createGroup(deployment, tutor, 'Message actions group', [cardId]);
  const channel = await channelOf(deployment, tutor, `/groups/${group}`);
  const message = await postMessage(deployment, tutor, channel, 'Menu body \u202e text https://example.org', null);
  await postMessage(deployment, tutor, channel, 'Second menu body', message);
  const reaction = await callApi(
    deployment,
    await accessToken(deployment, tutor),
    'PUT',
    `/messages/${message}/reaction`,
    { reaction: 'heart' },
  );
  if (reaction.status !== 204) throw new Error(`seeding a reaction answered ${String(reaction.status)}`);
  await signInThroughTheApi(page, asStudent ? student : tutor);
  await openSettledConversation(page, channel, 'with the chat list');
  await messages(page).filter({ hasText: 'Second menu body' }).waitFor();
  return { tutor, channel, group, message };
}

function actionRow(page: Page): Locator {
  return page.locator('[data-row]').filter({
    has: page.locator('[data-bubble] > p').filter({ hasText: /^Menu body \u202e text https:\/\/example\.org$/ }),
  });
}

async function observeContextMenu(target: Locator): Promise<void> {
  await target.evaluate((element) => {
    document.addEventListener(
      'contextmenu',
      (event) => {
        element.setAttribute('data-context-prevented', String(event.defaultPrevented));
      },
      { once: true },
    );
  });
}

test.describe('message menu gestures and keyboard', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 800 } });

  test("a right click on a bubble's text opens its menu on its first item without scrolling the history", async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const row = actionRow(page);
    const pane = page.locator('[data-history-pane]');
    const before = await pane.evaluate((element) => element.scrollTop);

    await row.locator('[data-bubble] > p').click({ button: 'right', position: { x: 5, y: 5 } });

    await expect(row.getByRole('button', { name: 'Reply', exact: true })).toBeFocused();
    await expect(row.getByRole('group', { name: 'Reactions' })).toBeVisible();
    expect(await pane.evaluate((element) => element.scrollTop)).toBe(before);
    expect(
      await row.getByRole('group', { name: 'Reactions' }).evaluate((group) => {
        const action = group.parentElement?.querySelector('[data-menu-actions]');
        return (
          action !== null &&
          action !== undefined &&
          (group.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
        );
      }),
    ).toBe(true);
  });

  test("Escape closes a menu opened by right click onto the message's Message actions button", async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const row = actionRow(page);
    await row.locator('[data-bubble] > p').click({ button: 'right', position: { x: 5, y: 5 } });

    await page.keyboard.press('Escape');

    await expect(row.getByRole('button', { name: 'Message actions' })).toBeFocused();
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  });

  test('a right click on a link in a bubble opens no message menu and is not prevented', async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const link = actionRow(page).getByRole('link', { name: 'https://example.org' });
    await observeContextMenu(link);

    await link.click({ button: 'right' });

    await expect(link).toHaveAttribute('data-context-prevented', 'false');
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  });

  for (const part of ['reaction chip', 'quote'] as const) {
    test(`a right click on a reaction chip or the quote opens no message menu and is not prevented: ${part}`, async ({
      page,
      deployment,
    }) => {
      await actionsChat(page, deployment);
      const target =
        part === 'reaction chip'
          ? actionRow(page).getByRole('list', { name: 'Reactions' }).getByRole('button')
          : messages(page).filter({ hasText: 'Second menu body' }).locator('[data-bubble] > button');
      await observeContextMenu(target);

      await target.click({ button: 'right' });

      await expect(target).toHaveAttribute('data-context-prevented', 'false');
      await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
    });
  }

  test('a right click inside a text selection made before it opens no message menu', async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    const text = actionRow(page).locator('[data-bubble] > p');
    await text.evaluate((element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      if (selection === null) throw new Error('selection is unavailable');
      selection.removeAllRanges();
      selection.addRange(range);
    });

    await text.click({ button: 'right', position: { x: 5, y: 5 } });

    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  });

  for (const opener of [
    { title: 'Shift+F10 on a focused message opens its menu on its first item', key: 'Shift+F10' },
    { title: 'the context-menu key on a focused message opens its menu on its first item', key: 'ContextMenu' },
  ]) {
    test(opener.title, async ({ page, deployment }) => {
      await actionsChat(page, deployment);
      const row = actionRow(page);
      await row.focus();

      await page.keyboard.press(opener.key);

      await expect(row.getByRole('button', { name: 'Reply', exact: true })).toBeFocused();
    });
  }

  test('Shift+F10 on a focused link in a bubble opens no message menu and is not prevented', async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const link = actionRow(page).getByRole('link', { name: 'https://example.org' });
    await link.focus();
    await link.evaluate((element) => {
      document.addEventListener('keydown', (event) => {
        if (event.key === 'F10') element.setAttribute('data-key-prevented', String(event.defaultPrevented));
      });
    });

    await page.keyboard.press('Shift+F10');

    await expect(link).toHaveAttribute('data-key-prevented', 'false');
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  });

  test("opening a second message's menu closes the first", async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    const lower = messages(page)
      .filter({ hasText: 'Second menu body' })
      .getByRole('button', { name: 'Message actions' });
    await lower.click();
    const upper = actionRow(page).getByRole('button', { name: 'Message actions' });

    await upper.click();

    await expect(lower).toHaveAttribute('aria-expanded', 'false');
    await expect(upper).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(1);
  });

  test('Shift+F10 on another message while a menu is open closes the first menu and opens the other', async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const upper = actionRow(page).getByRole('button', { name: 'Message actions' });
    await upper.click();
    const lowerRow = messages(page).filter({ hasText: 'Second menu body' });
    await lowerRow.focus();

    await page.keyboard.press('Shift+F10');

    await expect(upper).toHaveAttribute('aria-expanded', 'false');
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(1);
    await expect(lowerRow.getByRole('button', { name: 'Reply', exact: true })).toBeFocused();
  });

  test('a click outside the menu closes it and leaves focus where the click put it', async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    await actionRow(page).getByRole('button', { name: 'Message actions' }).click();
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });

    await composer.click();

    await expect(composer).toBeFocused();
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toHaveCount(0);
  });

  test('a touch long press on a bubble opens its menu, with its pointer down not prevented and touch-action and user-select unchanged', async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const bubble = actionRow(page).locator('[data-bubble]');
    const before = await bubble.evaluate((element) => ({
      touch: getComputedStyle(element).touchAction,
      select: getComputedStyle(element).userSelect,
    }));

    const allowed = await bubble.evaluate((element) =>
      element.dispatchEvent(
        new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerType: 'touch', pointerId: 1 }),
      ),
    );

    expect(allowed).toBe(true);
    await expect(page.getByRole('button', { name: 'Reply', exact: true })).toBeFocused();
    expect(
      await bubble.evaluate((element) => ({
        touch: getComputedStyle(element).touchAction,
        select: getComputedStyle(element).userSelect,
      })),
    ).toEqual(before);
  });

  test('the reaction row reacts with one press and closes the menu onto Message actions', async ({
    page,
    deployment,
  }) => {
    await actionsChat(page, deployment);
    const row = actionRow(page);
    const opener = row.getByRole('button', { name: 'Message actions' });
    await opener.click();

    await page
      .getByRole('group', { name: 'Reactions' })
      .getByRole('button', { name: 'Thumbs up', exact: true })
      .click();

    await expect(row.getByRole('button', { name: /Thumbs up.*your reaction/ })).toBeVisible();
    await expect(opener).toBeFocused();
    await expect(page.getByRole('group', { name: 'Reactions' })).toHaveCount(0);
  });

  test("Remove reaction under the row removes the caller's reaction", async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    const row = actionRow(page);
    await row.getByRole('button', { name: 'Message actions' }).click();

    await page.getByRole('button', { name: 'Remove reaction', exact: true }).click();

    await expect(row.getByRole('list', { name: 'Reactions' })).toHaveCount(0);
    await expect(row.getByRole('button', { name: 'Message actions' })).toBeFocused();
  });

  test('at 360 px the menu with its reaction row stays inside the window', async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    await page.setViewportSize({ width: 360, height: 800 });
    const row = actionRow(page);

    await row.getByRole('button', { name: 'Message actions' }).click();

    const bounds = await row.locator('[aria-expanded="true"] + div').boundingBox();
    if (bounds === null) throw new Error('the menu is missing');
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(360);
    expect(bounds.y).toBeGreaterThanOrEqual(0);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(800);
  });
});

test.describe('copy text', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 800 } });

  test('Copy text announces the copy and returns focus to Message actions', async ({
    page,
    context,
    browserName,
    deployment,
  }) => {
    if (browserName === 'chromium') await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await actionsChat(page, deployment);
    const row = actionRow(page);
    await row.getByRole('button', { name: 'Message actions' }).click();

    await row.getByRole('button', { name: 'Copy text', exact: true }).click();

    await expect(page.getByRole('status').filter({ hasText: 'Text copied.' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Message actions' })).toBeFocused();
    if (browserName === 'chromium')
      expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
        'Menu body \u202e text https://example.org',
      );
  });

  test("in a read-only chat a student's menu on another member's message holds only Copy text", async ({
    page,
    deployment,
  }) => {
    const setup = await actionsChat(page, deployment, true);
    await archiveGroup(deployment, setup.tutor, setup.group);
    await page.getByRole('paragraph').filter({ hasText: 'This chat is read-only' }).waitFor();
    const row = actionRow(page);

    await row.getByRole('button', { name: 'Message actions' }).click();

    await expect(row.getByRole('button')).toHaveText(['', 'Copy text']);
    await expect(row.getByRole('button', { name: 'Copy text' })).toBeFocused();
  });

  test('a chat that becomes read-only while the menu is open drops its write items and moves focus to Copy text', async ({
    page,
    deployment,
  }) => {
    const setup = await actionsChat(page, deployment, true);
    const row = actionRow(page);
    await row.getByRole('button', { name: 'Message actions' }).click();

    await archiveGroup(deployment, setup.tutor, setup.group);

    await expect(page.getByRole('paragraph').filter({ hasText: 'This chat is read-only' })).toBeVisible();
    await expect(row.getByRole('button')).toHaveText(['', 'Copy text']);
    await expect(row.getByRole('button', { name: 'Copy text' })).toBeFocused();
  });
});

test.describe('the composer', () => {
  test.use({ locale: 'en-GB', viewport: { width: 1280, height: 800 } });

  test('the emoji picker inserts the chosen emoji over the selection and returns focus to the composer with the caret after it', async ({
    page,
    deployment,
  }) => {
    const requests: { readonly url: string; readonly type: string }[] = [];
    page.on('request', (request) => {
      requests.push({ url: request.url(), type: request.resourceType() });
    });
    await actionsChat(page, deployment);
    const composer = page.getByRole('textbox', { name: 'Message', exact: true });
    await composer.fill('before selected after');
    await composer.evaluate((element) => {
      if (!(element instanceof HTMLTextAreaElement)) throw new Error('composer is missing');
      element.setSelectionRange(7, 15);
    });
    await page.getByRole('button', { name: 'Emoji', exact: true }).click();
    const before = requests.length;

    await page.getByRole('button', { name: 'Grinning face', exact: true }).click();

    await expect(composer).toHaveValue('before 😀 after');
    await expect(composer).toBeFocused();
    expect(
      await composer.evaluate((element) => {
        if (!(element instanceof HTMLTextAreaElement)) throw new Error('composer is missing');
        return [element.selectionStart, element.selectionEnd];
      }),
    ).toEqual([9, 9]);
    expect(
      requests
        .slice(before)
        .filter(
          (request) =>
            request.type === 'font' ||
            request.type === 'image' ||
            new URL(request.url).origin !== new URL(deployment.origin).origin,
        ),
    ).toEqual([]);
  });

  test('Escape closes the emoji picker onto its button', async ({ page, deployment }) => {
    await actionsChat(page, deployment);
    const emoji = page.getByRole('button', { name: 'Emoji', exact: true });
    await emoji.click();

    await page.keyboard.press('Escape');

    await expect(emoji).toBeFocused();
    await expect(page.getByRole('group', { name: 'Emoji', exact: true })).toHaveCount(0);
  });

  for (const movement of [
    { key: 'ArrowRight', name: 'Beaming face' },
    { key: 'ArrowLeft', name: 'Hot beverage' },
    { key: 'ArrowDown', name: 'Thinking face' },
    { key: 'ArrowUp', name: 'Fire' },
    { key: 'End', name: 'Hot beverage' },
    { key: 'Home', name: 'Grinning face' },
  ]) {
    test(`arrow keys, Home and End move through the emoji picker: ${movement.key}`, async ({ page, deployment }) => {
      await actionsChat(page, deployment);
      await page.getByRole('button', { name: 'Emoji', exact: true }).click();
      if (movement.key === 'Home') await page.keyboard.press('End');

      await page.keyboard.press(movement.key);

      await expect(
        page
          .getByRole('group', { name: 'Emoji', exact: true })
          .getByRole('button', { name: movement.name, exact: true }),
      ).toBeFocused();
      await expect(page.getByRole('group', { name: 'Emoji', exact: true }).locator('button[tabindex="0"]')).toHaveCount(
        1,
      );
    });
  }
});

test('the composer › clicking Emoji again closes the picker onto its button', async ({ page, deployment }) => {
  await actionsChat(page, deployment);
  const emoji = page.getByRole('button', { name: 'Emoji', exact: true });
  await emoji.click();

  await emoji.click();

  await expect(page.getByRole('group', { name: 'Emoji', exact: true })).toHaveCount(0);
  await expect(emoji).toBeFocused();
});

async function tutorConversation(
  page: Page,
  deployment: Deployment,
): Promise<{ readonly channel: string; readonly cardId: string }> {
  const tutor = await seedVerifiedUser(deployment, 'Header Tutor', 'en');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Header Student', 'en');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  await signInThroughTheApi(page, tutor);
  await openSettledConversation(page, channel, 'with the chat list');
  await settledComposer(page);
  return { channel, cardId };
}

function chatComposer(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Message', exact: true });
}

test.describe('Telegram-like Messages at 1280 px', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

  test('with no chat open the placeholder is centred in the conversation pane', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Placeholder Tutor', 'en');
    await seedActiveStudent(deployment, tutor, 'Placeholder Student', 'en');
    await signInThroughTheApi(page, tutor);

    await page.goto('/messages');

    const placeholder = page.locator('[data-messages-part="placeholder"]');
    await expect(placeholder).toContainText('Choose a chat');
    await expect(placeholder).toContainText('Open a conversation with a student or a group');
    const offsets = await placeholder.evaluate((element) => {
      const style = getComputedStyle(element);
      const outer = element.getBoundingClientRect();
      const left = outer.left + parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth);
      const right = outer.right - parseFloat(style.paddingRight) - parseFloat(style.borderRightWidth);
      const top = outer.top + parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth);
      const bottom = outer.bottom - parseFloat(style.paddingBottom) - parseFloat(style.borderBottomWidth);
      const lines = [...element.querySelectorAll('p')].map((line) => line.getBoundingClientRect());
      const textLeft = Math.min(...lines.map((line) => line.left));
      const textRight = Math.max(...lines.map((line) => line.right));
      const textTop = Math.min(...lines.map((line) => line.top));
      const textBottom = Math.max(...lines.map((line) => line.bottom));
      return {
        horizontal: Math.abs((textLeft + textRight) / 2 - (left + right) / 2),
        vertical: Math.abs((textTop + textBottom) / 2 - (top + bottom) / 2),
        focusable: element.querySelectorAll('a, button, input, textarea, [tabindex]').length,
      };
    });
    expect(offsets.horizontal).toBeLessThanOrEqual(2);
    expect(offsets.vertical).toBeLessThanOrEqual(2);
    expect(offsets.focusable).toBe(0);
  });

  test('Send appears with text and Enter sends while focus stays in the composer', async ({ page, deployment }) => {
    await tutorConversation(page, deployment);
    const send = page.getByRole('button', { name: 'Send', exact: true });
    await chatComposer(page).fill('Sent with Enter');
    await send.waitFor();

    await chatComposer(page).press('Enter');

    await expect(messages(page).filter({ hasText: 'Sent with Enter' })).toHaveCount(1);
    await expect(chatComposer(page)).toHaveValue('');
    await expect(chatComposer(page)).toBeFocused();
    await expect(send).toHaveCount(0);
  });

  test('sending with the Send button leaves focus in the composer', async ({ page, deployment }) => {
    await tutorConversation(page, deployment);
    const send = page.getByRole('button', { name: 'Send', exact: true });
    await chatComposer(page).fill('Sent with the button');
    await send.waitFor();

    await send.click();

    await expect(messages(page).filter({ hasText: 'Sent with the button' })).toHaveCount(1);
    await expect(chatComposer(page)).toBeFocused();
    await expect(send).toHaveCount(0);
  });

  test('the header menu’s first item takes focus', async ({ page, deployment }) => {
    const { cardId } = await tutorConversation(page, deployment);
    const actions = page.getByRole('button', { name: 'Chat actions', exact: true });

    await actions.click();

    const menu = page.locator(`[id="${(await actions.getAttribute('aria-controls')) ?? ''}"]`);
    await expect(menu.getByRole('link', { name: 'Student card', exact: true })).toBeFocused();
    await expect(menu.getByRole('link', { name: 'Student card', exact: true })).toHaveAttribute(
      'href',
      `/students/${cardId}`,
    );
  });

  test('Escape returns focus from the header menu to Chat actions', async ({ page, deployment }) => {
    await tutorConversation(page, deployment);
    const actions = page.getByRole('button', { name: 'Chat actions', exact: true });
    await actions.click();
    const menu = page.locator(`[id="${(await actions.getAttribute('aria-controls')) ?? ''}"]`);
    await menu.getByRole('link', { name: 'Student card', exact: true }).waitFor();

    await page.keyboard.press('Escape');

    await expect(actions).toBeFocused();
    await expect(actions).toHaveAttribute('aria-expanded', 'false');
    await expect(menu).toHaveCount(0);
  });

  test('the header opens the student card', async ({ page, deployment }) => {
    const { cardId } = await tutorConversation(page, deployment);
    const name = await page.getByRole('heading', { level: 2, name: 'Header Student', exact: true }).boundingBox();
    if (name === null) throw new Error('the header has no name box');

    await page.mouse.click(name.x + name.width / 2, name.y + name.height / 2);

    await expect(page).toHaveURL(`/students/${cardId}`);
  });

  test('a student’s group header shows the tutor’s name and no count, presence, chat actions or card link', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Group Header Tutor', 'en');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Group Header Student', 'en');
    const group = await createGroup(deployment, tutor, 'Header group', [cardId]);
    const channel = await channelOf(deployment, tutor, `/groups/${group}`);
    await signInThroughTheApi(page, student);

    await page.goto(`/messages/${channel}`);

    const header = page.locator('[data-chat-header]');
    await expect(page.getByRole('heading', { level: 2, name: 'Header group', exact: true })).toBeFocused();
    await expect(header.locator('[data-header-line]')).toHaveText('Group Header Tutor');
    await expect(header).not.toContainText(/member/);
    await expect(header).not.toContainText('online');
    await expect(page.getByRole('button', { name: 'Chat actions', exact: true })).toHaveCount(0);
    await expect(header.getByRole('link')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Student card', exact: true })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Group', exact: true })).toHaveCount(0);
  });
});

test.describe('an open conversation on a phone', () => {
  test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport: { width: 360, height: 780 } });

  test('the bottom bar is absent while a conversation is open at 360 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Phone Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Phone Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await signInThroughTheApi(page, tutor);

    await page.goto(`/messages/${channel}`);

    await expect(page.getByRole('heading', { level: 2, name: 'Phone Student', exact: true })).toBeFocused();
    await expect(page.locator('nav[data-frame-only]')).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Back to the list', exact: true })).toBeVisible();
  });
});

interface InlineTimeGeometry {
  readonly bubbleHeight: number;
  readonly timeInsideBubble: boolean;
  readonly timeOverlapsText: boolean;
  readonly timeBesideLastLine: boolean;
  readonly timeBelowLastLine: boolean;
  readonly timeAtTheLeftOfLastLine: boolean;
  readonly tailed: boolean;
}

async function inlineTimeGeometry(row: Locator): Promise<InlineTimeGeometry> {
  return row.evaluate((element) => {
    const bubble = element.querySelector('[data-bubble]');
    const text = element.querySelector('[data-bubble] > p');
    const time = element.querySelector('[data-bubble] time');
    const reserve = element.querySelector('[data-bubble] > p > [data-meta-reserve]');
    if (bubble === null || text === null || time === null || reserve === null) {
      throw new Error('the bubble has no text, time or reserve');
    }
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEndBefore(reserve);
    const lines = Array.from(range.getClientRects()).filter((rect) => rect.width > 0);
    const last = lines.reduce((lowest, rect) => (rect.bottom > lowest.bottom ? rect : lowest));
    const shown = time.getBoundingClientRect();
    const box = bubble.getBoundingClientRect();
    return {
      bubbleHeight: box.height,
      timeInsideBubble:
        shown.left >= box.left && shown.right <= box.right && shown.top >= box.top && shown.bottom <= box.bottom,
      timeOverlapsText: lines.some(
        (rect) =>
          rect.right > shown.left && rect.left < shown.right && rect.bottom > shown.top && rect.top < shown.bottom,
      ),
      timeBesideLastLine: shown.top < last.bottom && shown.bottom > last.top && shown.left >= last.right,
      timeBelowLastLine: shown.top >= last.bottom - 1,
      timeAtTheLeftOfLastLine: shown.top < last.bottom && shown.bottom > last.top && shown.right <= last.left,
      tailed: bubble.querySelector(':scope > [data-tail]') !== null,
    };
  });
}

async function charactersPerLine(row: Locator): Promise<number> {
  return row.evaluate((element) => {
    const text = element.querySelector('[data-bubble] > p');
    if (text === null) throw new Error('the probe has no paragraph');
    const walker = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node instanceof Text && node.length === 0) node = walker.nextNode();
    if (!(node instanceof Text)) throw new Error('the probe has no text');
    const range = document.createRange();
    range.setStart(node, 0);
    for (let end = 1; end <= node.length; end += 1) {
      range.setEnd(node, end);
      const tops = new Set(
        Array.from(range.getClientRects())
          .filter((rect) => rect.width > 0)
          .map((rect) => Math.round(rect.top)),
      );
      if (tops.size > 1) return end - 1;
    }
    throw new Error('the probe fits on one line');
  });
}

async function directChat(deployment: Deployment): Promise<{ readonly tutor: TestAccount; readonly channel: string }> {
  const tutor = await seedVerifiedUser(deployment, 'Inline Tutor', 'en');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Inline Student', 'en');
  return { tutor, channel: await channelOf(deployment, tutor, `/students/${cardId}`) };
}

for (const viewport of [
  { width: 375, height: 812 },
  { width: 1280, height: 800 },
]) {
  test.describe(`the inline time and the bubble tail at ${String(viewport.width)} px`, () => {
    test.use({ locale: 'en-GB', timezoneId: 'Europe/Moscow', viewport });

    test('a short message is one line with its time beside the text and a tail on its bubble', async ({
      page,
      deployment,
    }) => {
      const { tutor, channel } = await directChat(deployment);
      await postMessage(deployment, tutor, channel, 'ок', null);
      await signInThroughTheApi(page, tutor);

      await openSettledConversation(page, channel, viewport.width < 768 ? 'conversation only' : 'with the chat list');
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const geometry = await inlineTimeGeometry(messages(page).filter({ has: page.getByText('ок', { exact: true }) }));
      expect(geometry.bubbleHeight).toBeLessThan(40);
      expect(geometry.timeInsideBubble).toBe(true);
      expect(geometry.timeBesideLastLine).toBe(true);
      expect(geometry.timeOverlapsText).toBe(false);
      expect(geometry.tailed).toBe(true);
    });

    test('a message whose last line is full moves its time below that line without overlapping the text', async ({
      page,
      deployment,
    }) => {
      const { tutor, channel } = await directChat(deployment);
      const probe = 'ш'.repeat(400);
      await postMessage(deployment, tutor, channel, probe, null);
      await signInThroughTheApi(page, tutor);
      await openSettledConversation(page, channel, viewport.width < 768 ? 'conversation only' : 'with the chat list');
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const full = 'ш'.repeat(
        2 * (await charactersPerLine(messages(page).filter({ has: page.getByText(probe, { exact: true }) }))),
      );

      await postMessage(deployment, tutor, channel, full, null);
      const row = messages(page).filter({ has: page.getByText(full, { exact: true }) });
      await row.waitFor();

      const geometry = await inlineTimeGeometry(row);
      expect(geometry.timeInsideBubble).toBe(true);
      expect(geometry.timeBelowLastLine).toBe(true);
      expect(geometry.timeOverlapsText).toBe(false);
      expect(geometry.tailed).toBe(true);
    });

    test('directional formatting in the message body leaves time outside the text', async ({ page, deployment }) => {
      const { tutor, channel } = await directChat(deployment);
      const body = 'X\u202eabc';
      await postMessage(deployment, tutor, channel, body, null);
      await signInThroughTheApi(page, tutor);
      await page.goto(`/messages/${channel}`);
      const row = messages(page).filter({ has: page.getByText(body, { exact: true }) });
      await row.waitFor();
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const geometry = await inlineTimeGeometry(row);
      expect(geometry.timeInsideBubble).toBe(true);
      expect(geometry.timeBesideLastLine).toBe(true);
      expect(geometry.timeOverlapsText).toBe(false);
    });

    test('a short right-to-left message keeps its time beside the text at the left end of the bubble', async ({
      page,
      deployment,
    }) => {
      const { tutor, channel } = await directChat(deployment);
      await postMessage(deployment, tutor, channel, 'شكرا', null);
      await signInThroughTheApi(page, tutor);

      await openSettledConversation(page, channel, viewport.width < 768 ? 'conversation only' : 'with the chat list');
      await page.evaluate(async () => {
        await document.fonts.ready;
      });

      const geometry = await inlineTimeGeometry(
        messages(page).filter({ has: page.getByText('شكرا', { exact: true }) }),
      );
      expect(geometry.bubbleHeight).toBeLessThan(40);
      expect(geometry.timeInsideBubble).toBe(true);
      expect(geometry.timeAtTheLeftOfLastLine).toBe(true);
      expect(geometry.timeOverlapsText).toBe(false);
    });
  });
}
