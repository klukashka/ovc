import { samePushBinding } from './pushBinding.ts';
import type { DeviceSubscription, PushDevice } from './pushDevice.ts';
import type { PushOwnership } from './pushLocks.ts';

interface SyntheticPushOptions {
  readonly permission?: NotificationPermission;
  readonly available?: boolean;
  readonly binding?: DeviceSubscription;
  readonly remember?: (binding: DeviceSubscription | undefined) => void;
}

export interface SyntheticPushDevice extends PushDevice {
  readonly activity: string[];
  readonly lastCreatedBinding: DeviceSubscription | undefined;
}

async function fixtureBinding(): Promise<DeviceSubscription> {
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const publicKey = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return {
    endpoint: `https://fcm.googleapis.com/fcm/send/synthetic-${crypto.randomUUID()}`,
    keys: {
      p256dh: encode(publicKey),
      auth: encode(crypto.getRandomValues(new Uint8Array(16))),
    },
  };
}

function encode(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
}

export function syntheticPushDevice(options: SyntheticPushOptions = {}): SyntheticPushDevice {
  let binding = options.binding;
  let lastCreatedBinding: DeviceSubscription | undefined;
  let applicationKey: string | undefined;
  let owner = 0;
  const activity: string[] = [];
  let queued: Promise<unknown> = Promise.resolve();
  return {
    available: options.available ?? true,
    activity,
    get lastCreatedBinding(): DeviceSubscription | undefined {
      return lastCreatedBinding;
    },
    requestPermission: (): Promise<NotificationPermission> => {
      activity.push('permission');
      return Promise.resolve(options.permission ?? 'granted');
    },
    readSubscription: (): Promise<DeviceSubscription | undefined> => Promise.resolve(binding),
    subscribe: async (publicKey, language, current, confirmVapidKey): Promise<DeviceSubscription> => {
      if (!current()) throw new DOMException('push operation lost its session', 'AbortError');
      const rotating = binding !== undefined && applicationKey !== undefined && applicationKey !== publicKey;
      if (rotating && !(await confirmVapidKey()))
        throw new Error('the push application key changed before registration');
      activity.push(`subscribe:${language}`);
      const selected = binding === undefined || rotating ? await fixtureBinding() : binding;
      if (!current()) throw new DOMException('push operation lost its session', 'AbortError');
      if (selected !== binding) lastCreatedBinding = selected;
      binding = selected;
      options.remember?.(binding);
      applicationKey = publicKey;
      return binding;
    },
    clear: (expected, current): Promise<void> => {
      if (current() && samePushBinding(binding, expected)) {
        activity.push('clear');
        binding = undefined;
        options.remember?.(undefined);
        applicationKey = undefined;
      }
      return Promise.resolve();
    },
    updateLanguage: (language, current): Promise<void> => {
      if (current() && binding !== undefined) activity.push(`language:${language}`);
      return Promise.resolve();
    },
    takeOwnership: (): Promise<PushOwnership> => {
      const lease = ++owner;
      return Promise.resolve({
        isHeld: (): Promise<boolean> => Promise.resolve(lease === owner),
        release: (): void => {
          if (lease === owner) owner++;
        },
      });
    },
    runExclusive: <Result>(action: () => Promise<Result>): Promise<Result> => {
      const current = queued.then(action);
      queued = current.then(
        () => undefined,
        () => undefined,
      );
      return current;
    },
  };
}

const fixtureBuild = import.meta.env.MODE === 'push-fixture' || import.meta.env.MODE === 'push-fixture-denied';
function reopensSyntheticDevice(): boolean {
  return fixtureBuild && sessionStorage.getItem('ovc-synthetic-push-reopen') === 'held';
}

export const holdSyntheticStartup = reopensSyntheticDevice();

function rememberedBinding(): DeviceSubscription | undefined {
  if (!holdSyntheticStartup) return undefined;
  const endpoint = sessionStorage.getItem('ovc-synthetic-push-endpoint');
  const p256dh = sessionStorage.getItem('ovc-synthetic-push-key');
  const auth = sessionStorage.getItem('ovc-synthetic-push-secret');
  return endpoint !== null && p256dh !== null && auth !== null ? { endpoint, keys: { p256dh, auth } } : undefined;
}

const priorBinding = rememberedBinding();

export const browserPushDevice = syntheticPushDevice({
  permission: import.meta.env.MODE === 'push-fixture-denied' ? 'denied' : 'granted',
  ...(priorBinding === undefined ? {} : { binding: priorBinding }),
  remember: (binding) => {
    if (!reopensSyntheticDevice()) return;
    if (binding === undefined) {
      sessionStorage.removeItem('ovc-synthetic-push-endpoint');
      sessionStorage.removeItem('ovc-synthetic-push-key');
      sessionStorage.removeItem('ovc-synthetic-push-secret');
    } else {
      sessionStorage.setItem('ovc-synthetic-push-endpoint', binding.endpoint);
      sessionStorage.setItem('ovc-synthetic-push-key', binding.keys.p256dh);
      sessionStorage.setItem('ovc-synthetic-push-secret', binding.keys.auth);
    }
  },
});

if (fixtureBuild) {
  Object.defineProperty(window, '__ovcLastSyntheticPushBinding', {
    get: () => browserPushDevice.lastCreatedBinding,
  });
}
