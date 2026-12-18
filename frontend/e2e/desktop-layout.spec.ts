import type { Locator, Page, Request } from '@playwright/test';

import { type TestAccount, pageLoaded, pageSettled, signInThroughTheApi } from './accounts.ts';
import { createPastSimpleTemplate, pastSimple, questionIds, studentWork } from './assignment.ts';
import type { Deployment } from './deployment.ts';
import { redactPath } from './diagnostic-redaction.ts';
import { type TestControl, diagnosedTest as test, expect, seedVerifiedUser, tableRows } from './fixtures.ts';
import { issueThroughTheApi } from './homework.ts';
import { channelOf, settledComposer } from './messages.ts';
import { DocumentReads } from './pendingReads.ts';
import { publishReview, saveReviewDraft, scoreFormsIn } from './results.ts';
import { answerTextAndSubmit } from './review.ts';
import {
  addDays,
  cancelThisLesson,
  daytimeZone,
  localClock,
  localDate,
  scheduleLessonsWithIds,
  setTimezone,
} from './schedule.ts';
import {
  accessToken,
  acceptSignedIn,
  callApi,
  createCard,
  createGroup,
  endRelationship,
  seedActiveStudent,
  seedBlockedStudent,
} from './tutoring.ts';
import { visibleLabelLines } from './textLines.ts';
import { beginPanelDrag, fillPreferenceStorage, seedPanelWidths } from './preferences.ts';

test.describe('panel limits and reset', (): void => {
  test.use({ viewport: { width: 1440, height: 900 }, locale: 'ru-RU' });

  for (const { title, delta, expected } of [
    {
      title: 'dragging the sidebar separator to 300 px widens the sidebar and the page start and saves 300',
      delta: 92,
      expected: 300,
    },
    { title: 'dragging the sidebar separator past 320 px stops at 320 px', delta: 200, expected: 320 },
  ]) {
    test(title, async ({ page, tutor }): Promise<void> => {
      await signInThroughTheApi(page, tutor);
      await page.goto('/today');
      const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });

      await beginPanelDrag(page, separator, delta);
      await page.mouse.up();

      await expect(separator).toHaveAttribute('aria-valuenow', String(expected));
      await expect
        .poll(
          async (): Promise<number | undefined> => (await page.locator('aside[data-frame-only]').boundingBox())?.width,
        )
        .toBe(expected);
      expect(
        await page
          .locator('[data-frame-content]')
          .evaluate((element): string => getComputedStyle(element).paddingInlineStart),
      ).toBe(String(expected) + 'px');
      expect(await page.evaluate((): string | null => localStorage.getItem('ovc.sidebarWidth'))).toBe(String(expected));
    });
  }
  for (const kind of ['Escape', 'pointercancel', 'capture'] as const) {
    test(
      kind === 'Escape'
        ? 'Escape during a drag restores the sidebar width and saves nothing'
        : kind === 'pointercancel'
          ? 'a pointercancel during a drag restores the sidebar width and saves nothing'
          : 'losing pointer capture during a drag restores the sidebar width and saves nothing',
      async ({ page, tutor }): Promise<void> => {
        await signInThroughTheApi(page, tutor);
        await page.goto('/today');
        const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
        await separator.evaluate((element): void => {
          element.addEventListener(
            'pointerdown',
            (event): void => {
              if (event instanceof PointerEvent) element.setAttribute('data-test-pointer', String(event.pointerId));
            },
            { once: true },
          );
        });
        await beginPanelDrag(page, separator, 68);

        if (kind === 'Escape') await page.keyboard.press('Escape');
        else
          await separator.evaluate((element, operation): void => {
            const pointerId = Number(element.getAttribute('data-test-pointer'));
            if (operation === 'capture') element.releasePointerCapture(pointerId);
            else element.dispatchEvent(new PointerEvent('pointercancel', { pointerId, bubbles: true }));
          }, kind);
        await page.mouse.up();

        await expect(separator).toHaveAttribute('aria-valuenow', '208');
        await expect(separator).toBeFocused();
        expect(await page.evaluate((): string | null => localStorage.getItem('ovc.sidebarWidth'))).toBeNull();
      },
    );
  }
  test('a double click on the sidebar separator resets it to 208 px', async ({ page, tutor }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '300');
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });

    await separator.dblclick();

    await expect(separator).toHaveAttribute('aria-valuenow', '208');
    await expect(separator).toBeFocused();
    expect(await page.evaluate((): string | null => localStorage.getItem('ovc.sidebarWidth'))).toBe('208');
  });
  test('a click on the sidebar separator opens the width menu beside it, inside the window, with focus on the separator', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });

    await separator.click();

    const menu = page.getByRole('group', { name: 'Ширина боковой панели' });
    await expect(menu).toBeInViewport();
    await expect(separator).toBeFocused();
    const box = await menu.boundingBox();
    const handle = await separator.boundingBox();
    expect(box?.x).toBeGreaterThanOrEqual((handle?.x ?? 0) + (handle?.width ?? 0));
  });
  test('Wider in the width menu moves the separator while the menu stays where it opened', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
    await separator.click();
    const menu = page.getByRole('group', { name: 'Ширина боковой панели' });
    const before = await menu.boundingBox();

    await menu.getByRole('button', { name: 'Шире', exact: true }).click();

    await expect(separator).toHaveAttribute('aria-valuenow', '224');
    expect(await menu.boundingBox()).toEqual(before);
    await expect(menu.getByRole('button', { name: 'Шире', exact: true })).toBeFocused();
  });
  test('clicking a different width command keeps the menu open and makes one change', async ({ page, tutor }) => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '224');
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
    await separator.click();
    const menu = page.getByRole('group', { name: 'Ширина боковой панели' });
    const wider = menu.getByRole('button', { name: 'Шире', exact: true });
    const narrower = menu.getByRole('button', { name: 'Уже', exact: true });
    await wider.focus();

    await narrower.click();

    await expect(separator).toHaveAttribute('aria-valuenow', '208');
    await expect(narrower).toBeFocused();
    await expect(menu).toBeVisible();
  });
  test('an arrow key step changes the sidebar width at once, without animation', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
    await separator.focus();

    const width = await separator.evaluate((element): number => {
      element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
      const aside = document.querySelector('aside[data-frame-only]');
      if (aside === null) throw new Error('missing_sidebar');
      return aside.getBoundingClientRect().width;
    });

    expect(width).toBe(224);
    await expect(separator).toBeFocused();
  });
  test('a click during an arrow step restores sidebar transitions on the second frame', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/today');
    const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
    await separator.focus();
    await separator.evaluate((element): void => {
      const frame = element.closest('[data-panel-frame]');
      const sidebar = element.closest('aside');
      if (frame === null || sidebar === null) throw new Error('missing_sidebar_frame');
      element.addEventListener(
        'pointerdown',
        (): void => {
          element.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
          const started = frame.hasAttribute('data-panel-resizing');
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              const cleared = !frame.hasAttribute('data-panel-resizing');
              const duration = getComputedStyle(sidebar).transitionDuration;
              element.setAttribute('data-test-resize', JSON.stringify({ started, cleared, duration }));
            });
          });
        },
        { once: true },
      );
    });

    await separator.click();

    await expect(separator).toHaveAttribute(
      'data-test-resize',
      JSON.stringify({ started: true, cleared: true, duration: '0.2s' }),
    );
    await expect(separator).toHaveAttribute('aria-valuenow', '224');
    await expect(page.locator('aside[data-frame-only]')).toHaveCSS('width', '224px');
    await expect(page.getByRole('group', { name: 'Ширина боковой панели' })).toBeVisible();
    await expect(separator).toBeFocused();
  });
  test('with a stored 300 px sidebar at 1920 px the page starts at 300 px and Today keeps its 1440 px cap', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '300');
    await page.setViewportSize({ width: 1920, height: 900 });

    await page.goto('/today');

    await expect(page.getByRole('separator')).toHaveAttribute('aria-valuenow', '300');
    await expect(pageOfWidth(page, 'wide')).toBeVisible();
    await pageLoaded(page);
    expect(await page.locator('main').evaluate((element): number => element.getBoundingClientRect().width)).toBe(
      await page.evaluate((): number => document.documentElement.clientWidth - 300),
    );
    expect((await pageArticle(page)).width).toBeCloseTo(1440, 0);
    expect(
      await page
        .locator('[data-frame-content]')
        .evaluate((element): string => getComputedStyle(element).paddingInlineStart),
    ).toBe('300px');
  });
  test('collapsing a 300 px sidebar at 1920 px grows the cap of Today to 1676 px and animates width, padding and cap together over 0.2 s', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '300');
    await page.setViewportSize({ width: 1920, height: 900 });
    await page.goto('/today');

    await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

    await expect.poll(async (): Promise<number> => Math.round((await pageArticle(page)).width)).toBe(1676);
    expect(
      await page.evaluate((): string[] =>
        ['aside[data-frame-only]', '[data-frame-content]', 'main [data-page-width]'].map((selector): string => {
          const element = document.querySelector(selector);
          if (element === null) throw new Error('missing_frame_part');
          return getComputedStyle(element).transitionDuration;
        }),
      ),
    ).toEqual(['0.2s', '0.2s', '0.2s']);
  });
  for (const { title, width, menu } of [
    {
      title: 'narrowing across 1280 px moves focus from the sidebar separator to Expand sidebar',
      width: 1100,
      menu: false,
    },
    {
      title: 'narrowing from 1440 to 800 px moves focus from the sidebar separator to Show sidebar',
      width: 800,
      menu: false,
    },
    {
      title: 'narrowing across 1280 px with focus in the width menu moves focus to Expand sidebar',
      width: 1100,
      menu: true,
    },
  ]) {
    test(title, async ({ page, tutor }): Promise<void> => {
      await signInThroughTheApi(page, tutor);
      await page.goto('/today');
      const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
      if (menu) {
        await separator.click();
        await page.getByRole('button', { name: 'Шире', exact: true }).focus();
      } else await separator.focus();

      await page.setViewportSize({ width, height: 900 });

      await expect(
        page.getByRole('button', {
          name: width === 800 ? 'Показать боковую панель' : 'Развернуть боковую панель',
          exact: true,
        }),
      ).toBeFocused();
    });
  }
  for (const second of [false, true]) {
    test(
      second
        ? 'a second refused width write in the same page logs nothing'
        : 'a sidebar width that the full storage refuses still applies, raises no page error and logs its error kind once',
      async ({ page, tutor, diagnostics }): Promise<void> => {
        await signInThroughTheApi(page, tutor);
        await page.goto('/today');
        const separator = page.getByRole('separator', { name: 'Ширина боковой панели' });
        await fillPreferenceStorage(page);
        diagnostics.expectConsoleError('preference_write_refused QuotaExceededError');
        if (second) await separator.press('ArrowRight');

        await separator.press('ArrowRight');

        await expect(separator).toHaveAttribute('aria-valuenow', second ? '240' : '224');
        expect(await page.evaluate((): string | null => localStorage.getItem('ovc.sidebarWidth'))).toBeNull();
      },
    );
  }
  test('with a 200 px sidebar the account menu opens fully and the sidebar does not scroll sideways', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '200');
    await page.goto('/today');

    await page.getByRole('button', { name: /Меню аккаунта/ }).click();

    await expect(page.locator('[data-account-menu]')).toBeInViewport();
    expect(
      await page
        .locator('[data-frame-scroll]')
        .evaluate((element): boolean => element.scrollWidth === element.clientWidth),
    ).toBe(true);
    expect((await page.locator('[data-account-menu]').boundingBox())?.width).toBe(224);
  });
  test('with a 200 px sidebar a click on Settings where it overlaps the sidebar separator opens Settings, not the width menu', async ({
    page,
    tutor,
  }): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await page.goto('/favicon.svg');
    await seedPanelWidths(page, '200');
    await page.goto('/today');
    await page.getByRole('button', { name: /Меню аккаунта/ }).click();
    const separatorBox = await page.getByRole('separator', { name: 'Ширина боковой панели' }).boundingBox();
    const itemBox = await page.locator('[data-account-menu]').getByRole('link', { name: 'Настройки' }).boundingBox();
    if (separatorBox === null || itemBox === null)
      throw new Error('the account menu or the separator has no layout box');

    await page.mouse.click(separatorBox.x + separatorBox.width / 2, itemBox.y + itemBox.height / 2);

    await expect(page).toHaveURL('/settings/profile');
    await expect(page.getByRole('group', { name: 'Ширина боковой панели' })).toHaveCount(0);
  });
  test('on Messages with a conversation open, narrowing from 1440 to 800 px moves focus from the sidebar separator to Show sidebar', async ({
    page,
    deployment,
  }): Promise<void> => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик');
    const channel = await channelOf(deployment, tutor, '/students/' + cardId);
    await signInThroughTheApi(page, tutor);
    await page.goto('/messages/' + channel);
    await page.getByRole('textbox', { name: 'Сообщение', exact: true }).waitFor();
    await page.getByRole('separator', { name: 'Ширина боковой панели' }).focus();

    await page.setViewportSize({ width: 800, height: 900 });

    await expect(page.getByRole('button', { name: 'Показать боковую панель', exact: true })).toBeFocused();
  });
});

