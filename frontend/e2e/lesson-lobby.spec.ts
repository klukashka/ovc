import type { Page, Request } from '@playwright/test';

import { addDays, editThisLesson, localDate } from './schedule.ts';
import { accessToken, callApi } from './tutoring.ts';
import {
  expect,
  holdRoomRequest,
  liveLesson,
  openLobby,
  previewTracks,
  seedLobby,
  setLobbyEmbed,
  startPreview,
  test,
  trackStates,
  waitForPreview,
} from './synthetic-media.ts';

test.use({ locale: 'en-US', timezoneId: 'Europe/Moscow', viewport: { width: 1280, height: 800 } });

const sharedDeviceIds = ['', 'default', 'communications'];

function knownReads(lessonId: string): readonly string[] {
  return [
    `/api/v1/lessons/${lessonId}`,
    `/api/v1/lessons/${lessonId}/materials`,
    '/api/v1/users/me',
    '/api/v1/join-requests/count',
    '/api/v1/join-requests',
    '/api/v1/channels',
    '/api/v1/review-queue',
    '/api/v1/students',
    '/api/v1/assignments',
  ];
}

const browserReads: readonly string[] = ['/favicon.svg'];

function checkButton(page: Page): ReturnType<Page['getByRole']> {
  return page.getByRole('button', { name: 'Check devices', exact: true });
}
function stopButton(page: Page): ReturnType<Page['getByRole']> {
  return page.getByRole('button', { name: 'Stop device check', exact: true });
}

test('lesson lobby › opening a lesson shows Check devices and no preview', async ({
  page,
  lobby,
  control,
}): Promise<void> => {
  const seed = lobby;

  await openLobby(page, seed.tutor, seed.lessonId, control);

  await expect(checkButton(page)).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Camera', exact: true })).toBeChecked();
  await expect(page.getByRole('switch', { name: 'Microphone', exact: true })).toBeChecked();
  await expect(page.locator('video')).toHaveCount(0);
});

test(
  'lesson lobby › Check devices shows a muted local preview with a live camera and microphone',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);

    await checkButton(page).click();

    await waitForPreview(page);
    const properties = await page
      .locator('video')
      .evaluate((video: HTMLVideoElement): { muted: boolean; autoplay: boolean; inline: boolean; kinds: string[] } => ({
        muted: video.muted,
        autoplay: video.autoplay,
        inline: video.hasAttribute('playsinline'),
        kinds:
          video.srcObject instanceof MediaStream
            ? video.srcObject
                .getTracks()
                .map((track): string => `${track.kind}:${track.readyState}`)
                .sort()
            : [],
      }));
    expect(properties).toEqual({ muted: true, autoplay: true, inline: true, kinds: ['audio:live', 'video:live'] });
  },
);

test(
  'lesson lobby › a device check sends no request body and only auth or ping frames',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    const requests: Request[] = [];
    const frames: string[] = [];
    let checking = false;
    page.on('request', (request): void => {
      if (checking) requests.push(request);
    });
    page.on('websocket', (socket): void => {
      socket.on('framesent', ({ payload }): void => {
        if (checking) frames.push(typeof payload === 'string' ? payload : payload.toString('utf8'));
      });
    });
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await page.getByText('Student or group rate', { exact: true }).waitFor();
    checking = true;

    await checkButton(page).click();

    await waitForPreview(page);
    await page.getByRole('combobox', { name: 'Camera to check', exact: true }).waitFor();
    checking = false;
    for (const request of requests) {
      const address = new URL(request.url());
      expect(request.method()).toBe('GET');
      expect(request.postData()).toBeNull();
      expect(address.search).toBe('');
      expect([...knownReads(lobby.lessonId), ...browserReads]).toContain(address.pathname);
    }
    for (const frame of frames) {
      const value: unknown = JSON.parse(frame);
      expect(value).toEqual(expect.objectContaining({ type: expect.stringMatching(/^(auth|ping)$/) }));
    }
    await expect(page.locator('iframe')).toHaveCount(0);
  },
);

for (const only of ['camera', 'microphone'] as const) {
  test(
    `lesson lobby › a ${only}-only check captures no ${only === 'camera' ? 'microphone' : 'camera'}`,
    { tag: '@synthetic-media' },
    async ({ page, lobby, control }): Promise<void> => {
      await openLobby(page, lobby.tutor, lobby.lessonId, control);
      await page.getByRole('switch', { name: only === 'camera' ? 'Microphone' : 'Camera', exact: true }).click();

      await checkButton(page).click();

      await waitForPreview(page);
      const tracks = await previewTracks(page);
      expect(await tracks.evaluate((held): string[] => held.map((track): string => track.kind))).toEqual([
        only === 'camera' ? 'video' : 'audio',
      ]);
    },
  );
}

