import { createApiClient } from '../api/client.ts';
import type { EndingSend } from '../api/session.ts';
import { observedPushBinding, samePushBinding, verifiedPushBinding } from './pushBinding.ts';
import { browserPushDevice } from './pushDevice.ts';
import { pushSubscriptionAPI } from './pushSubscription.ts';

export async function rememberPushBeforeEnding(
  origin: string,
  sessionId: string,
  send: EndingSend,
  signal: AbortSignal,
  current: () => boolean,
): Promise<void> {
  const device = browserPushDevice;
  if (!current() || !device.available) return;
  await device.runExclusive(async () => {
    if (!current()) return;
    const local = await device.readSubscription();
    if (local === undefined || !current()) return;
    const observed = observedPushBinding();
    if (
      observed?.sessionId === sessionId &&
      !observed.provisional &&
      samePushBinding(observed.binding, local) &&
      (await observed.lease.isHeld())
    ) {
      return;
    }
    const client = createApiClient(origin, (input, init) => {
      signal.throwIfAborted();
      if (!current()) throw new DOMException('the push session changed', 'AbortError');
      return send(new Request(input, { ...init, cache: 'no-store', signal, redirect: 'error' }));
    });
    if (await pushSubscriptionAPI(client).read(local, current)) {
      await verifiedPushBinding(device, sessionId, local, current);
    }
  });
}
