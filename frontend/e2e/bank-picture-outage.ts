import type { Locator, Page, Request, Response, Route } from '@playwright/test';

import { expect, type PageDiagnostics } from './fixtures.ts';

export const ownPictureSearchPath = '/api/v1/bank/own/search';
const pictureRoute = '**/api/v1/files/**';

type TransitionEventName =
  | 'request_observed'
  | 'handler_entered'
  | 'api_stopped'
  | 'continuation_started'
  | 'continuation_completed'
  | 'terminal_success'
  | 'terminal_failure'
  | 'api_ready'
  | 'response_observed'
  | 'release_requested'
  | 'release_completed'
  | 'cleanup_failed';
type TransitionFailure = 'offline' | 'cancellation' | 'other' | 'absent';
interface TransitionEvent {
  readonly ordinal: number;
  readonly event: TransitionEventName;
  readonly request?: number;
  readonly kind?: 'picture' | 'refresh';
  readonly failure?: TransitionFailure;
}

function transitionFailure(request: Request, engine: string | undefined): TransitionFailure {
  const reason = request.failure()?.errorText;
  if (reason === undefined) return 'absent';
  const known = {
    chromium: { offline: 'net::ERR_INTERNET_DISCONNECTED', cancellation: 'net::ERR_ABORTED' },
    firefox: { offline: 'NS_ERROR_OFFLINE', cancellation: 'NS_BINDING_ABORTED' },
    webkit: { offline: 'The Internet connection appears to be offline.', cancellation: 'cancelled' },
  };
  if (engine === 'chromium' || engine === 'firefox' || engine === 'webkit') {
    if (reason === known[engine].offline) return 'offline';
    if (reason === known[engine].cancellation) return 'cancellation';
  }
  return 'other';
}

export class BankPictureTransition {
  private ordinal = 0;
  private readonly observed = new WeakMap<Request, number>();
  private readonly requests = new Map<Request, { readonly request: number; readonly kind: 'picture' | 'refresh' }>();
  private readonly events: TransitionEvent[] = [];
  private overflow = false;
  private searchPath: string | undefined;

  watchSearch(path = ownPictureSearchPath): void {
    this.searchPath = path;
  }

  private append(event: TransitionEvent): void {
    if (this.events.length < 64) this.events.push(event);
    else this.overflow = true;
  }

  track(request: Request, kind: 'picture' | 'refresh'): void {
    if (this.requests.has(request)) return;
    if (this.requests.size >= 64) {
      this.overflow = true;
      return;
    }
    const identity = { request: this.requests.size + 1, kind };
    this.requests.set(request, identity);
    const ordinal = this.observed.get(request);
    if (ordinal !== undefined) this.append({ ordinal, event: 'request_observed', ...identity });
  }

  record(event: TransitionEventName, request?: Request, failure?: TransitionFailure): void {
    const identity = request === undefined ? undefined : this.requests.get(request);
    if (request !== undefined && identity === undefined) return;
    this.append({ ordinal: ++this.ordinal, event, ...identity, ...(failure === undefined ? {} : { failure }) });
  }

  async run(action: () => Promise<void>, cleanup: () => Promise<void>): Promise<void> {
    const failures: unknown[] = [];
    try {
      await action();
    } catch (error) {
      failures.push(error);
    } finally {
      try {
        await cleanup();
      } catch (error) {
        this.record('cleanup_failed');
        failures.push(error);
      }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1)
      throw new AggregateError(failures, 'BANK picture transition and cleanup failed', { cause: failures[0] });
  }

  async observe(page: Page, action: () => Promise<void>): Promise<void> {
    const requested = (request: Request): void => {
      this.observed.set(request, ++this.ordinal);
      if (
        this.searchPath !== undefined &&
        request.method() === 'POST' &&
        new URL(request.url()).pathname === this.searchPath
      ) {
        this.searchPath = undefined;
        this.track(request, 'refresh');
      }
    };
    const response = (response: Response): void => {
      this.record('response_observed', response.request());
    };
    const finished = (request: Request): void => {
      this.record('terminal_success', request);
    };
    const engine = page.context().browser()?.browserType().name();
    const failed = (request: Request): void => {
      if (this.requests.has(request)) this.record('terminal_failure', request, transitionFailure(request, engine));
    };
    page.on('request', requested);
    page.on('response', response);
    page.on('requestfinished', finished);
    page.on('requestfailed', failed);
    try {
      await action();
    } catch (cause) {
      throw new Error(
        JSON.stringify({
          event: 'bank.picture_transition.failed',
          level: 'ERROR',
          events: [...this.events].sort((left, right) => left.ordinal - right.ordinal),
          overflow: this.overflow,
        }),
        { cause },
      );
    } finally {
      page.off('request', requested);
      page.off('response', response);
      page.off('requestfinished', finished);
      page.off('requestfailed', failed);
      this.requests.clear();
    }
  }
}

