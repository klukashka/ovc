import { signInThroughTheApi } from './accounts.ts';
import { diagnosedTest as test, expect, seedVerifiedUser } from './fixtures.ts';

test.use({ pushFixture: 'denied' });

const subscriptionPath = '/api/v1/push/subscription';

test('announces the refusal and leaves the same action focused', async ({ page, deployment }) => {
  const account = await seedVerifiedUser(deployment, 'Test tutor', 'en');
  const writes: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === subscriptionPath && request.method() === 'PUT')
      writes.push(request.method());
  });
  await signInThroughTheApi(page, account);
  await page.goto('/settings/notifications');
  await expect(page.getByRole('status').filter({ hasText: 'Device notifications are off.' })).toBeVisible();
  const action = page.getByRole('button', { name: 'Turn on device notifications' });

  await action.click();

  await expect(page.getByRole('alert').filter({ hasText: 'Allow notifications for OVC' })).toContainText(
    'Allow notifications for OVC in your browser or system settings',
  );
  await expect(action).toBeFocused();
  expect(writes).toEqual([]);
});
