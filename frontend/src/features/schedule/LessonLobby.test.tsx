import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { MediaQueriesContext, fixedMediaQueries, wideLayoutQuery } from '../../app/context.ts';
import { VisibilityContext, controlledVisibility } from '../../app/visibility.ts';
import { ApiClientContext, createApiClient } from '../../lib/api/client.ts';
import { FakeAuthServer, manualScheduler, memoryLocks } from '../../lib/api/fakeTransport.ts';
import { Session, SessionContext, useSessionState } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { LessonView } from './api.ts';
import { ControlledCapture, ControlledFrames, type ControlledMedia } from './fakeMediaCapture.ts';
import { lessonKey } from './keys.ts';
import { LessonPage } from './LessonPage.tsx';
import { lessonPageTexts as englishLessonPageTexts } from './lessonPageTexts.en.ts';
import { lessonPageTexts as russianLessonPageTexts } from './lessonPageTexts.ru.ts';
import { MediaCaptureContext, MediaFramesContext } from './mediaCapture.ts';
import { RoomTabContext } from './roomTab.ts';

afterEach((): void => {
  cleanup();
});

const email = 'anna@example.org';
const password = 'a long password';
const otherEmail = 'other@example.org';

function AccountLesson(): ReactElement {
  const state = useSessionState();
  return state.kind === 'signedIn' ? (
    <main>
      <LessonPage key={state.me.id} />
    </main>
  ) : (
    <main>Signed out</main>
  );
}
const lesson: LessonView = {
  id: '00000000-0000-4000-8000-000000000004',
  title: 'Practice',
  description: null,
  starts_at: '2026-11-03T15:00:00Z',
  ends_at: '2026-11-03T16:00:00Z',
  duration_minutes: 60,
  status: 'live',
  took_place: true,
  timezone: 'Europe/Moscow',
  series_id: null,
  series: null,
  version: 1,
  cancelled_at: null,
  private_note: '',
  other_timezone: null,
  audience: { kind: 'one_to_one', label: null, label_kind: 'individual', colour: 'moss', members: null },
  tutor: { name: 'Tutor', colour: 'moss' },
  channel_id: null,
  room_open: true,
  embed_allowed: false,
  materials: [],
  issues: [],
};

async function showLobby(): Promise<{
  readonly capture: ControlledCapture;
  readonly server: FakeAuthServer;
  readonly visibility: ReturnType<typeof controlledVisibility>;
  readonly scheduler: ReturnType<typeof manualScheduler>;
  readonly router: ReturnType<typeof createMemoryRouter>;
  readonly queryClient: QueryClient;
  readonly unmount: () => void;
  readonly session: Session;
  readonly frames: ControlledFrames;
}> {
  const server = new FakeAuthServer();
  server.addAccount({ id: 'student-1', name: 'Student', email, password, role: 'student' });
  server.addAccount({ id: 'student-2', name: 'Other student', email: otherEmail, password, role: 'student' });
  server.addLesson(lesson, [email, otherEmail]);
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(email, password);
  const scheduler = manualScheduler();
  scheduler.suspend(Date.parse(lesson.starts_at));
  const capture = new ControlledCapture();
  const frames = new ControlledFrames();
  const visibility = controlledVisibility();
  const queryClient = new QueryClient();
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { lessonPage: englishLessonPageTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { lessonPage: russianLessonPageTexts }, true, true);
  const router = createMemoryRouter(
    [
      { path: '/lessons/:lessonId', element: <AccountLesson /> },
      { path: '/schedule', element: <main>Schedule</main> },
    ],
    { initialEntries: [`/lessons/${lesson.id}`] },
  );
  const rendered = render(
    <SchedulerContext value={scheduler}>
      <VisibilityContext value={visibility}>
        <MediaCaptureContext value={capture}>
          <MediaFramesContext value={frames}>
            <RoomTabContext
              value={(): { navigate: () => boolean; close: () => void } => ({
                navigate: (): boolean => true,
                close: (): void => undefined,
              })}
            >
              <MediaQueriesContext value={fixedMediaQueries([wideLayoutQuery])}>
                <SessionContext value={session}>
                  <ApiClientContext value={createApiClient('https://ovc.example', session.authorizedFetch)}>
                    <QueryClientProvider client={queryClient}>
                      <I18nextProvider i18n={i18n}>
                        <RouterProvider router={router} />
                      </I18nextProvider>
                    </QueryClientProvider>
                  </ApiClientContext>
                </SessionContext>
              </MediaQueriesContext>
            </RoomTabContext>
          </MediaFramesContext>
        </MediaCaptureContext>
      </VisibilityContext>
    </SchedulerContext>,
  );
  await screen.findByRole('button', { name: 'Check devices' });
  return { capture, server, visibility, scheduler, router, queryClient, unmount: rendered.unmount, session, frames };
}