test(
  'lesson lobby › turning the camera off ends its track and keeps the microphone',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const earlier = await previewTracks(page);

    await page.getByRole('switch', { name: 'Camera', exact: true }).click();

    await waitForPreview(page);
    expect(await trackStates(earlier)).toEqual(['ended', 'ended']);
    const current = await previewTracks(page);
    expect(
      await current.evaluate((tracks): string[] => tracks.map((track): string => `${track.kind}:${track.readyState}`)),
    ).toEqual(['audio:live']);
  },
);

test(
  'lesson lobby › turning the microphone back on ends every earlier track before the new stream',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await page.getByRole('switch', { name: 'Microphone', exact: true }).click();
    await startPreview(page);
    const earlier = await previewTracks(page);

    await page.getByRole('switch', { name: 'Microphone', exact: true }).click();

    await waitForPreview(page);
    expect(await trackStates(earlier)).toEqual(['ended']);
    const current = await previewTracks(page);
    expect(await trackStates(current)).toEqual(['live', 'live']);
  },
);

test('lesson lobby › focus returns to the heading when the device toggle disappears', async ({
  page,
  lobby,
  control,
  deployment,
}): Promise<void> => {
  const today = localDate((await control.now()) + 300_000, 'Europe/Moscow');
  await editThisLesson(deployment, lobby.tutor, lobby.lessonId, { date: addDays(today, 1) });
  await openLobby(page, lobby.tutor, lobby.lessonId, control);
  const toggle = page.getByRole('button', { name: 'Video room · Check devices', exact: true });
  await toggle.focus();

  await editThisLesson(deployment, lobby.tutor, lobby.lessonId, { date: today });

  await expect(toggle).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
});

test(
  'lesson lobby › folding device settings before the join window releases every preview track',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control, deployment }): Promise<void> => {
    const date = addDays(localDate((await control.now()) + 300_000, 'Europe/Moscow'), 1);
    await editThisLesson(deployment, lobby.tutor, lobby.lessonId, { date });
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    const toggle = page.getByRole('button', { name: 'Video room · Check devices', exact: true });
    await toggle.click();
    await startPreview(page);
    const tracks = await previewTracks(page);

    await toggle.click();

    expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
    await expect(page.locator('video')).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  },
);

test(
  'lesson lobby › Stop device check ends every track and clears the preview',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const video = await page.locator('video').elementHandle();

    await stopButton(page).click();

    expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
    expect(
      await video.evaluate((element): boolean => element instanceof HTMLVideoElement && element.srcObject === null),
    ).toBe(true);
    await expect(page.locator('video')).toHaveCount(0);
  },
);

test(
  'lesson lobby › Join ends every preview track before the join request',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const video = await page.locator('video').elementHandle();
    const write = await holdRoomRequest(page, 'join');

    await page.getByRole('button', { name: 'Join lesson', exact: true }).click();
    await write.held;

    try {
      expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
      expect(
        await video.evaluate((element): boolean => element instanceof HTMLVideoElement && element.srcObject === null),
      ).toBe(true);
    } finally {
      await write.release();
    }
  },
);

test(
  'lesson lobby › Restart from Lesson actions ends every preview track before the restart request',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control, deployment }): Promise<void> => {
    await liveLesson(deployment, lobby);
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const video = await page.locator('video').elementHandle();
    await page.getByRole('button', { name: 'Lesson actions', exact: true }).click();
    await page
      .locator('main [aria-expanded="true"] + div')
      .getByRole('button', { name: 'Restart the room', exact: true })
      .click();
    const write = await holdRoomRequest(page, 'restart-room');

    await page.getByRole('dialog').getByRole('button', { name: 'Restart the room', exact: true }).click();
    await write.held;

    try {
      expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
      expect(
        await video.evaluate((element): boolean => element instanceof HTMLVideoElement && element.srcObject === null),
      ).toBe(true);
    } finally {
      await write.release();
    }
  },
);

test(
  'lesson lobby › preview stops after navigation',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);

    await page.getByRole('link', { name: 'Back to the schedule', exact: true }).click();

    await expect(page.locator('video')).toHaveCount(0);
    await expect.poll((): Promise<string[]> => trackStates(tracks)).toEqual(['ended', 'ended']);
  },
);

test(
  'lesson lobby › signing out ends every preview track',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    await page.getByRole('button', { name: /Account menu/ }).click();

    await page.getByRole('button', { name: 'Sign out', exact: true }).click();

    await expect(page.getByLabel('Email')).toBeVisible();
    await expect.poll((): Promise<string[]> => trackStates(tracks)).toEqual(['ended', 'ended']);
  },
);

