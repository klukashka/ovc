import type { Session } from '../../lib/api/session.ts';

export async function finishExternalSignIn(
  session: Session,
  signal: AbortSignal,
  onTimeout: () => void,
  outcome: (success: boolean) => void,
): Promise<void> {
  signal.throwIfAborted();
  const response = await session.cookieBoundFetch(new URL('/api/v1/auth/external/finish', location.origin), {
    method: 'POST',
    signal,
  });
  if (!response.ok) throw new Error('external sign-in was refused');
  const token: unknown = await response.json();
  signal.throwIfAborted();
  signal.removeEventListener('abort', onTimeout);
  await session.adopt(token).catch(() => undefined);
  const signedIn = session.snapshot().kind === 'signedIn';
  outcome(signedIn);
  if (!signedIn) void session.start();
}
