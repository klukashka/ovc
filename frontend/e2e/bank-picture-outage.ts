import type { Locator, Page, Request, Route } from '@playwright/test';

import { expect, type PageDiagnostics } from './fixtures.ts';

export const ownPictureSearchPath = '/api/v1/bank/own/search';
const pictureRoute = '**/api/v1/files/**';

export async function holdBankPicture(page: Page): Promise<{
  readonly requested: Promise<Request>;
  readonly release: () => Promise<void>;
}> {
  let resume: () => void = () => undefined;
  let arrived: (request: Request) => void = () => undefined;
  const requested = new Promise<Request>((resolve) => {
    arrived = resolve;
  });
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const entered = new Set<Promise<void>>();
  const handler = (route: Route): Promise<void> => {
    const continued = (async (): Promise<void> => {
      arrived(route.request());
      await resumed;
      await route.continue();
    })();
    entered.add(continued);
    return continued;
  };
  await page.route(pictureRoute, handler);
  return {
    requested,
    release: async (): Promise<void> => {
      resume();
      await page.unroute(pictureRoute, handler);
      await Promise.all(entered);
    },
  };
}

export function bankPictureOutage(
  page: Page,
  diagnostics: PageDiagnostics,
  picture: Request,
  searchFailures: number,
  searchPath = ownPictureSearchPath,
): { readonly close: () => Promise<void> } {
  const phase = diagnostics.beginBankRequestPhase('offline', 1 + searchFailures);
  phase.expect(picture);
  const searchAddress = new URL(searchPath, page.url()).href;
  const observe = (request: Request): void => {
    if (searchFailures > 0 && request.method() === 'POST' && request.url() === searchAddress) phase.expect(request);
  };
  page.on('request', observe);
  let closed: Promise<void> | undefined;
  return {
    close: (): Promise<void> => {
      closed ??= phase.close().finally(() => {
        page.off('request', observe);
      });
      return closed;
    },
  };
}

export function removedBankPicture(
  page: Page,
  diagnostics: PageDiagnostics,
  request: Request,
): { readonly finish: () => Promise<void> } {
  const phase = diagnostics.beginBankRequestPhase('removed_picture', 1);
  phase.expect(request);
  let settled = false;
  const observe = (terminal: Request): void => {
    if (terminal === request) settled = true;
  };
  page.on('requestfinished', observe);
  page.on('requestfailed', observe);
  let finished: Promise<void> | undefined;
  return {
    finish: (): Promise<void> => {
      finished ??= (async (): Promise<void> => {
        try {
          await expect.poll(() => settled).toBe(true);
        } finally {
          page.off('requestfinished', observe);
          page.off('requestfailed', observe);
          await phase.close();
        }
      })();
      return finished;
    },
  };
}

export async function waitForFailedBankPicture(picture: Locator): Promise<void> {
  const image = await picture.elementHandle();
  try {
    const result = await picture
      .page()
      .waitForFunction(
        (element) => element instanceof HTMLImageElement && element.complete && element.naturalWidth === 0,
        image,
      );
    await result.dispose();
  } finally {
    await image?.dispose();
  }
}

export async function expectFailedBankPicture(picture: Locator): Promise<void> {
  await expect
    .poll(() =>
      picture.evaluate((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth === 0),
    )
    .toBe(true);
}

export async function expectRecoveredBankPicture(picture: Locator, address: string): Promise<void> {
  expect((await picture.getAttribute('src')) === address).toBe(true);
  await expect
    .poll(() => picture.evaluate((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth))
    .toBe(1);
}

export function trackBankSearches(page: Page): { readonly requests: readonly string[]; readonly dispose: () => void } {
  const requests: string[] = [];
  const observe = (request: Request): void => {
    if (['/api/v1/bank/shared/search', ownPictureSearchPath].includes(new URL(request.url()).pathname)) {
      requests.push(request.method());
    }
  };
  page.on('request', observe);
  return {
    requests,
    dispose: (): void => {
      page.off('request', observe);
    },
  };
}