const computer = { width: 1440, height: 900 } as const;
const smallComputer = { width: 1024, height: 768 } as const;
const phone = { width: 360, height: 780 } as const;
const markup = '<img src=x onerror="document.title=1"><b>Bold</b>';

test('the Teaching blocked-students table keeps Unblock on one line at 1024 px', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор');
  await seedBlockedStudent(deployment, tutor, 'Заблокированный ученик');
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize(smallComputer);

  await page.goto('/settings/teaching');

  const button = page.getByRole('button', { name: 'Разблокировать: Заблокированный ученик', exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  expect(await visibleLabelLines(button)).toBe(1);
  expect(await scrollsSideways(page)).toBe(false);
});

test('the Teaching blocked-students table keeps Unblock on one line at 360 px without sideways scrolling', async ({
  page,
  deployment,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор');
  await seedBlockedStudent(deployment, tutor, 'Заблокированный ученик');
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize(phone);

  await page.goto('/settings/teaching');

  const button = page.getByRole('button', { name: 'Разблокировать: Заблокированный ученик', exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  expect(await visibleLabelLines(button)).toBe(1);
  expect(await scrollsSideways(page)).toBe(false);
});

test('the Homework tabs stay in one row at 360 px with the current tab in view and no sideways page scrolling', async ({
  page,
  deployment,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор');
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize(phone);

  await page.goto('/homework/review');

  const tabs = page.getByRole('navigation', { name: 'Задания', exact: true }).getByRole('link');
  await expect(tabs).toHaveCount(4);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const tops = await tabs.evaluateAll((links) => links.map((link) => Math.round(link.getBoundingClientRect().top)));
  expect(new Set(tops).size).toBe(1);
  await expect(tabs.filter({ hasText: 'На проверке' })).toBeInViewport({ ratio: 0.99 });
  expect(await scrollsSideways(page)).toBe(false);
});

test('the My data export row keeps its action on one line at 1024 px', async ({ page, deployment }) => {
  const tutor = await seedVerifiedUser(deployment, 'Репетитор');
  await signInThroughTheApi(page, tutor);
  await page.setViewportSize(smallComputer);

  await page.goto('/settings/data');

  const button = page.getByRole('button', { name: 'Запросить выгрузку', exact: true });
  await expect(button).toBeVisible();
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  expect(await visibleLabelLines(button)).toBe(1);
  expect(await scrollsSideways(page)).toBe(false);
});

interface Box {
  readonly top: number;
  readonly bottom: number;
  readonly centre: number;
}

async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return { top: box.y, bottom: box.y + box.height, centre: box.y + box.height / 2 };
}

async function scrollsSideways(page: Page): Promise<boolean> {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

const otherWidths = [
  { width: 320, height: 640 },
  { width: 780, height: 360 },
] as const;

async function frameFollowsWidth(page: Page): Promise<boolean> {
  return page.evaluate(
    async () =>
      new Promise<boolean>((resolve) => {
        requestAnimationFrame(() => {
          const signedIn = document.querySelector('[data-frame-only]') !== null;
          const showSidebar = document.querySelector('button[data-frame-only][aria-expanded]') !== null;
          resolve(!signedIn || showSidebar === window.innerWidth >= 768);
        });
      }),
  );
}

const apiReadsInFlight = new WeakMap<Page, DocumentReads<Request>>();

function documentRequest(page: Page, request: Request): boolean {
  return request.isNavigationRequest() && request.frame() === page.mainFrame();
}

function trackedApiReads(page: Page): DocumentReads<Request> {
  const known = apiReadsInFlight.get(page);
  if (known !== undefined) {
    return known;
  }
  const reads = new DocumentReads<Request>();
  page.on('request', (request) => {
    if (documentRequest(page, request)) {
      reads.documentRequestStarted(request);
      return;
    }
    const { pathname } = new URL(request.url());
    if (pathname.startsWith('/api/')) {
      reads.started(
        request,
        `${request.method()} ${redactPath(pathname)}`,
        redactPath(new URL(page.url()).pathname),
        Date.now(),
      );
    }
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      reads.mainFrameNavigated();
    }
  });
  page.on('response', (response) => {
    reads.answered(response.request(), response.status());
  });
  page.on('requestfinished', (request) => {
    reads.documentRequestEnded(request);
    reads.ended(request);
  });
  page.on('requestfailed', (request) => {
    reads.documentRequestEnded(request);
    reads.ended(request);
  });
  apiReadsInFlight.set(page, reads);
  return reads;
}

async function resizeTo(page: Page, size: { readonly width: number; readonly height: number }): Promise<void> {
  const reads = trackedApiReads(page);
  await page.setViewportSize(size);
  await expect.poll(async () => frameFollowsWidth(page)).toBe(true);
  await pageLoaded(page);
  await expect.poll(() => reads.pending(Date.now())).toEqual([]);
}

async function widthsScrollingSideways(page: Page, path: string, ready: (page: Page) => Locator): Promise<string[]> {
  const previous = page.viewportSize() ?? phone;
  const sideways: string[] = [];
  trackedApiReads(page);
  for (const size of otherWidths) {
    await resizeTo(page, size);
    if (await scrollsSideways(page)) {
      sideways.push(`${path} at ${String(size.width)} px`);
    }
  }
  await resizeTo(page, previous);
  await ready(page).waitFor();
  return sideways;
}

const longWord = 'Длиннаягруппаизшестидесятибуквбезединогопробеладлятесташирин';

async function tutorWithStudentInGroup(
  deployment: Deployment,
  name = 'Vera Student',
  tutorName = 'Tutor',
): Promise<{ readonly tutor: TestAccount; readonly student: TestAccount }> {
  const tutor = await seedVerifiedUser(deployment, tutorName, 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, name, 'en');
  await createGroup(deployment, tutor, name === 'Vera Student' ? 'Evening group' : name, [cardId]);
  return { tutor, student };
}

const tutorPages = [
  { path: '/students', table: 'Active' },
  { path: '/groups', table: 'Groups' },
] as const;

async function firstRowOf(page: Page, table: string): Promise<{ readonly text: string; readonly injected: number }> {
  const row = tableRows(page, table).first();
  await row.waitFor();
  return { text: (await row.textContent()) ?? '', injected: await row.locator('img, b').count() };
}

async function openAt(
  page: Page,
  size: { readonly width: number; readonly height: number },
  path: string,
  content: 'table' | 'heading' = 'table',
): Promise<void> {
  await page.setViewportSize(size);
  await page.goto(path);
  await page
    .locator(content === 'table' ? 'main table > tbody > tr' : 'main article h1')
    .first()
    .waitFor();
  await pageLoaded(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

const settingsPaths = [
  '/settings/profile',
  '/settings/account',
  '/settings/notifications',
  '/settings/teaching',
  '/settings/data',
];

function settingsReady(page: Page): Locator {
  return page.locator('main [data-settings-value], main form, main [role="switch"]').first();
}

function firstTableRow(page: Page): Locator {
  return page.locator('main table > tbody > tr').first();
}

type LayoutFacts = Readonly<Record<string, boolean>>;

interface SweptPage {
  readonly path: string;
  readonly ready: (page: Page) => Locator;
  readonly measure?: (page: Page) => Promise<LayoutFacts>;
  readonly table?: string;
}

async function pagesScrollingSideways(
  page: Page,
  pages: readonly SweptPage[],
  measured: Record<string, boolean> = {},
): Promise<string[]> {
  trackedApiReads(page);
  await page.setViewportSize(phone);
  const sideways: string[] = [];
  for (const { path, ready, measure } of pages) {
    await page.goto(path);
    await ready(page).waitFor();
    await pageLoaded(page);
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (await scrollsSideways(page)) {
      sideways.push(path);
    }
    Object.assign(measured, (await measure?.(page)) ?? {});
    sideways.push(...(await widthsScrollingSideways(page, path, ready)));
  }
  return sideways;
}

function allTrue(facts: LayoutFacts): LayoutFacts {
  return Object.fromEntries(Object.keys(facts).map((fact) => [fact, true]));
}

async function sizeOf(locator: Locator): Promise<{ readonly width: number; readonly height: number }> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return { width: box.width, height: box.height };
}

async function atFullWidth(control: Locator, column: Locator): Promise<boolean> {
  return Math.abs((await sizeOf(control)).width - (await sizeOf(column)).width) <= 1;
}

async function isTarget(control: Locator): Promise<boolean> {
  const size = await sizeOf(control);
  return size.width >= 44 && size.height >= 44;
}

async function allAtLeast44High(controls: Locator): Promise<boolean> {
  const heights = await Promise.all((await controls.all()).map(async (control) => (await sizeOf(control)).height));
  return heights.length > 0 && heights.every((height) => height >= 44);
}

async function bothAtLeast44High(controls: Locator): Promise<boolean> {
  return (await controls.count()) === 2 && allAtLeast44High(controls);
}

async function isBelow(lower: Locator, upper: Locator): Promise<boolean> {
  return (await boxOf(lower)).top >= (await boxOf(upper)).bottom - 0.5;
}

interface Rect {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

async function rectOf(locator: Locator): Promise<Rect> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no layout box');
  }
  return { left: box.x, top: box.y, right: box.x + box.width, bottom: box.y + box.height };
}

function liesInside(inner: Rect, outer: Rect): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.bottom <= outer.bottom + 0.5
  );
}

function intersects(first: Rect, second: Rect): boolean {
  return (
    first.left < second.right - 0.5 &&
    second.left < first.right - 0.5 &&
    first.top < second.bottom - 0.5 &&
    second.top < first.bottom - 0.5
  );
}

async function messagesLinkFacts(page: Page, table: string, label: string): Promise<LayoutFacts> {
  const row = tableRows(page, table).first();
  const cell = row.getByRole('cell').last();
  const link = await rectOf(cell.getByRole('link', { name: /^Message tutor/ }));
  const profile = await rectOf(row.getByRole('rowheader'));
  return {
    [`My tutors: ${label}, the Messages link lies inside its cell`]: liesInside(link, await rectOf(cell)),
    [`My tutors: ${label}, the Messages link stays clear of the profile`]: !intersects(link, profile),
  };
}

const widestSidebar = '320';
const tablet = { width: 768, height: 1024 } as const;

async function myTutorsMessagesLinkFactsAtWiderWidths(page: Page): Promise<LayoutFacts> {
  await page.evaluate(() => {
    globalThis.localStorage.setItem('ovc.sidebar', 'shown');
  });
  await seedPanelWidths(page, widestSidebar);
  await page.reload();
  await tableRows(page, 'Past tutors').first().waitFor();
  await page.setViewportSize(savedWindow);
  await page.locator(`[role="separator"][aria-valuenow="${widestSidebar}"]`).waitFor();
  await pageLoaded(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  const atSidebarDesktop = {
    ...(await messagesLinkFacts(page, 'Tutors', 'at 1280 px with a 320 px sidebar, current tutors')),
    ...(await messagesLinkFacts(page, 'Past tutors', 'at 1280 px with a 320 px sidebar, past tutors')),
  };
  await resizeTo(page, tablet);
  const atTablet = {
    ...(await messagesLinkFacts(page, 'Tutors', 'at 768 px, current tutors')),
    ...(await messagesLinkFacts(page, 'Past tutors', 'at 768 px, past tutors')),
  };
  await resizeTo(page, phone);
  return { ...atSidebarDesktop, ...atTablet };
}

function pageColumn(page: Page): Locator {
  return page.locator('main article').first();
}

async function studentSettingsFacts(page: Page): Promise<LayoutFacts> {
  const path = new URL(page.url()).pathname;
  const row = page.locator('main [data-settings-value]').first();
  return {
    [`${path}: every section link is 44 px high`]: await allAtLeast44High(
      page.getByRole('navigation', { name: 'Settings sections' }).getByRole('link'),
    ),
    ...(path === '/settings/notifications'
      ? {}
      : {
          [`${path}: a row puts its control under its label`]: await isBelow(
            row,
            page.locator('main [data-settings-label]').first(),
          ),
        }),
  };
}

interface MarkupSweep {
  readonly sideways: readonly string[];
  readonly withoutMarkupText: readonly string[];
}

async function tableShowsMarkupAsText(page: Page, name: string): Promise<boolean> {
  const table = page.getByRole('table', { name });
  const markupRows = await table.locator('tbody > tr').filter({ hasText: markup }).count();
  return markupRows > 0 && (await table.locator('img, b').count()) === 0;
}

async function pagesSweptForMarkup(page: Page, pages: readonly SweptPage[]): Promise<MarkupSweep> {
  trackedApiReads(page);
  await page.setViewportSize(phone);
  const sideways: string[] = [];
  const withoutMarkupText: string[] = [];
  for (const { path, ready, table } of pages) {
    await page.goto(path);
    await ready(page).waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (await scrollsSideways(page)) {
      sideways.push(path);
    }
    sideways.push(...(await widthsScrollingSideways(page, path, ready)));
    const main = page.getByRole('main');
    if (!((await main.textContent()) ?? '').includes(markup) || (await main.locator('img, b').count()) > 0) {
      withoutMarkupText.push(path);
    }
    if (table !== undefined && !(await tableShowsMarkupAsText(page, table))) {
      withoutMarkupText.push(`${path} table ${table}`);
    }
    if ((await page.title()) === '1') {
      withoutMarkupText.push(`${path} title`);
    }
  }
  return { sideways, withoutMarkupText };
}

interface TutorPagesSeed {
  readonly tutor: TestAccount;
  readonly markupCardId: string;
  readonly groupId: string;
  readonly lessonId: string;
  readonly now: number;
}

async function tutorPagesWithLongAndMarkupNames(deployment: Deployment, control: TestControl): Promise<TutorPagesSeed> {
  const now = await control.now();
  const zone = daytimeZone(now);
  const tutor = await seedVerifiedUser(deployment, longWord, 'en');
  await setTimezone(deployment, tutor, zone);
  const long = await seedActiveStudent(deployment, tutor, longWord, 'en');
  const marked = await seedActiveStudent(deployment, tutor, markup, 'en');
  const groupId = await createGroup(deployment, tutor, longWord, [long.cardId, marked.cardId]);
  const markupGroupId = await createGroup(deployment, tutor, markup, [marked.cardId]);
  const soon = now + 10 * 60_000;
  const later = now + 60 * 60_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    group_id: markupGroupId,
    title: longWord,
    date: localDate(soon, zone),
    start: localClock(soon, zone),
    duration_minutes: 45,
  });
  await scheduleLessonsWithIds(deployment, tutor, {
    relationship_id: long.cardId,
    title: markup,
    date: localDate(later, zone),
    start: localClock(later, zone),
    duration_minutes: 45,
  });
  if (lesson === undefined) {
    throw new Error('no lesson was scheduled');
  }
  return { tutor, markupCardId: marked.cardId, groupId, lessonId: lesson.id, now };
}

async function studentWithCancelledGroupLesson(deployment: Deployment, control: TestControl): Promise<TestAccount> {
  const now = await control.now();
  const zone = daytimeZone(now);
  const tutor = await seedVerifiedUser(deployment, longWord, 'en');
  await setTimezone(deployment, tutor, zone);
  const { student, cardId } = await seedActiveStudent(deployment, tutor, longWord, 'en');
  const groupId = await createGroup(deployment, tutor, longWord, [cardId]);
  const later = now + 60 * 60_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    group_id: groupId,
    title: longWord,
    date: localDate(later, zone),
    start: localClock(later, zone),
    duration_minutes: 45,
  });
  if (lesson === undefined) {
    throw new Error('no lesson was scheduled');
  }
  await cancelThisLesson(deployment, tutor, lesson.id);
  return student;
}

