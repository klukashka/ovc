import { useContext, useEffect, useMemo } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { useVisibility } from '../../app/visibility.ts';
import { type Scheduler, useSession } from '../../lib/api/session.ts';
import {
  type CaptureDevice,
  type CaptureKinds,
  type CapturedMedia,
  type FrameScheduler,
  type LevelMeter,
  type MediaCapture,
  type TestTone,
  MediaCaptureContext,
  MediaFramesContext,
} from './mediaCapture.ts';

export type PreviewKind =
  'idle' | 'requesting' | 'active' | 'denied' | 'noDevice' | 'busy' | 'insecure' | 'unsupported' | 'failed';

export interface PreviewState {
  readonly kind: PreviewKind;
  readonly stopped: boolean;
  readonly devices: readonly CaptureDevice[];
  readonly kinds: CaptureKinds;
  readonly level: number;
  readonly sounding: boolean;
  readonly media: CapturedMedia | null;
}

export function captureFailure(error: unknown): PreviewKind {
  if (!(error instanceof DOMException)) return 'failed';
  switch (error.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'noDevice';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'failed';
  }
}

const initialKinds: CaptureKinds = { audio: true, video: true, camera: '', microphone: '' };
const levelSteps = 20;

function shownLevel(level: number): number {
  return Math.ceil(level * levelSteps) / levelSteps;
}

export class MediaPreview {
  private state: PreviewState = {
    kind: 'idle',
    stopped: false,
    devices: [],
    kinds: initialKinds,
    level: 0,
    sounding: false,
    media: null,
  };
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private pending: Promise<void> | null = null;
  private detach: (() => void) | null = null;
  private meter: LevelMeter | null = null;
  private tone: TestTone | null = null;
  private toneAttempt = 0;
  private cancelTone: (() => void) | null = null;
  private unwatch: (() => void) | null = null;
  private unwatchTracks: readonly (() => void)[] = [];
  private readonly capture: MediaCapture;
  private readonly scheduler: Scheduler;
  private readonly report: (kind: string) => void;
  private readonly frames: FrameScheduler;
  private readonly epoch: () => number;

  constructor(
    capture: MediaCapture,
    scheduler: Scheduler,
    report: (kind: string) => void,
    frames: FrameScheduler,
    epoch: () => number,
  ) {
    this.capture = capture;
    this.scheduler = scheduler;
    this.report = report;
    this.frames = frames;
    this.epoch = epoch;
  }

