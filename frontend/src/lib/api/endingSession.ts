import { accessSessionID } from './accessSessionID.ts';
import { clearEndedCookie, withinCookieDeadline } from './cookieBoundFetch.ts';
import type { EndingSend, Scheduler, SessionDependencies } from './session.ts';

const endingGrants = new WeakMap<ReadonlySet<Promise<unknown>>, Promise<void>>();

export function holdEndingLock(
  dependencies: SessionDependencies,
  actions: ReadonlySet<Promise<unknown>>,
  lock: string,
): Promise<void> {
  const existing = endingGrants.get(actions);
  if (existing !== undefined) return existing;
  const grant = new Promise<void>((granted, refused) => {
    void dependencies.locks
      .request(lock, async () => {
        granted();
        while (actions.size > 0) await Promise.allSettled([...actions]);
        endingGrants.delete(actions);
      })
      .catch((error: unknown) => {
        endingGrants.delete(actions);
        refused(error instanceof Error ? error : new Error('the ending lock was refused'));
      });
  });
  endingGrants.set(actions, grant);
  return grant;
}

export function settleRequestsForEnding(scheduler: Scheduler, requests: ReadonlySet<Promise<unknown>>): Promise<void> {
  if (requests.size === 0) return Promise.resolve();
  return new Promise((resolve) => {
    const cancel = scheduler.schedule(15_000, resolve);
    const settle = async (): Promise<void> => {
      while (requests.size > 0) await Promise.allSettled([...requests]);
      cancel();
      resolve();
    };
    void settle();
  });
}

interface EndingOptions {
  readonly token: () => string | null;
  readonly currentEpoch: () => boolean;
  readonly hasPush: () => boolean;
  readonly send: EndingSend;
  readonly watch: (response: Response) => Promise<Response>;
  readonly expired: (response: Response) => Promise<boolean>;
  readonly renew: (sessionId: string | null) => Promise<boolean>;
  readonly refreshLock: string;
  readonly dependencies: SessionDependencies;
}

export async function preparePushEnding(
  original: string | null,
  options: Pick<EndingOptions, 'currentEpoch' | 'token' | 'send' | 'dependencies'>,
  parent?: AbortSignal,
): Promise<void> {
  const id = accessSessionID(original);
  if (id === null) return;
  await withinCookieDeadline(
    options.dependencies.scheduler,
    async (signal) => {
      const current = (): boolean =>
        !signal.aborted && options.currentEpoch() && accessSessionID(options.token()) === id;
      const { rememberPushBeforeEnding } = await import('../push/pushEnding.ts');
      await rememberPushBeforeEnding(options.dependencies.origin, id, options.send, signal, current);
    },
    parent,
    1_200,
  ).catch(() => undefined);
}

export function endingSession(
  original: string | null,
  options: EndingOptions,
): { readonly sameSession: () => boolean; readonly send: EndingSend } {
  const sessionId = accessSessionID(original);
  const sameSession = (): boolean =>
    options.currentEpoch() && (sessionId === null || accessSessionID(options.token()) === sessionId);
  const send: EndingSend = async (request): Promise<Response> => {
    const sendCurrent = (outgoing: Request): Promise<Response> => {
      outgoing.signal.throwIfAborted();
      if (!sameSession()) throw new DOMException('the session changed before the ending request', 'AbortError');
      return options.send(outgoing);
    };
    const retry = request.clone();
    const sentToken = options.token();
    let response = await sendCurrent(request);
    if (sameSession() && response.status === 401 && (await options.expired(response.clone())) && sameSession()) {
      if (options.token() !== sentToken || (await options.renew(sessionId))) {
        if (options.hasPush()) await preparePushEnding(original, options, retry.signal);
        response = await sendCurrent(retry);
      }
    }
    if (response.ok && sessionId !== null && response.headers.get('X-OVC-Clear-Ended') === '1') {
      await withinCookieDeadline(options.dependencies.scheduler, (signal) =>
        clearEndedCookie(options.dependencies, options.refreshLock, sessionId, signal),
      ).catch(() => undefined);
    }
    return sameSession() ? options.watch(response) : response;
  };
  return { sameSession, send };
}
