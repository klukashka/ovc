import { createHash } from 'node:crypto';

import type { Page } from '@playwright/test';

import type { components } from '../src/lib/api/schema.ts';

import { pushClickPath } from '../src/lib/push/workerMessages.ts';
import { type TestAccount, seedAccount, seededSession, signInThroughTheApi } from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';
import type { Deployment } from './deployment.ts';
import { addDays, localDate, scheduleLessonsWithIds } from './schedule.ts';
import { callApi, seedActiveStudent } from './tutoring.ts';

const pagePath = '/settings/notifications';
const subscriptionPath = '/api/v1/push/subscription';

function untilSubscription(page: Page, method: 'PUT' | 'DELETE'): Promise<number> {
  return page
    .waitForResponse(
      (response) => new URL(response.url()).pathname === subscriptionPath && response.request().method() === method,
    )
    .then((response) => response.status());
}

type SyntheticBinding = components['schemas']['PushSubscriptionRequest'];

async function lastSyntheticBinding(page: Page): Promise<SyntheticBinding> {
  const binding = await page.evaluate(
    () => (window as Window & { __ovcLastSyntheticPushBinding?: SyntheticBinding }).__ovcLastSyntheticPushBinding,
  );
  if (binding === undefined) throw new Error('the synthetic device did not create a binding');
  return binding;
}

function bindingDigest(binding: SyntheticBinding): string {
  return createHash('sha256').update(binding.endpoint).digest('hex');
}

async function rememberSyntheticDevice(page: Page, binding?: SyntheticBinding): Promise<void> {
  await page.evaluate((local) => {
    const marker = 'ovc-synthetic-push';
    window.name =
      local === undefined ? marker : [marker, local.endpoint, local.keys.p256dh, local.keys.auth].join('\n');
  }, binding);
}

async function openDeviceSettings(page: Page, account: TestAccount): Promise<void> {
  await signInThroughTheApi(page, account);
  await page.goto(pagePath);
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are off.' })).toBeVisible();
}

function pushFaults(deployment: Deployment): NonNullable<Deployment['pushFaultRelay']> {
  const relay = deployment.pushFaultRelay;
  if (relay === undefined) throw new Error('the synthetic push fault relay is missing');
  return relay;
}

test.use({ pushFixture: 'granted' });

test('authorizes one subscription only from the enable action', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === subscriptionPath && request.method() === 'PUT')
      writes.push(request.method());
  });
  await openDeviceSettings(page, account);
  await expect(page.getByText(/On iPhone or iPad with iOS or iPadOS 16.4/)).toBeVisible();

  const before = writes.length;
  const save = untilSubscription(page, 'PUT');
  const enable = page.getByRole('button', { name: 'Turn on device notifications' });
  await enable.click();
  const status = await save;

  expect(before).toBe(0);
  expect(status).toBe(204);
  expect(writes).toEqual(['PUT']);
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Turn off device notifications' })).toBeFocused();
  const registered = await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length);
  expect(registered).toBe(0);
  const digest = bindingDigest(await lastSyntheticBinding(page));
  const sections = page.getByRole('navigation', { name: 'Settings sections' });
  await sections.getByRole('link', { name: 'Profile' }).click();
  const exactStatus = page.waitForResponse((response) => {
    const sent = response.request();
    return (
      new URL(sent.url()).pathname === subscriptionPath &&
      sent.method() === 'GET' &&
      sent.headers()['x-ovc-push-endpoint-digest'] === digest
    );
  });
  await sections.getByRole('link', { name: 'Notifications' }).click();
  expect((await exactStatus).status()).toBe(200);
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  expect(writes).toEqual(['PUT']);
});

