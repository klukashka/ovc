import { createContext, useContext, useState, useSyncExternalStore } from 'react';

import { type ApiError, apiErrorFrom } from './client.ts';
import { type components, meLanguageValues, meRoleValues, meStateValues, meThemeValues } from './schema.ts';
import type { AuthTransport, UploadTransfer } from './transport.ts';

export type Me = components['schemas']['Me'];

type AccessToken = components['schemas']['AccessToken'];

export interface LockManagerLike {
  request<Result>(name: string, callback: () => Promise<Result>): Promise<Result>;
}

export interface Scheduler {
  schedule(milliseconds: number, task: () => void): () => void;
  wallClock(): number;
}

export type SignedOutReason = 'anonymous' | 'signedOut' | 'blocked' | 'accountDeleted' | 'sessionEnded';

export type RefreshResult =
  | { readonly kind: 'renewed' }
  | { readonly kind: 'ended'; readonly reason: SignedOutReason }
  | { readonly kind: 'superseded' };

export type SessionState =
  | { readonly kind: 'unknown' }
  | { readonly kind: 'unavailable' }
  | { readonly kind: 'signedOut'; readonly reason: SignedOutReason }
  | { readonly kind: 'signedIn'; readonly me: Me };

export type EndingSend = (request: Request) => Promise<Response>;

export type EndingReason = 'signedOut' | 'accountDeleted';

export type SignInResult =
  | { readonly kind: 'signedIn' }
  | { readonly kind: 'refused'; readonly error: ApiError; readonly retryAfterSeconds: number | null };

export interface SessionDependencies {
  readonly origin: string;
  readonly transport: AuthTransport;
  readonly locks: LockManagerLike;
  readonly scheduler: Scheduler;
}

const refreshLock = 'ovc-refresh';
const endingLock = 'ovc-ending';
const refreshShare = 0.8;
const refreshTimeoutMilliseconds = 15_000;
const proactiveRetryMilliseconds = 30_000;
const apiPrefix = '/api/';
const superseded: RefreshResult = { kind: 'superseded' };
const renewed: RefreshResult = { kind: 'renewed' };

function oneOf<Value extends string>(values: readonly Value[], candidate: unknown): candidate is Value {
  return values.some((value) => value === candidate);
}

function isAccessToken(value: unknown): value is AccessToken {
  return (
    typeof value === 'object' &&
    value !== null &&
    'access_token' in value &&
    typeof value.access_token === 'string' &&
    'expires_in' in value &&
    typeof value.expires_in === 'number' &&
    value.expires_in > 0
  );
}

function isMe(value: unknown): value is Me {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    typeof value.id === 'string' &&
    'name' in value &&
    typeof value.name === 'string' &&
    'email' in value &&
    typeof value.email === 'string' &&
    'email_verified' in value &&
    typeof value.email_verified === 'boolean' &&
    'timezone' in value &&
    typeof value.timezone === 'string' &&
    'avatar_id' in value &&
    (value.avatar_id === null || typeof value.avatar_id === 'string') &&
    'reclaim_pending' in value &&
    typeof value.reclaim_pending === 'boolean' &&
    'role' in value &&
    oneOf(meRoleValues, value.role) &&
    'state' in value &&
    oneOf(meStateValues, value.state) &&
    'language' in value &&
    oneOf(meLanguageValues, value.language) &&
    'theme' in value &&
    oneOf(meThemeValues, value.theme)
  );
}

async function errorOf(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().then(
    (parsed: unknown) => parsed,
    () => undefined,
  );
  return apiErrorFrom(response.status, body);
}

function retryAfter(response: Response): number | null {
  const header = response.headers.get('Retry-After');
  if (header === null || !/^[0-9]+$/.test(header)) {
    return null;
  }
  return Number(header);
}

async function drainOwnedResponse(
  response: Response,
  signal: AbortSignal,
  owner: 'refresh_refusal' | 'account',
): Promise<void> {
  if (signal.aborted) throw new Error(`${owner}_body_aborted`);
  if (response.body === null) return;
  let stop = (): void => undefined;
  const cancelled = new Promise<never>((_resolve, reject) => {
    stop = (): void => {
      reject(new Error(`${owner}_body_aborted`));
    };
    signal.addEventListener('abort', stop, { once: true });
  });
  const implementation = await Promise.race([import('./ownedResponse.ts'), cancelled]).finally(() => {
    signal.removeEventListener('abort', stop);
  });
  await implementation.drainOwnedResponse(response, signal, owner);
}

