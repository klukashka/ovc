import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useScheduler } from '../../app/clock.ts';
import { type ActionState, done, refusedBy, useAction } from '../../components/ui/action.ts';
import { ModalDialog, returnFocusTo } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  SelectChevron,
  primaryButtonClass,
  selectClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { downloadAddress } from '../../lib/files/downloadAddress.ts';
import { startDownload } from '../../lib/files/startDownload.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { calendarRangeKey, fetchCalendar, fetchLesson } from '../schedule/api.ts';
import { lessonKey } from '../schedule/keys.ts';
import { lessonMaterialLimit } from '../schedule/materials.ts';
import { formatStorage } from '../settings/storageAmount.ts';
import type { LibraryItem } from './api.ts';

const oneDay = 86_400_000;
const daysAhead = 28;

function LessonChoice({
  item,
  onSaved,
  onBusyChange,
  onBack,
}: {
  readonly item: LibraryItem;
  readonly onSaved: () => void;
  readonly onBusyChange: (busy: boolean) => void;
  readonly onBack: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queries = useQueryClient();
  const me = useSignedInAccount();
  const session = useSession();
  const epoch = session.currentEpoch();
  const scheduler = useScheduler();
  const [range] = useState(() => {
    const from = scheduler.wallClock();
    return { from, to: from + daysAhead * oneDay };
  });
  const [selected, setSelected] = useState('');
  const lessonId = useId();
  const [problem, setProblem] = useState<string | null>(null);
  const action = useAction((state) => {
    onBusyChange(false);
    if (state.kind === 'refused' && ownsSession()) setProblem(refusalText(t, state.error, state.retryAfter, undefined));
  });
  const calendar = useQuery({
    queryKey: calendarRangeKey(range, null),
    queryFn: () => fetchCalendar(client, range, null),
    retry: false,
  });

  function ownsSession(): boolean {
    const current = session.snapshot();
    return current.kind === 'signedIn' && current.me.id === me.id && session.currentEpoch() === epoch;
  }

  function attach(): void {
    setProblem(null);
    if (action.busy || selected === '' || !ownsSession()) return;
    onBusyChange(true);
    action.run(async (): Promise<ActionState> => {
      const lesson = await fetchLesson(client, selected);
      if (!ownsSession()) return done;
      if (lesson.status !== 'scheduled') {
        setProblem(t('library.materialLessonUnavailable'));
        return done;
      }
      const ids = lesson.materials.map((material) => material.material_id);
      if (ids.includes(item.id)) {
        onSaved();
        return done;
      }
      if (ids.some((id) => id === undefined) || ids.length >= lessonMaterialLimit) {
        setProblem(t('library.materialLessonUnavailable'));
        return done;
      }
      const { data, error, response } = await client.POST('/api/v1/lessons/{id}/materials', {
        params: { path: { id: selected } },
        body: {
          material_ids: [...ids.filter((id): id is string => id !== undefined), item.id],
          version: lesson.version,
        },
      });
      if (!ownsSession()) return done;
      if (data === undefined) return refusedBy(response, error);
      queries.setQueryData(lessonKey(selected), data);
      onSaved();
      return done;
    });
  }

  if (calendar.isPending) return <DelayedLoading />;
  if (calendar.isError) {
    return <LoadFailed error={asApiError(calendar.error)} onRetry={() => void calendar.refetch()} />;
  }
  const upcoming = calendar.data.items.filter((lesson) => lesson.status === 'scheduled');
  return (
    <>
      {upcoming.length === 0 ? (
        <p>{t('library.materialNoLessons')}</p>
      ) : (
        <div className="flex flex-col gap-1 text-label">
          <label htmlFor={lessonId}>{t('library.materialChooseLesson')}</label>
          <span className="relative w-full">
            <select
              id={lessonId}
              className={selectClass}
              value={selected}
              onChange={(event) => {
                setSelected(event.target.value);
              }}
              disabled={action.busy}
            >
              <option value="">{t('library.materialChooseLesson')}</option>
              {upcoming.map((lesson) => (
                <option key={lesson.id} value={lesson.id}>
                  {formatDateTime(lesson.starts_at, me.language, me.timezone)} · {lesson.title}
                </option>
              ))}
            </select>
            <SelectChevron />
          </span>
        </div>
      )}
      {problem === null ? null : <FormAlert>{problem}</FormAlert>}
      <FormActions>
        <button type="button" className={quietButtonClass} onClick={onBack} disabled={action.busy}>
          {t('library.materialBackToFile')}
        </button>
        <ActionButton busy={action.busy} unavailable={selected === ''} onClick={attach} className={primaryButtonClass}>
          {t('library.materialAttach')}
        </ActionButton>
      </FormActions>
    </>
  );
}

export function MaterialDetails({
  item,
  canAttach,
  returnFocus,
  onClose,
}: {
  readonly item: LibraryItem;
  readonly canAttach: boolean;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const session = useSession();
  const epoch = session.currentEpoch();
  const client = useApiClient();
  const heading = useId();
  const headingTarget = useRef<HTMLHeadingElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const [view, setView] = useState<'file' | 'lessons' | 'saved'>('file');
  const [attaching, setAttaching] = useState(false);
  const [downloadProblem, setDownloadProblem] = useState<string | null>(null);
  const download = useAction((state) => {
    if (state.kind === 'refused' && ownsSession())
      setDownloadProblem(refusalText(t, state.error, state.retryAfter, undefined));
  });
  const busy = attaching || download.busy;
  const firstView = useRef(true);

  useLayoutEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    headingTarget.current?.focus();
  }, [view]);

  function ownsSession(): boolean {
    const current = session.snapshot();
    return current.kind === 'signedIn' && current.me.id === me.id && session.currentEpoch() === epoch;
  }

  function dismiss(): void {
    if (busy) return;
    onClose();
    window.requestAnimationFrame(() => {
      returnFocusTo(returnFocus.current);
    });
  }

  function downloadFile(): void {
    setDownloadProblem(null);
    const attachmentId = item.attachment_id;
    if (attachmentId === undefined) {
      setDownloadProblem(t('errors.internal'));
      return;
    }
    if (!ownsSession()) return;
    download.run(async (): Promise<ActionState> => {
      const { data, error, response } = await client.GET('/api/v1/attachments/{id}', {
        params: { path: { id: attachmentId }, query: { ref: `material:${item.id}`, disposition: 'attachment' } },
      });
      if (!ownsSession()) return done;
      if (data === undefined) return refusedBy(response, error);
      const address = downloadAddress(attachmentId, data.url, window.location.origin);
      if (address === null) {
        setDownloadProblem(t('errors.internal'));
        return done;
      }
      startDownload(address);
      return done;
    });
  }

  return (
    <ModalDialog open busy={busy} labelledBy={heading} returnFocus={returnFocus} initialFocus={close} onClose={dismiss}>
      <div className="flex min-w-0 flex-col gap-4">
        <h2 ref={headingTarget} id={heading} tabIndex={-1} dir="auto" className="text-heading break-words">
          {view === 'lessons' ? t('library.materialAttachTitle') : item.title}
        </h2>
        {view === 'lessons' ? (
          <LessonChoice
            item={item}
            onSaved={() => {
              setView('saved');
            }}
            onBusyChange={setAttaching}
            onBack={() => {
              setView('file');
            }}
          />
        ) : (
          <>
            {view === 'saved' ? (
              <p role="status">{t('library.materialAttached')}</p>
            ) : (
              <p dir="auto" className="break-words text-small text-text-muted">
                {item.filename} · {formatStorage(item.size_bytes ?? 0, me.language)}
              </p>
            )}
            {downloadProblem === null ? null : <FormAlert>{downloadProblem}</FormAlert>}
            <FormActions>
              <button ref={close} type="button" className={quietButtonClass} onClick={dismiss} disabled={busy}>
                {t('library.close')}
              </button>
              {view !== 'file' ? null : (
                <>
                  <ActionButton busy={download.busy} onClick={downloadFile} className={quietButtonClass}>
                    {t('library.materialDownload')}
                  </ActionButton>
                  {canAttach ? (
                    <button
                      type="button"
                      className={primaryButtonClass}
                      disabled={busy}
                      onClick={() => {
                        setView('lessons');
                      }}
                    >
                      {t('library.materialAttachShort')}
                    </button>
                  ) : null}
                </>
              )}
            </FormActions>
          </>
        )}
      </div>
    </ModalDialog>
  );
}
