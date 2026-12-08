import type { Locator, Page } from '@playwright/test';

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export const liftDistance = 8;

export const tallViewport = { width: 1280, height: 1600 };

export async function afterTwoFrames(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

export async function boxOf(locator: Locator): Promise<Box> {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error('the element has no box');
  }
  return box;
}

export function placeholderOf(page: Page): Locator {
  return page.locator('[data-drop-placeholder]');
}

export async function liftByHandle(page: Page, handle: Locator): Promise<Box> {
  const box = await boxOf(handle);
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + liftDistance, { steps: 4 });
  await placeholderOf(page).waitFor({ state: 'visible' });
  return box;
}

export async function movePointerTo(page: Page, handle: Box, clientY: number): Promise<void> {
  await page.mouse.move(handle.x + handle.width / 2, clientY, { steps: 12 });
}

export async function placeholderTopReaches(page: Page, top: number): Promise<void> {
  await page.waitForFunction((expected) => {
    const placeholder = document.querySelector('[data-drop-placeholder]');
    return placeholder !== null && Math.abs(placeholder.getBoundingClientRect().top - expected) < 2;
  }, top);
}

export async function placeholderReachesListEnd(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const placeholder = document.querySelector('[data-drop-placeholder]');
    const list = placeholder?.parentElement;
    if (!(placeholder instanceof HTMLElement) || list === null || list === undefined || placeholder.hidden) {
      return false;
    }
    return Math.abs(placeholder.getBoundingClientRect().bottom - list.getBoundingClientRect().bottom) < 2;
  });
}
