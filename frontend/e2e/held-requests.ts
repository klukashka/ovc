import type { Page } from '@playwright/test';

export class HeldRequests {
  private readonly releases: (() => Promise<void>)[] = [];

  async hold(page: Page, address: string): Promise<() => Promise<void>> {
    let resume: () => void = () => undefined;
    let held = false;
    let released = false;
    const resumed = new Promise<void>((resolve) => {
      resume = resolve;
    });
    await page.route(address, async (route) => {
      held = true;
      await resumed;
      await route.continue();
    });
    const release = async (): Promise<void> => {
      if (released) {
        return;
      }
      released = true;
      const answered = held ? page.waitForResponse(address) : null;
      resume();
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
