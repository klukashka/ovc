import type { Session } from '../../lib/api/session.ts';

export async function requestExternalSignIn(session: Session, signal: AbortSignal): Promise<unknown> {
  signal.throwIfAborted();
  const response = await session.cookieBoundFetch(new URL('/api/v1/auth/external/finish', location.origin), {
    method: 'POST',
    signal,
  });
  if (!response.ok) throw new Error('external sign-in was refused');
  const token: unknown = await response.json();
  signal.throwIfAborted();
  return token;
}