export async function holdBankPicture(
  page: Page,
  transition?: BankPictureTransition,
): Promise<{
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
      transition?.track(route.request(), 'picture');
      transition?.record('handler_entered', route.request());
      arrived(route.request());
      await resumed;
      transition?.record('continuation_started', route.request());
      await route.continue();
      transition?.record('continuation_completed', route.request());
    })();
    entered.add(continued);
    return continued;
  };
  await page.route(pictureRoute, handler, { times: 1 });
  let released: Promise<void> | undefined;
  return {
    requested,
    release: (): Promise<void> => {
      released ??= (async (): Promise<void> => {
        resume();
        try {
          await Promise.all(entered);
        } finally {
          await page.unroute(pictureRoute, handler);
        }
      })();
      return released;
    },
  };
}

export async function holdBankRefresh(
  page: Page,
  transition: BankPictureTransition,
): Promise<{
  readonly requested: Promise<Request>;
  readonly release: () => Promise<void>;
}> {
  let resume: () => void = () => undefined;
  let arrived: (request: Request) => void = () => undefined;
  const earlyTerminals = new WeakSet<Request>();
  let heldRequest: Request | undefined;
  let continued: Promise<void> | undefined;
  const requested = new Promise<Request>((resolve) => {
    arrived = resolve;
  });
  const resumed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const terminal = (request: Request): void => {
    earlyTerminals.add(request);
  };
  const response = (answer: Response): void => {
    terminal(answer.request());
  };
  page.on('response', response);
  page.on('requestfinished', terminal);
  page.on('requestfailed', terminal);
  const detach = (): void => {
    page.off('response', response);
    page.off('requestfinished', terminal);
    page.off('requestfailed', terminal);
  };
  const address = new URL(ownPictureSearchPath, page.url()).href;
  const handler = (route: Route): Promise<void> => {
    const held = route.request();
    heldRequest = held;
    transition.track(held, 'refresh');
    transition.record('handler_entered', held);
    arrived(held);
    continued = (async (): Promise<void> => {
      await resumed;
      if (earlyTerminals.has(held)) throw new Error('bank_refresh_terminal_before_continue');
      detach();
      transition.record('continuation_started', route.request());
      await route.continue();
      transition.record('continuation_completed', route.request());
    })();
    return continued;
  };
  await page.route(address, handler, { times: 1 });
  let released: Promise<void> | undefined;
  return {
    requested,
    release: (): Promise<void> => {
      released ??= (async (): Promise<void> => {
        if (heldRequest === undefined) {
          detach();
          resume();
          await page.unroute(address, handler);
          return;
        }
        const request = heldRequest;
        const answer = page.waitForResponse((response) => response.request() === request);
        resume();
        await transition.run(
          async () => {
            const [result] = await Promise.all([answer, continued]);
            if (result.status() !== 200 || (await result.finished()) !== null)
              throw new Error('bank_refresh_recovery_failed');
          },
          async () => {
            detach();
            await page.unroute(address, handler);
          },
        );
      })();
      return released;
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
  const phase = diagnostics.beginBankRequestPhase('api_outage', 1 + searchFailures);
  phase.expect(picture);
  const requests = new Set([picture]);
  const settled = new Set<Request>();
  const searchAddress = new URL(searchPath, page.url()).href;
  const observe = (request: Request): void => {
    if (searchFailures > 0 && request.method() === 'POST' && request.url() === searchAddress) {
      phase.expect(request);
      requests.add(request);
    }
  };
  const terminal = (request: Request): void => {
    if (requests.has(request)) settled.add(request);
  };
  page.on('request', observe);
  page.on('requestfinished', terminal);
  page.on('requestfailed', terminal);
  let closed: Promise<void> | undefined;
  return {
    close: (): Promise<void> => {
      closed ??= (async (): Promise<void> => {
        try {
          await expect.poll(() => settled.size).toBe(1 + searchFailures);
          await phase.close();
        } finally {
          page.off('request', observe);
          page.off('requestfinished', terminal);
          page.off('requestfailed', terminal);
        }
      })();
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
    await image.dispose();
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
