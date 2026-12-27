import type { DeviceSubscription, PushDevice } from './pushDevice.ts';
import type { PushOwnership } from './pushLocks.ts';

export function samePushBinding(
  actual: DeviceSubscription | undefined,
  expected: DeviceSubscription | undefined,
): boolean {
  if (actual === undefined || expected === undefined) return actual === expected;
  const { p256dh, auth } = expected.keys;
  return actual.endpoint === expected.endpoint && actual.keys.p256dh === p256dh && actual.keys.auth === auth;
}

async function endpointHash(endpoint: string): Promise<Uint8Array<ArrayBuffer>> {
  const authority = /^https:\/\/([^/?#]+)(.*)$/u.exec(endpoint);
  if (authority?.[1] === undefined || authority[2] === undefined) throw new Error('invalid browser push endpoint');
  const host = authority[1].toLowerCase().replace(/:443$/u, '');
  const bytes = new TextEncoder().encode('https://' + host + authority[2]);
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function pushEndpointDigest(endpoint: string): Promise<string> {
  return hex(await endpointHash(endpoint));
}

export async function pushBindingDigests(binding: DeviceSubscription): Promise<{ endpoint: string; binding: string }> {
  const endpoint = await endpointHash(binding.endpoint);
  const material = new Uint8Array(32 + 65 + 16);
  const key = binding.keys.p256dh.replaceAll('-', '+').replaceAll('_', '/');
  const auth = binding.keys.auth.replaceAll('-', '+').replaceAll('_', '/');
  const keyBytes = atob(key);
  const authBytes = atob(auth);
  if (keyBytes.length !== 65 || authBytes.length !== 16) throw new Error('invalid browser push credentials');
  material.set(endpoint);
  material.set(
    Uint8Array.from(keyBytes, (byte) => byte.charCodeAt(0)),
    endpoint.length,
  );
  material.set(
    Uint8Array.from(authBytes, (byte) => byte.charCodeAt(0)),
    endpoint.length + keyBytes.length,
  );
  return { endpoint: hex(endpoint), binding: hex(new Uint8Array(await crypto.subtle.digest('SHA-256', material))) };
}

export interface OwnedBinding {
  readonly sessionId: string;
  readonly binding: DeviceSubscription;
  readonly lease: PushOwnership;
}

let owned: OwnedBinding | undefined;

export async function verifiedPushBinding(
  device: PushDevice,
  sessionId: string,
  binding: DeviceSubscription,
  current: () => boolean,
): Promise<OwnedBinding | undefined> {
  if (owned?.sessionId === sessionId && samePushBinding(owned.binding, binding) && (await owned.lease.isHeld())) {
    return current() ? owned : undefined;
  }
  if (!current()) return undefined;
  const lease = await device.takeOwnership();
  owned?.lease.release();
  owned = undefined;
  if (!current()) {
    lease.release();
    return undefined;
  }
  owned = { sessionId, binding, lease };
  return owned;
}

export function observedPushBinding(): OwnedBinding | undefined {
  return owned;
}

export function releaseObservedPushBinding(observation: OwnedBinding): void {
  if (owned === observation) {
    observation.lease.release();
    owned = undefined;
  }
}

export function releasePushSessionOwnership(sessionId: string): void {
  if (owned?.sessionId === sessionId) releaseObservedPushBinding(owned);
}

export function pushSessionID(token: string | null): string | null {
  const payload = token?.split('.')[1];
  if (payload === undefined || payload.length > 2048) return null;
  try {
    const claims: unknown = JSON.parse(atob(payload.replaceAll('-', '+').replaceAll('_', '/')));
    return typeof claims === 'object' &&
      claims !== null &&
      'sid' in claims &&
      typeof claims.sid === 'string' &&
      /^[0-9a-f]{32}$/u.test(claims.sid)
      ? claims.sid
      : null;
  } catch {
    return null;
  }
}