  readonly snapshot = (): PreviewState => this.state;
  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  };

  private update(change: Partial<PreviewState>): void {
    this.state = { ...this.state, ...change };
    for (const listener of this.listeners) listener();
  }

  private current(generation: number, epoch: number): boolean {
    return this.generation === generation && this.epoch() === epoch;
  }

  attach(video: HTMLVideoElement): () => void {
    this.detach?.();
    const detach = this.state.media?.attach(video) ?? null;
    this.detach = detach;
    return (): void => {
      detach?.();
      if (this.detach === detach) this.detach = null;
    };
  }

  release(): void {
    this.generation += 1;
    for (const unwatchTrack of this.unwatchTracks) unwatchTrack();
    this.unwatchTracks = [];
    for (const track of this.state.media?.tracks ?? []) track.stop();
    this.meter?.stop();
    this.meter = null;
    this.detach?.();
    this.detach = null;
    this.update({ media: null, level: 0 });
  }

  readonly stop = (): void => {
    const checking = this.state.kind === 'active' || this.state.kind === 'requesting';
    this.release();
    this.endTone();
    this.unwatch?.();
    this.unwatch = null;
    this.capture.close();
    this.update({
      kind: 'idle',
      stopped: this.state.stopped || checking,
      devices: [],
      kinds: { ...this.state.kinds, camera: '', microphone: '' },
    });
  };

  readonly forgetStop = (): void => {
    if (this.state.stopped && this.state.kind === 'idle') this.update({ stopped: false });
  };

  choose(kinds: CaptureKinds): void {
    const checking = this.state.kind === 'active' || this.state.kind === 'requesting';
    this.update({ kinds });
    if (!checking) return;
    if (!kinds.audio && !kinds.video) this.stop();
    else this.start();
  }

  private fail(error: unknown, generation: number, epoch: number): void {
    if (!this.current(generation, epoch)) return;
    const kind = captureFailure(error);
    this.stop();
    this.update({ kind });
    if (kind === 'failed') this.report(error instanceof DOMException ? error.name : 'unknown');
  }

  private trackEnded(generation: number, epoch: number): void {
    if (!this.current(generation, epoch)) return;
    this.stop();
    this.update({ kind: 'failed' });
    this.report('track_ended');
  }

  start(): void {
    if (!this.state.kinds.audio && !this.state.kinds.video) return;
    this.release();
    const support = this.capture.support();
    if (support !== 'supported') {
      this.stop();
      this.update({ kind: support });
      return;
    }
    const generation = this.generation;
    const epoch = this.epoch();
    this.update({ kind: 'requesting', stopped: false });
    let resumed: Promise<void>;
    try {
      resumed = this.capture.resume();
    } catch (error: unknown) {
      this.fail(error, generation, epoch);
      return;
    }
    void resumed.catch((error: unknown): void => {
      this.fail(error, generation, epoch);
    });
    const previous = this.pending;
    const acquire = async (): Promise<void> => {
      if (previous !== null) await previous;
      if (!this.current(generation, epoch)) return;
      const media = await this.capture.acquire(this.state.kinds);
      if (!this.current(generation, epoch)) {
        for (const track of media.tracks) track.stop();
        return;
      }
      this.unwatchTracks = media.tracks.map((track): (() => void) =>
        track.onEnded((): void => {
          this.trackEnded(generation, epoch);
        }),
      );
      if (media.tracks.some((track): boolean => track.readyState === 'ended')) {
        for (const track of media.tracks) track.stop();
        this.trackEnded(generation, epoch);
        return;
      }
      this.update({ media });
      if (this.state.kinds.audio) {
        this.meter = this.capture.meter(media, this.frames);
        this.meter.subscribe((level): void => {
          const shown = shownLevel(level);
          if (this.current(generation, epoch) && shown !== this.state.level) this.update({ level: shown });
        });
      }
      this.update({ kind: 'active' });
      this.unwatch ??= this.capture.onDeviceChange((): void => {
        this.refreshDevices();
      });
      this.refreshDevices();
    };
    this.pending = acquire().catch((error: unknown): void => {
      this.fail(error, generation, epoch);
    });
  }

  private refreshDevices(): void {
    const generation = this.generation;
    const epoch = this.epoch();
    void this.capture
      .devices()
      .then((devices): void => {
        if (this.current(generation, epoch) && this.state.kind === 'active') this.update({ devices });
      })
      .catch((error: unknown): void => {
        this.fail(error, generation, epoch);
      });
  }

  private endTone(): void {
    this.toneAttempt += 1;
    this.cancelTone?.();
    this.cancelTone = null;
    this.tone?.stop();
    this.tone = null;
    this.update({ sounding: false });
  }

  sound(): void {
    if (this.state.kind !== 'active' || this.state.sounding) return;
    const generation = this.generation;
    const epoch = this.epoch();
    const attempt = ++this.toneAttempt;
    this.update({ sounding: true });
    let resumed: Promise<void>;
    try {
      resumed = this.capture.resume();
    } catch (error: unknown) {
      this.fail(error, generation, epoch);
      return;
    }
    this.cancelTone = this.scheduler.schedule(2000, (): void => {
      this.endTone();
    });
    void resumed
      .then((): void => {
        if (!this.current(generation, epoch) || this.toneAttempt !== attempt || !this.state.sounding) return;
        const tone = this.capture.tone();
        this.tone = tone;
        void tone.ended.then((): void => {
          if (this.current(generation, epoch) && this.toneAttempt === attempt && this.tone === tone) this.endTone();
        });
      })
      .catch((error: unknown): void => {
        if (this.toneAttempt === attempt) this.fail(error, generation, epoch);
      });
  }
}

function reportCaptureFailure(kind: string): void {
  console.error('device_check_failed', kind);
}

export function useMediaPreview(): MediaPreview {
  const capture = useContext(MediaCaptureContext);
  const frames = useContext(MediaFramesContext);
  const scheduler = useScheduler();
  const session = useSession();
  const visibility = useVisibility();
  const preview = useMemo(
    (): MediaPreview =>
      new MediaPreview(capture, scheduler, reportCaptureFailure, frames, (): number => session.currentEpoch()),
    [capture, scheduler, frames, session],
  );
  useEffect((): (() => void) => {
    const changed = (): void => {
      if (!visibility.visible()) preview.stop();
    };
    const unsubscribe = visibility.subscribe(changed);
    window.addEventListener('pagehide', preview.stop);
    return (): void => {
      unsubscribe();
      window.removeEventListener('pagehide', preview.stop);
      preview.stop();
    };
  }, [preview, visibility]);
  return preview;
}