test.describe('the 360 px sweeps', () => {
  test('the tutor’s frame group: Recent updates does not scroll sideways and shows a name with markup as text', async ({
    page,
    deployment,
  }) => {
    const { tutor } = await tutorWithStudentInGroup(deployment, longWord, longWord);
    await seedActiveStudent(deployment, tutor, markup, 'en');
    await signInThroughTheApi(page, tutor);

    const sideways = await pagesScrollingSideways(page, [
      {
        path: '/today',
        ready: (page): Locator => page.getByRole('region', { name: 'Recent updates' }).getByRole('listitem').first(),
      },
    ]);

    expect(sideways).toEqual([]);
    const table = page.getByRole('region', { name: 'Recent updates' });
    await expect(table).toContainText(markup);
    await expect(table.getByRole('listitem').filter({ hasText: markup })).not.toHaveCount(0);
    await expect(table.locator('img, b')).toHaveCount(0);
    await expect(page).not.toHaveTitle('1');
  });

  test('the tutor’s pages group: Today, Schedule, Lesson, Students, the card, Groups, the group page and Settings do not scroll sideways and show names and titles with markup as text', async ({
    page,
    deployment,
    control,
  }) => {
    const seeded = await tutorPagesWithLongAndMarkupNames(deployment, control);
    await page.clock.install({ time: seeded.now });
    await signInThroughTheApi(page, seeded.tutor);
    const markupPages = [
      {
        path: '/today',
        ready: (shown: Page): Locator =>
          shown.getByRole('list', { name: 'Today', exact: true }).getByRole('link').first(),
      },
      { path: '/schedule', ready: (shown: Page): Locator => shown.locator('main a[href^="/lessons/"]').first() },
      { path: `/lessons/${seeded.lessonId}`, ready: headingNamed(longWord) },
      { path: '/students', ready: firstTableRow, table: 'Active' },
      { path: `/students/${seeded.markupCardId}`, ready: headingNamed(markup) },
      { path: '/groups', ready: firstTableRow, table: 'Groups' },
      { path: `/groups/${seeded.groupId}`, ready: headingNamed(longWord) },
    ];

    const swept = await pagesSweptForMarkup(page, markupPages);
    const settingsSideways = await pagesScrollingSideways(
      page,
      settingsPaths.map((path) => ({ path, ready: settingsReady })),
    );

    expect(swept.sideways).toEqual([]);
    expect(swept.withoutMarkupText).toEqual([]);
    expect(settingsSideways).toEqual([]);
    await expect(page).not.toHaveTitle('1');
  });

  test('the student’s frame group: Home does not scroll sideways with a long cancelled lesson title', async ({
    page,
    deployment,
    control,
  }) => {
    const student = await studentWithCancelledGroupLesson(deployment, control);
    await signInThroughTheApi(page, student);

    const sideways = await pagesScrollingSideways(page, [
      {
        path: '/home',
        ready: (page): Locator => page.getByRole('region', { name: 'Next seven days' }).getByRole('listitem').first(),
      },
    ]);

    expect(sideways).toEqual([]);
    await expect(page.getByRole('region', { name: 'Next seven days' })).toContainText(longWord);
  });

  test('the student’s pages group: Home, Schedule, My tutors, Keep or drop and Settings do not scroll sideways and keep their phone layout', async ({
    page,
    deployment,
  }) => {
    const { student } = await tutorWithStudentInGroup(deployment, longWord, longWord);
    const secondTutor = await seedVerifiedUser(deployment, longWord, 'en');
    const secondCard = await createCard(deployment, secondTutor, longWord, student.email);
    await acceptSignedIn(deployment, student, secondCard.link);
    const pastTutor = await seedVerifiedUser(deployment, longWord, 'en');
    const pastCard = await createCard(deployment, pastTutor, longWord, student.email);
    await acceptSignedIn(deployment, student, pastCard.link);
    await endRelationship(deployment, pastTutor, pastCard.id);
    await signInThroughTheApi(page, student);
    const measured: Record<string, boolean> = {};

    const sideways = await pagesScrollingSideways(
      page,
      [
        {
          path: '/home',
          ready: (shown: Page): Locator =>
            shown.getByRole('main').getByRole('heading', { level: 2, name: 'My tutors' }),
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Home: the side column follows the main column': await isBelow(
              shown.locator('[data-column="aside"]'),
              shown.locator('[data-column="main"]'),
            ),
            'Home: the tutor filter is at the full width': await atFullWidth(
              shown.getByRole('group', { name: 'Tutor' }),
              pageColumn(shown),
            ),
            'Home: a tutor’s Messages link is a 44 px target': await isTarget(
              shown.locator('[data-column="aside"]').getByRole('link', { name: 'Messages', exact: true }).first(),
            ),
          }),
        },
        {
          path: '/schedule',
          ready: (shown: Page): Locator => shown.getByLabel('Tutor', { exact: true }),
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Schedule: the tutor filter is at the full width': await atFullWidth(
              shown.getByLabel('Tutor', { exact: true }),
              pageColumn(shown),
            ),
            'Schedule: the tutor filter follows the toolbar': await isBelow(
              shown.getByLabel('Tutor', { exact: true }),
              shown.getByRole('group', { name: 'Calendar view' }),
            ),
          }),
        },
        { path: '/reclaim', ready: (shown: Page): Locator => shown.getByText('Nothing is waiting for your choice.') },
        ...['/settings/profile', '/settings/account', '/settings/notifications'].map((path): SweptPage => ({
          path,
          ready: settingsReady,
          measure: studentSettingsFacts,
        })),
        {
          path: '/tutors',
          ready: firstTableRow,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'My tutors: Message is a 44 px target': await isTarget(
              firstTableRow(shown).getByRole('link', { name: /^Message tutor/ }),
            ),
            'My tutors: the row menu is a 44 px target': await isTarget(
              firstTableRow(shown).getByRole('button', { name: /^More actions for/ }),
            ),
            'My tutors: Message sits with the current tutor actions': await firstTableRow(shown)
              .getByRole('cell')
              .last()
              .getByRole('link', { name: /^Message tutor/ })
              .isVisible(),
            'My tutors: Message sits under a past tutor’s name': await tableRows(shown, 'Past tutors')
              .first()
              .getByRole('rowheader')
              .getByRole('link', { name: /^Message tutor/ })
              .isVisible(),
            'My tutors: Send request is at the full width of its field': await atFullWidth(
              shown.getByRole('button', { name: 'Send request' }),
              shown.getByRole('textbox', { name: 'Tutor code', exact: true }),
            ),
            ...(await myTutorsMessagesLinkFactsAtWiderWidths(shown)),
          }),
        },
      ],
      measured,
    );

    expect(sideways).toEqual([]);
    expect(measured).toEqual(allTrue(measured));
    expect(Object.keys(measured)).toHaveLength(23);
    const main = await boxOf(page.locator('[data-column="main"]'));
    const aside = await boxOf(page.locator('[data-column="aside"]'));
    expect(aside.top).toBeGreaterThanOrEqual(main.bottom);
  });

  test('the public pages group: Welcome, Sign in, Sign up and the token pages do not scroll sideways and keep their phone layout', async ({
    page,
  }) => {
    const heading = (shown: Page): Locator => shown.locator('main article h1');
    const measured: Record<string, boolean> = {};

    const sideways = await pagesScrollingSideways(
      page,
      [
        {
          path: '/',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Welcome: Create an account is 44 px high': await allAtLeast44High(
              shown.getByRole('link', { name: 'Create an account', exact: true }),
            ),
          }),
        },
        {
          path: '/login',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Sign in: Sign in is at the full width': await atFullWidth(
              shown.getByRole('button', { name: 'Sign in', exact: true }),
              shown.getByLabel('Email'),
            ),
            'Sign in: Forgot password and Sign up are 44 px high': await bothAtLeast44High(
              shown.getByRole('main').getByRole('link', { name: /^(Forgot password\?|Sign up)$/ }),
            ),
          }),
        },
        {
          path: '/signup',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => {
            const choices = shown.getByRole('navigation', { name: 'Who you are' }).getByRole('link');
            return {
              'Sign up: I teach is at the full width': await atFullWidth(choices.first(), pageColumn(shown)),
              'Sign up: I study is at the full width': await atFullWidth(choices.nth(1), pageColumn(shown)),
              'Sign up: I study follows I teach': await isBelow(choices.nth(1), choices.first()),
            };
          },
        },
        { path: '/signup/tutor', ready: heading },
        {
          path: '/signup/student',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => {
            const fields = shown.getByRole('main').locator('input:not([type="checkbox"])');
            return {
              'Sign up as a student: the tutor code comes first':
                (await fields.first().getAttribute('name')) === 'tutor_code',
              'Sign up as a student: the consent checkbox has a 44 px target': await allAtLeast44High(
                shown.getByRole('main').locator('label:has(input[type="checkbox"])'),
              ),
              'Sign up as a student: Sign up is at the full width': await atFullWidth(
                shown.getByRole('button', { name: 'Sign up' }),
                fields.first(),
              ),
            };
          },
        },
        {
          path: '/forgot-password',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Forgot password: Send link is at the full width': await atFullWidth(
              shown.getByRole('button', { name: 'Send link' }),
              pageColumn(shown),
            ),
            'Forgot password: Back to sign-in is a 44 px target in the page header': await isTarget(
              shown.getByRole('main').locator('header').getByRole('link', { name: 'Back to sign-in' }),
            ),
          }),
        },
        {
          path: '/verify-email',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Confirmation without a link: its next step is at the full width': await atFullWidth(
              shown.getByRole('main').getByRole('link', { name: 'Sign in', exact: true }),
              pageColumn(shown),
            ),
          }),
        },
        {
          path: '/reset-password',
          ready: heading,
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            'Reset without a link: its next step is at the full width': await atFullWidth(
              shown.getByRole('main').getByRole('link', { name: 'Request a new link' }),
              pageColumn(shown),
            ),
          }),
        },
        { path: '/invite', ready: heading },
        { path: '/unsubscribe', ready: heading },
      ],
      measured,
    );

    expect(sideways).toEqual([]);
    expect(measured).toEqual(allTrue(measured));
    expect(Object.keys(measured)).toHaveLength(13);
  });
});

