import type {
  CaptureDevice,
  CaptureKind,
  CaptureKinds,
  CaptureSupport,
  CapturedMedia,
  CapturedTrack,
  FrameScheduler,
  LevelMeter,
  MediaCapture,
  TestTone,
} from './mediaCapture.ts';

export class ControlledTrack implements CapturedTrack {
  readonly kind: CaptureKind;
  readonly deviceId: string;
  readyState: 'live' | 'ended' = 'live';
  stops = 0;
  private readonly endListeners = new Set<() => void>();
  constructor(kind: CaptureKind, deviceId: string) {
    this.kind = kind;
    this.deviceId = deviceId;
  }
  stop(): void {
    this.stops += 1;
    this.readyState = 'ended';
  }
  onEnded(listener: () => void): () => void {
    this.endListeners.add(listener);
    return (): void => {
      this.endListeners.delete(listener);
    };
  }
  end(): void {
    this.readyState = 'ended';
    for (const listener of [...this.endListeners]) listener();
  }
}

export class ControlledMedia implements CapturedMedia {
  readonly tracks: readonly ControlledTrack[];
  attached = false;
  constructor(kinds: CaptureKinds, devices: readonly CaptureDevice[]) {
    const deviceOf = (kind: CaptureKind, chosen: string): string =>
      chosen === '' ? (devices.find((device): boolean => device.kind === kind)?.id ?? '') : chosen;
    this.tracks = [
      ...(kinds.video ? [new ControlledTrack('video', deviceOf('video', kinds.camera))] : []),
      ...(kinds.audio ? [new ControlledTrack('audio', deviceOf('audio', kinds.microphone))] : []),
    ];
  }
  attach(): () => void {
    this.attached = true;
    return (): void => {
      this.attached = false;
    };
  }
}

export class ControlledMeter implements LevelMeter {
  stops = 0;
  private readonly listeners = new Set<(level: number) => void>();
  private cancel: () => void;

  constructor(frames: FrameScheduler) {
    const sample = (): void => {
      for (const listener of this.listeners) listener(0.5);
      this.cancel = frames.request(sample);
    };
    this.cancel = frames.request(sample);
  }

  subscribe(listener: (level: number) => void): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }
  stop(): void {
    this.stops += 1;
    this.cancel();
    this.listeners.clear();
  }
}

export class ControlledTone implements TestTone {
  stops = 0;
  private finish = (): void => undefined;
  readonly ended = new Promise<void>((resolve): void => {
    this.finish = resolve;
  });
  stop(): void {
    this.stops += 1;
  }
  end(): void {
    this.finish();
  }
}

interface Acquisition {
  readonly kinds: CaptureKinds;
  readonly grant: (media: CapturedMedia) => void;
  readonly refuse: (error: unknown) => void;
}

interface AudioResume {
  readonly resolve: () => void;
  readonly reject: (error: unknown) => void;
}

export class ControlledCapture implements MediaCapture {
  supportKind: CaptureSupport = 'supported';
  readonly acquisitions: Acquisition[] = [];
  readonly media: ControlledMedia[] = [];
  readonly meters: ControlledMeter[] = [];
  readonly tones: ControlledTone[] = [];
  readonly listeners = new Set<() => void>();
  closes = 0;
  resumes = 0;
  holdAudio = false;
  readonly audioResumes: AudioResume[] = [];
  private audioOpen = false;
  deviceList: readonly CaptureDevice[] = [
    { kind: 'video', id: 'camera-one', label: 'Camera one' },
    { kind: 'video', id: 'camera-two', label: 'Camera two' },
    { kind: 'audio', id: 'microphone-one', label: 'Microphone one' },
  ];
  support(): CaptureSupport {
    return this.supportKind;
  }
  resume(): Promise<void> {
    this.resumes += 1;
    this.audioOpen = true;
    if (this.holdAudio)
      return new Promise<void>((resolve, reject): void => {
        this.audioResumes.push({ resolve, reject });
      });
    return Promise.resolve();
  }
  close(): void {
    if (this.audioOpen) {
      this.closes += 1;
      this.audioOpen = false;
    }
  }
  acquire(kinds: CaptureKinds): Promise<CapturedMedia> {
    return new Promise<CapturedMedia>((grant, refuse): void => {
      this.acquisitions.push({ kinds, grant, refuse });
    });
  }
  grant(): ControlledMedia {
    const acquisition = this.acquisitions.shift();
    if (acquisition === undefined) throw new Error('No acquisition is pending');
    const media = new ControlledMedia(acquisition.kinds, this.deviceList);
    this.media.push(media);
    acquisition.grant(media);
    return media;
  }
  grantEnded(kind: CaptureKind): ControlledMedia {
    const acquisition = this.acquisitions.shift();
    if (acquisition === undefined) throw new Error('No acquisition is pending');
    const media = new ControlledMedia(acquisition.kinds, this.deviceList);
    for (const track of media.tracks) if (track.kind === kind) track.end();
    this.media.push(media);
    acquisition.grant(media);
    return media;
  }
  refuse(error: unknown): void {
    const acquisition = this.acquisitions.shift();
    if (acquisition === undefined) throw new Error('No acquisition is pending');
    acquisition.refuse(error);
  }
  devices(): Promise<readonly CaptureDevice[]> {
    return Promise.resolve(this.deviceList);
  }
  onDeviceChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return (): void => {
      this.listeners.delete(listener);
    };
  }
  changeDevices(devices: readonly CaptureDevice[]): void {
    this.deviceList = devices;
    for (const listener of this.listeners) listener();
  }
  meter(_media: CapturedMedia, frames: FrameScheduler): LevelMeter {
    const meter = new ControlledMeter(frames);
    this.meters.push(meter);
    return meter;
  }
  tone(): TestTone {
    const tone = new ControlledTone();
    this.tones.push(tone);
    return tone;
  }
}

export class ControlledFrames implements FrameScheduler {
  readonly callbacks = new Set<() => void>();
  request(callback: () => void): () => void {
    this.callbacks.add(callback);
    return (): void => {
      this.callbacks.delete(callback);
    };
  }
}
