import { type ReactElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useSyncExternalStore } from 'react';

import {
  ActionButton,
  SelectChevron,
  primaryButtonClass,
  quietButtonClass,
  selectClass,
} from '../../components/ui/Form.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { focusHeadingIfLost } from '../../components/ui/LoadState.tsx';
import { type LobbyTexts, useLobbyTexts } from './lobbyTexts.ts';
import type { CaptureDevice, CaptureKind } from './mediaCapture.ts';
import type { MediaPreview, PreviewState } from './mediaPreview.ts';

function failureText(state: PreviewState, texts: LobbyTexts): string | null {
  return state.kind !== 'idle' && state.kind !== 'active' && state.kind !== 'requesting' ? texts[state.kind] : null;
}

function SwitchTrack({ on }: { readonly on: boolean }): ReactElement {
  return (
    <span
      aria-hidden="true"
      className={`flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 ${
        on ? 'justify-end border-accent bg-accent' : 'justify-start border-border-strong bg-hover'
      }`}
    >
      <span className="size-4.5 rounded-full bg-field" />
    </span>
  );
}

interface ChoiceProps {
  readonly label: string;
  readonly devices: readonly CaptureDevice[];
  readonly kind: CaptureKind;
  readonly value: string;
  readonly onChoose: (id: string) => void;
  readonly onRemoved: () => void;
}