interface HomeworkScene {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly templateId: string;
  readonly issueId: string;
  readonly checkedIssueId: string;
  readonly submittedId: string;
  readonly toDoId: string;
  readonly checkedId: string;
}

const checkedTitle = 'Checked work';
const toDoTitle = 'Work to do';
const otherTutorsTitle = 'Other tutor’s work';

async function homeworkScene(deployment: Deployment, studentLanguage: 'ru' | 'en'): Promise<HomeworkScene> {
  const tutor = await seedVerifiedUser(deployment, longWord, 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, longWord, studentLanguage);
  const classmate = await seedActiveStudent(deployment, tutor, markup, studentLanguage);
  const audience = { group_id: await createGroup(deployment, tutor, markup, [cardId, classmate.cardId]) };
  const templateId = await createPastSimpleTemplate(deployment, tutor);
  const issueId = await issueThroughTheApi(deployment, tutor, templateId, audience);
  const issued = new Map<string, string>();
  for (const title of [markup, checkedTitle, toDoTitle]) {
    const other = await createPastSimpleTemplate(deployment, tutor, { texts: { ...pastSimple, title } });
    issued.set(title, await issueThroughTheApi(deployment, tutor, other, audience));
  }
  const checkedIssueId = issued.get(checkedTitle);
  if (checkedIssueId === undefined) {
    throw new Error('the checked work was not issued');
  }
  const work = await studentWork(deployment, student, 'todo');
  const idOf = (title: string): string => {
    const found = work.find((item) => item.title === title);
    if (found === undefined) {
      throw new Error('the seeded work is missing');
    }
    return found.submissionId;
  };
  const submittedId = idOf(pastSimple.title);
  const checkedId = idOf(checkedTitle);
  await answerTextAndSubmit(deployment, student, submittedId, 'went');
  await saveReviewDraft(deployment, tutor, submittedId, 'Draft notes.', []);
  await answerTextAndSubmit(deployment, student, checkedId, 'went');
  const classmateWork = await studentWork(deployment, classmate.student, 'todo');
  const classmateSubmission = classmateWork.find((item) => item.title === pastSimple.title);
  if (classmateSubmission === undefined) {
    throw new Error('the classmate’s seeded work is missing');
  }
  await answerTextAndSubmit(deployment, classmate.student, classmateSubmission.submissionId, 'went');
  const otherTutor = await seedVerifiedUser(deployment, markup, 'en');
  const otherCard = await createCard(deployment, otherTutor, longWord, student.email);
  await acceptSignedIn(deployment, student, otherCard.link);
  const otherTemplate = await createPastSimpleTemplate(deployment, otherTutor, {
    texts: { ...pastSimple, title: otherTutorsTitle },
  });
  await issueThroughTheApi(deployment, otherTutor, otherTemplate, { relationship_id: otherCard.id });
  const [, , fileQuestion] = await questionIds(deployment, student, checkedId);
  if (fileQuestion === undefined) {
    throw new Error('the seeded work has no file question');
  }
  await publishReview(deployment, tutor, checkedId, 'check', markup, [
    { questionId: fileQuestion, points: 5, comment: markup },
  ]);
  return { tutor, student, templateId, issueId, checkedIssueId, submittedId, toDoId: idOf(toDoTitle), checkedId };
}

interface HomeworkSweep {
  readonly sideways: readonly string[];
  readonly wideTables: readonly string[];
  readonly texts: readonly string[];
  readonly fullWidthButtons: readonly (readonly string[])[];
  readonly rowHeaders: readonly (readonly string[])[];
  readonly rowMenus: number;
  readonly smallRowMenus: number;
  readonly injected: number;
}

const columnInset = 64;

async function fullWidthButtonsOf(page: Page): Promise<string[]> {
  return page.evaluate((inset) => {
    const main = document.querySelector('main');
    if (main === null) {
      throw new Error('the page has no main element');
    }
    const limit = main.getBoundingClientRect().width - inset;
    return Array.from(main.querySelectorAll('button'))
      .filter((button) => button.getBoundingClientRect().width >= limit)
      .map((button) => button.textContent.trim());
  }, columnInset);
}

async function rowHeadersOf(page: Page): Promise<string[]> {
  return page.locator('main tbody th').allInnerTexts();
}

async function smallRowMenusOf(page: Page): Promise<number> {
  return page.evaluate(
    () =>
      Array.from(document.querySelectorAll('main tbody button[aria-expanded]')).filter((button) => {
        const box = button.getBoundingClientRect();
        return Math.min(box.width, box.height) < 44;
      }).length,
  );
}

async function overflowingElements(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const limit = document.documentElement.clientWidth;
    const overflowing = Array.from(document.querySelectorAll('body *')).filter(
      (element) => element.getBoundingClientRect().right > limit + 0.5,
    );
    return overflowing
      .filter((element) => !overflowing.some((other) => other !== element && element.contains(other)))
      .map(
        (element) =>
          `${element.tagName.toLowerCase()}[${(element.getAttribute('class') ?? '').slice(0, 80)}]${element.closest('[role="group"]') === null ? '' : ' in a group'}`,
      );
  });
}

async function sweepHomeworkPages(page: Page, pages: readonly SweptPage[]): Promise<HomeworkSweep> {
  trackedApiReads(page);
  await page.setViewportSize(phone);
  const sideways: string[] = [];
  const wideTables: string[] = [];
  const texts: string[] = [];
  const fullWidthButtons: string[][] = [];
  const rowHeaders: string[][] = [];
  let rowMenus = 0;
  let smallRowMenus = 0;
  let injected = 0;
  for (const { path, ready } of pages) {
    await page.goto(path);
    await ready(page).waitFor();
    await page.evaluate(async () => {
      await document.fonts.ready;
    });
    if (await scrollsSideways(page)) {
      sideways.push(`${path}: ${(await overflowingElements(page)).join(', ')}`);
    }
    const widest = await page.evaluate(() =>
      Math.max(
        0,
        ...Array.from(document.querySelectorAll('main table')).map(
          (table) =>
            Array.from(table.querySelectorAll('thead th')).filter(
              (header) => getComputedStyle(header).display !== 'none',
            ).length,
        ),
      ),
    );
    if (widest > 2) {
      wideTables.push(path);
    }
    texts.push(await page.locator('main').innerText());
    fullWidthButtons.push(await fullWidthButtonsOf(page));
    rowHeaders.push(await rowHeadersOf(page));
    rowMenus += await page.locator('main tbody button[aria-expanded]').count();
    smallRowMenus += await smallRowMenusOf(page);
    injected += await page.locator('main').locator('img, b').count();
    sideways.push(...(await widthsScrollingSideways(page, path, ready)));
  }
  return { sideways, wideTables, texts, fullWidthButtons, rowHeaders, rowMenus, smallRowMenus, injected };
}

function titleFieldOf(page: Page): Locator {
  return page.getByRole('textbox', { name: 'Title', exact: true });
}

function markCheckedOf(page: Page): Locator {
  return page.getByRole('button', { name: 'Mark checked', exact: true });
}

function headingNamed(name: string): (page: Page) => Locator {
  return (shown) => shown.getByRole('heading', { level: 1, name, exact: true });
}

test.describe('the 360 px sweeps of the homework pages', () => {
  test('the tutor’s homework group: Library, Builder, Issued, the issue page, the review queue and the review keep two columns at most, do not scroll sideways and show a title with markup as text', async ({
    page,
    deployment,
  }) => {
    const scene = await homeworkScene(deployment, 'en');
    await signInThroughTheApi(page, scene.tutor);

    const swept = await sweepHomeworkPages(page, [
      {
        path: `/homework/templates/${scene.templateId}`,
        ready: titleFieldOf,
      },
      { path: '/homework/issued', ready: firstTableRow },
      { path: `/homework/issued/${scene.checkedIssueId}`, ready: firstTableRow },
      { path: '/homework/review', ready: firstTableRow },
      {
        path: `/homework/review/${scene.submittedId}`,
        ready: markCheckedOf,
      },
      { path: '/homework/library', ready: firstTableRow },
    ]);

    expect(swept.sideways).toEqual([]);
    expect(swept.wideTables).toEqual([]);
    expect([1, 2, 3, 5].map((index) => swept.texts[index]?.includes(markup))).toEqual([true, true, true, true]);
    expect(swept.texts[0]).toContain(pastSimple.title);
    expect(swept.injected).toBe(0);
    await expect(page).not.toHaveTitle('1');
    const [, issuedList, issuePage, queue, , library] = swept.texts;
    expect(issuedList).toMatch(/\d\/2 submitted/);
    expect(issuePage).toMatch(/\d+ of 10/);
    expect(queue).toContain(pastSimple.title);
    const draftedRow = swept.rowHeaders[3]?.find((header) => header.includes(longWord));
    expect(draftedRow).toContain('Review in progress');
    expect(draftedRow).toMatch(/\d{1,2}:\d{2}/);
    expect(library).toContain('3 questions');
    expect(library).toContain('Ready');
    expect(swept.fullWidthButtons[4]).toEqual(
      expect.arrayContaining(['Attach corrected file', 'Save draft', 'Return for revision', 'Mark checked']),
    );
    expect(swept.rowMenus).toBeGreaterThan(0);
    expect(swept.smallRowMenus).toBe(0);
  });

  test('the student’s homework group in Russian and the dark theme: Homework, checked results and the assignment page keep two columns at most, do not scroll sideways, show no points and put Attach files and Submit at the full width', async ({
    page,
    deployment,
  }) => {
    const scene = await homeworkScene(deployment, 'ru');
    await page.emulateMedia({ colorScheme: 'dark' });
    await signInThroughTheApi(page, scene.student);

    const swept = await sweepHomeworkPages(page, [
      { path: '/homework', ready: firstTableRow },
      { path: '/homework?status=checked', ready: firstTableRow },
      { path: `/homework/${scene.checkedId}`, ready: headingNamed(checkedTitle) },
      { path: `/homework/${scene.toDoId}`, ready: headingNamed(toDoTitle) },
    ]);

    expect(swept.sideways).toEqual([]);
    expect(swept.wideTables).toEqual([]);
    const [toDoList, checkedList, checkedResult] = swept.texts;
    expect([toDoList, checkedList, checkedResult].flatMap((text) => scoreFormsIn(text ?? '', 'ru'))).toEqual([]);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const otherTutorsRow = swept.rowHeaders[0]?.find((header) => header.includes(otherTutorsTitle));
    expect(otherTutorsRow).toContain(markup);
    expect(otherTutorsRow).toContain('Нужно сделать');
    expect(checkedList).toContain('Проверено');
    expect(checkedResult).toContain(markup);
    expect(swept.injected).toBe(0);
    await expect(page).not.toHaveTitle('1');
    expect(swept.fullWidthButtons[3]).toEqual(expect.arrayContaining(['Прикрепить файлы', 'Сдать']));
  });
});

interface MessagesScene {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly direct: string;
  readonly group: string;
}

const lastHistoryLine = 'History message 8';

async function postMessage(deployment: Deployment, token: string, channel: string, body: string): Promise<void> {
  const sent = await callApi(deployment, token, 'POST', `/channels/${channel}/messages`, { body, attachment_ids: [] });
  if (sent.status !== 201) {
    throw new Error(`sending a seeded message answered ${String(sent.status)}`);
  }
}

