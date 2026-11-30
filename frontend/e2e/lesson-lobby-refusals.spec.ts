import { expect, openLobby, test, waitForPreview } from './synthetic-media.ts';

test.use({
  mediaPermission: 'withheld',
  locale: 'en-US',
  timezoneId: 'Europe/Moscow',
  viewport: { width: 1280, height: 800 },
});

test(
  'lesson lobby refusals › a refused permission explains it and offers Check again',
  { tag: ['@synthetic-media', '@permission-refusal'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);

    await page.getByRole('button', { name: 'Check devices', exact: true }).click();

    await expect(page.getByRole('alert')).toHaveText(
      'Camera or microphone access is blocked. Allow access for this site in your browser.',
    );
    await expect(page.getByRole('button', { name: 'Check again', exact: true })).toBeVisible();
  },
);

test(
  'lesson lobby refusals › preview denial permits authorized fallback',
  { tag: ['@synthetic-media', '@permission-refusal'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await page.getByRole('button', { name: 'Check devices', exact: true }).click();
    await page.getByRole('button', { name: 'Check again', exact: true }).waitFor();

    await page.getByRole('button', { name: 'Join lesson', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Open again', exact: true })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Device check', exact: true })).toHaveCount(0);
  },
);

test(
  'lesson lobby refusals › Check again after a grant starts the preview',
  { tag: ['@synthetic-media', '@permission-refusal', '@permission-change'] },
  async ({ page, lobby, control, deployment }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await page.getByRole('button', { name: 'Check devices', exact: true }).click();
    await page.getByRole('button', { name: 'Check again', exact: true }).waitFor();
    await page.context().grantPermissions(['camera', 'microphone'], { origin: deployment.origin });

    await page.getByRole('button', { name: 'Check again', exact: true }).click();

    await waitForPreview(page);
    await expect(page.getByRole('button', { name: 'Stop device check', exact: true })).toBeVisible();
  },
);

test(
  'lesson lobby refusals › a refusal keeps focus on Check again',
  { tag: ['@synthetic-media', '@permission-refusal'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);

    await page.getByRole('button', { name: 'Check devices', exact: true }).click();

    await expect(page.getByRole('button', { name: 'Check again', exact: true })).toBeFocused();
  },
);

test(
  'lesson lobby refusals › opening the help keeps focus on its summary',
  { tag: ['@synthetic-media', '@permission-refusal'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await page.getByRole('button', { name: 'Check devices', exact: true }).click();
    await page.getByRole('button', { name: 'Check again', exact: true }).waitFor();
    const summary = page.locator('summary').filter({ hasText: 'How to allow access' });

    await summary.click();

    await expect(summary).toBeFocused();
    await expect(page.locator('details')).toHaveAttribute('open', '');
  },
);