function press(name: string): void {
  fireEvent.click(screen.getByRole('button', { name }));
}

async function grant(capture: ControlledCapture): Promise<ControlledMedia> {
  await act(async (): Promise<void> => {
    capture.grant();
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });
  const media = capture.media.at(-1);
  if (media === undefined) throw new Error('No media was granted');
  return media;
}

async function active(shown: Awaited<ReturnType<typeof showLobby>>): Promise<ControlledMedia> {
  press('Check devices');
  const media = await grant(shown.capture);
  await screen.findByRole('button', { name: 'Test sound' });
  return media;
}

function expectReleased(media: ControlledMedia, capture: ControlledCapture): void {
  expect(media.tracks.map((track): string => track.readyState)).toEqual(['ended', 'ended']);
  expect(media.attached).toBe(false);
  expect(capture.meters.every((meter): boolean => meter.stops === 1)).toBe(true);
  expect(capture.tones.every((tone): boolean => tone.stops === 1)).toBe(true);
  expect(capture.closes).toBe(1);
}

test('a capture granted after the lesson page is left stops every returned track', async (): Promise<void> => {
  const shown = await showLobby();
  press('Check devices');
  await act(async (): Promise<void> => {
    await shown.router.navigate('/schedule');
  });

  const media = await grant(shown.capture);

  expectReleased(media, shown.capture);
  expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
});

test('a capture granted after Join stops every returned track and shows no preview', async (): Promise<void> => {
  const shown = await showLobby();
  press('Check devices');
  press('Join');
  await screen.findByRole('button', { name: 'Open again' });

  const media = await grant(shown.capture);

  expectReleased(media, shown.capture);
  expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
});

test('a capture granted after the account changes stops every returned track', async (): Promise<void> => {
  const shown = await showLobby();
  press('Check devices');
  await act(async (): Promise<void> => {
    await shown.session.signOut();
  });
  await act(async (): Promise<void> => {
    await shown.session.signIn(otherEmail, password);
  });

  const media = await grant(shown.capture);

  expectReleased(media, shown.capture);
  expect(await screen.findByRole('button', { name: 'Check devices' })).toBeTruthy();
  expect(document.querySelector('video')).toBeNull();
});

test('pagehide stops every track, the tone and the level meter', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  await act(async (): Promise<void> => {
    press('Test sound');
    await Promise.resolve();
  });

  act((): void => {
    window.dispatchEvent(new Event('pagehide'));
  });

  expectReleased(media, shown.capture);
  expect(screen.queryByRole('meter')).toBeNull();
  expect(shown.scheduler.pendingDelays()).not.toContain(2000);
  expect(shown.frames.callbacks.size).toBe(0);
});

test('hiding the page stops every track, the tone and the level meter', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  await act(async (): Promise<void> => {
    press('Test sound');
    await Promise.resolve();
  });

  act((): void => {
    shown.visibility.hide();
  });

  expectReleased(media, shown.capture);
  expect(screen.queryByRole('meter')).toBeNull();
  expect(shown.scheduler.pendingDelays()).not.toContain(2000);
  expect(shown.frames.callbacks.size).toBe(0);
});

test('Join stops a playing test sound', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  await act(async (): Promise<void> => {
    press('Test sound');
    await Promise.resolve();
  });

  press('Join');

  expectReleased(media, shown.capture);
  await screen.findByRole('button', { name: 'Open again' });
});