async function messagesScene(deployment: Deployment, studentLanguage: 'ru' | 'en'): Promise<MessagesScene> {
  const tutor = await seedVerifiedUser(deployment, longWord, 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, longWord, studentLanguage);
  const groupId = await createGroup(deployment, tutor, markup, [cardId]);
  await createGroup(deployment, tutor, '\u202eInitial group', [cardId]);
  const direct = await channelOf(deployment, tutor, `/students/${cardId}`);
  const group = await channelOf(deployment, tutor, `/groups/${groupId}`);
  const tutorToken = await accessToken(deployment, tutor);
  const lines = Array.from({ length: 4 }, (_, line) => `Line ${String(line + 1)} of a long message`).join('\n');
  await postMessage(deployment, tutorToken, group, markup);
  await postMessage(deployment, tutorToken, direct, `${longWord}${longWord}`);
  await postMessage(deployment, tutorToken, direct, markup);
  for (let index = 1; index <= 8; index += 1) {
    await postMessage(deployment, tutorToken, direct, `${lines}\nHistory message ${String(index)}`);
  }
  return { tutor, student, direct, group };
}

interface ChatWords {
  readonly list: string;
  readonly back: string;
  readonly attach: string;
  readonly composer: string;
  readonly send: string;
  readonly history: string;
}

const chatWords: Readonly<Record<'ru' | 'en', ChatWords>> = {
  en: {
    list: 'Chats',
    back: 'Back to the list',
    attach: 'Attach files',
    composer: 'Message',
    send: 'Send',
    history: 'Messages',
  },
  ru: {
    list: 'Чаты',
    back: 'К списку чатов',
    attach: 'Прикрепить файлы',
    composer: 'Сообщение',
    send: 'Отправить',
    history: 'Сообщения',
  },
};

function historyOf(page: Page, words: ChatWords): Locator {
  return page.getByRole('list', { name: words.history, exact: true });
}

function chatListReady(words: ChatWords): (page: Page) => Locator {
  return (page: Page): Locator => page.getByRole('region', { name: words.list, exact: true }).getByRole('link').first();
}

function conversationReady(words: ChatWords, lastMessage: string): (page: Page) => Locator {
  return (page: Page): Locator => historyOf(page, words).getByRole('listitem').filter({ hasText: lastMessage });
}

function chatListFacts(words: ChatWords): (page: Page) => Promise<LayoutFacts> {
  return async (page: Page): Promise<LayoutFacts> => {
    const list = page.getByRole('region', { name: words.list, exact: true });
    return {
      'the list: the bottom bar is shown': (await page.locator('nav[data-frame-only]').count()) === 1,
      'the list: a group name and a preview with markup are text': (await list.getByText(markup).count()) === 2,
      'the list: rows fit and are at least 56 px high': await list
        .getByRole('link')
        .evaluateAll((rows) =>
          rows.every((row) => row.getBoundingClientRect().height >= 56 && row.scrollWidth <= row.clientWidth),
        ),
      'the list: a format character is removed only from the avatar': await list
        .getByRole('link')
        .filter({ hasText: '\u202eInitial group' })
        .evaluate(
          (row) =>
            row.querySelector('[aria-hidden="true"][dir="auto"]')?.textContent === 'I' &&
            row.textContent.includes('\u202eInitial group'),
        ),
      'the list: markup starts with a literal angle bracket in the avatar': await list
        .getByRole('link')
        .filter({ hasText: markup })
        .first()
        .evaluate((row) => row.querySelector('[aria-hidden="true"][dir="auto"]')?.textContent === '<'),
      'the list: no markup element is rendered': (await list.locator('img, b').count()) === 0,
    };
  };
}

function conversationFacts(
  words: ChatWords,
  name: 'direct' | 'group',
  lastMessage: string,
): (page: Page) => Promise<LayoutFacts> {
  return async (page: Page): Promise<LayoutFacts> => {
    const composer = await boxOf(page.getByRole('textbox', { name: words.composer, exact: true }));
    const shell = await boxOf(page.locator('[data-composer-shell]'));
    const latest = await boxOf(historyOf(page, words).getByRole('listitem').filter({ hasText: lastMessage }));
    const viewport = page.viewportSize()?.height ?? 0;
    return {
      [`${name}: no top bar and no bottom bar`]: (await page.locator('[data-frame-only]').count()) === 0,
      ...(name === 'group'
        ? {
            'group: the heading with markup is text': (
              (await page.getByRole('heading', { level: 2 }).textContent()) ?? ''
            ).includes(markup),
            'group: the header renders no markup element':
              (await page.locator('main section > div').first().locator('img, b').count()) === 0,
          }
        : {}),
      [`${name}: Back to the list is a 44 px target`]: await isTarget(
        page.getByRole('link', { name: words.back, exact: true }),
      ),
      [`${name}: attach is a 44 px target`]: await isTarget(page.getByRole('button', { name: words.attach })),
      [`${name}: the composer stays inside the window`]: shell.bottom <= viewport,
      [`${name}: the latest message is above the composer`]: latest.bottom <= composer.top && latest.top >= 0,
      [`${name}: the history does not scroll sideways`]: await historyOf(page, words).evaluate((list) => {
        let pane = list.parentElement;
        while (pane !== null && getComputedStyle(pane).overflowY !== 'auto') pane = pane.parentElement;
        return pane !== null && pane.scrollWidth <= pane.clientWidth;
      }),
      [`${name}: the window does not scroll`]: await page.evaluate(
        () => document.documentElement.scrollHeight <= document.documentElement.clientHeight,
      ),
    };
  };
}

async function shownAsText(page: Page, words: ChatWords): Promise<{ text: string; injected: number }> {
  const message = historyOf(page, words).getByRole('listitem').filter({ hasText: markup });
  return {
    text: (await message.textContent()) ?? '',
    injected: await historyOf(page, words).locator('img, b').count(),
  };
}

test.describe('the 360 px sweeps of Messages', () => {
  test('the tutor’s Messages group: the list and the conversations do not scroll sideways, the conversation hides the frame above a pinned composer, and a body with markup is text', async ({
    page,
    deployment,
  }) => {
    const scene = await messagesScene(deployment, 'en');
    const words = chatWords.en;
    await signInThroughTheApi(page, scene.tutor);
    const measured: Record<string, boolean> = {};

    const sideways = await pagesScrollingSideways(
      page,
      [
        { path: '/messages', ready: chatListReady(words), measure: chatListFacts(words) },
        {
          path: `/messages/${scene.direct}`,
          ready: conversationReady(words, lastHistoryLine),
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            ...(await conversationFacts(words, 'direct', lastHistoryLine)(shown)),
            'direct: Student card is 44 px high': await allAtLeast44High(
              shown.getByRole('link', { name: 'Student card', exact: true }),
            ),
            'direct: Chat actions is 44 px high': await allAtLeast44High(
              shown.getByRole('button', { name: 'Chat actions', exact: true }),
            ),
          }),
        },
        {
          path: `/messages/${scene.group}`,
          ready: conversationReady(words, markup),
          measure: async (shown: Page): Promise<LayoutFacts> => ({
            ...(await conversationFacts(words, 'group', markup)(shown)),
            'group: Group is 44 px high': await allAtLeast44High(
              shown.getByRole('link', { name: 'Group', exact: true }),
            ),
            'group: Chat actions is 44 px high': await allAtLeast44High(
              shown.getByRole('button', { name: 'Chat actions', exact: true }),
            ),
            'group: the members list is absent until Members is chosen':
              (await shown.getByRole('list', { name: 'Members', exact: true }).count()) === 0,
          }),
        },
      ],
      measured,
    );
    const group = await shownAsText(page, words);
    const chatActions = page.getByRole('button', { name: 'Chat actions', exact: true });
    await chatActions.click();
    await page.getByRole('button', { name: 'Members', exact: true }).click();
    await page.setViewportSize({ width: 1024, height: 780 });
    await page.getByRole('region', { name: words.list, exact: true }).waitFor();
    const chatActionsFocusedAfterWidening = await chatActions.evaluate((element) => element === document.activeElement);

    expect(sideways).toEqual([]);
    expect(measured).toEqual(allTrue(measured));
    expect(Object.keys(measured)).toHaveLength(27);
    expect(group.text).toContain(markup);
    expect(group.injected).toBe(0);
    await expect(page.getByRole('list', { name: 'Members', exact: true })).toContainText(longWord);
    expect(chatActionsFocusedAfterWidening).toBe(true);
    expect(
      await page
        .getByRole('region', { name: words.list, exact: true })
        .getByRole('link')
        .evaluateAll((rows) =>
          rows.every((row) => row.getBoundingClientRect().height >= 56 && row.scrollWidth <= row.clientWidth),
        ),
    ).toBe(true);
    await expect(page).not.toHaveTitle('1');
  });

  test('the student’s Messages group in Russian and the dark theme: the list and the conversations do not scroll sideways, the conversation hides the frame above a pinned composer, and a body with markup is text', async ({
    page,
    deployment,
  }) => {
    const scene = await messagesScene(deployment, 'ru');
    const words = chatWords.ru;
    await page.emulateMedia({ colorScheme: 'dark' });
    await signInThroughTheApi(page, scene.student);
    const measured: Record<string, boolean> = {};

    const sideways = await pagesScrollingSideways(
      page,
      [
        { path: '/messages', ready: chatListReady(words), measure: chatListFacts(words) },
        {
          path: `/messages/${scene.direct}`,
          ready: conversationReady(words, lastHistoryLine),
          measure: conversationFacts(words, 'direct', lastHistoryLine),
        },
        {
          path: `/messages/${scene.group}`,
          ready: conversationReady(words, markup),
          measure: conversationFacts(words, 'group', markup),
        },
      ],
      measured,
    );
    const group = await shownAsText(page, words);

    expect(sideways).toEqual([]);
    expect(measured).toEqual(allTrue(measured));
    expect(Object.keys(measured)).toHaveLength(22);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(group.text).toContain(markup);
    expect(group.injected).toBe(0);
    await expect(page).not.toHaveTitle('1');
  });
});

interface GridLesson {
  readonly title: string;
  readonly start: string;
  readonly minutes: number;
  readonly cancelled: boolean;
}

interface GridWeek {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly date: string;
}

async function gridWeek(
  deployment: Deployment,
  control: TestControl,
  lessons: readonly GridLesson[],
): Promise<GridWeek> {
  const tutor = await seedVerifiedUser(deployment, 'Grid Tutor', 'ru');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Grid Student', 'ru');
  await setTimezone(deployment, tutor, 'Europe/Moscow');
  await setTimezone(deployment, student, 'Europe/Moscow');
  const date = addDays(localDate(await control.now(), 'Europe/Moscow'), 8);
  for (const lesson of lessons) {
    const [scheduled] = await scheduleLessonsWithIds(deployment, tutor, {
      relationship_id: cardId,
      title: lesson.title,
      date,
      start: lesson.start,
      duration_minutes: lesson.minutes,
    });
    if (scheduled === undefined) throw new Error('a grid lesson was not scheduled');
    if (lesson.cancelled) await cancelThisLesson(deployment, tutor, scheduled.id);
  }
  return { tutor, student, date };
}

async function partInsideBlock(page: Page, title: string, part: string): Promise<boolean> {
  return page
    .getByRole('main')
    .locator('a[href^="/lessons/"]')
    .filter({ hasText: title })
    .evaluate((block, name) => {
      const inner = block.querySelector(`[data-part="${name}"]`);
      if (inner === null) return false;
      const outer = block.getBoundingClientRect();
      const box = inner.getBoundingClientRect();
      return (
        box.width > 0 &&
        box.height >= inner.scrollHeight - 0.5 &&
        box.left >= outer.left &&
        box.right <= outer.right &&
        box.top >= outer.top &&
        box.bottom <= outer.bottom
      );
    }, part);
}

