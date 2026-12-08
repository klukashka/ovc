import type { Locator, Page } from '@playwright/test';

export const knownPreferenceKeys = [
  'ovc.language',
  'ovc.sidebar',
  'ovc.theme',
  'ovc.sidebarWidth',
  'ovc.chatListWidth',
];

export async function seedPanelWidths(page: Page, sidebar = '208', list = '340'): Promise<void> {
  await page.evaluate(
    ({ sidebar, list }): void => {
      localStorage.setItem('ovc.sidebarWidth', sidebar);
      localStorage.setItem('ovc.chatListWidth', list);
    },
    { sidebar, list },
  );
}

export async function beginPanelDrag(page: Page, separator: Locator, delta: number): Promise<void> {
  const box = await separator.boundingBox();
  if (box === null) throw new Error('separator_has_no_box');
  await page.mouse.move(box.x + box.width / 2, box.y + 120);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + delta, box.y + 120, { steps: 5 });
}

export async function fillPreferenceStorage(page: Page): Promise<void> {
  await page.evaluate((): void => {
    let size = 1024 * 1024;
    let index = 0;
    while (size > 0) {
      try {
        localStorage.setItem(`quota-${String(index)}`, 'x'.repeat(size));
        index += 1;
      } catch (error) {
        if (!(error instanceof DOMException) || error.name !== 'QuotaExceededError') throw error;
        size = Math.floor(size / 2);
      }
    }
  });
}
