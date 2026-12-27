import type { Session, SessionDependencies } from './session.ts';

const replacementRoutes = new Set(['POST /api/v1/auth/verify-email', 'POST /api/v1/auth/external/finish']);

export async function sendWithRefreshCookie(
  session: Session,
  dependencies: SessionDependencies,
  refreshLock: string,
  request: Request,
  epoch: number,
  prepareConfirmation: () => Promise<string | null>,
): Promise<Response> {
  request.signal.throwIfAborted();
  const address = new URL(request.url);
  if (address.origin !== dependencies.origin || !replacementRoutes.has(`${request.method} ${address.pathname}`)) {
    throw new Error('cookie-bound requests require an OVC session replacement route');
  }
  const assertCurrent = (): void => {
    request.signal.throwIfAborted();
    if (session.currentEpoch() !== epoch)
      throw new DOMException('the session changed before the cookie-bound request', 'AbortError');
  };
  return dependencies.locks.request(refreshLock, async () => {
    assertCurrent();
    const token = address.pathname.endsWith('/verify-email') ? await prepareConfirmation() : null;
    assertCurrent();
    const headers = new Headers(request.headers);
    if (token !== null) headers.set('Authorization', `Bearer ${token}`);
    return dependencies.transport.send(new Request(request, { headers }));
  });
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