export class Session {
  private readonly deps: SessionDependencies;
  private current: SessionState = { kind: 'unknown' };
  private token: string | null = null;
  private tokenExpiresAt = 0;
  private epoch = 0;
  private pendingRefresh: Promise<RefreshResult> | null = null;
  private readonly endingActions = new Set<Promise<unknown>>();
  private readonly requestsInFlight = new Set<Promise<unknown>>();
  private cancelScheduled: (() => void) | null = null;
  private readonly listeners = new Set<() => void>();
  private readonly tokenListeners = new Set<(token: string, epoch: number) => void>();

  constructor(dependencies: SessionDependencies) {
    this.deps = dependencies;
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  readonly snapshot = (): SessionState => this.current;

  readonly currentEpoch = (): number => this.epoch;

  readonly currentAccessToken = (): string | null => this.token;

  readonly subscribeTokens = (listener: (token: string, epoch: number) => void): (() => void) => {
    this.tokenListeners.add(listener);
    return (): void => {
      this.tokenListeners.delete(listener);
    };
  };

  readonly whileEnding = async <Result>(
    work: (send: EndingSend) => Promise<Result>,
    endsWith: (result: Result) => EndingReason | null = () => null,
  ): Promise<Result> => {
    const epoch = this.epoch;
    const original = this.token;
    const implementation = import('./endingSession.ts');
    const beforeEnding = {
      token: this.currentAccessToken,
      currentEpoch: (): boolean => epoch === this.epoch,
      send: (request: Request): Promise<Response> => {
        if (!this.isOwnApi(request.url)) throw new Error('ending requires the own API');
        return this.deps.transport.send(this.withToken(request));
      },
      dependencies: this.deps,
    };
    const hasPush = (): boolean => this.current.kind === 'signedIn' && this.current.me.web_push != null;
    if (hasPush() && this.endingActions.size === 0) {
      const { preparePushEnding } = await implementation;
      await preparePushEnding(original, beforeEnding);
    }
    const running = implementation.then(async ({ endingSession, holdEndingLock, settleRequestsForEnding }) => {
      await settleRequestsForEnding(this.deps.scheduler, this.requestsInFlight);
      await holdEndingLock(this.deps, this.endingActions, endingLock);
      const ending = endingSession(original, {
        ...beforeEnding,
        hasPush,
        watch: (response) => this.watch(response, epoch),
        expired: async (response) => (await errorOf(response)).code === 'token_expired',
        renew: (id) => this.renewEndingSession(epoch, id),
        refreshLock,
      });
      const result = await work(ending.send);
      const reason = endsWith(result);
      if (reason !== null && ending.sameSession()) this.end({ kind: 'signedOut', reason });
      return result;
    });
    this.endingActions.add(running);
    try {
      return await running;
    } finally {
      this.endingActions.delete(running);
    }
  };

  readonly refreshAfterSocketRefusal = async (): Promise<RefreshResult> => {
    if (!(await this.survivesOwnEnding())) return superseded;
    const epoch = this.epoch;
    await this.passEndingLock();
    return epoch === this.epoch && (await this.survivesOwnEnding()) ? this.refresh() : superseded;
  };

  readonly freshToken = async (minimumValidityMilliseconds: number, epoch: number): Promise<string | null> => {
    if (epoch !== this.epoch) {
      return null;
    }
    if (this.token !== null && this.tokenExpiresAt - this.deps.scheduler.wallClock() > minimumValidityMilliseconds) {
      return this.token;
    }
    const result = await this.refresh();
    return result.kind === 'renewed' && epoch === this.epoch ? this.token : null;
  };

  readonly authorizedFetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    return this.authorizedRequest(new Request(input, init));
  };

