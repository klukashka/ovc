import type { Me, Session } from '../api/session.ts';
import { reconcilePushDevice } from './pushLifecycle.ts';

export function applyPushAccount(
  session: Session,
  account: Me | null,
  accessToken: string | null,
  current: () => boolean,
): void {
  void reconcilePushDevice(session, account, accessToken, current).catch(() => {
    if (current()) reportError(new Error('synthetic device notifications could not be reconciled'));
  });
}
