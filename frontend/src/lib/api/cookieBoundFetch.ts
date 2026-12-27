import { accessSessionID } from './accessSessionID.ts';
import type { Scheduler, Session, SessionDependencies } from './session.ts';

const replacementRoutes = new Set(['POST /api/v1/auth/verify-email', 'POST /api/v1/auth/external/finish']);

export async function withinCookieDeadline<Result>(
  scheduler: Scheduler,
  run: (signal: AbortSignal) => Promise<Result>,
  parent?: AbortSignal,
  milliseconds = 15_000,
): Promise<Result> {
  parent?.throwIfAborted();
  const controller = new AbortController();
  const signal = controller.signal;
  const stop = (): void => {
    controller.abort(parent?.reason);
  };
  const cancel = scheduler.schedule(milliseconds, () => {
    controller.abort(new DOMException('the browser cookie request timed out', 'TimeoutError'));
  });
  let abort = (): void => undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    abort = (): void => {
      const reason: unknown = signal.reason;
      reject(
        reason instanceof Error ? reason : new DOMException('the browser cookie request was cancelled', 'AbortError'),
      );
    };
    signal.addEventListener('abort', abort, { once: true });
  });
  parent?.addEventListener('abort', stop, { once: true });
  try {
    return await Promise.race([expired, run(signal)]);
  } finally {
    cancel();
    parent?.removeEventListener('abort', stop);
    signal.removeEventListener('abort', abort);
  }
}

export async function sendWithRefreshCookie(
  session: Session,
  dependencies: SessionDependencies,
  refreshLock: string,
  request: Request,
  epoch: number,
  prepareConfirmation: (sessionId: string, signal: AbortSignal) => Promise<void>,
): Promise<Response> {
  const address = new URL(request.url);
  if (address.origin !== dependencies.origin || !replacementRoutes.has(`${request.method} ${address.pathname}`)) {
    throw new Error('cookie-bound requests require an OVC session replacement route');
  }
  return withinCookieDeadline(
    dependencies.scheduler,
    (signal) =>
      dependencies.locks.request(refreshLock, async () => {
        const assertCurrent = (): void => {
          signal.throwIfAborted();
          if (session.currentEpoch() !== epoch)
            throw new DOMException('the session changed before the cookie-bound request', 'AbortError');
        };
        assertCurrent();
        const confirming = address.pathname === '/api/v1/auth/verify-email';
        const id = accessSessionID(session.currentAccessToken());
        if (confirming && id !== null) await prepareConfirmation(id, signal);
        assertCurrent();
        const headers = new Headers(request.headers);
        const token = session.currentAccessToken();
        if (confirming && token !== null) headers.set('Authorization', `Bearer ${token}`);
        return dependencies.transport.send(new Request(request, { headers, signal }));
      }),
    request.signal,
  );
}

export function passwordSignIn(
  dependencies: SessionDependencies,
  refreshLock: string,
  email: string,
  password: string,
  current: () => boolean,
): Promise<Response> {
  return withinCookieDeadline(dependencies.scheduler, (signal) =>
    dependencies.locks.request(refreshLock, () => {
      signal.throwIfAborted();
      if (!current()) throw new Error('the session changed before signing in');
      return dependencies.transport.login(email, password, signal);
    }),
  );
}

export async function clearEndedCookie(
  { origin, locks, transport }: SessionDependencies,
  refreshLock: string,
  sessionId: string,
  signal: AbortSignal,
): Promise<void> {
  await locks.request(refreshLock, async () => {
    signal.throwIfAborted();
    await transport.send(
      new Request(`${origin}/api/v1/auth/refresh/clear-ended`, {
        method: 'POST',
        headers: { 'X-OVC-Ended-Session': sessionId },
        signal,
      }),
    );
  });
}
