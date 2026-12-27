import { accessSessionID } from '../api/accessSessionID.ts';
import type { Me, Session } from '../api/session.ts';
import {
  observedPushBinding,
  releaseObservedPushBinding,
  releasePushSessionOwnership,
  samePushBinding,
  verifiedPushBinding,
} from './pushBinding.ts';
import { browserPushDevice } from './pushDevice.ts';
import { sessionBoundPushClient } from './pushSession.ts';
import { pushSubscriptionAPI } from './pushSubscription.ts';

export async function reconcilePushDevice(
  session: Session,
  account: Me | null,
  accessToken: string | null,
  sessionCurrent: () => boolean,
): Promise<void> {
  const sessionId = accessSessionID(accessToken);
  const current = (): boolean => sessionCurrent() && accessSessionID(session.currentAccessToken()) === sessionId;
  const device = browserPushDevice;
  await device.runExclusive(async () => {
    if (!current()) return;
    const previous = observedPushBinding();
    if (previous !== undefined && (account?.web_push == null || previous.sessionId !== sessionId)) {
      if (await previous.lease.isHeld()) await device.clear(previous.binding, current);
      if (!current()) return;
      releaseObservedPushBinding(previous);
    }

    const local = await device.readSubscription();
    if (!current()) return;
    const client = sessionBoundPushClient(session, current);
    if (account?.web_push == null) {
      if (local === undefined) {
        await device.clear(undefined, current);
      } else {
        const { response } = await client.GET('/api/v1/push/subscription', { cache: 'no-store' });
        if (response.status === 404 && current()) await device.clear(local, current);
      }
      return;
    }
    if (local === undefined || sessionId === null) return;
    const subscribed = await pushSubscriptionAPI(client).read(local, current);
    if (!current()) return;
    if (!subscribed) {
      const remembered = observedPushBinding();
      if (remembered?.provisional !== true || !samePushBinding(remembered.binding, local)) {
        releasePushSessionOwnership(sessionId);
      }
    }
    if (subscribed && (await verifiedPushBinding(device, sessionId, local, current)) !== undefined) {
      await device.updateLanguage(account.language, current);
    }
  });
}