test.describe('desktop layout', () => {
  test('Students shows its table columns in one row with the filters above them at 1440 × 900', async ({
    page,
    deployment,
  }) => {
    const { tutor } = await tutorWithStudentInGroup(deployment);
    await signInThroughTheApi(page, tutor);

    await openAt(page, computer, '/students');
    const table = page.getByRole('table', { name: 'Active', exact: true });
    await tableRows(page, 'Active').first().waitFor();

    const headerTops = await Promise.all(
      (await table.getByRole('columnheader').all()).map(async (header) => (await boxOf(header)).top),
    );
    expect(headerTops).toHaveLength(4);
    expect(Math.max(...headerTops) - Math.min(...headerTops)).toBeLessThanOrEqual(1);
    const tableTop = (await boxOf(table)).top;
    expect((await boxOf(page.getByRole('searchbox', { name: 'Name or email' }))).bottom).toBeLessThan(tableTop);
    expect((await boxOf(page.getByRole('combobox', { name: 'Group' }))).bottom).toBeLessThan(tableTop);
  });

  test('a page title is 28 px at 1440 × 900', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await signInThroughTheApi(page, tutor);

    await openAt(page, computer, '/students', 'heading');

    await expect(page.getByRole('heading', { level: 1, name: 'Students' })).toHaveCSS('font-size', '28px');
  });

  test('Today keeps the larger title at 1440 × 900', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await signInThroughTheApi(page, tutor);

    await openAt(page, computer, '/today', 'heading');

    await expect(page.getByRole('heading', { level: 1, name: 'Today' })).toHaveCSS('font-size', '36px');
  });

  for (const { path } of tutorPages) {
    test(`${path} does not scroll sideways at 1024 px`, async ({ page, deployment }) => {
      const { tutor } = await tutorWithStudentInGroup(deployment, longWord);
      await signInThroughTheApi(page, tutor);

      await openAt(page, smallComputer, path);

      expect(await scrollsSideways(page)).toBe(false);
    });
  }

  test('My tutors does not scroll sideways at 1024 px', async ({ page, deployment }) => {
    const { student } = await tutorWithStudentInGroup(deployment);
    await signInThroughTheApi(page, student);

    await openAt(page, smallComputer, '/tutors');

    expect(await scrollsSideways(page)).toBe(false);
  });

  test('at 1440 px My tutors shows its side column beside the main column, and a table row keeps the tutor as its header and its actions apart', async ({
    page,
    deployment,
  }) => {
    const { student } = await tutorWithStudentInGroup(deployment);
    await signInThroughTheApi(page, student);

    await openAt(page, computer, '/tutors');
    await tableRows(page, 'Tutors').first().waitFor();
    const main = await boxOf(page.locator('[data-column="main"]'));
    const aside = await boxOf(page.locator('[data-column="aside"]'));

    expect(Math.abs(aside.top - main.top)).toBeLessThanOrEqual(1);
    const row = tableRows(page, 'Tutors').first();
    await expect(row.getByRole('rowheader')).toContainText('Tutor');
    const actions = row.getByRole('cell').last();
    await expect(actions.getByRole('link', { name: /^Message tutor/ })).toBeVisible();
    await expect(actions.getByRole('button', { name: /Tutor/ })).toBeVisible();
  });

  test('New group stands in the page header once a group exists and gets focus back from its dialog', async ({
    page,
    deployment,
  }) => {
    const { tutor } = await tutorWithStudentInGroup(deployment);
    await signInThroughTheApi(page, tutor);
    await openAt(page, computer, '/groups');
    const newGroup = page.locator('main header').getByRole('button', { name: 'New group' });

    await newGroup.click();
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();

    await expect(page.getByRole('main').getByRole('button', { name: 'New group' })).toHaveCount(1);
    await expect(newGroup).toBeFocused();
  });

  for (const { path, heading } of [
    { path: '/settings/account', heading: 'Timezone' },
    { path: '/settings/teaching', heading: 'Tutor code' },
  ] as const) {
    test(`a Settings row on ${path} has its label and value on one line at 1440 × 900`, async ({
      page,
      deployment,
    }) => {
      const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
      await signInThroughTheApi(page, tutor);

      await openAt(page, computer, path, 'heading');
      const label = page.locator('[data-settings-label]').filter({ hasText: heading });
      const row = label.locator('xpath=..');
      const control = row.locator('[data-settings-value]').locator('select, button, p').first();
      await control.waitFor();
      const labelBox = await label.boundingBox();
      const controlBox = await control.boundingBox();
      const rowBox = await row.boundingBox();

      expect(labelBox).not.toBeNull();
      expect(controlBox).not.toBeNull();
      expect(rowBox).not.toBeNull();
      if (labelBox !== null && controlBox !== null && rowBox !== null) {
        expect(labelBox.x + labelBox.width).toBeLessThanOrEqual(controlBox.x);
        expect(Math.abs(labelBox.y + labelBox.height / 2 - (controlBox.y + controlBox.height / 2))).toBeLessThan(
          rowBox.height / 2,
        );
      }
    });
  }

  for (const path of settingsPaths) {
    test(`${path} does not scroll sideways at 1024 px`, async ({ page, deployment }) => {
      const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
      await signInThroughTheApi(page, tutor);

      await openAt(page, smallComputer, path, 'heading');
      await settingsReady(page).waitFor();

      expect(await scrollsSideways(page)).toBe(false);
    });
  }

  test('a long conversation keeps the page within the window and Send in view at 800 × 800', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tablet Tutor', 'en');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Tablet Student', 'en');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    const tutorToken = await accessToken(deployment, tutor);
    const lines = Array.from({ length: 4 }, (_, line) => `Line ${String(line + 1)} of a long message`).join('\n');
    for (let index = 1; index <= 12; index += 1) {
      await postMessage(deployment, tutorToken, channel, `${lines}\nTablet message ${String(index)}`);
    }
    await signInThroughTheApi(page, tutor);

    await page.setViewportSize({ width: 800, height: 800 });
    await page.goto(`/messages/${channel}`);
    await expect(
      page.getByRole('list', { name: 'Messages' }).getByText('Tablet message 12', { exact: false }),
    ).toBeVisible();
    await settledComposer(page);

    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('A draft that shows Send');

    expect(await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight)).toBe(0);
    await expect(page.locator('#messages-list')).toBeHidden();
    await expect(page.getByRole('button', { name: 'Send', exact: true })).toBeInViewport({ ratio: 1 });
    expect(
      await page.getByRole('list', { name: 'Messages' }).evaluate((list) => {
        let scroller = list.parentElement;
        while (scroller !== null && getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement;
        return scroller !== null && scroller.scrollHeight > scroller.clientHeight;
      }),
    ).toBe(true);
  });

  test('45- and 60-minute cancelled lessons show their lines and status inside the block at 1024 px, also in an overlap lane', async ({
    page,
    deployment,
    control,
  }) => {
    const { tutor, date } = await gridWeek(deployment, control, [
      { title: 'Short cancelled', start: '10:00', minutes: 45, cancelled: true },
      { title: 'Hour cancelled', start: '12:00', minutes: 60, cancelled: true },
      { title: 'Hour beside', start: '12:00', minutes: 60, cancelled: false },
    ]);
    await signInThroughTheApi(page, tutor);
    await page.setViewportSize(smallComputer);

    await page.goto(`/schedule?view=week&date=${date}`);

    await page.getByRole('main').locator('a[href^="/lessons/"]').filter({ hasText: 'Hour beside' }).waitFor();
    expect(await partInsideBlock(page, 'Short cancelled', 'status')).toBe(true);
    expect(await partInsideBlock(page, 'Hour cancelled', 'status')).toBe(true);
    expect(await partInsideBlock(page, 'Short cancelled', 'time')).toBe(true);
    for (const part of ['label', 'time', 'title', 'word']) {
      expect(await partInsideBlock(page, 'Hour cancelled', part)).toBe(true);
    }
    await expect(page.getByRole('link', { name: /Short cancelled.*Отменён/ })).toHaveCount(1);
  });

  for (const role of ['tutor', 'student'] as const) {
    test(`a ${role}\u2019s one-hour cancelled lesson shows its label, time, title or tutor and status word inside the block at 1280 px`, async ({
      page,
      deployment,
      control,
    }) => {
      const week = await gridWeek(deployment, control, [
        { title: 'Hour with status', start: '12:00', minutes: 60, cancelled: true },
      ]);
      await signInThroughTheApi(page, week[role]);
      await page.setViewportSize({ width: 1280, height: 800 });

      await page.goto(`/schedule?view=week&date=${week.date}`);

      const block = page.getByRole('main').locator('a[href^="/lessons/"]').filter({ hasText: 'Hour with status' });
      await expect(block).toHaveAttribute('data-layout', 'fill');
      const parts =
        role === 'tutor' ? ['status', 'label', 'time', 'title', 'word'] : ['status', 'label', 'time', 'word'];
      for (const part of parts) {
        expect(await partInsideBlock(page, 'Hour with status', part)).toBe(true);
      }
      await expect(block.locator('[data-part="word"]')).toHaveText('Отменён');
    });
  }

  for (const size of [smallComputer, { width: 1280, height: 800 }]) {
    test(`the week grid at ${String(size.width)} px does not scroll sideways and a 30-minute lesson keeps its line inside a 24 px block`, async ({
      page,
      deployment,
      control,
    }) => {
      const { tutor, date } = await gridWeek(deployment, control, [
        { title: 'Half hour', start: '10:00', minutes: 30, cancelled: false },
      ]);
      await signInThroughTheApi(page, tutor);
      await page.setViewportSize(size);

      await page.goto(`/schedule?view=week&date=${date}`);

      const block = page.getByRole('main').locator('a[href^="/lessons/"]').filter({ hasText: 'Half hour' });
      await block.waitFor();
      expect(await scrollsSideways(page)).toBe(false);
      expect((await block.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(24);
      expect(await partInsideBlock(page, 'Half hour', 'time')).toBe(true);
      await expect(block).toHaveAttribute('data-layout', 'compact');
    });
  }

  test('a tutor name with markup is shown as text in My tutors', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, markup, 'en');
    const { student } = await seedActiveStudent(deployment, tutor, 'Vera Student', 'en');
    await signInThroughTheApi(page, student);

    await openAt(page, computer, '/tutors');
    const shown = await firstRowOf(page, 'Tutors');

    expect(shown.text).toContain(markup);
    expect(shown.injected).toBe(0);
    await expect(page).toHaveTitle('My tutors · OVC');
  });
});

const railWindow = { width: 1100, height: 800 } as const;
const interimWindow = { width: 800, height: 1000 } as const;
const savedWindow = { width: 1280, height: 800 } as const;

async function openWithStoredSidebar(
  page: Page,
  account: TestAccount,
  stored: 'shown' | 'hidden',
  address = '/today',
): Promise<void> {
  await signInThroughTheApi(page, account);
  await page.goto(address);
  await pageSettled(page);
  await page.evaluate((value) => {
    globalThis.localStorage.setItem('ovc.sidebar', value);
  }, stored);
  await page.reload();
  await pageSettled(page);
}

async function storedSidebar(page: Page): Promise<string | null> {
  return page.evaluate(() => globalThis.localStorage.getItem('ovc.sidebar'));
}

function mainNavigation(page: Page): Locator {
  return page.getByRole('navigation', { name: 'Основная навигация' });
}

function railOverlay(page: Page): Locator {
  return page.getByRole('dialog', { name: 'Боковая панель' });
}

