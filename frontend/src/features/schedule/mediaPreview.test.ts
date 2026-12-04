import { describe, expect, test } from 'vitest';

import { manualScheduler } from '../../lib/api/fakeTransport.ts';
import { ControlledCapture, ControlledFrames } from './fakeMediaCapture.ts';
import { MediaPreview, captureFailure } from './mediaPreview.ts';

function setup(): {
  readonly capture: ControlledCapture;
  readonly preview: MediaPreview;
  readonly scheduler: ReturnType<typeof manualScheduler>;
  readonly reports: string[];
} {
  const capture = new ControlledCapture();
  const scheduler = manualScheduler();
  const reports: string[] = [];
  const preview = new MediaPreview(
    capture,
    scheduler,
    (kind): void => {
      reports.push(kind);
    },
    new ControlledFrames(),
    (): number => 0,
  );
  return { capture, scheduler, preview, reports };
}

async function settle(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}

describe('media preview lifecycle', (): void => {
  test('a pending audio resume does not hold the capture or its replacement', async (): Promise<void> => {
    const { capture, preview } = setup();
    capture.holdAudio = true;
    preview.start();
    capture.grant();
    await settle();
    preview.choose({ ...preview.snapshot().kinds, camera: 'camera-two' });
    await settle();

    capture.grant();
    await settle();

    expect(preview.snapshot().kind).toBe('active');
    expect(capture.media).toHaveLength(2);
  });

  test('a late audio resume after the tone deadline cannot overlap a newer tone', async (): Promise<void> => {
    const { capture, preview, scheduler } = setup();
    preview.start();
    capture.grant();
    await settle();
    capture.holdAudio = true;
    preview.sound();
    scheduler.pass(2000);
    preview.sound();

    for (const resume of capture.audioResumes) resume.resolve();
    await settle();

    expect(capture.tones).toHaveLength(1);
    expect(preview.snapshot().sounding).toBe(true);
  });

  test('a late audio rejection after the tone deadline cannot stop a newer tone', async (): Promise<void> => {
    const { capture, preview, scheduler, reports } = setup();
    preview.start();
    capture.grant();
    await settle();
    capture.holdAudio = true;
    preview.sound();
    scheduler.pass(2000);
    preview.sound();
    const [earlier, current] = capture.audioResumes;
    if (earlier === undefined || current === undefined) throw new Error('Expected two audio resumptions');
    current.resolve();
    await settle();

    earlier.reject(new DOMException('private audio details', 'UnknownError'));
    await settle();

    expect(preview.snapshot().kind).toBe('active');
    expect(preview.snapshot().sounding).toBe(true);
    expect(reports).toEqual([]);
    expect(capture.tones).toHaveLength(1);
  });

  test('a track that ends during a check fails it, releases every device and drops the device choices', async (): Promise<void> => {
    const { capture, preview, reports } = setup();
    preview.start();
    capture.grant();
    await settle();
    const [camera, microphone] = capture.media[0]?.tracks ?? [];
    if (camera === undefined || microphone === undefined) throw new Error('Expected a camera and a microphone track');

    camera.end();

    expect(preview.snapshot().kind).toBe('failed');
    expect(preview.snapshot().media).toBeNull();
    expect(preview.snapshot().devices).toEqual([]);
    expect(preview.snapshot().kinds.camera).toBe('');
    expect(microphone.stops).toBe(1);
    expect(capture.meters.every((meter): boolean => meter.stops === 1)).toBe(true);
    expect(reports).toEqual(['track_ended']);
  });

  test('a track that ended before the check could watch it fails the check', async (): Promise<void> => {
    const { capture, preview, reports } = setup();
    preview.start();
    await settle();

    const media = capture.grantEnded('video');
    await settle();

    expect(preview.snapshot().kind).toBe('failed');
    expect(preview.snapshot().media).toBeNull();
    expect(media.tracks.map((track): number => track.stops)).toEqual([1, 1]);
    expect(capture.meters).toEqual([]);
    expect(capture.closes).toBe(1);
    expect(reports).toEqual(['track_ended']);
  });

  test('a track of an earlier check that ends later changes nothing', async (): Promise<void> => {
    const { capture, preview, reports } = setup();
    preview.start();
    capture.grant();
    await settle();
    const earlier = capture.media[0]?.tracks[0];
    if (earlier === undefined) throw new Error('Expected a track');
    preview.choose({ ...preview.snapshot().kinds, camera: 'camera-two' });
    await settle();
    capture.grant();
    await settle();

    earlier.end();

    expect(preview.snapshot().kind).toBe('active');
    expect(reports).toEqual([]);
  });

  test.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'noDevice'],
    ['OverconstrainedError', 'noDevice'],
    ['NotReadableError', 'busy'],
    ['AbortError', 'busy'],
    ['UnknownError', 'failed'],
  ])('each capture failure name maps to its failure kind: %s', (name, expected): void => {
    const error = new DOMException('private device details', name);

    const kind = captureFailure(error);

    expect(kind).toBe(expected);
  });

  test('stopping twice stops each track and closes the meter once', async (): Promise<void> => {
    const { capture, preview } = setup();
    preview.start();
    const media = capture.grant();
    await settle();

    preview.stop();
    preview.stop();

    expect(media.tracks.map((track): number => track.stops)).toEqual([1, 1]);
    expect(capture.meters.map((meter): number => meter.stops)).toEqual([1]);
    expect(capture.closes).toBe(1);
  });

  test('release keeps the device-change listener and the audio context', async (): Promise<void> => {
    const { capture, preview } = setup();
    preview.start();
    capture.grant();
    await settle();

    preview.release();

    expect(capture.listeners.size).toBe(1);
    expect(capture.closes).toBe(0);
    expect(capture.media[0]?.tracks.every((track): boolean => track.readyState === 'ended')).toBe(true);
  });

  test('a new acquisition waits for the previous release', async (): Promise<void> => {
    const { capture, preview } = setup();
    preview.start();

    preview.choose({ ...preview.snapshot().kinds, camera: 'camera-two' });
    await settle();

    expect(capture.acquisitions).toHaveLength(1);
    expect(capture.acquisitions[0]?.kinds.camera).toBe('');
  });

  test('a device change after Stop starts nothing', async (): Promise<void> => {
    const { capture, preview } = setup();
    preview.start();
    capture.grant();
    await settle();
    preview.stop();

    capture.changeDevices([]);

    expect(capture.acquisitions).toHaveLength(0);
    expect(preview.snapshot().devices).toEqual([]);
    expect(preview.snapshot().kind).toBe('idle');
  });

  test('a tone with no ended event ends after 2 seconds', async (): Promise<void> => {
    const { capture, preview, scheduler } = setup();
    preview.start();
    capture.grant();
    await settle();
    preview.sound();
    await settle();

    scheduler.pass(2000);

    expect(capture.tones[0]?.stops).toBe(1);
    expect(preview.snapshot().sounding).toBe(false);
  });

  test.each([
    'NotAllowedError',
    'SecurityError',
    'NotFoundError',
    'OverconstrainedError',
    'NotReadableError',
    'AbortError',
    'UnknownError',
  ])('only the failed kind reports, with the error name: %s', async (name): Promise<void> => {
    const { capture, preview, reports } = setup();
    preview.start();

    capture.refuse(new DOMException('secret device label', name));
    await settle();

    expect(reports).toEqual(name === 'UnknownError' ? ['UnknownError'] : []);
    expect(preview.snapshot().media).toBeNull();
  });
});