test(
  "lesson lobby › a removed student's Join is refused and the preview stops and stays stopped",
  { tag: '@synthetic-media' },
  async ({ page, lobby, control, deployment, diagnostics }): Promise<void> => {
    await liveLesson(deployment, lobby);
    await openLobby(page, lobby.student, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const removal = await callApi(
      deployment,
      await accessToken(deployment, lobby.tutor),
      'PATCH',
      `/groups/${lobby.groupId}`,
      { remove: [lobby.cardId] },
    );
    if (removal.status !== 200) throw new Error('Could not remove the student');
    diagnostics.expectFailure({ method: 'POST', path: `/api/v1/lessons/${lobby.lessonId}/join`, status: 404 });

    await page.getByRole('button', { name: 'Join', exact: true }).click();

    await expect(page.getByRole('alert')).toHaveText("You can't join this lesson");
    await expect(page.getByRole('region', { name: 'Device check', exact: true })).toHaveCount(0);
    expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
  },
);

test(
  'lesson lobby › device details stay out of storage, the address, requests and the console',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    const traffic: string[] = [];
    const consoleLines: string[] = [];
    page.on('request', (request): void => {
      traffic.push(request.url(), request.postData() ?? '');
    });
    page.on('console', (message): void => {
      consoleLines.push(message.text());
    });
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    await page.getByRole('combobox', { name: 'Camera to check', exact: true }).waitFor();
    const address = page.url();
    const tracks = await previewTracks(page);
    const details = await tracks.evaluate((held): string[] =>
      held.flatMap((track): string[] => [
        track.label,
        track.getSettings().deviceId ?? '',
        track.getSettings().groupId ?? '',
      ]),
    );
    const choices = await page
      .locator('[data-part="lesson-lobby"] option')
      .evaluateAll((options): string[] =>
        options.flatMap((option): string[] => (option instanceof HTMLOptionElement ? [option.value, option.text] : [])),
      );

    await stopButton(page).click();

    const storage = await page.evaluate((): { local: string[]; session: number; values: string } => ({
      local: Object.keys(localStorage),
      session: sessionStorage.length,
      values: JSON.stringify(localStorage),
    }));
    expect(
      storage.local.every((key): boolean =>
        ['ovc.language', 'ovc.theme', 'ovc.sidebar', 'ovc.sidebarWidth', 'ovc.chatListWidth'].includes(key),
      ),
    ).toBe(true);
    expect(storage.session).toBe(0);
    expect(page.url()).toBe(address);
    for (const detail of [...details, ...choices].filter((value): boolean => !sharedDeviceIds.includes(value))) {
      for (const value of [...traffic, ...consoleLines, storage.values, address]) expect(value).not.toContain(detail);
    }
  },
);

test(
  "lesson lobby › ending the lesson elsewhere ends the student's preview",
  { tag: '@synthetic-media' },
  async ({ page, lobby, control, deployment }): Promise<void> => {
    await liveLesson(deployment, lobby);
    await openLobby(page, lobby.student, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const token = await accessToken(deployment, lobby.tutor);

    const response = await callApi(deployment, token, 'POST', `/lessons/${lobby.lessonId}/end`);

    expect(response.status).toBe(200);
    await expect(page.getByRole('region', { name: 'Device check', exact: true })).toHaveCount(0);
    expect(await trackStates(tracks)).toEqual(['ended', 'ended']);
  },
);

test(
  'lesson lobby › lobby cannot bypass tutor gate',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.student, lobby.lessonId, control);

    await checkButton(page).click();

    await waitForPreview(page);
    await expect(page.getByRole('button', { name: 'Join', exact: true })).toHaveCount(0);
    await expect(page.getByText('The room opens when your tutor joins', { exact: true })).toBeVisible();
  },
);

test("lesson lobby › a student's join before the tutor answers lesson_not_live with no link", async ({
  lobby,
  deployment,
}): Promise<void> => {
  const token = await accessToken(deployment, lobby.student);

  const response = await callApi(deployment, token, 'POST', `/lessons/${lobby.lessonId}/join`);

  expect(response.status).toBe(409);
  expect(response.body).toMatchObject({ error: { code: 'lesson_not_live' } });
  expect(response.body).not.toHaveProperty('url');
});

test(
  'lesson lobby › the microphone level rises with the synthetic tone',
  { tag: ['@synthetic-media', '@headless-audio'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);

    await checkButton(page).click();

    await expect
      .poll((): Promise<number> =>
        page
          .getByRole('meter', { name: 'Microphone level' })
          .evaluate((meter: HTMLMeterElement): number => meter.value),
      )
      .toBeGreaterThan(0);
  },
);