test.describe('rail reflow preserves focus', () => {
  test.use({ locale: 'ru-RU' });

  test('the collapsed rail is 64 px, shows every section with its count badge, and the page gets the freed width', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор со значком');
    const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Ученик со значком');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await postMessage(deployment, await accessToken(deployment, student), channel, 'Непрочитанное сообщение');
    await page.setViewportSize(computer);
    await openWithStoredSidebar(page, tutor, 'shown');

    await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

    await expect.poll(async () => (await page.locator('aside[data-frame-only]').boundingBox())?.width).toBe(64);
    for (const name of ['Сегодня', 'Расписание', 'Ученики', 'Группы', 'Задания']) {
      await expect(mainNavigation(page).getByRole('link', { name, exact: true })).toBeVisible();
    }
    const messages = mainNavigation(page).getByRole('link', { name: 'Сообщения, непрочитанных чатов: 1', exact: true });
    await expect(messages.locator('span').last()).toHaveText('1');
    await expect(messages.locator('span').last()).toBeVisible();
    const expected = await page.evaluate(() => document.documentElement.clientWidth - 64);
    await expect.poll(async () => (await page.locator('main').boundingBox())?.width).toBe(expected);
    expect((await pageArticle(page)).width).toBeCloseTo(Math.min(expected - 64, 1584), 0);
  });

  for (const width of [1024, 1279]) {
    test(`at ${String(width)} px the sidebar is a rail whatever ovc.sidebar holds, and the value is unchanged`, async ({
      page,
      tutor,
    }) => {
      await page.setViewportSize(savedWindow);
      await openWithStoredSidebar(page, tutor, 'shown');

      await page.setViewportSize({ width, height: 800 });

      await expect(page.locator('aside[data-frame-rail]')).toBeVisible();
      expect(await storedSidebar(page)).toBe('shown');
    });
  }

  test('widening across 1280 px restores the saved sidebar and keeps focus on the section item', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await mainNavigation(page).getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(savedWindow);

    await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeVisible();
    await expect(mainNavigation(page).getByRole('link', { name: 'Расписание' })).toBeFocused();
    await expect.poll(async () => (await page.locator('aside[data-frame-only]').boundingBox())?.width).toBe(208);
  });

  test('widening across 1280 px with the sidebar saved keeps focus on the toggle, now named Collapse sidebar', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).focus();

    await page.setViewportSize(savedWindow);

    await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeFocused();
  });

  test('narrowing across 1280 px keeps focus on the account menu button in the rail', async ({ page, tutor }) => {
    await page.setViewportSize(savedWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page
      .locator('aside')
      .getByRole('button', { name: /Меню аккаунта/ })
      .focus();

    await page.setViewportSize(railWindow);

    await expect(page.locator('aside[data-frame-rail]')).toBeVisible();
    await expect(page.locator('aside').getByRole('button', { name: /Меню аккаунта/ })).toBeFocused();
  });

  test('narrowing across 1280 px keeps focus on the toggle, now named Expand sidebar', async ({ page, tutor }) => {
    await page.setViewportSize(savedWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Свернуть боковую панель' }).focus();

    await page.setViewportSize(railWindow);

    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  });

  test('narrowing from 1024 to 800 px moves focus from a rail section to the page heading', async ({ page, tutor }) => {
    await page.setViewportSize(smallComputer);
    await openWithStoredSidebar(page, tutor, 'shown');
    await mainNavigation(page).getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(interimWindow);

    await expect(page.getByRole('main').getByRole('heading', { level: 1 })).toBeFocused();
  });

  test('narrowing from 1024 to 800 px moves focus from Expand sidebar to Show sidebar', async ({ page, tutor }) => {
    await page.setViewportSize(smallComputer);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).focus();

    await page.setViewportSize(interimWindow);

    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeFocused();
    expect(
      await page.evaluate(() => {
        const content = document.querySelector('[data-frame-content]');
        return content === null ? null : getComputedStyle(content).paddingInlineStart;
      }),
    ).toBe('0px');
  });

  test('widening from 800 to 1024 px moves focus from Show sidebar to Expand sidebar', async ({ page, tutor }) => {
    await page.setViewportSize(interimWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Показать боковую панель' }).focus();

    await page.setViewportSize(smallComputer);

    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  });

  test('widening from 800 to 1024 px gives the page its final start padding at once', async ({ page, tutor }) => {
    await page.setViewportSize(interimWindow);
    await openWithStoredSidebar(page, tutor, 'shown');

    await page.setViewportSize(smallComputer);

    await page.locator('aside[data-frame-rail]').waitFor();
    expect(
      await page.evaluate(() => {
        const content = document.querySelector('[data-frame-content]');
        return content === null ? null : getComputedStyle(content).paddingInlineStart;
      }),
    ).toBe('64px');
  });

  test('widening from 800 to 1280 px with the sidebar saved moves focus from Show sidebar to Collapse sidebar', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(interimWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Показать боковую панель' }).focus();

    await page.setViewportSize(savedWindow);

    await expect(page.getByRole('button', { name: 'Свернуть боковую панель' })).toBeFocused();
  });

  test('opening the automatic-rail overlay writes nothing, focuses the current item and shows its own toggle', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');

    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();

    await expect(railOverlay(page).getByRole('link', { name: 'Сегодня' })).toBeFocused();
    await expect(railOverlay(page).getByRole('button', { name: 'Свернуть боковую панель' })).toHaveCount(1);
    await expect(railOverlay(page).getByRole('button', { name: 'Свернуть боковую панель' })).not.toHaveAttribute(
      'aria-expanded',
    );
    expect(await storedSidebar(page)).toBe('shown');
  });

  test('Escape in the automatic-rail overlay returns focus to Expand sidebar', async ({ page, tutor }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Сегодня' }).waitFor();

    await page.keyboard.press('Escape');

    await expect(railOverlay(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  });

  test('a click outside the automatic-rail overlay closes it and returns focus to Expand sidebar', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Сегодня' }).waitFor();

    await page.mouse.click(railWindow.width - 100, railWindow.height / 2);

    await expect(railOverlay(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
  });

  test('widening across 1280 px with the automatic-rail overlay open closes it and keeps focus on the same item', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(savedWindow);

    await expect(railOverlay(page)).toHaveCount(0);
    await expect(mainNavigation(page).getByRole('link', { name: 'Расписание' })).toBeFocused();
  });

  test('narrowing below 1024 px with the automatic-rail overlay open closes it and moves focus to the page heading', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(interimWindow);

    await expect(railOverlay(page)).toBeHidden();
    await expect(page.getByRole('heading', { level: 1, name: 'Сегодня' })).toBeFocused();
  });

  test('widening to 1280 px with the automatic-rail overlay open and the rail saved closes it and keeps focus on the same item', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'hidden');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(savedWindow);

    await expect(railOverlay(page)).toHaveCount(0);
    await expect(page.locator('aside[data-frame-rail]')).toBeVisible();
    await expect(mainNavigation(page).getByRole('link', { name: 'Расписание' })).toBeFocused();
  });

  test('widening from 800 to 1024 px with the interim overlay open closes it and keeps focus on the same item in the rail', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(interimWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Показать боковую панель' }).click();
    await page.getByRole('dialog').getByRole('link', { name: 'Расписание' }).focus();

    await page.setViewportSize(smallComputer);

    await expect(page.locator('aside[data-frame-rail]')).toBeVisible();
    await expect(mainNavigation(page).getByRole('link', { name: 'Расписание' })).toBeFocused();
  });

  test('crossing 1024 px keeps a value typed in the page', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор с рейлом');
    await seedActiveStudent(deployment, tutor, 'Вера Ученица');
    await page.setViewportSize(savedWindow);
    await openWithStoredSidebar(page, tutor, 'shown', '/students');
    const search = page.getByRole('main').getByRole('searchbox');
    await search.fill('Вера');
    await page.setViewportSize(railWindow);
    await page.locator('aside[data-frame-rail]').waitFor();

    await page.setViewportSize(interimWindow);

    await expect(page.getByRole('button', { name: 'Показать боковую панель' })).toBeVisible();
    await expect(search).toBeFocused();
    await expect(search).toHaveValue('Вера');
  });

  test('the rail’s account menu opens fully beside the rail', async ({ page, tutor }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');

    await page.getByRole('button', { name: /Меню аккаунта/ }).click();

    const menu = await page.locator('[data-account-menu]').boundingBox();
    expect(menu?.x).toBeGreaterThanOrEqual(64);
    expect((menu?.x ?? 0) + (menu?.width ?? 0)).toBeLessThanOrEqual(railWindow.width);
    await expect(page.getByRole('button', { name: 'Выйти' })).toBeVisible();
  });
});

interface HorizontalEdges {
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

const largeComputer = { width: 1920, height: 900 } as const;
const ultrawide = { width: 2560, height: 1000 } as const;
const fluidPaths = [
  '/schedule',
  '/messages',
  '/students',
  '/groups',
  '/homework/library',
  '/homework/issued',
  '/homework/review',
] as const;

function pageOfWidth(page: Page, width: 'fluid' | 'wide' | 'reading' | 'form'): Locator {
  return page.locator(`main [data-page-width="${width}"]`);
}

async function pageArticle(page: Page): Promise<HorizontalEdges> {
  return page.locator('main [data-page-width]').evaluate((element): HorizontalEdges => {
    const box = element.getBoundingClientRect();
    return { left: box.left, right: box.right, width: box.width };
  });
}

async function mainContent(page: Page): Promise<HorizontalEdges> {
  return page.locator('main').evaluate((element): HorizontalEdges => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const left = box.left + Number.parseFloat(style.paddingLeft);
    const right = box.right - Number.parseFloat(style.paddingRight);
    return { left, right, width: right - left };
  });
}

async function expectCentredCap(page: Page, cap: number): Promise<void> {
  await expect(pageOfWidth(page, 'wide')).toBeVisible();
  await pageLoaded(page);
  const article = await pageArticle(page);
  const content = await mainContent(page);
  expect(article.width).toBeCloseTo(cap, 0);
  expect(Math.abs(article.left - content.left - (content.right - article.right))).toBeLessThanOrEqual(1);
}

async function expectContentWidth(page: Page, width: 'fluid' | 'wide'): Promise<void> {
  await expect(pageOfWidth(page, width)).toBeVisible();
  await pageLoaded(page);
  expect((await pageArticle(page)).width).toBeCloseTo((await mainContent(page)).width, 0);
}

test.describe('the sidebar toggle stays in place', () => {
  test.use({ locale: 'ru-RU' });

  const toggleBox = { x: 10, y: 12, width: 44, height: 44 };

  async function roundedBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
    const box = await locator.boundingBox();
    if (box === null) throw new Error('sidebar_control_not_rendered');
    return { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  }

  async function rowsAndIcons(page: Page): Promise<{ top: number; iconCentre: number }[]> {
    return page.locator('#frame-sidebar').evaluate((aside) =>
      Array.from(aside.querySelectorAll('[data-frame-control="account"], [data-sidebar-item]')).map((row) => {
        const icon = row.querySelector('svg, span[aria-hidden="true"]');
        if (icon === null) throw new Error('sidebar_row_without_icon');
        const iconBox = icon.getBoundingClientRect();
        return {
          top: Math.round(row.getBoundingClientRect().top),
          iconCentre: Math.round(iconBox.left + iconBox.width / 2),
        };
      }),
    );
  }

  function sidebarToggle(page: Page): Locator {
    return page.locator('#frame-sidebar button[data-frame-control="sidebarToggle"]');
  }

  async function settledWidth(page: Page, width: number): Promise<void> {
    await expect.poll(async () => (await page.locator('aside[data-frame-only]').boundingBox())?.width).toBe(width);
  }

  for (const { stored, from, name, width } of [
    { stored: 'shown', from: 'collapsing the sidebar', name: 'Свернуть боковую панель', width: 64 },
    { stored: 'hidden', from: 'expanding the rail', name: 'Развернуть боковую панель', width: 208 },
  ] as const) {
    test(`${from} leaves the toggle at 10, 12 and 44 × 44 px`, async ({ page, tutor }) => {
      await page.setViewportSize(computer);
      await openWithStoredSidebar(page, tutor, stored);
      const before = await roundedBox(sidebarToggle(page));

      await page.getByRole('button', { name }).click();

      await settledWidth(page, width);
      await expect.poll(async () => roundedBox(sidebarToggle(page))).toEqual(before);
      expect(before).toEqual(toggleBox);
    });

    test(`${from} keeps the account and section rows' tops and their icons' centres`, async ({ page, tutor }) => {
      await page.setViewportSize(computer);
      await openWithStoredSidebar(page, tutor, stored);
      const before = await rowsAndIcons(page);

      await page.getByRole('button', { name }).click();

      await settledWidth(page, width);
      await expect.poll(async () => rowsAndIcons(page)).toEqual(before);
      expect(new Set(before.map((row) => row.iconCentre))).toEqual(new Set([32]));
    });
  }

  test('collapsing the sidebar keeps focus on the same toggle element', async ({ page, tutor }) => {
    await page.setViewportSize(computer);
    await openWithStoredSidebar(page, tutor, 'shown');
    await sidebarToggle(page).evaluate((element) => {
      element.setAttribute('data-arranged-toggle', '');
    });
    await sidebarToggle(page).focus();

    await page.getByRole('button', { name: 'Свернуть боковую панель' }).click();

    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-arranged-toggle') === true)).toBe(true);
  });

  test('the automatic-rail overlay’s toggle sits at 10, 12 over the rail’s toggle', async ({ page, tutor }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    const railToggle = await roundedBox(sidebarToggle(page));

    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();

    const overlayToggle = railOverlay(page).getByRole('button', { name: 'Свернуть боковую панель' });
    await expect.poll(async () => roundedBox(overlayToggle)).toEqual(toggleBox);
    expect(railToggle).toEqual(toggleBox);
  });

  test('the automatic-rail overlay’s toggle closes it, writes nothing and returns focus to the rail’s toggle', async ({
    page,
    tutor,
  }) => {
    await page.setViewportSize(railWindow);
    await openWithStoredSidebar(page, tutor, 'shown');
    await page.getByRole('button', { name: 'Развернуть боковую панель' }).click();
    await railOverlay(page).getByRole('link', { name: 'Сегодня' }).waitFor();

    await railOverlay(page).getByRole('button', { name: 'Свернуть боковую панель' }).click();

    await expect(railOverlay(page)).toBeHidden();
    await expect(page.getByRole('button', { name: 'Развернуть боковую панель' })).toBeFocused();
    expect(await storedSidebar(page)).toBe('shown');
  });

  test('the interim overlay’s top row shows OVC and no toggle', async ({ page, tutor }) => {
    await page.setViewportSize(interimWindow);
    await openWithStoredSidebar(page, tutor, 'shown');

    await page.getByRole('button', { name: 'Показать боковую панель' }).click();

    const top = railOverlay(page).locator('[data-sidebar-top]');
    await expect(top).toHaveText('OVC');
    await expect(top.getByRole('button')).toHaveCount(0);
  });
});

