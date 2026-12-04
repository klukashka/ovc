import { createContext } from 'react';

export type CaptureKind = 'audio' | 'video';
export type CaptureSupport = 'supported' | 'insecure' | 'unsupported';

export interface CaptureKinds {
  readonly video: boolean;
  readonly audio: boolean;
  readonly camera: string;
  readonly microphone: string;
}

export interface CapturedTrack {
  readonly kind: CaptureKind;
  readonly readyState: 'live' | 'ended';
  readonly deviceId: string;
  stop(): void;
  onEnded(listener: () => void): () => void;
}

export interface CapturedMedia {
  readonly tracks: readonly CapturedTrack[];
  attach(video: HTMLVideoElement): () => void;
}

export interface CaptureDevice {
  readonly kind: CaptureKind;
  readonly id: string;
  readonly label: string;
}

export interface FrameScheduler {
  request(callback: () => void): () => void;
}

export interface LevelMeter {
  subscribe(listener: (level: number) => void): () => void;
  stop(): void;
}

export interface TestTone {
  readonly ended: Promise<void>;
  stop(): void;
}

export interface MediaCapture {
  support(): CaptureSupport;
  resume(): Promise<void>;
  close(): void;
  acquire(kinds: CaptureKinds): Promise<CapturedMedia>;
  devices(): Promise<readonly CaptureDevice[]>;
  onDeviceChange(listener: () => void): () => void;
  meter(media: CapturedMedia, frames: FrameScheduler): LevelMeter;
  tone(): TestTone;
}

class BrowserMedia implements CapturedMedia {
  readonly tracks: readonly CapturedTrack[];
  readonly stream: MediaStream;

  constructor(stream: MediaStream) {
    this.stream = stream;
    this.tracks = stream.getTracks().map((track): CapturedTrack => ({
      kind: track.kind === 'audio' ? 'audio' : 'video',
      get readyState(): 'live' | 'ended' {
        return track.readyState;
      },
      get deviceId(): string {
        return track.getSettings().deviceId ?? '';
      },
      stop: (): void => {
        track.stop();
      },
      onEnded: (listener: () => void): (() => void) => {
        track.addEventListener('ended', listener);
        return (): void => {
          track.removeEventListener('ended', listener);
        };
      },
    }));
  }

  attach(video: HTMLVideoElement): () => void {
    video.srcObject = this.stream;
    return (): void => {
      video.srcObject = null;
    };
  }
}

class BrowserCapture implements MediaCapture {
  private audio: AudioContext | null = null;

  support(): CaptureSupport {
    if (!window.isSecureContext) return 'insecure';
    return 'mediaDevices' in navigator && 'AudioContext' in window ? 'supported' : 'unsupported';
  }

  resume(): Promise<void> {
    this.audio ??= new AudioContext();
    return this.audio.resume();
  }

  close(): void {
    const audio = this.audio;
    this.audio = null;
    if (audio !== null) void audio.close().catch((): void => undefined);
  }

  async acquire(kinds: CaptureKinds): Promise<CapturedMedia> {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: kinds.video && (kinds.camera === '' ? true : { deviceId: { exact: kinds.camera } }),
      audio: kinds.audio && (kinds.microphone === '' ? true : { deviceId: { exact: kinds.microphone } }),
    });
    return new BrowserMedia(stream);
  }

  async devices(): Promise<readonly CaptureDevice[]> {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices.flatMap((device): CaptureDevice[] =>
      device.kind === 'videoinput' || device.kind === 'audioinput'
        ? [{ kind: device.kind === 'videoinput' ? 'video' : 'audio', id: device.deviceId, label: device.label }]
        : [],
    );
  }

  onDeviceChange(listener: () => void): () => void {
    navigator.mediaDevices.addEventListener('devicechange', listener);
    return (): void => {
      navigator.mediaDevices.removeEventListener('devicechange', listener);
    };
  }

  meter(media: CapturedMedia, frames: FrameScheduler): LevelMeter {
    const audio = this.audio;
    if (audio === null || !(media instanceof BrowserMedia)) throw new Error('Capture audio is unavailable');
    const source = audio.createMediaStreamSource(media.stream);
    const analyser = audio.createAnalyser();
    analyser.fftSize = 256;
    source.connect(analyser);
    const values = new Uint8Array(analyser.fftSize);
    const listeners = new Set<(level: number) => void>();
    let cancel = (): void => undefined;
    let stopped = false;
    const sample = (): void => {
      if (stopped) return;
      analyser.getByteTimeDomainData(values);
      const sum = values.reduce((total, value): number => total + ((value - 128) / 128) ** 2, 0);
      const level = Math.min(1, Math.sqrt(sum / values.length));
      for (const listener of listeners) listener(level);
      cancel = frames.request(sample);
    };
    cancel = frames.request(sample);
    return {
      subscribe: (listener): (() => void) => {
        listeners.add(listener);
        return (): void => {
          listeners.delete(listener);
        };
      },
      stop: (): void => {
        if (stopped) return;
        stopped = true;
        cancel();
        listeners.clear();
        source.disconnect();
        analyser.disconnect();
      },
    };
  }

  tone(): TestTone {
    const audio = this.audio;
    if (audio === null) throw new Error('Capture audio is unavailable');
    const oscillator = audio.createOscillator();
    const gain = audio.createGain();
    gain.gain.value = 0.1;
    oscillator.connect(gain);
    gain.connect(audio.destination);
    let stopped = false;
    const stop = (): void => {
      if (stopped) return;
      stopped = true;
      oscillator.stop();
      oscillator.disconnect();
      gain.disconnect();
    };
    const ended = new Promise<void>((resolve): void => {
      oscillator.addEventListener(
        'ended',
        (): void => {
          stop();
          resolve();
        },
        { once: true },
      );
    });
    oscillator.start();
    oscillator.stop(audio.currentTime + 1);
    return { ended, stop };
  }
}

export const browserMediaCapture: MediaCapture = new BrowserCapture();
export const MediaCaptureContext = createContext<MediaCapture>(browserMediaCapture);
export const browserFrames: FrameScheduler = {
  request: (callback): (() => void) => {
    const frame = requestAnimationFrame(callback);
    return (): void => {
      cancelAnimationFrame(frame);
    };
  },
};
export const MediaFramesContext = createContext<FrameScheduler>(browserFrames);
