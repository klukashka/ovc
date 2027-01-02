import type { ConsoleMessage, Locator, Page, Request, Response, Route, WebSocket } from '@playwright/test';

import { parseServerFrame } from '../src/lib/realtime/frames.ts';
import type { BankApiRelay } from './bank-api-relay.ts';
import { readinessDeadlineMilliseconds } from './deployment.ts';
import { expect, type PageDiagnostics } from './fixtures.ts';

export const ownPictureSearchPath = '/api/v1/bank/own/search';
const pictureRoute = '**/api/v1/files/**';

type TransitionEventName =
  | 'request_observed'
  | 'handler_entered'
  | 'fault_armed'
  | 'continuation_started'
  | 'continuation_completed'
  | 'terminal_success'
  | 'terminal_failure'
  | 'fault_disarmed'
  | 'response_observed'
  | 'release_requested'
  | 'release_completed'
  | 'cleanup_failed'
  | 'socket_created'
  | 'socket_ready'
  | 'socket_error'
  | 'socket_closed'
  | 'socket_console';
type TransitionFailure = 'offline' | 'cancellation' | 'other' | 'absent';
type SocketStage = 'before_fault' | 'fault_active' | 'restored';
type SocketConsoleCategory = 'handshake_closed' | 'connection_terminated' | 'cannot_connect';
interface TransitionEvent {
  readonly ordinal: number;
  readonly event: TransitionEventName;
  readonly request?: number;
  readonly kind?: 'picture' | 'refresh';
  readonly failure?: TransitionFailure;
  readonly socket?: number;
  readonly ready?: boolean;
  readonly stage?: SocketStage;
  readonly createdAt?: SocketStage;
  readonly category?: SocketConsoleCategory;
  readonly ambiguous?: boolean;
}

