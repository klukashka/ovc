import type { Page } from '@playwright/test';

import { isCancellationText } from './request-failures.ts';

export class HeldRequests {
  private readonly releases: (() => Promise<void>)[] = [];

  async hold(
    page: Page,
    address: string,
    { mayAbort = false }: { readonly mayAbort?: boolean } = {},
  ): Promise<() => Promise<void>> {
    let resume: () => void = () => undefined;
    let continued: Promise<void> | null = null;
    let released = false;
    const resumed = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(address, async (route) => {
      continued = resumed.then(async () => {
        try {
          await route.continue();
        } catch (failure) {
          if (!mayAbort || !isCancellationText(route.request().failure()?.errorText ?? '')) throw failure;
        }
      });
      await continued;
    });
    const release = async (): Promise<void> => {
      if (released) {
        return;
      }
      released = true;
      const answered = continued !== null && !mayAbort ? page.waitForResponse(address) : null;
      resume();
      await continued;
      await answered;
      await page.unroute(address);
    };
    this.releases.push(release);
    return release;
  }

  async releaseAll(): Promise<void> {
    for (const release of this.releases.splice(0)) {
      await release();
    }
  }
}
