import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ChevronDownIcon, ChevronRightIcon } from '../../components/ui/icons.tsx';
import { useScheduler } from '../../app/clock.ts';
import { useMediaQuery, wideLayoutQuery } from '../../app/context.ts';
import { type Action, type ActionState, done, refusedBy, useAction } from '../../components/ui/action.ts';
import type { MenuItem } from '../../components/ui/ActionMenu.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  dangerFilledButtonClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { focusHeadingIfLost, focusIsLost } from '../../components/ui/LoadState.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { type ApiError, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { Me } from '../../lib/api/session.ts';
import type { LessonDetail } from './api.ts';
import { calendarKey, lessonKey } from './keys.ts';
import { replaceLessonDetail } from './lessonCache.ts';
import type { LessonPhase } from './lessonTiming.ts';
import { type RoomRefusal, offerText, refusalMessage, refusalOf, useRoomEntry } from './roomEntry.ts';
import { roomOfferOf } from './roomState.ts';
import { LessonLobby, LessonLobbyFailure, LessonLobbyNotes } from './LessonLobby.tsx';
import type { MediaPreview } from './mediaPreview.ts';

export const embedLoadHintMilliseconds = 15_000;

function EmbeddedRoom({
  url,
  title,
  acceptsEscape,
  onOpenInNewTab,
}: {
  readonly url: string;
  readonly title: string;
  readonly acceptsEscape: boolean;
  readonly onOpenInNewTab: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const scheduler = useScheduler();
  const frame = useRef<HTMLIFrameElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const [focusMode, setFocusMode] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    frame.current?.focus();
  }, []);

  useEffect(() => {
    if (loaded) {
      return undefined;
    }
    return scheduler.schedule(embedLoadHintMilliseconds, () => {
      setSlow(true);
    });
  }, [loaded, scheduler]);

  useEffect(() => {
    if (!focusMode) {
      return undefined;
    }
    area.current?.scrollIntoView({ block: 'start' });
    if (!acceptsEscape) {
      return undefined;
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setFocusMode(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return (): void => {
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [focusMode, acceptsEscape]);

  return (
    <div
      ref={area}
      data-part="room"
      data-focus-mode={focusMode ? '' : undefined}
      className={focusMode ? 'flex h-dvh flex-col gap-2' : 'flex flex-col gap-2'}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={(event) => {
            event.currentTarget.focus();
            setFocusMode((current) => !current);
          }}
          className={quietButtonClass}
        >
          {t(focusMode ? 'lessonPage.exitFocus' : 'lessonPage.focusMode')}
        </button>
        <button
          type="button"
          onClick={onOpenInNewTab}
          className={slow && !loaded ? primaryButtonClass : quietButtonClass}
        >
          {t(slow && !loaded ? 'lessonPage.embedTrouble' : 'lessonPage.openInNewTab')}
        </button>
      </div>
      <iframe
        ref={frame}
        src={url}
        title={title}
        allow="camera; microphone; display-capture; fullscreen; autoplay"
        referrerPolicy="no-referrer"
        onLoad={() => {
          setLoaded(true);
        }}
        className={
          focusMode
            ? 'min-h-0 w-full flex-1 rounded-md border border-border'
            : 'aspect-video w-full rounded-md border border-border'
        }
      />
    </div>
  );
}

interface ConfirmTexts {
  readonly title: string;
  readonly consequence: string;
  readonly confirm: string;
}

function RoomDialog({
  open,
  texts,
  action,
  returnFocus,
  onConfirm,
  onDismiss,
  refusal,
}: {
  readonly open: boolean;
  readonly texts: ConfirmTexts;
  readonly action: Action;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onConfirm: () => void;
  readonly onDismiss: () => void;
  readonly refusal: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const consequenceId = useId();
  const dismissButton = useRef<HTMLButtonElement>(null);
  return (
    <ModalDialog
      open={open}
      busy={action.busy}
      labelledBy={headingId}
      describedBy={consequenceId}
      returnFocus={returnFocus}
      initialFocus={dismissButton}
      onClose={onDismiss}
    >
      {open ? (
        <div className="flex flex-col gap-4">
          <h2 id={headingId} className="font-serif text-title">
            {texts.title}
          </h2>
          <p id={consequenceId}>{texts.consequence}</p>
          {refusal === null ? null : <FormAlert>{refusal}</FormAlert>}
          <FormActions>
            <ActionButton busy={action.busy} onClick={onConfirm} className={dangerFilledButtonClass}>
              {texts.confirm}
            </ActionButton>
            <ActionButton
              ref={dismissButton}
              busy={false}
              unavailable={action.busy}
              onClick={onDismiss}
              className={quietButtonClass}
            >
              {t('newLesson.cancel')}
            </ActionButton>
          </FormActions>
        </div>
      ) : null}
    </ModalDialog>
  );
}

type RoomDialogKind = 'end' | 'restart';

export type RoomEntry = ReturnType<typeof useRoomEntry>;

function isLessonChange(error: ApiError): boolean {
  return error.code === 'conflict' || error.code === 'lesson_not_live' || error.code === 'not_found';
}

export interface LiveLessonActions {
  readonly items: readonly MenuItem[];
  readonly unavailable: boolean;
  readonly dialogOpen: boolean;
  readonly dialogs: ReactElement | null;
}

export function useLiveLessonActions({
  lessonId,
  lesson,
  me,
  entry,
  menuButton,
  onChangedMeanwhile,
  onEnded,
}: {
  readonly lessonId: string;
  readonly lesson: LessonDetail | undefined;
  readonly me: Me;
  readonly entry: RoomEntry;
  readonly menuButton: RefObject<HTMLElement | null>;
  readonly onChangedMeanwhile: () => void;
  readonly onEnded: () => void;
}): LiveLessonActions {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const wide = useMediaQuery(wideLayoutQuery);
  const [dialog, setDialog] = useState<RoomDialogKind | null>(null);
  const [dialogRefusal, setDialogRefusal] = useState<string | null>(null);
  const action = useAction();
  const manages = me.role === 'tutor' && me.state === 'active' && lesson?.status === 'live';
  const viaTab = lesson === undefined || !lesson.embed_allowed || !wide;

  const [outdatedDialogs, setOutdatedDialogs] = useState(0);
  if (dialog !== null && !action.busy && !manages) {
    setDialog(null);
    setOutdatedDialogs(outdatedDialogs + 1);
  }
  useEffect(() => {
    if (outdatedDialogs > 0) {
      onChangedMeanwhile();
    }
  }, [outdatedDialogs, onChangedMeanwhile]);

  function dismissDialog(): void {
    setDialog(null);
    setDialogRefusal(null);
    action.reset();
  }

  function openDialog(kind: RoomDialogKind): void {
    setDialogRefusal(null);
    action.reset();
    setDialog(kind);
  }

  function endLesson(): void {
    action.run(async (): Promise<ActionState> => {
      setDialogRefusal(null);
      const answered = await client
        .POST('/api/v1/lessons/{id}/end', { params: { path: { id: lessonId } } })
        .then((answer) => ({ answer, thrown: null }))
        .catch((thrown: unknown) => ({ answer: null, thrown }));
      if (answered.answer === null) {
        const failure = asApiError(answered.thrown);
        setDialogRefusal(refusalText(t, failure, null, undefined));
        return { kind: 'refused', error: failure, retryAfter: null };
      }
      const { data, error, response } = answered.answer;
      if (data === undefined) {
        const refused = refusedBy(response, error);
        if (refused.kind === 'refused' && isLessonChange(refused.error)) {
          setDialog(null);
          onChangedMeanwhile();
          void queryClient.invalidateQueries({ queryKey: lessonKey(lessonId) });
          return refused;
        }
        if (refused.kind === 'refused') {
          setDialogRefusal(refusalText(t, refused.error, refused.retryAfter, undefined));
        }
        return refused;
      }
      await replaceLessonDetail(queryClient, data);
      void queryClient.invalidateQueries({ queryKey: calendarKey });
      entry.leaveRoom();
      setDialog(null);
      onEnded();
      return done;
    });
  }

  function restartRoom(): void {
    action.run(async (): Promise<ActionState> => {
      setDialogRefusal(null);
      const outcome = await entry.enter('/api/v1/lessons/{id}/restart-room', viaTab);
      const refused = refusalOf(outcome);
      if (refused === null) {
        setDialog(null);
        return done;
      }
      if (refused.kind === 'api' && isLessonChange(refused.error)) {
        setDialog(null);
        onChangedMeanwhile();
        return { kind: 'refused', error: refused.error, retryAfter: null };
      }
      setDialogRefusal(refusalMessage(t, refused));
      return done;
    });
  }

  const items: readonly MenuItem[] = manages
    ? [
        {
          label: t('lessonPage.restartRoom'),
          danger: true,
          onChoose: (): void => {
            openDialog('restart');
          },
        },
        {
          label: t('lessonPage.end'),
          danger: true,
          onChoose: (): void => {
            openDialog('end');
          },
        },
      ]
    : [];

  return {
    items,
    unavailable: entry.session.kind === 'joining' || action.busy,
    dialogOpen: dialog !== null,
    dialogs:
      me.role === 'tutor' ? (
        <>
          <RoomDialog
            open={dialog === 'end'}
            texts={{
              title: t('lessonPage.endDialog.title'),
              consequence: t('lessonPage.endDialog.consequence'),
              confirm: t('lessonPage.endDialog.confirm'),
            }}
            action={action}
            returnFocus={menuButton}
            onConfirm={endLesson}
            onDismiss={dismissDialog}
            refusal={dialogRefusal}
          />
          <RoomDialog
            open={dialog === 'restart'}
            texts={{
              title: t('lessonPage.restartDialog.title'),
              consequence: t('lessonPage.restartDialog.consequence'),
              confirm: t('lessonPage.restartDialog.confirm'),
            }}
            action={action}
            returnFocus={menuButton}
            onConfirm={restartRoom}
            onDismiss={dismissDialog}
            refusal={dialogRefusal}
          />
        </>
      ) : null,
  };
}

function restoreToggleFocus(button: HTMLButtonElement | null): (() => void) | undefined {
  if (button === null) return undefined;
  return (): void => {
    if (document.activeElement === button) queueMicrotask(focusHeadingIfLost);
  };
}

export function LessonRoom({
  lesson,
  me,
  phase,
  entry,
  dialogOpen,
  preview,
}: {
  readonly lesson: LessonDetail;
  readonly me: Me;
  readonly phase: LessonPhase;
  readonly entry: RoomEntry;
  readonly dialogOpen: boolean;
  readonly preview?: MediaPreview;
}): ReactElement | null {
  const { t } = useTranslation();
  const wide = useMediaQuery(wideLayoutQuery);
  const { session, enter } = entry;
  const [refusal, setRefusal] = useState<RoomRefusal | null>(null);
  const [outOfScope, setOutOfScope] = useState(false);
  const mainButton = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  const offer = roomOfferOf(lesson, phase, me.role);
  const viaTab = !lesson.embed_allowed || !wide;
  const [sessionSeen, setSessionSeen] = useState(session.kind);
  if (sessionSeen !== session.kind) {
    setSessionSeen(session.kind);
    if (session.kind === 'inTab' || session.kind === 'embedded') {
      setRefusal(null);
    }
  }

  const shown = outOfScope ? 'none' : session.kind === 'outside' ? offer.kind : session.kind;
  const shownBefore = useRef(shown);
  useEffect(() => {
    const before = shownBefore.current;
    shownBefore.current = shown;
    if (before === shown || before === 'opensAt' || before === 'waitForTutor' || before === 'none') {
      return;
    }
    if (focusIsLost()) {
      if (mainButton.current === null) {
        focusHeadingIfLost();
      } else {
        mainButton.current.focus();
      }
    }
  }, [shown]);

  function join(tabOnly: boolean): void {
    setRefusal(null);
    void enter('/api/v1/lessons/{id}/join', tabOnly || viaTab).then((outcome) => {
      const refused = refusalOf(outcome);
      setRefusal(refused);
      if (refused?.kind === 'api' && refused.error.code === 'not_found') {
        setOutOfScope(true);
      }
    });
  }

  const text = outOfScope ? null : offerText(t, offer, lesson, me);
  const refusalShown = refusal === null || (offer.kind !== 'join' && !outOfScope) ? null : refusalMessage(t, refusal);
  const showsButton = !outOfScope && (session.kind === 'joining' || session.kind === 'inTab' || offer.kind === 'join');
  if (session.kind !== 'embedded' && !showsButton && text === null && refusalShown === null) {
    return null;
  }
  const inTab = session.kind === 'inTab';
  const lobby =
    (phase !== 'before' || expanded) && !outOfScope && session.kind === 'outside' && offer.kind !== 'none'
      ? preview
      : undefined;
  const buttonLabel =
    session.kind === 'joining'
      ? t('lesson.joining')
      : inTab
        ? t('lesson.openAgain')
        : offer.kind === 'join'
          ? t(offer.label)
          : t('lesson.join');
  return (
    <section aria-label={t('lessonPage.room')} className="flex flex-col gap-3" data-part="lesson-room">
      {session.kind === 'embedded' ? (
        <>
          <EmbeddedRoom
            key={session.entry}
            url={session.url}
            title={lesson.title}
            acceptsEscape={!dialogOpen}
            onOpenInNewTab={() => {
              join(true);
            }}
          />
          {refusalShown === null ? null : (
            <p role="alert" className="text-danger">
              {refusalShown}
            </p>
          )}
        </>
      ) : (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-border bg-surface p-4 dark:border-border-strong">
          {text === null ? null : <p className="text-strong">{text}</p>}
          {inTab ? <p className="text-strong">{t('lesson.openInAnotherTab')}</p> : null}
          {phase === 'before' && session.kind === 'outside' && !outOfScope && preview !== undefined ? (
            <button
              type="button"
              ref={restoreToggleFocus}
              aria-expanded={expanded}
              className="inline-flex min-h-11 items-center gap-2 text-strong"
              onClick={() => {
                if (expanded) preview.stop();
                setExpanded(!expanded);
              }}
            >
              {expanded ? <ChevronDownIcon /> : <ChevronRightIcon />}
              {t('lessonPage.room')} · {t('lessonPage.checkDevices')}
            </button>
          ) : null}
          {lobby === undefined ? null : <LessonLobby preview={lobby} primary={!showsButton} />}
          {showsButton ? (
            <ActionButton
              ref={mainButton}
              busy={session.kind === 'joining'}
              onClick={() => {
                join(inTab);
              }}
              className={`${primaryButtonClass} w-full tablet:w-auto`}
            >
              {buttonLabel}
            </ActionButton>
          ) : null}
          {refusalShown === null ? null : (
            <p role="alert" className="text-danger">
              {refusalShown}
            </p>
          )}
          {lobby === undefined ? null : <LessonLobbyFailure preview={lobby} />}
          {lobby === undefined ? null : (
            <LessonLobbyNotes otherTab={offer.kind === 'join' && phase === 'live'} joinable={showsButton} />
          )}
        </div>
      )}
      <LiveNotice message={session.kind === 'joining' ? t('lesson.joining') : null} />
    </section>
  );
}