function DeviceChoice({ label, devices, kind, value, onChoose, onRemoved }: ChoiceProps): ReactElement {
  const select = useRef<HTMLSelectElement>(null);
  const choices = devices.filter((device): boolean => device.kind === kind);
  useLayoutEffect((): (() => void) => {
    const element = select.current;
    return (): void => {
      if (element === document.activeElement) onRemoved();
    };
  }, [onRemoved]);
  return (
    <label className="flex min-w-0 flex-col gap-1 text-small">
      {label}
      <span className="relative min-w-0">
        <select
          ref={select}
          value={value === '' ? choices[0]?.id : value}
          dir="auto"
          className={selectClass}
          onChange={(event): void => {
            onChoose(event.currentTarget.value);
          }}
        >
          {choices.map((device): ReactElement => (
            <option key={device.id} value={device.id} dir="auto">
              {device.label}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>
    </label>
  );
}

export function LessonLobby({
  preview,
  primary,
}: {
  readonly preview: MediaPreview;
  readonly primary: boolean;
}): ReactElement {
  const texts = useLobbyTexts();
  const state = useSyncExternalStore(preview.subscribe, preview.snapshot);
  const button = useRef<HTMLButtonElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const panel = useRef<HTMLElement>(null);
  const heading = useId();
  const nothing = useId();
  const checking = state.kind === 'active' || state.kind === 'requesting';
  const failure = failureText(state, texts);
  const noKinds = !state.kinds.audio && !state.kinds.video;
  const captured = (kind: CaptureKind, chosen: string): string => {
    const device = state.media?.tracks.find((track): boolean => track.kind === kind)?.deviceId;
    return device === undefined || device === '' ? chosen : device;
  };
  useEffect((): (() => void) => {
    preview.forgetStop();
    return preview.stop;
  }, [preview]);
  useLayoutEffect((): (() => void) => {
    const element = panel.current;
    return (): void => {
      if (element?.contains(document.activeElement) === true) queueMicrotask(focusHeadingIfLost);
    };
  }, []);
  useEffect((): (() => void) | undefined => {
    if (video.current === null || state.media === null) return undefined;
    return preview.attach(video.current);
  }, [preview, state.media]);
  const focusButton = useCallback((): void => {
    button.current?.focus();
  }, []);
  const status =
    state.kind === 'requesting'
      ? texts.requesting
      : state.kind === 'active'
        ? texts.active
        : state.stopped && failure === null
          ? texts.stopped
          : null;
  return (
    <section
      ref={panel}
      aria-labelledby={heading}
      data-part="lesson-lobby"
      className="flex w-full min-w-0 flex-col gap-3"
    >
      <h2 id={heading} className="text-heading">
        {texts.heading}
      </h2>
      <div className="grid min-w-0 gap-3 tablet:grid-cols-2">
        {state.media === null ? null : (
          <video
            ref={video}
            autoPlay
            muted
            playsInline
            aria-label={texts.heading}
            className="aspect-video w-full rounded-md bg-bg"
          />
        )}
        <div className="flex min-w-0 flex-col gap-3">
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              role="switch"
              aria-checked={state.kinds.video}
              className={`${quietButtonClass} gap-2`}
              onClick={(event): void => {
                event.currentTarget.focus();
                preview.choose({ ...state.kinds, video: !state.kinds.video });
              }}
            >
              <SwitchTrack on={state.kinds.video} />
              {texts.camera}
            </button>
            <button
              type="button"
              role="switch"
              aria-checked={state.kinds.audio}
              className={`${quietButtonClass} gap-2`}
              onClick={(event): void => {
                event.currentTarget.focus();
                preview.choose({ ...state.kinds, audio: !state.kinds.audio });
              }}
            >
              <SwitchTrack on={state.kinds.audio} />
              {texts.microphone}
            </button>
          </div>
          {state.kinds.video && state.devices.some((device): boolean => device.kind === 'video') ? (
            <DeviceChoice
              label={texts.cameraChoice}
              devices={state.devices}
              kind="video"
              value={captured('video', state.kinds.camera)}
              onChoose={(camera): void => {
                preview.choose({ ...state.kinds, camera });
              }}
              onRemoved={focusButton}
            />
          ) : null}
          {state.kinds.audio && state.devices.some((device): boolean => device.kind === 'audio') ? (
            <DeviceChoice
              label={texts.microphoneChoice}
              devices={state.devices}
              kind="audio"
              value={captured('audio', state.kinds.microphone)}
              onChoose={(microphone): void => {
                preview.choose({ ...state.kinds, microphone });
              }}
              onRemoved={focusButton}
            />
          ) : null}
          {state.kind === 'active' && state.kinds.audio ? (
            <meter aria-label={texts.level} min={0} max={1} value={state.level} className="w-full" />
          ) : null}
          {state.kind === 'active' ? (
            <>
              <ActionButton
                busy={state.sounding}
                onClick={(): void => {
                  preview.sound();
                }}
                className={quietButtonClass}
              >
                {texts.sound}
              </ActionButton>
              <p className="text-small text-text-muted">{texts.soundNote}</p>
            </>
          ) : null}
        </div>
      </div>
      <ActionButton
        ref={button}
        busy={false}
        unavailable={noKinds}
        {...(noKinds ? { describedBy: nothing } : {})}
        onClick={(): void => {
          focusButton();
          if (checking) preview.stop();
          else preview.start();
        }}
        className={`${primary ? primaryButtonClass : quietButtonClass} w-full tablet:w-auto tablet:self-start`}
      >
        {checking ? texts.stop : failure === null ? texts.start : texts.retry}
      </ActionButton>
      {noKinds ? (
        <p id={nothing} className="text-small text-text-muted">
          {texts.nothing}
        </p>
      ) : null}
      <LiveNotice message={status} />
    </section>
  );
}

function AccessHelp({ texts }: { readonly texts: LobbyTexts }): ReactElement {
  const disclosure = useRef<HTMLDetailsElement>(null);
  useLayoutEffect((): (() => void) => {
    const element = disclosure.current;
    return (): void => {
      if (element?.contains(document.activeElement) === true) queueMicrotask(focusHeadingIfLost);
    };
  }, []);
  return (
    <details ref={disclosure}>
      <summary className="-mx-1 min-h-11 cursor-pointer px-1 py-2 text-small">{texts.help}</summary>
      <ol className="list-decimal space-y-2 pl-5 text-small">
        {texts.steps.map((step): ReactElement => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </details>
  );
}

export function LessonLobbyFailure({ preview }: { readonly preview: MediaPreview }): ReactElement | null {
  const texts = useLobbyTexts();
  const state = useSyncExternalStore(preview.subscribe, preview.snapshot);
  const failure = failureText(state, texts);
  if (failure === null) return null;
  return (
    <>
      <p role="alert" className="text-danger">
        {failure}
      </p>
      {state.kind === 'denied' ? <AccessHelp texts={texts} /> : null}
    </>
  );
}

export function LessonLobbyNotes({
  otherTab,
  joinable,
}: {
  readonly otherTab: boolean;
  readonly joinable: boolean;
}): ReactElement {
  const texts = useLobbyTexts();
  return (
    <>
      <p className="text-small text-text-muted">{texts.locality}</p>
      {joinable ? <p className="text-small text-text-muted">{texts.optional}</p> : null}
      <p className="text-small text-text-muted">{texts.room}</p>
      {otherTab ? <p className="text-small text-text-muted">{texts.otherTab}</p> : null}
    </>
  );
}
