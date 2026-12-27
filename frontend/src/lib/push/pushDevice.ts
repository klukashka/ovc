import type { components } from '../api/schema.ts';
import { samePushBinding } from './pushBinding.ts';
import { type PushOwnership, runExclusive, takeOwnership } from './pushLocks.ts';
import type { PushLanguage } from './workerMessages.ts';

export type DeviceSubscription = components['schemas']['PushSubscriptionRequest'];

export interface PushDevice {
  readonly available: boolean;
  readonly requestPermission: () => Promise<NotificationPermission>;
  readonly readSubscription: () => Promise<DeviceSubscription | undefined>;
  readonly subscribe: (
    publicKey: string,
    language: PushLanguage,
    current: () => boolean,
    confirmVapidKey: () => Promise<boolean>,
  ) => Promise<DeviceSubscription>;
  readonly clear: (expected: DeviceSubscription | undefined, current: () => boolean) => Promise<void>;
  readonly updateLanguage: (language: PushLanguage, current: () => boolean) => Promise<void>;
  readonly takeOwnership: () => Promise<PushOwnership>;
  readonly runExclusive: <Result>(action: () => Promise<Result>) => Promise<Result>;
}

const path = '/sw.js';
const scope = '/';
const readyTimeout = 5_000;

function ownedRegistration(registration: ServiceWorkerRegistration | undefined): boolean {
  if (registration?.scope !== location.origin + scope) return false;
  const workers = [registration.active, registration.waiting, registration.installing].filter(
    (worker) => worker !== null,
  );
  return (
    workers.length > 0 &&
    workers.every((worker) => {
      const address = new URL(worker.scriptURL);
      return address.origin === location.origin && address.pathname === path;
    })
  );
}

async function registration(): Promise<ServiceWorkerRegistration | undefined> {
  if (!('serviceWorker' in navigator)) return undefined;
  const found = await navigator.serviceWorker.getRegistration(scope);
  return ownedRegistration(found) ? found : undefined;
}

function requireCurrent(current: () => boolean): void {
  if (!current()) throw new DOMException('push operation lost its session', 'AbortError');
}

async function readyRegistration(language: PushLanguage, current: () => boolean): Promise<ServiceWorkerRegistration> {
  const existing = await navigator.serviceWorker.getRegistration(scope);
  if (existing !== undefined && !ownedRegistration(existing)) throw new Error('a different worker owns the scope');
  requireCurrent(current);
  const registered = await navigator.serviceWorker.register(`${path}?lang=${language}`, { scope });
  if (registered.active !== null) return registered;
  const active = await waitForWorker();
  if (!ownedRegistration(active)) throw new Error('the push worker does not own the scope');
  return active;
}

function waitForWorker(): Promise<ServiceWorkerRegistration> {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error('the push worker did not activate'));
    }, readyTimeout);
    navigator.serviceWorker.ready.then(
      (worker) => {
        clearTimeout(timeout);
        resolve(worker);
      },
      (reason: unknown) => {
        clearTimeout(timeout);
        reject(reason instanceof Error ? reason : new Error('the push worker failed to activate'));
      },
    );
  });
}

function decodePublicKey(key: string): Uint8Array<ArrayBuffer> {
  const base64 = key.replaceAll('-', '+').replaceAll('_', '/');
  return Uint8Array.from(atob(base64), (character) => character.charCodeAt(0));
}

function usesKey(subscription: PushSubscription, key: Uint8Array<ArrayBuffer>): boolean {
  const existing = subscription.options.applicationServerKey;
  return (
    existing !== null &&
    existing.byteLength === key.byteLength &&
    new Uint8Array(existing).every((byte, index) => byte === key[index])
  );
}

function subscriptionData(subscription: PushSubscription): DeviceSubscription {
  const keys = subscription.toJSON().keys;
  if (keys?.p256dh === undefined || keys.auth === undefined) {
    throw new Error('the browser returned a subscription without usable public credentials');
  }
  return { endpoint: subscription.endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

async function closeNotifications(worker: ServiceWorkerRegistration): Promise<void> {
  if (typeof worker.getNotifications !== 'function') return;
  for (const notification of await worker.getNotifications()) notification.close();
}

async function clear(expected: DeviceSubscription | undefined, current: () => boolean): Promise<void> {
  const worker = await registration();
  if (worker === undefined || !current()) return;
  const subscription = await worker.pushManager.getSubscription();
  const binding = subscription === null ? undefined : subscriptionData(subscription);
  if ((binding !== undefined && !samePushBinding(binding, expected)) || !current()) return;
  await closeNotifications(worker);
  if (!current()) return;
  if (subscription !== null && !(await subscription.unsubscribe())) {
    if ((await worker.pushManager.getSubscription()) !== null) {
      throw new Error('the browser did not release the push subscription');
    }
  }
  await worker.unregister();
}

async function subscribe(
  publicKey: string,
  language: PushLanguage,
  current: () => boolean,
  confirmVapidKey: () => Promise<boolean>,
): Promise<DeviceSubscription> {
  const key = decodePublicKey(publicKey);
  let worker = await readyRegistration(language, current);
  const prior = await worker.pushManager.getSubscription();
  if (prior !== null) {
    if (usesKey(prior, key)) return subscriptionData(prior);
    if (!(await confirmVapidKey())) throw new Error('the push application key changed before registration');
    requireCurrent(current);
    await clear(subscriptionData(prior), current);
    worker = await readyRegistration(language, current);
  }
  requireCurrent(current);
  const subscription = await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  return subscriptionData(subscription);
}

export const browserPushDevice: PushDevice = {
  get available(): boolean {
    return (
      isSecureContext &&
      'locks' in navigator &&
      'serviceWorker' in navigator &&
      'PushManager' in window &&
      'Notification' in window
    );
  },
  requestPermission: () => Notification.requestPermission(),
  readSubscription: async () => {
    const worker = await registration();
    const subscription = await worker?.pushManager.getSubscription();
    return subscription == null ? undefined : subscriptionData(subscription);
  },
  subscribe,
  clear,
  updateLanguage: async (language, current) => {
    const worker = await registration();
    if (worker !== undefined && (await worker.pushManager.getSubscription()) !== null) {
      await readyRegistration(language, current);
    }
  },
  takeOwnership,
  runExclusive,
};