  readonly cookieBoundFetch: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const epoch = this.epoch;
    const { sendWithRefreshCookie } = await import('./cookieBoundFetch.ts');
    return sendWithRefreshCookie(this, this.deps, refreshLock, request, epoch, (id, signal) =>
      this.renewCookieConfirmation(epoch, id, signal),
    );
  };

  private async renewCookieConfirmation(epoch: number, id: string, signal: AbortSignal): Promise<void> {
    if (this.tokenExpiresAt - this.deps.scheduler.wallClock() <= 1_000) {
      if ((await this.refreshNow(epoch, id, signal)).kind !== 'renewed') {
        throw new DOMException('could not renew the session for email confirmation', 'AbortError');
      }
    }
  }

  readonly authorizedUpload = (request: Request, upload: UploadTransfer): Promise<Response> => {
    if (!this.isOwnApi(request.url)) throw new Error('uploads require the own API');
    const headers = new Headers(request.headers);
    headers.delete('Content-Type');
    return this.authorizedRequest(new Request(request, { headers }), upload);
  };

  private async renewEndingSession(epoch: number, id: string | null): Promise<boolean> {
    if (id === null) return (await this.refresh()).kind === 'renewed';
    const { withinCookieDeadline } = await import('./cookieBoundFetch.ts');
    const outcome = await withinCookieDeadline(this.deps.scheduler, (signal) =>
      this.deps.locks.request(refreshLock, () => {
        signal.throwIfAborted();
        return epoch === this.epoch ? this.refreshNow(epoch, id, signal) : Promise.resolve(superseded);
      }),
    );
    return outcome.kind === 'renewed';
  }

  private passEndingLock(): Promise<void> {
    return new Promise((passed, failed) => {
      const cancelDeadline = this.deps.scheduler.schedule(refreshTimeoutMilliseconds, passed);
      this.deps.locks
        .request(endingLock, () => Promise.resolve())
        .then(
          () => {
            cancelDeadline();
            passed();
          },
          (error: unknown) => {
            cancelDeadline();
            failed(error instanceof Error ? error : new Error('the ending lock was refused'));
          },
        );
    });
  }

  private async survivesOwnEnding(): Promise<boolean> {
    const epoch = this.epoch;
    while (this.endingActions.size > 0) {
      await Promise.allSettled([...this.endingActions]);
    }
    return epoch === this.epoch;
  }

  private async authorizedRequest(request: Request, upload?: UploadTransfer): Promise<Response> {
    request.signal.throwIfAborted();
    if (this.endingActions.size > 0 && !(await this.survivesOwnEnding())) {
      throw new DOMException('the session ended before the request was sent', 'AbortError');
    }
    request.signal.throwIfAborted();
    const exchange = this.exchange(request, upload);
    if (request.method !== 'GET') return exchange;
    this.requestsInFlight.add(exchange);
    try {
      return await exchange;
    } finally {
      this.requestsInFlight.delete(exchange);
    }
  }

  private async exchange(request: Request, upload: UploadTransfer | undefined): Promise<Response> {
    const retry = request.clone();
    const sentToken = this.token;
    const epoch = this.epoch;
    const response = await this.deps.transport.send(this.withToken(request), upload);
    if (epoch !== this.epoch) {
      return response;
    }
    if (response.status === 401 && (await errorOf(response.clone())).code === 'token_expired') {
      if (epoch !== this.epoch) {
        return response;
      }
      const replaced = this.token !== null && this.token !== sentToken;
      if ((replaced || (await this.refresh()).kind === 'renewed') && epoch === this.epoch) {
        retry.signal.throwIfAborted();
        const retried = await this.deps.transport.send(this.withToken(retry), upload);
        return epoch === this.epoch ? this.watch(retried, epoch) : retried;
      }
    }
    return epoch === this.epoch ? this.watch(response, epoch) : response;
  }

  readonly start = async (): Promise<void> => {
    this.set({ kind: 'unknown' });
    const epoch = this.epoch;
    try {
      if ((await this.refresh()).kind === 'renewed') {
        await this.loadMe();
      }
    } catch {
      if (epoch === this.epoch) {
        this.end({ kind: 'unavailable' });
      }
    }
  };

  readonly refresh = async (): Promise<RefreshResult> => {
    if (this.pendingRefresh !== null) {
      return this.pendingRefresh;
    }
    const epoch = this.epoch;
    const pending = this.deps.locks
      .request(refreshLock, () => (epoch === this.epoch ? this.refreshNow(epoch) : Promise.resolve(superseded)))
      .finally(() => {
        if (this.pendingRefresh === pending) {
          this.pendingRefresh = null;
        }
      });
    this.pendingRefresh = pending;
    return pending;
  };

  readonly signIn = async (email: string, password: string): Promise<SignInResult> => {
    const epoch = this.epoch;
    const { passwordSignIn } = await import('./cookieBoundFetch.ts');
    const response = await passwordSignIn(this.deps, refreshLock, email, password, () => epoch === this.epoch);
    if (!response.ok) {
      return { kind: 'refused', error: await errorOf(response), retryAfterSeconds: retryAfter(response) };
    }
    const token: unknown = await response.json();
    if (epoch !== this.epoch) {
      throw new Error('the session changed while signing in');
    }
    await this.installAccount(token, epoch);
    if (this.current.kind !== 'signedIn') {
      throw new Error('the session ended while the account was loading');
    }
    return { kind: 'signedIn' };
  };

  readonly adopt = async (token: unknown): Promise<void> => {
    this.epoch += 1;
    this.pendingRefresh = null;
    await this.installAccount(token, this.epoch);
  };

  readonly updateAccount = (value: unknown): void => {
    if (!isMe(value)) {
      throw new Error('the server answered an account of an unexpected shape');
    }
    if (this.current.kind !== 'signedIn' || this.current.me.id !== value.id) {
      throw new Error('the updated account is not the signed-in account');
    }
    this.set({ kind: 'signedIn', me: value });
  };

  readonly endRevoked = (reason: 'signedOut' | 'accountDeleted'): void => {
    this.end({ kind: 'signedOut', reason });
  };

  readonly reloadAccount = async (): Promise<void> => {
    await this.loadMe();
  };

  readonly signOut = async (): Promise<void> => {
    await this.whileEnding(
      async (send) => {
        const response = await send(new Request(`${this.deps.origin}/api/v1/auth/logout`, { method: 'POST' }));
        if (response.ok) return;
        const error = await errorOf(response);
        if (response.status !== 401 || error.code === 'token_expired') throw error;
      },
      () => 'signedOut',
    );
  };

  private async installAccount(token: unknown, epoch: number): Promise<void> {
    try {
      this.acceptToken(token);
      await this.loadMe();
      if (epoch === this.epoch && this.current.kind !== 'signedIn') {
        this.end(this.current);
      }
    } catch (error) {
      if (epoch === this.epoch) {
        this.end({ kind: 'unavailable' });
      }
      throw error;
    }
  }

  private withToken(request: Request): Request {
    if (this.token === null || !this.isOwnApi(request.url)) {
      return request;
    }
    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${this.token}`);
    return new Request(request, { headers });
  }

  private isOwnApi(address: string): boolean {
    const url = new URL(address);
    return url.origin === this.deps.origin && url.pathname.startsWith(apiPrefix);
  }

  private async watch(response: Response, epoch: number): Promise<Response> {
    if (
      response.status === 403 &&
      (await errorOf(response.clone())).code === 'account_blocked' &&
      epoch === this.epoch
    ) {
      this.end({ kind: 'signedOut', reason: 'blocked' });
    } else if (response.status === 401 && this.current.kind === 'signedIn') {
      this.end({ kind: 'signedOut', reason: 'sessionEnded' });
    }
    return response;
  }

  private async refreshNow(
    epoch: number,
    sessionId?: string,
    signal = AbortSignal.timeout(refreshTimeoutMilliseconds),
  ): Promise<RefreshResult> {
    const response = await this.deps.transport.refresh(signal, sessionId);
    if (sessionId !== undefined) signal.throwIfAborted();
    if (epoch !== this.epoch) {
      if (response.status === 401 || response.status === 204)
        await drainOwnedResponse(response, signal, 'refresh_refusal');
      return superseded;
    }
    if (response.status === 200) {
      const token: unknown = await response.json();
      if (epoch !== this.epoch) {
        return superseded;
      }
      if (!isAccessToken(token)) {
        throw new Error('the server answered an access token of an unexpected shape');
      }
      if (sessionId === undefined) {
        const owner = await this.ownerOf(token, epoch);
        if (owner === 'superseded') return superseded;
        if (owner === 'another') return this.endWith('anonymous');
      } else {
        const { accessSessionID } = await import('./accessSessionID.ts');
        signal.throwIfAborted();
        if (epoch !== this.epoch || accessSessionID(token.access_token) !== sessionId) return superseded;
      }
      this.acceptToken(token);
      return renewed;
    }
    if (response.status === 204 || response.status === 401) {
      const ended = this.endWith(this.current.kind === 'signedIn' ? 'sessionEnded' : 'anonymous');
      const endedEpoch = this.epoch;
      await drainOwnedResponse(response, signal, 'refresh_refusal');
      return endedEpoch === this.epoch ? ended : superseded;
    }
    const error = await errorOf(response);
    if (sessionId !== undefined) signal.throwIfAborted();
    if (epoch !== this.epoch) {
      return superseded;
    }
    if (error.code === 'account_blocked') {
      return this.endWith('blocked');
    }
    throw error;
  }

  private endWith(reason: SignedOutReason): RefreshResult {
    this.end({ kind: 'signedOut', reason });
    return { kind: 'ended', reason };
  }

  private async ownerOf(token: AccessToken, epoch: number): Promise<'shown' | 'another' | 'superseded'> {
    if (this.current.kind !== 'signedIn') {
      return 'shown';
    }
    const shown = this.current.me.id;
    const signal = AbortSignal.timeout(refreshTimeoutMilliseconds);
    const response = await this.deps.transport.me(token.access_token, signal);
    if (epoch !== this.epoch) {
      await drainOwnedResponse(response, signal, 'account');
      return 'superseded';
    }
    if (!response.ok) {
      const error = await errorOf(response);
      if (epoch !== this.epoch) {
        return 'superseded';
      }
      throw error;
    }
    const me: unknown = await response.json();
    if (epoch !== this.epoch) {
      return 'superseded';
    }
    if (!isMe(me)) {
      throw new Error('the server answered an account of an unexpected shape');
    }
    return me.id === shown ? 'shown' : 'another';
  }

  private acceptToken(value: unknown): void {
    if (!isAccessToken(value)) {
      throw new Error('the server answered an access token of an unexpected shape');
    }
    this.token = value.access_token;
    this.tokenExpiresAt = this.deps.scheduler.wallClock() + value.expires_in * 1000;
    for (const listener of this.tokenListeners) {
      listener(value.access_token, this.epoch);
    }
    this.scheduleRefresh(value.expires_in * 1000 * refreshShare, value.expires_in * 1000 * (1 - refreshShare));
  }

  private scheduleRefresh(delay: number, remaining: number): void {
    this.cancelScheduled?.();
    const epoch = this.epoch;
    this.cancelScheduled = this.deps.scheduler.schedule(delay, () => {
      this.refresh().catch(() => {
        if (epoch === this.epoch && remaining > proactiveRetryMilliseconds) {
          this.scheduleRefresh(proactiveRetryMilliseconds, remaining - proactiveRetryMilliseconds);
        }
      });
    });
  }

  private async loadMe(): Promise<void> {
    const epoch = this.epoch;
    const signal = AbortSignal.timeout(refreshTimeoutMilliseconds);
    const response = await this.authorizedFetch(`${this.deps.origin}/api/v1/users/me`, { signal });
    if (epoch !== this.epoch) {
      await drainOwnedResponse(response, signal, 'account');
      return;
    }
    if (response.status === 401 || response.status === 403) {
      if (this.current.kind !== 'signedOut') {
        this.end({ kind: 'signedOut', reason: 'anonymous' });
      }
      await drainOwnedResponse(response, signal, 'account');
      return;
    }
    if (!response.ok) {
      throw await errorOf(response);
    }
    const me: unknown = await response.json();
    if (epoch !== this.epoch) {
      return;
    }
    if (!isMe(me)) {
      throw new Error('the server answered an account of an unexpected shape');
    }
    this.set({ kind: 'signedIn', me });
  }

  private end(state: SessionState): void {
    this.epoch += 1;
    this.token = null;
    this.tokenExpiresAt = 0;
    this.pendingRefresh = null;
    this.cancelScheduled?.();
    this.cancelScheduled = null;
    this.set(state);
  }

  private set(state: SessionState): void {
    this.current = state;
    for (const listener of this.listeners) {
      listener();
    }
  }
}

export const browserScheduler: Scheduler = {
  schedule: (milliseconds, task) => {
    const handle = window.setTimeout(task, milliseconds);
    return (): void => {
      window.clearTimeout(handle);
    };
  },
  wallClock: () => Date.now(),
};

export function browserLocks(locks: LockManager | undefined): LockManagerLike {
  if (locks === undefined) {
    throw new Error('The Web Locks API is required to keep sessions consistent across tabs');
  }
  return {
    request: <Result>(name: string, callback: () => Promise<Result>): Promise<Result> => locks.request(name, callback),
  };
}

export const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (session === null) {
    throw new Error('SessionContext is not provided');
  }
  return session;
}

export function useSessionState(): SessionState {
  const session = useSession();
  return useSyncExternalStore(session.subscribe, session.snapshot);
}

export function useSignedInAccount(): Me {
  const state = useSessionState();
  if (state.kind !== 'signedIn') {
    throw new Error('a signed-in page rendered without a signed-in account');
  }
  return state.me;
}

export type SignOutState = 'idle' | 'busy' | 'failed';

export interface SignOut {
  readonly state: SignOutState;
  readonly signOut: () => void;
}

export function useSignOut(
  onSignedOut: () => void,
  onFailed: () => void = () => undefined,
  prepare: () => Promise<void> = () => Promise.resolve(),
): SignOut {
  const session = useSession();
  const [state, setState] = useState<SignOutState>('idle');
  return {
    state,
    signOut: (): void => {
      if (state === 'busy') {
        return;
      }
      setState('busy');
      void prepare()
        .then(() => session.signOut())
        .then(onSignedOut, () => {
          setState('failed');
          onFailed();
        });
    },
  };
}