function socketConsole(
  text: string,
  engine: string | undefined,
):
  | {
      readonly address: string;
      readonly category: SocketConsoleCategory;
    }
  | undefined {
  const chromium =
    /^WebSocket connection to '([^'\r\n]+)' failed: Connection closed before receiving a handshake response$/.exec(
      text,
    );
  if (engine === 'chromium' && chromium?.[1] !== undefined)
    return { address: chromium[1], category: 'handshake_closed' };
  const webkit = /^WebSocket connection to '([^'\r\n]+)' failed: Connection terminated unexpectedly$/.exec(text);
  if (engine === 'webkit' && webkit?.[1] !== undefined)
    return { address: webkit[1], category: 'connection_terminated' };
  const firefox =
    /^\[JavaScript Error: "Firefox can’t establish a connection to the server at ([^"\r\n]+)" \{file: "[^"\r\n]*" line: [0-9]+\}\]$/.exec(
      text,
    );
  if (engine === 'firefox' && firefox?.[1] !== undefined)
    return { address: firefox[1].replace(/\.$/, ''), category: 'cannot_connect' };
  return undefined;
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
  private socketStage: SocketStage = 'before_fault';
  private socketCount = 0;
  private readonly liveSockets = new Set<WebSocket>();
  private readonly readySockets = new Set<WebSocket>();

  async waitForSocket(): Promise<void> {
    await expect.poll(() => this.readySockets.size, { timeout: readinessDeadlineMilliseconds }).toBe(1);
    this.expectSameSocket();
  }

  expectSameSocket(): void {
    expect(this.socketCount).toBe(1);
    expect(this.readySockets.size).toBe(1);
    expect(this.liveSockets.size).toBe(1);
  }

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
    if (event === 'fault_armed') this.socketStage = 'fault_active';
    if (event === 'fault_disarmed') this.socketStage = 'restored';
    const identity = request === undefined ? undefined : this.requests.get(request);
    if (request !== undefined && identity === undefined) return;
    this.append({
      ordinal: ++this.ordinal,
      event,
      stage: this.socketStage,
      ...identity,
      ...(failure === undefined ? {} : { failure }),
    });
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

  async observe(page: Page, sharedNow: number, action: () => Promise<void>): Promise<void> {
    if (page.url() !== 'about:blank') throw new Error('bank_outage_clock_requires_blank_page');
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
    const sockets = new Map<
      WebSocket,
      { readonly id: number; readonly createdAt: SocketStage; ready: boolean; readonly detach: () => void }
    >();
    const socketEvent = (event: TransitionEventName, socket: WebSocket): void => {
      const entry = sockets.get(socket);
      if (entry === undefined) return;
      this.append({
        ordinal: ++this.ordinal,
        event,
        socket: entry.id,
        stage: this.socketStage,
        createdAt: entry.createdAt,
        ready: entry.ready,
      });
    };
    const created = (socket: WebSocket): void => {
      this.socketCount += 1;
      if (sockets.size >= 64) {
        this.overflow = true;
        return;
      }
      const received = ({ payload }: { readonly payload: string | Buffer }): void => {
        if (typeof payload !== 'string' || payload.length > 4096 || parseServerFrame(payload)?.type !== 'ready') return;
        const entry = sockets.get(socket);
        if (entry !== undefined && !entry.ready) {
          entry.ready = true;
          if (this.liveSockets.has(socket)) this.readySockets.add(socket);
          socketEvent('socket_ready', socket);
        }
      };
      const error = (): void => {
        socketEvent('socket_error', socket);
      };
      const closed = (): void => {
        this.liveSockets.delete(socket);
        this.readySockets.delete(socket);
        socketEvent('socket_closed', socket);
      };
      this.liveSockets.add(socket);
      sockets.set(socket, {
        id: sockets.size + 1,
        createdAt: this.socketStage,
        ready: false,
        detach: (): void => {
          socket.off('framereceived', received);
          socket.off('socketerror', error);
          socket.off('close', closed);
        },
      });
      socket.on('framereceived', received);
      socket.on('socketerror', error);
      socket.on('close', closed);
      socketEvent('socket_created', socket);
    };
    const consoleMessage = (message: ConsoleMessage): void => {
      if (message.type() !== 'error') return;
      const category = socketConsole(message.text(), engine);
      if (category === undefined) return;
      const matches = [...sockets].filter(([socket]) => socket.url() === category.address);
      const entry = matches.length === 1 ? matches[0]?.[1] : undefined;
      this.append({
        ordinal: ++this.ordinal,
        event: 'socket_console',
        category: category.category,
        stage: this.socketStage,
        ambiguous: entry === undefined,
        ...(entry === undefined ? {} : { socket: entry.id, createdAt: entry.createdAt, ready: entry.ready }),
      });
    };
    const failed = (request: Request): void => {
      if (this.requests.has(request)) this.record('terminal_failure', request, transitionFailure(request, engine));
    };
    page.on('request', requested);
    page.on('response', response);
    page.on('requestfinished', finished);
    page.on('requestfailed', failed);
    page.on('websocket', created);
    page.on('console', consoleMessage);
    try {
      await page.clock.install({ time: sharedNow });
      await action();
      this.expectSameSocket();
      process.stdout.write(
        `${JSON.stringify({
          event: 'bank.picture_transition.observed',
          level: 'INFO',
          events: [...this.events].sort((left, right) => left.ordinal - right.ordinal),
          overflow: this.overflow,
          socketCoverage: 'since_observer_attached',
        })}\n`,
      );
    } catch (cause) {
      throw new Error(
        JSON.stringify({
          event: 'bank.picture_transition.failed',
          level: 'ERROR',
          events: [...this.events].sort((left, right) => left.ordinal - right.ordinal),
          overflow: this.overflow,
          socketCoverage: 'since_observer_attached',
        }),
        { cause },
      );
    } finally {
      page.off('request', requested);
      page.off('response', response);
      page.off('requestfinished', finished);
      page.off('requestfailed', failed);
      page.off('websocket', created);
      page.off('console', consoleMessage);
      for (const entry of sockets.values()) entry.detach();
      sockets.clear();
      this.liveSockets.clear();
      this.readySockets.clear();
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
  relay: BankApiRelay | undefined,
  picture: Request,
  searchFailures: number,
  searchPath = ownPictureSearchPath,
): { readonly close: () => Promise<void>; readonly cancel: () => void } {
  if (relay === undefined) throw new Error('bank_relay_missing');
  const phase = diagnostics.beginBankRequestPhase('api_outage', 1 + searchFailures);
  phase.expect(picture);
  const requests = new Set([picture]);
  const settled = new Set<Request>();
  const searchAddress = new URL(searchPath, page.url()).href;
  const target = new URL(picture.url());
  const selection = relay.arm(target.pathname + target.search, searchPath, searchFailures);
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
  const cancel = (): void => {
    selection.cancel();
    page.off('request', observe);
    page.off('requestfinished', terminal);
    page.off('requestfailed', terminal);
  };
  let closed: Promise<void> | undefined;
  return {
    cancel,
    close: (): Promise<void> => {
      closed ??= (async (): Promise<void> => {
        try {
          await expect.poll(() => settled.size).toBe(1 + searchFailures);
          await phase.close();
          selection.finish();
        } finally {
          cancel();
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
  kind: 'removed_picture' | 'unpublished_picture' = 'removed_picture',
): { readonly finish: () => Promise<void> } {
  const phase = diagnostics.beginBankRequestPhase(kind, 1);
  phase.expect(request);
  const engine = page.context().browser()?.browserType().name();
  let responseSeen = false;
  const response = (answer: Response): void => {
    if (answer.request() === request) responseSeen = true;
  };
  page.on('response', response);
  let settled = false;
  const observe = (terminal: Request): void => {
    if (terminal === request) settled = true;
  };
  page.on('requestfinished', observe);
  page.on('requestfailed', observe);
  const closePhase = async (): Promise<void> => {
    try {
      await phase.close();
    } catch {
      const stage = responseSeen ? 'after_response' : 'before_response';
      const outcome = settled ? transitionFailure(request, engine) : 'pending';
      throw new Error(`bank_picture_terminal_${stage}_${outcome}`);
    }
  };
  let finished: Promise<void> | undefined;
  return {
    finish: (): Promise<void> => {
      finished ??= (async (): Promise<void> => {
        try {
          await expect.poll(() => settled).toBe(true);
        } finally {
          page.off('response', response);
          page.off('requestfinished', observe);
          page.off('requestfailed', observe);
          await closePhase();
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