test.describe('content width by page type', () => {
  test.use({ locale: 'ru-RU', viewport: largeComputer });

  for (const path of fluidPaths) {
    test(`${path} fills the content width at 1920 px`, async ({ page, tutor }) => {
      await signInThroughTheApi(page, tutor);

      await page.goto(path);

      await expectContentWidth(page, 'fluid');
    });
  }

  test('a fluid page stops at the safety cap and is centred at 2560 px', async ({ page, tutor }) => {
    await page.setViewportSize(ultrawide);
    await signInThroughTheApi(page, tutor);

    await page.goto('/students');

    await expect(pageOfWidth(page, 'fluid')).toBeVisible();
    await pageLoaded(page);
    const article = await pageArticle(page);
    const content = await mainContent(page);
    expect(article.width).toBeCloseTo(1920, 0);
    expect(Math.abs(article.left - content.left - (content.right - article.right))).toBeLessThanOrEqual(1);
  });

  test('Today is 1440 px wide and centred at 1920 px', async ({ page, tutor }) => {
    await signInThroughTheApi(page, tutor);

    await page.goto('/today');

    await expectCentredCap(page, 1440);
  });

  test('a student card is 1440 px wide and centred at 1920 px', async ({ page, mariaAndAnna }) => {
    await signInThroughTheApi(page, mariaAndAnna.maria);

    await page.goto(`/students/${mariaAndAnna.cardId}`);

    await expectCentredCap(page, 1440);
  });

  test('a group page is 1440 px wide and centred at 1920 px', async ({ page, pavelAndAGroup }) => {
    await signInThroughTheApi(page, pavelAndAGroup.pavel);

    await page.goto(`/groups/${pavelAndAGroup.groupId}`);

    await expectCentredCap(page, 1440);
  });

  test('a template in the Builder is 1440 px wide and centred at 1920 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор с шаблоном');
    const templateId = await createPastSimpleTemplate(deployment, tutor);
    await signInThroughTheApi(page, tutor);

    await page.goto(`/homework/templates/${templateId}`);

    await expectCentredCap(page, 1440);
  });

  for (const { width, sidebar, padding, frame } of [
    { width: 1280, sidebar: 208, padding: 32, frame: 'after the 208 px sidebar on a computer' },
    { width: 360, sidebar: 0, padding: 16, frame: 'from the window edge on a phone' },
  ] as const) {
    test(`with nothing stored, Today's heading starts ${String(padding)} px ${frame} at ${String(width)} px`, async ({
      page,
      tutor,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await signInThroughTheApi(page, tutor);

      await page.goto('/today');

      const heading = page.getByRole('heading', { level: 1 });
      await expect(heading).toBeVisible();
      await pageLoaded(page);
      await expect.poll(async () => Math.round((await heading.boundingBox())?.x ?? -1)).toBe(sidebar + padding);
    });
  }

  test('New lesson takes the 1232 px form width and starts where a wide page starts at 1920 px', async ({
    page,
    tutor,
  }) => {
    await signInThroughTheApi(page, tutor);

    await page.goto('/schedule/new');

    await expect(pageOfWidth(page, 'form')).toBeVisible();
    await pageLoaded(page);
    const lesson = await pageArticle(page);
    const content = await mainContent(page);
    expect(lesson.width).toBeCloseTo(1232, 0);
    expect(lesson.left).toBeCloseTo(content.left + Math.max(0, (content.width - 1440) / 2), 0);
  });

  test('Settings keeps a 218 px section list and a content column of at most 720 px at 1920 px', async ({
    page,
    tutor,
  }) => {
    await signInThroughTheApi(page, tutor);

    await page.goto('/settings/notifications');

    const sections = page.getByRole('navigation', { name: 'Разделы настроек' });
    await expect(sections).toBeVisible();
    expect(
      await sections.evaluate((element): string =>
        element.parentElement === null ? '' : getComputedStyle(element.parentElement).gridTemplateColumns,
      ),
    ).toBe('218px 720px');
  });

  test('a long own message is at most 720 px wide at the end edge of the conversation at 2560 px', async ({
    page,
    deployment,
  }) => {
    const tutor = await seedVerifiedUser(deployment, 'Репетитор с длинным сообщением');
    const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик широкого экрана', 'ru');
    const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
    await postMessage(
      deployment,
      await accessToken(deployment, tutor),
      channel,
      'Длинное сообщение репетитора. '.repeat(40),
    );
    await page.setViewportSize(ultrawide);
    await signInThroughTheApi(page, tutor);

    await page.goto(`/messages/${channel}`);

    const bubble = page.locator('li[data-own] [data-bubble]').last();
    await expect(bubble).toBeVisible();
    const placement = await bubble.evaluate((element): { readonly width: number; readonly gap: number } => {
      const wrapper = element.parentElement?.getBoundingClientRect();
      const row = element.closest('li')?.getBoundingClientRect();
      if (wrapper === undefined || row === undefined) throw new Error('missing_message_row');
      return { width: wrapper.width, gap: row.right - wrapper.right };
    });
    expect(placement.width).toBeCloseTo(720, 0);
    expect(placement.gap).toBeCloseTo(0, 0);
  });

  test('Schedule fills the content width for a student at 1920 px', async ({ page, mariaAndAnna }) => {
    await signInThroughTheApi(page, mariaAndAnna.anna);

    await page.goto('/schedule');

    await expectContentWidth(page, 'fluid');
  });

  test('Home is 1440 px wide and centred for a student at 1920 px', async ({ page, mariaAndAnna }) => {
    await signInThroughTheApi(page, mariaAndAnna.anna);

    await page.goto('/home');

    await expectCentredCap(page, 1440);
  });

  test('on Students at 1920 px the name column takes the slack and the other columns keep their widths at the end edge', async ({
    page,
    mariaAndAnna,
  }) => {
    await signInThroughTheApi(page, mariaAndAnna.maria);

    await page.goto('/students');

    await expect(page.locator('main table > tbody > tr').first()).toBeVisible();
    const layout = await page
      .locator('main table')
      .evaluate((table): { readonly table: number; readonly columns: number[] } => ({
        table: table.getBoundingClientRect().width,
        columns: Array.from(table.querySelectorAll('thead th'), (cell) =>
          Math.round(cell.getBoundingClientRect().width),
        ),
      }));
    expect(layout.columns.slice(1)).toEqual([280, 187, 187]);
    expect(layout.columns[0]).toBeCloseTo(layout.table - 280 - 187 - 187, -1);
  });

  test('at 1440 px a student card fills the content width, as no cap binds there', async ({ page, mariaAndAnna }) => {
    await page.setViewportSize(computer);
    await signInThroughTheApi(page, mariaAndAnna.maria);

    await page.goto(`/students/${mariaAndAnna.cardId}`);

    await expectContentWidth(page, 'wide');
  });
});

async function composerGlyphOffsets(page: Page, line: 'first' | 'last'): Promise<readonly number[]> {
  return page.evaluate((which): number[] => {
    const field = document.querySelector('main form textarea');
    const shell = field?.parentElement;
    if (!(field instanceof HTMLTextAreaElement) || shell === null || shell === undefined) {
      throw new Error('missing_composer');
    }
    const style = getComputedStyle(field);
    const box = field.getBoundingClientRect();
    const lineHeight = Number.parseFloat(style.lineHeight);
    const centre =
      which === 'first'
        ? box.top + Number.parseFloat(style.paddingTop) + lineHeight / 2
        : box.bottom - Number.parseFloat(style.paddingBottom) - lineHeight / 2;
    return Array.from(shell.querySelectorAll('button svg'), (glyph) => {
      const rect = glyph.getBoundingClientRect();
      return Math.abs(rect.top + rect.height / 2 - centre);
    });
  }, line);
}

async function resizeAroundComposer(
  page: Page,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  const field = page.getByRole('textbox', { name: 'Message', exact: true });
  await page.setViewportSize(size);
  const fieldWidth = async (): Promise<number> =>
    field.evaluate((element): number => element.getBoundingClientRect().width);
  if (size.width < 768) {
    await expect.poll(fieldWidth).toBeGreaterThan(size.width / 2);
    await expect.poll(fieldWidth).toBeLessThan(size.width);
  } else {
    await expect(page.locator('[data-messages-layout="two"]')).toBeVisible();
    await expect.poll(fieldWidth).toBeGreaterThan(size.width / 3);
  }
}

async function settledComposerRows(page: Page): Promise<{ readonly rows: number; readonly height: number }> {
  return page.getByRole('textbox', { name: 'Message', exact: true }).evaluate(async (field) => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      });
    });
    if (!(field instanceof HTMLTextAreaElement)) {
      throw new Error('missing_composer');
    }
    return { rows: field.rows, height: field.getBoundingClientRect().height };
  });
}

async function openTutorConversation(
  page: Page,
  deployment: Deployment,
  size: { readonly width: number; readonly height: number },
): Promise<void> {
  const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
  const { cardId } = await seedActiveStudent(deployment, tutor, 'Student', 'en');
  const channel = await channelOf(deployment, tutor, `/students/${cardId}`);
  await page.setViewportSize(size);
  await signInThroughTheApi(page, tutor);
  await page.goto(`/messages/${channel}`);
  await settledComposer(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
}

test.describe('the composer’s glyphs and the Library width', () => {
  for (const size of [computer, { width: 390, height: 844 }] as const) {
    test(`the composer’s attach and Emoji glyphs share the text line’s centre within 1 px at ${String(size.width)} px`, async ({
      page,
      deployment,
    }) => {
      await openTutorConversation(page, deployment, size);

      const offsets = await composerGlyphOffsets(page, 'first');

      expect(offsets).toHaveLength(2);
      expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
    });
  }

  test('with a three-line draft the composer’s glyphs share the last line’s centre within 1 px', async ({
    page,
    deployment,
  }) => {
    await openTutorConversation(page, deployment, computer);

    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('First line\nSecond line\nThird line');

    const offsets = await composerGlyphOffsets(page, 'last');
    const grown = await page.getByRole('textbox', { name: 'Message', exact: true }).evaluate((field): boolean => {
      const style = getComputedStyle(field);
      const lines = 3 * Number.parseFloat(style.lineHeight);
      const padding = Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
      return field.getBoundingClientRect().height >= lines + padding - 1;
    });
    expect(grown).toBe(true);
    expect(offsets).toHaveLength(2);
    expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
  });

  test('an empty composer is one row after the window narrows from 1440 to 390 px with the conversation open', async ({
    page,
    deployment,
  }) => {
    const reads = trackedApiReads(page);
    await openTutorConversation(page, deployment, computer);
    await page.locator('[data-messages-part="list"] a[aria-current="page"]').waitFor();
    await expect.poll(() => reads.pending(Date.now())).toEqual([]);

    await resizeAroundComposer(page, { width: 390, height: 844 });

    const composer = await settledComposerRows(page);
    expect(composer.rows).toBe(1);
    expect(Math.abs(composer.height - 44)).toBeLessThanOrEqual(1);
  });

  test('a three-line draft keeps three rows after the window widens from 390 to 1440 px', async ({
    page,
    deployment,
  }) => {
    await openTutorConversation(page, deployment, { width: 390, height: 844 });
    await page.getByRole('textbox', { name: 'Message', exact: true }).fill('First line\nSecond line\nThird line');
    await page.waitForFunction(() => {
      const field = document.querySelector('main form textarea');
      return field instanceof HTMLTextAreaElement && field.rows === 3;
    });

    await resizeAroundComposer(page, computer);

    const composer = await settledComposerRows(page);
    expect(composer.rows).toBe(3);
  });

  test('the Library table fills the article’s width at 1440 px', async ({ page, deployment }) => {
    const tutor = await seedVerifiedUser(deployment, 'Tutor', 'en');
    await createPastSimpleTemplate(deployment, tutor);
    await signInThroughTheApi(page, tutor);

    await openAt(page, computer, '/homework/library');

    const articleContentWidth = await page.locator('main [data-page-width]').evaluate((element): number => {
      const style = getComputedStyle(element);
      return element.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    });
    const tableWidth = await page
      .getByRole('table', { name: 'Library items', exact: true })
      .evaluate((element): number => element.getBoundingClientRect().width);
    expect(Math.abs(tableWidth - articleContentWidth)).toBeLessThanOrEqual(1);
    await expect(page.getByRole('navigation', { name: 'Folders' })).toHaveCount(0);
  });
});