test('a capture failure after leaving shows nothing', async (): Promise<void> => {
  const shown = await showLobby();
  press('Check devices');
  await act(async (): Promise<void> => {
    await shown.router.navigate('/schedule');
  });

  await act(async (): Promise<void> => {
    shown.capture.refuse(new DOMException('private', 'NotAllowedError'));
    for (let turn = 0; turn < 10; turn += 1) {
      await Promise.resolve();
    }
  });

  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
});

test('Stop while the prompt is open stops the later grant and keeps focus on the button', async (): Promise<void> => {
  const shown = await showLobby();
  press('Check devices');
  const button = screen.getByRole('button', { name: 'Stop device check' });
  button.focus();
  fireEvent.click(button);

  const media = await grant(shown.capture);

  expectReleased(media, shown.capture);
  expect(screen.getByRole('button', { name: 'Check devices' })).toBe(button);
  expect(document.activeElement).toBe(button);
});

test('choosing another camera keeps focus on its select and ends every earlier track', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  const select = screen.getByRole('combobox', { name: 'Camera to check' });
  select.focus();

  fireEvent.change(select, { target: { value: 'camera-two' } });

  expect(media.tracks.every((track): boolean => track.readyState === 'ended')).toBe(true);
  expect(document.activeElement).toBe(select);
  expect(screen.getByRole('combobox', { name: 'Camera to check' })).toBe(select);
});

test('the lesson ending unmounts the panel and stops every track', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);

  act((): void => {
    shown.queryClient.setQueryData(lessonKey(lesson.id), { ...lesson, status: 'ended', room_open: false });
  });

  await waitFor((): void => {
    expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
  });
  expectReleased(media, shown.capture);
});

test('a refetch answering not_found stops every track', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  shown.server.removeLessonMember(lesson.id, email);

  await act(async (): Promise<void> => {
    await shown.queryClient.invalidateQueries({ queryKey: lessonKey(lesson.id) });
  });

  await waitFor((): void => {
    expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
  });
  expectReleased(media, shown.capture);
});

test('a not_found join refusal stops every track', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  shown.server.refuseNextLessonWrite(404, 'not_found');

  press('Join');

  await screen.findByRole('alert');
  expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
  expectReleased(media, shown.capture);
});

test('the session joining stops every track', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  const paused = shown.server.pauseLessonWrites();

  press('Join');
  await paused.received;

  expect(screen.queryByRole('region', { name: 'Device check' })).toBeNull();
  expectReleased(media, shown.capture);
});

test('removing the focused camera choice moves focus to the device-check button', async (): Promise<void> => {
  const shown = await showLobby();
  await active(shown);
  screen.getByRole('combobox', { name: 'Camera to check' }).focus();

  await act(async (): Promise<void> => {
    shown.capture.changeDevices([]);
    await Promise.resolve();
  });

  expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Stop device check' }));
});

test('a camera track that ends during a check shows the failure with Check again and no camera choice', async (): Promise<void> => {
  const shown = await showLobby();
  const media = await active(shown);
  const camera = media.tracks.find((track): boolean => track.kind === 'video');
  if (camera === undefined) throw new Error('Expected a camera track');

  act((): void => {
    camera.end();
  });

  expect(screen.getByRole('alert').textContent).toBe('The devices could not be checked. Try again.');
  expect(screen.getByRole('button', { name: 'Check again' })).toBeDefined();
  expect(screen.queryByRole('combobox', { name: 'Camera to check' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Test sound' })).toBeNull();
});

test('a camera switched off keeps focus on its switch', async (): Promise<void> => {
  const shown = await showLobby();
  await active(shown);
  const button = screen.getByRole('switch', { name: 'Camera' });
  button.focus();

  fireEvent.click(button);

  expect(document.activeElement).toBe(button);
  expect(button.getAttribute('aria-checked')).toBe('false');
});

function switchTrackIsOn(name: string): boolean | undefined {
  return screen.getByRole('switch', { name }).querySelector('[aria-hidden="true"]')?.classList.contains('bg-accent');
}

test('a camera switched off shows its track off while the microphone track stays on', async (): Promise<void> => {
  await showLobby();

  fireEvent.click(screen.getByRole('switch', { name: 'Camera' }));

  expect(switchTrackIsOn('Camera')).toBe(false);
  expect(switchTrackIsOn('Microphone')).toBe(true);
});
