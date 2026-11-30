import type { JSHandle, Page, Route } from '@playwright/test';

import { type TestAccount, signInThroughTheApi } from './accounts.ts';
import { type Deployment } from './deployment.ts';
import { type TestControl, diagnosedTest, expect, seedVerifiedUser } from './fixtures.ts';
import { expectRefetchedAfterTheSocketIsReady, trafficAfterReady } from './realtime.ts';
import { localClock, localDate, scheduleLessonsWithIds } from './schedule.ts';
import { accessToken, callApi, createGroup, seedActiveStudent } from './tutoring.ts';

interface MediaWorkerOptions {
  readonly mediaPermission: 'granted' | 'withheld';
}

export interface LobbySeed {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly cardId: string;
  readonly groupId: string;
  readonly lessonId: string;
}

const previewStartMilliseconds = 10_000;
const deviceCheckReports = new WeakMap<Page, string[]>();

export const test = diagnosedTest.extend<{ lobby: LobbySeed }, MediaWorkerOptions>({
  mediaPermission: ['granted', { scope: 'worker', option: true }],
  launchOptions: async ({ launchOptions, browserName, mediaPermission }, use): Promise<void> => {
    await use({
      ...launchOptions,
      ...(browserName === 'chromium'
        ? { channel: 'chromium', args: [...(launchOptions.args ?? []), '--use-fake-device-for-media-stream'] }
        : {}),
      ...(browserName === 'firefox'
        ? {
            firefoxUserPrefs: {
              ...launchOptions.firefoxUserPrefs,
              'media.navigator.streams.fake': true,
              ...(mediaPermission === 'granted' ? { 'media.navigator.permission.disabled': true } : {}),
            },
          }
        : {}),
    });
  },
  context: async ({ context, browserName, mediaPermission, deployment }, use): Promise<void> => {
    if (browserName === 'chromium' && mediaPermission === 'granted') {
      await context.grantPermissions(['camera', 'microphone'], { origin: deployment.origin });
    }
    await use(context);
  },
  lobby: async ({ deployment, control }, use): Promise<void> => {
    await use(await seedLobby(deployment, control));
  },
});

export { expect };

export async function seedLobby(
  deployment: Deployment,
  control: TestControl,
  language: 'en' | 'ru' = 'en',
): Promise<LobbySeed> {
  const tutor = await seedVerifiedUser(deployment, 'Tutor', language);
  const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Student', language);
  const groupId = await createGroup(deployment, tutor, 'Practice group', [cardId]);
  const start = (await control.now()) + 300_000;
  const [lesson] = await scheduleLessonsWithIds(deployment, tutor, {
    group_id: groupId,
    title: 'Practice',
    date: localDate(start, 'Europe/Moscow'),
    start: localClock(start, 'Europe/Moscow'),
    duration_minutes: 60,
  });
  if (lesson === undefined) throw new Error('No lesson was scheduled');
  return { tutor, student, cardId, groupId, lessonId: lesson.id };
}

export async function openLobby(
  page: Page,
  account: TestAccount,
  lessonId: string,
  control: TestControl,
): Promise<void> {
  const reports: string[] = [];
  deviceCheckReports.set(page, reports);
  page.on('console', (message): void => {
    if (message.text().startsWith('device_check_failed')) reports.push(message.text());
  });
  await page.context().clock.install({ time: await control.now() });
  await signInThroughTheApi(page, account);
  const traffic = trafficAfterReady(page, [`/api/v1/lessons/${lessonId}`]);
  await page.goto(`/lessons/${lessonId}`);
  await page.getByRole('heading', { level: 1, name: 'Practice', exact: true }).waitFor();
  await expectRefetchedAfterTheSocketIsReady(traffic);
}

export async function liveLesson(deployment: Deployment, seed: LobbySeed): Promise<void> {
  const response = await callApi(
    deployment,
    await accessToken(deployment, seed.tutor),
    'POST',
    `/lessons/${seed.lessonId}/join`,
  );
  if (response.status !== 200) throw new Error('Tutor could not open the lesson');
}

export async function waitForPreview(page: Page): Promise<void> {
  try {
    await page.waitForFunction(
      (): boolean => {
        const video = document.querySelector('video');
        return (
          video?.srcObject instanceof MediaStream &&
          video.srcObject.getTracks().some((track): boolean => track.readyState === 'live')
        );
      },
      undefined,
      { timeout: previewStartMilliseconds },
    );
  } catch (error: unknown) {
    const alerts = await page.getByRole('alert').allTextContents();
    const reports = deviceCheckReports.get(page) ?? [];
    throw new Error(
      `The preview did not start; device check reports: ${JSON.stringify(reports)}; alerts: ${JSON.stringify(alerts)}`,
      { cause: error },
    );
  }
}

export async function startPreview(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Check devices', exact: true }).click();
  await waitForPreview(page);
}

export function previewTracks(page: Page): Promise<JSHandle<MediaStreamTrack[]>> {
  return page.evaluateHandle((): MediaStreamTrack[] => {
    const video = document.querySelector('video');
    if (!(video?.srcObject instanceof MediaStream)) throw new Error('No preview stream');
    return video.srcObject.getTracks();
  });
}

export function trackStates(tracks: JSHandle<MediaStreamTrack[]>): Promise<string[]> {
  return tracks.evaluate((held): string[] => held.map((track): string => track.readyState));
}

export async function holdRoomRequest(
  page: Page,
  action: 'join' | 'restart-room',
): Promise<{ readonly held: Promise<Route>; readonly release: () => Promise<void> }> {
  let receive: (route: Route) => void = (): void => undefined;
  const held = new Promise<Route>((resolve): void => {
    receive = resolve;
  });
  const pattern = `**/api/v1/lessons/*/${action}`;
  await page.route(pattern, (route): void => {
    receive(route);
  });
  return {
    held,
    release: async (): Promise<void> => {
      await (await held).continue();
      await page.unroute(pattern);
    },
  };
}

export async function setLobbyEmbed(deployment: Deployment, allowed: boolean): Promise<void> {
  const response = await fetch(`${deployment.apiUrl}/__test__/settings/embed`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ allowed }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('Could not set the room embedding override');
}