test('a refused registration clears a new browser binding before retry', async ({ page, deployment, diagnostics }) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  const { accessToken } = await seededSession(deployment, account);
  for (let attempt = 0; attempt < 20; attempt++) {
    const reserved = await callApi(deployment, accessToken, 'PUT', '/push/subscription', {
      endpoint: 'https://example.test/not-a-push-service',
      keys: { p256dh: 'AA', auth: 'AA' },
    });
    expect(reserved.status).toBe(422);
  }
  await openDeviceSettings(page, account);

  const registration = async (): Promise<string> => {
    diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 429 });
    const rejected = page.waitForResponse(
      (response) => new URL(response.url()).pathname === subscriptionPath && response.request().method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Turn on device notifications' }).click();
    const response = await rejected;
    expect(response.status()).toBe(429);
    await expect(page.getByText('Could not save device notifications. Try again.')).toBeVisible();
    return bindingDigest(await lastSyntheticBinding(page));
  };

  const discarded = await registration();
  expect(await registration()).not.toBe(discarded);
});

for (const point of ['before-request', 'after-successful-response'] as const) {
  test(`clears the binding on retry when DELETE failed at ${point}`, async ({ page, deployment, diagnostics }) => {
    const account = await seedAccount(deployment, 'Тестовый ученик', 'student', 'ru');
    await signInThroughTheApi(page, account);
    await page.goto(pagePath);
    await expect(page.getByText(/На iPhone или iPad с iOS или iPadOS 16.4/)).toBeVisible();
    const enabled = untilSubscription(page, 'PUT');
    await page.getByRole('button', { name: 'Включить уведомления на устройстве' }).click();
    await enabled;
    await expect(page.getByRole('button', { name: 'Выключить уведомления на устройстве' })).toBeEnabled();

    const oldBinding = bindingDigest(await lastSyntheticBinding(page));
    const disable = page.getByRole('button', { name: 'Выключить уведомления на устройстве' });
    diagnostics.expectFailure({ method: 'DELETE', path: subscriptionPath, status: 502 });
    const fault = pushFaults(deployment).arm('DELETE', [point]);
    try {
      const interrupted = untilSubscription(page, 'DELETE');
      await disable.click();
      expect(await interrupted).toBe(502);
      await expect(page.getByText('Не удалось сохранить настройку уведомлений. Попробуйте ещё раз.')).toBeVisible();
      await expect(page.getByRole('status').filter({ hasText: 'Уведомления на устройстве включены.' })).toBeVisible();
      fault.finish();
    } finally {
      fault.cancel();
    }

    const disabled = untilSubscription(page, 'DELETE');
    await disable.click();
    const status = await disabled;

    expect(status).toBe(204);
    await expect(page.getByRole('status').filter({ hasText: 'Уведомления на устройстве выключены.' })).toBeVisible();
    await page.getByRole('button', { name: 'Включить уведомления на устройстве' }).click();
    await expect(disable).toBeEnabled();
    expect(bindingDigest(await lastSyntheticBinding(page))).not.toBe(oldBinding);
  });
}

test('an interrupted replacement preserves the earlier exact binding', async ({ page, deployment, diagnostics }) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  await openDeviceSettings(page, account);
  const enable = page.getByRole('button', { name: 'Turn on device notifications' });
  await enable.click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  const original = await lastSyntheticBinding(page);
  const digest = bindingDigest(original);

  const second = await seededSession(deployment, account);
  const moved = await callApi(deployment, second.accessToken, 'PUT', '/push/subscription', original);
  expect(moved.status).toBe(204);
  const oldSessionTurnOff = untilSubscription(page, 'DELETE');
  await page.getByRole('button', { name: 'Turn off device notifications' }).click();
  expect(await oldSessionTurnOff).toBe(204);
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are off.' })).toBeVisible();
  const navigation = page.getByRole('navigation', { name: 'Settings sections' });

  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  const fault = pushFaults(deployment).arm('PUT', ['before-request', 'before-request']);
  try {
    await enable.click();
    await expect(
      page.getByText('Could not confirm whether device notifications are on. You can turn them off.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Turn off device notifications' })).toBeEnabled();
    fault.finish();
  } finally {
    fault.cancel();
  }

  const status = await fetch(deployment.apiUrl + subscriptionPath, {
    headers: { Authorization: `Bearer ${second.accessToken}`, 'X-OVC-Push-Endpoint-Digest': digest },
    signal: AbortSignal.timeout(10_000),
  });
  expect(status.status).toBe(200);
  expect(await status.json()).toEqual({ subscribed: true });

  await navigation.getByRole('link', { name: 'Profile' }).click();
  await navigation.getByRole('link', { name: 'Notifications' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are off.' })).toBeVisible();
  await enable.click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  expect(bindingDigest(await lastSyntheticBinding(page))).toBe(digest);
});

