import { createHash } from 'node:crypto';

import { expect, test } from 'vitest';

import { pushBindingDigests, pushEndpointDigest } from './pushBinding.ts';
import { syntheticPushDevice } from './pushDevice.fixture.ts';
import type { DeviceSubscription } from './pushDevice.ts';

const binding: DeviceSubscription = {
  endpoint: 'https://fcm.googleapis.com/fcm/send/opaque-synthetic-binding',
  keys: { p256dh: 'synthetic-point', auth: 'synthetic-auth' },
};

test('the synthetic device refuses to install a binding after its session departs', async () => {
  const device = syntheticPushDevice();

  await expect(
    device.subscribe(
      'public-test-key',
      'ru',
      (): boolean => false,
      async () => true,
    ),
  ).rejects.toHaveProperty('name', 'AbortError');
  expect(await device.readSubscription()).toBeUndefined();
  expect(device.activity).toEqual([]);
});

test('the synthetic device preserves the exact binding when the language changes', async () => {
  const device = syntheticPushDevice({ binding });

  await device.updateLanguage('en', (): boolean => true);
  const subscription = await device.subscribe(
    'public-test-key',
    'en',
    (): boolean => true,
    async () => true,
  );

  expect(subscription).toEqual(binding);
  expect(device.activity).toEqual(['language:en', 'subscribe:en']);
});

test('the synthetic device reports permission and clears its own binding', async () => {
  const device = syntheticPushDevice({ permission: 'denied', binding });

  expect(await device.requestPermission()).toBe('denied');
  expect(await device.readSubscription()).toEqual(binding);
  await device.clear(binding, (): boolean => true);
  expect(await device.readSubscription()).toBeUndefined();
});

test('queued cleanup for a departing session preserves a replacement binding', async () => {
  const device = syntheticPushDevice({ binding });
  const current = (): boolean => true;
  const enabling = device.runExclusive(async () => {
    await device.clear(binding, current);
    return device.subscribe('synthetic-public-key', 'ru', current, async () => true);
  });
  const staleCleanup = device.runExclusive(() => device.clear(binding, current));

  const replacement = await enabling;
  await staleCleanup;
  expect(replacement.endpoint).not.toBe(binding.endpoint);
  expect(await device.readSubscription()).toEqual(replacement);
  expect(device.activity).toEqual(['clear', 'subscribe:ru']);
});

test('the endpoint digest preserves the path and query during authority normalization', async () => {
  const canonical = 'https://fcm.googleapis.com/fcm/send/synthetic%2fpath?a=%2f&b=+';
  const result = await pushEndpointDigest(canonical.replace('fcm.googleapis.com', 'FCM.GoogleAPIs.com:443'));
  expect(result).toBe(createHash('sha256').update(canonical).digest('hex'));
});

test('the exact digest includes both browser credentials with the canonical endpoint hash', async () => {
  const key = Buffer.alloc(65, 7);
  const auth = Buffer.alloc(16, 13);
  const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic%2fpath';
  const browserBinding = {
    endpoint: endpoint.replace('fcm.googleapis.com', 'FCM.GoogleAPIs.com:443'),
    keys: { p256dh: key.toString('base64url'), auth: auth.toString('base64url') },
  };
  const endpointHash = createHash('sha256').update(endpoint).digest();
  const expected = createHash('sha256').update(endpointHash).update(key).update(auth).digest('hex');
  expect(await pushBindingDigests(browserBinding)).toEqual({
    endpoint: endpointHash.toString('hex'),
    binding: expected,
  });

  const changed = {
    ...browserBinding,
    keys: { ...browserBinding.keys, auth: Buffer.alloc(16, 14).toString('base64url') },
  };
  expect((await pushBindingDigests(changed)).binding).not.toBe(expected);
});

test('a transfer of the same binding retires the earlier ownership lease', async () => {
  const device = syntheticPushDevice({ binding });
  const earlier = await device.takeOwnership();
  const replacement = await device.takeOwnership();

  expect(await earlier.isHeld()).toBe(false);
  earlier.release();
  expect(await replacement.isHeld()).toBe(true);
  replacement.release();
  expect(await replacement.isHeld()).toBe(false);
});

test('a fresh server key is required before replacing the previous binding', async () => {
  const device = syntheticPushDevice();
  const current = (): boolean => true;
  const first = await device.subscribe('first-public-key', 'ru', current, async () => true);

  await expect(device.subscribe('next-public-key', 'ru', current, async () => false)).rejects.toThrow(
    'the push application key changed before registration',
  );
  expect(await device.readSubscription()).toEqual(first);

  const next = await device.subscribe('next-public-key', 'ru', current, async () => true);
  expect(next.endpoint).not.toBe(first.endpoint);
  expect(await device.readSubscription()).toEqual(next);
});
