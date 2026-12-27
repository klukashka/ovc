import type { Me, Session } from '../api/session.ts';

export function applyPushAccount(
  session: Session,
  account: Me | null,
  accessToken: string | null,
  current: () => boolean,
): void {
  if (!('serviceWorker' in navigator)) return;
  void navigator.serviceWorker
    .getRegistration('/')
    .then(async (worker) => {
      if (worker === undefined || !current()) return;
      const { reconcilePushDevice } = await import('./pushLifecycle.ts');
      await reconcilePushDevice(session, account, accessToken, current);
    })
    .catch(() => {
      if (current()) reportError(new Error('device notifications could not be reconciled'));
    });
}