test('an unconfirmed new browser binding can be removed after leaving settings', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  await openDeviceSettings(page, account);
  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  const enabled = page.getByRole('button', { name: 'Turn on device notifications' });
  const disabled = page.getByRole('button', { name: 'Turn off device notifications' });
  const fault = pushFaults(deployment).arm('PUT', ['before-request', 'before-request']);
  try {
    await enabled.click();
    await expect(disabled).toBeEnabled();
    fault.finish();
  } finally {
    fault.cancel();
  }
  const earlier = bindingDigest(await lastSyntheticBinding(page));
  const navigation = page.getByRole('navigation', { name: 'Settings sections' });

  await navigation.getByRole('link', { name: 'Profile' }).click();
  await navigation.getByRole('link', { name: 'Notifications' }).click();
  const revoked = untilSubscription(page, 'DELETE');
  await disabled.click();
  await revoked;
  await enabled.click();
  await expect(disabled).toBeEnabled();

  expect(bindingDigest(await lastSyntheticBinding(page))).not.toBe(earlier);
});

test('a committed registration with no browser acknowledgement can be revoked', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  await openDeviceSettings(page, account);
  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  diagnostics.expectFailure({ method: 'PUT', path: subscriptionPath, status: 502 });
  const fault = pushFaults(deployment).arm('PUT', ['after-successful-response', 'after-successful-response']);
  try {
    await page.getByRole('button', { name: 'Turn on device notifications' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
    fault.finish();
  } finally {
    fault.cancel();
  }

  const revoked = untilSubscription(page, 'DELETE');
  await page.getByRole('button', { name: 'Turn off device notifications' }).click();
  expect(await revoked).toBe(204);
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are off.' })).toBeVisible();
});

test('sign-out revokes the binding before another account opens settings', async ({ page, deployment }) => {
  const first = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  const next = await seedAccount(deployment, 'Test student', 'student', 'en');
  await openDeviceSettings(page, first);
  const request = page.waitForRequest(
    (value) => new URL(value.url()).pathname === subscriptionPath && value.method() === 'PUT',
  );
  await page.getByRole('button', { name: 'Turn on device notifications' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  const original = await lastSyntheticBinding(page);
  const auth = (await (await request).allHeaders()).authorization;
  if (auth === undefined) throw new Error('the synthetic subscription request lacked its own session');
  const documentStart = await page.evaluate(() => performance.timeOrigin);

  await page.getByRole('button', { name: /Account menu/ }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Sign in', exact: true }).waitFor();
  const revoked = await fetch(deployment.apiUrl + subscriptionPath, {
    headers: { Authorization: auth },
    signal: AbortSignal.timeout(10_000),
  });
  expect(revoked.status).toBe(401);
  await page.getByLabel('Email').fill(next.email);
  await page.getByLabel('Password', { exact: true }).fill(next.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  const action = page.getByRole('button', { name: 'Turn on device notifications' });
  await expect(page.getByRole('button', { name: /Test student, Account menu/ })).toBeVisible();
  if (new URL(page.url()).pathname !== pagePath) {
    await page
      .getByRole('navigation', { name: 'Main navigation' })
      .getByRole('link', { name: 'Settings', exact: true })
      .click();
    await page
      .getByRole('navigation', { name: 'Settings sections' })
      .getByRole('link', { name: 'Notifications' })
      .click();
  }
  await action.click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  expect(bindingDigest(await lastSyntheticBinding(page))).not.toBe(bindingDigest(original));
  expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
});

test('sign-out after reopening proves and clears the local browser binding', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  await openDeviceSettings(page, account);
  await rememberSyntheticDevice(page);
  await page.getByRole('button', { name: 'Turn on device notifications' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  const binding = await lastSyntheticBinding(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Test tutor, Account menu/ }).click();
  const calls: string[] = [];
  page.on('request', (request) => {
    const path = new URL(request.url()).pathname;
    if (path === subscriptionPath && request.method() === 'GET') calls.push('prove');
    if (path === '/api/v1/auth/logout' && request.method() === 'POST') calls.push('revoke');
  });
  const proof = page.waitForResponse((response) => {
    return new URL(response.url()).pathname === subscriptionPath && response.request().method() === 'GET';
  });
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  const confirmed = await proof;
  const proofHeaders = await confirmed.request().allHeaders();
  expect(proofHeaders['x-ovc-push-endpoint-digest']).toBe(bindingDigest(binding));
  expect(proofHeaders['x-ovc-push-binding-digest']).toMatch(/^[a-f0-9]{64}$/u);
  expect(await confirmed.json()).toEqual({ subscribed: true });
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  expect(calls).toEqual(['prove', 'revoke']);
  await expect.poll(() => page.evaluate(() => window.name)).toBe('ovc-synthetic-push');
});

test('a lesson notification opens only a lesson the current account can read', async ({
  page,
  deployment,
  control,
  diagnostics,
}) => {
  const tutor = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Test student', 'en');
  const other = await seedAccount(deployment, 'Another student', 'student', 'en');
  const title = 'Notification lesson';
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    relationship_id: cardId,
    title,
    date: addDays(localDate(await control.now(), 'Europe/Moscow'), 1),
    start: '18:00',
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('no lesson was scheduled');
  const click = pushClickPath({ k: 'lesson.reminder_1h', id: lesson.id });

  await signInThroughTheApi(page, student);
  await page.goto(click);
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();

  await signInThroughTheApi(page, other);
  diagnostics.expectFailure({ method: 'GET', path: `/api/v1/lessons/${lesson.id}`, status: 404 });
  await page.reload();
  await expect(page.getByText('This page does not exist or is not available.')).toBeVisible();
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0);
});

test('sign-in from a second tab retires push for the previous browser session', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const previous = await seedVerifiedUser(deployment, 'Previous tutor', 'en');
  const replacement = await seedAccount(deployment, 'Replacement student', 'student', 'en');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

  const firstTab = await page.context().newPage();
  await diagnostics.watch(firstTab);
  await openDeviceSettings(firstTab, previous);
  const written = firstTab.waitForRequest(
    (request) => new URL(request.url()).pathname === subscriptionPath && request.method() === 'PUT',
  );
  await firstTab.getByRole('button', { name: 'Turn on device notifications' }).click();
  await expect(firstTab.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
  const auth = (await (await written).allHeaders()).authorization;
  if (auth === undefined) throw new Error('the synthetic registration lacked its browser session');
  await firstTab.close();

  await page.getByLabel('Email').fill(replacement.email);
  await page.getByLabel('Password', { exact: true }).fill(replacement.password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: /Replacement student, Account menu/ })).toBeVisible();

  const retired = await fetch(deployment.apiUrl + subscriptionPath, {
    headers: { Authorization: auth },
    signal: AbortSignal.timeout(10_000),
  });
  expect(retired.status).toBe(200);
  expect(await retired.json()).toEqual({ subscribed: false });
});

test('native push ownership transfers across documents without a push provider', async ({ page, diagnostics }) => {
  const second = await page.context().newPage();
  await diagnostics.watch(second);
  try {
    await page.goto('/e2e/push-locks.fixture.html');
    await second.goto('/e2e/push-locks.fixture.html');
    await page.getByRole('button', { name: 'Acquire ownership' }).click();
    await expect(page.getByRole('status')).toHaveText('Acquired');
    await second.getByRole('button', { name: 'Acquire ownership' }).click();
    await expect(second.getByRole('status')).toHaveText('Acquired');

    await page.getByRole('button', { name: 'Check ownership' }).click();
    await expect(page.getByRole('status')).toHaveText('Lost');
    await page.getByRole('button', { name: 'Release ownership' }).click();
    await second.getByRole('button', { name: 'Check ownership' }).click();
    await expect(second.getByRole('status')).toHaveText('Held');
    await second.getByRole('button', { name: 'Release ownership' }).click();
    await expect(second.getByRole('status')).toHaveText('Released');
  } finally {
    await second.close();
  }
});

test('sign-out in the older tab preserves the newer account and its push binding', async ({
  page,
  deployment,
  diagnostics,
}) => {
  const older = await seedVerifiedUser(deployment, 'Older tutor', 'en');
  const current = await seedAccount(deployment, 'Current student', 'student', 'en');
  await page.goto('/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

  const olderTab = await page.context().newPage();
  const olderDiagnostics = await diagnostics.watch(olderTab);
  try {
    await openDeviceSettings(olderTab, older);
    await rememberSyntheticDevice(olderTab);
    await olderTab.getByRole('button', { name: 'Turn on device notifications' }).click();
    await expect(olderTab.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
    const shared = await lastSyntheticBinding(olderTab);
    await olderTab.goto('/');
    await expect(olderTab.getByRole('button', { name: /Older tutor, Account menu/ })).toBeVisible();
    await page.getByLabel('Email').fill(current.email);
    await page.getByLabel('Password', { exact: true }).fill(current.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('button', { name: /Current student, Account menu/ })).toBeVisible();
    await rememberSyntheticDevice(page, shared);
    await page.goto(pagePath);
    const written = page.waitForRequest(
      (request) => new URL(request.url()).pathname === subscriptionPath && request.method() === 'PUT',
    );
    await page.getByRole('button', { name: 'Turn on device notifications' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Device notifications are on.' })).toBeVisible();
    const auth = (await (await written).allHeaders()).authorization;
    if (auth === undefined) throw new Error('the synthetic registration lacked its browser session');

    const oldProof = olderTab.waitForResponse((response) => {
      return new URL(response.url()).pathname === subscriptionPath && response.status() === 200;
    });
    olderDiagnostics.expectFailure({ method: 'GET', path: subscriptionPath, status: 401 });
    const signedOutCheck = olderTab.waitForResponse(
      (response) => new URL(response.url()).pathname === subscriptionPath && response.status() === 401,
    );
    const cleanup = olderTab.waitForResponse(
      (response) => new URL(response.url()).pathname === '/api/v1/auth/refresh/clear-ended',
    );
    await olderTab.getByRole('button', { name: /Older tutor, Account menu/ }).click();
    await olderTab.getByRole('button', { name: 'Sign out', exact: true }).click();
    await expect(olderTab.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
    const refusal = await oldProof;
    expect((await refusal.request().allHeaders())['x-ovc-push-endpoint-digest']).toBe(bindingDigest(shared));
    expect(await refusal.json()).toEqual({ subscribed: false });
    await signedOutCheck;
    expect(await olderTab.evaluate(() => window.name)).toContain(shared.endpoint);
    expect((await cleanup).status()).toBe(204);
    const active = await fetch(deployment.apiUrl + subscriptionPath, {
      headers: { Authorization: auth },
      signal: AbortSignal.timeout(10_000),
    });
    expect(active.status).toBe(200);
    expect(await active.json()).toEqual({ subscribed: true });
    await page.goto('/');
    await expect(page.getByRole('button', { name: /Current student, Account menu/ })).toBeVisible();
  } finally {
    await olderTab.close();
  }
});
