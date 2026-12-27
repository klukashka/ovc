import type { Session } from '../../lib/api/session.ts';

export async function finishExternalSignIn(session: Session): Promise<void> {
  const signal = AbortSignal.timeout(10_000);
  let signedIn = false;
  try {
    const response = await session.cookieBoundFetch(new URL('/api/v1/auth/external/finish', location.origin), {
      method: 'POST',
      signal,
    });
    if (response.ok) {
      const token: unknown = await response.json();
      await session.adopt(token);
      signedIn = session.snapshot().kind === 'signedIn';
    }
  } catch {
    signedIn = false;
  }
  const address = new URL(location.href);
  if (signedIn) {
    address.searchParams.delete('external');
  } else {
    address.searchParams.set('external', 'failed');
  }
  history.replaceState(history.state, '', address);
  if (!signedIn) void session.start();
}