test(
  'lesson lobby › Test sound is busy once and available again',
  { tag: ['@synthetic-media', '@headless-audio'] },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const button = page.getByRole('button', { name: 'Test sound', exact: true });

    await button.click();

    await expect(button).toHaveAttribute('aria-busy', 'true');
    await expect(button).toHaveAttribute('aria-busy', 'false', { timeout: 2500 });
    await expect(button).toBeEnabled();
  },
);

test(
  "lesson lobby › crossing 1024 px keeps the panel's elements, its stream and focus",
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await page.setViewportSize({ width: 1023, height: 800 });
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const tracks = await previewTracks(page);
    const button = await stopButton(page).elementHandle();
    const video = await page.locator('video').elementHandle();
    await stopButton(page).focus();

    await page.setViewportSize({ width: 1024, height: 800 });

    await page.waitForFunction(
      (): boolean =>
        window.matchMedia('(min-width: 1024px)').matches && document.getElementById('frame-sidebar') !== null,
    );
    expect(await button.evaluate((element): boolean => element.isConnected)).toBe(true);
    expect(await video.evaluate((element): boolean => element.isConnected)).toBe(true);
    expect(await trackStates(tracks)).toEqual(['live', 'live']);
    await expect(stopButton(page)).toBeFocused();
  },
);

test('lesson lobby › the panel reads in Russian and fits 360 px without horizontal scroll', async ({
  page,
  deployment,
  control,
}): Promise<void> => {
  const seed = await seedLobby(deployment, control, 'ru');
  await page.setViewportSize({ width: 360, height: 800 });

  await openLobby(page, seed.tutor, seed.lessonId, control);

  await expect(page.getByRole('button', { name: 'Проверить устройства', exact: true })).toBeVisible();
  await expect(page.getByRole('switch', { name: 'Камера', exact: true })).toBeVisible();
  expect(await page.evaluate((): boolean => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test(
  'lesson lobby › Check devices keeps focus while the preview starts',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);

    await checkButton(page).click();

    await waitForPreview(page);
    await expect(stopButton(page)).toBeFocused();
  },
);

test(
  'lesson lobby › Stop device check keeps focus on the same button',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    const button = await stopButton(page).elementHandle();

    await stopButton(page).click();

    await expect(checkButton(page)).toBeFocused();
    expect(await button.evaluate((element): boolean => element === document.activeElement)).toBe(true);
  },
);

test(
  'lesson lobby › Join after a device check focuses Open again',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control }): Promise<void> => {
    await openLobby(page, lobby.tutor, lobby.lessonId, control);
    await startPreview(page);
    await page.getByRole('combobox', { name: 'Camera to check', exact: true }).waitFor();
    await page.getByRole('combobox', { name: 'Microphone to check', exact: true }).waitFor();
    await page.getByText('Device check is running', { exact: true }).waitFor();
    const join = page.getByRole('button', { name: 'Join lesson', exact: true });
    await join.scrollIntoViewIfNeeded();
    const delivery = await join.evaluateHandle((button) => {
      const event = { clicked: false };
      button.addEventListener(
        'click',
        () => {
          event.clicked = true;
        },
        { once: true },
      );
      return event;
    });
    const statuses: number[] = [];
    page.on('response', (response) => {
      if (
        response.request().method() === 'POST' &&
        new URL(response.url()).pathname === `/api/v1/lessons/${lobby.lessonId}/join`
      ) {
        statuses.push(response.status());
      }
    });

    await join.click();

    expect(await delivery.evaluate((event) => event.clicked)).toBe(true);
    await delivery.dispose();
    await Promise.all([
      expect(page.getByRole('button', { name: 'Open again', exact: true })).toBeFocused(),
      expect.poll(() => statuses).toEqual([200]),
    ]);
  },
);

test(
  'lesson lobby › Join embedded after a device check focuses the room frame',
  { tag: '@synthetic-media' },
  async ({ page, lobby, control, deployment, browserName, diagnostics }): Promise<void> => {
    if (browserName === 'firefox') diagnostics.expectConsoleWarning('Skipping unsupported feature name “autoplay”');
    await setLobbyEmbed(deployment, true);
    try {
      await openLobby(page, lobby.tutor, lobby.lessonId, control);
      await startPreview(page);

      await page.getByRole('button', { name: 'Join lesson', exact: true }).click();

      await expect(page.locator('iframe[title="Practice"]')).toBeFocused();
    } finally {
      await setLobbyEmbed(deployment, false);
    }
  },
);
