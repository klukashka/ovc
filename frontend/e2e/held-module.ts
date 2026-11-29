import type { Page } from '@playwright/test';

export interface HeldPageModule {
  readonly requested: Promise<void>;
  readonly release: () => void;
}

export async function holdThePageModule(page: Page, chunk: string): Promise<HeldPageModule> {
  let release: () => void = (): void => undefined;
  const resumed = new Promise<void>((resolve): void => {
    release = resolve;
  });
  let markRequested: () => void = (): void => undefined;
  const requested = new Promise<void>((resolve): void => {
    markRequested = resolve;
  });
  await page.route(`**/assets/${chunk}-*.js`, async (route): Promise<void> => {
    markRequested();
    await resumed;
    await route.continue();
  });
  return { requested, release };
}
