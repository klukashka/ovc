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
      () => Promise.resolve(true),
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
    () => Promise.resolve(true),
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
    return device.subscribe('synthetic-public-key', 'ru', current, () => Promise.resolve(true));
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
  expect(result).toBe('6a3c265119796563ce979d8df229ac00b6b5f5e5e0add6ebcde5181f3adaef2c');
});

test('the exact digest includes both browser credentials with the canonical endpoint hash', async () => {
  const encodedBytes = (length: number, byte: number): string =>
    btoa(String.fromCharCode(...new Uint8Array(length).fill(byte)))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replace(/=+$/u, '');
  const key = encodedBytes(65, 7);
  const auth = encodedBytes(16, 13);
  const endpoint = 'https://fcm.googleapis.com/fcm/send/synthetic%2fpath';
  const browserBinding = {
    endpoint: endpoint.replace('fcm.googleapis.com', 'FCM.GoogleAPIs.com:443'),
    keys: { p256dh: key, auth },
  };
  const expected = '85687be1a6b425a5c247530aa955a47639af68200d3d78c83c1e20318d4b31e3';
  expect(await pushBindingDigests(browserBinding)).toEqual({
    endpoint: '4f9d994168b7888a80af8ca7ccede10e6445ca7d67bf34314c63d68f4c1826fd',
    binding: expected,
  });

  const changed = {
    ...browserBinding,
    keys: { ...browserBinding.keys, auth: encodedBytes(16, 14) },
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
  const first = await device.subscribe('first-public-key', 'ru', current, () => Promise.resolve(true));

  await expect(device.subscribe('next-public-key', 'ru', current, () => Promise.resolve(false))).rejects.toThrow(
    'the push application key changed before registration',
  );
  expect(await device.readSubscription()).toEqual(first);

  const next = await device.subscribe('next-public-key', 'ru', current, () => Promise.resolve(true));
  expect(next.endpoint).not.toBe(first.endpoint);
  expect(await device.readSubscription()).toEqual(next);
});
