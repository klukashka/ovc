import { createApiClient, type ApiClient } from '../api/client.ts';
import type { Session } from '../api/session.ts';

export function sessionBoundPushClient(session: Session, current: () => boolean): ApiClient {
  return createApiClient(location.origin, sessionBoundPushFetch(session, current));
}

export function sessionBoundPushFetch(session: Session, current: () => boolean): typeof fetch {
  return async (input, init) => {
    const source = new Request(input, init);
    const abort = new AbortController();
    const check = (): void => {
      if (!current()) abort.abort();
    };
    const abortFromCaller = (): void => {
      abort.abort(source.signal.reason);
    };
    const stopSession = session.subscribe(check);
    const stopToken = session.subscribeTokens(check);
    source.signal.addEventListener('abort', abortFromCaller, { once: true });
    try {
      if (source.signal.aborted) abortFromCaller();
      check();
      return await session.authorizedFetch(source, { signal: abort.signal });
    } finally {
      source.signal.removeEventListener('abort', abortFromCaller);
      stopSession();
      stopToken();
    }
  };
}
