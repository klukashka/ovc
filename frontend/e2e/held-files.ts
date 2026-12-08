import type { Page } from '@playwright/test';

export interface HeldFileDownloads {
  readonly firstHeld: Promise<void>;
  readonly release: () => void;
}

export async function holdFileDownloads(page: Page): Promise<HeldFileDownloads> {
  let release = (): void => {
    throw new Error('the download release is not initialized');
  };
  let reached = (): void => {
    throw new Error('the download barrier is not initialized');
  };
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const firstHeld = new Promise<void>((resolve) => {
    reached = resolve;
  });
  await page.route(/\/api\/v1\/files\/[^/?]+\?/, async (route) => {
    reached();
    await released;
    await route.continue();
  });
  return { firstHeld, release };
}
