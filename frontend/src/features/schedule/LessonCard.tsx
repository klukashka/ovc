import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useAction } from '../../components/ui/action.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { actionClass, primaryButtonClass } from '../../components/ui/Form.tsx';
import { CalendarIcon, ClockIcon, CrossIcon, PencilIcon, ChevronRightIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import type { Me } from '../../lib/api/session.ts';
import { utcOffsetText } from '../../lib/time/localDates.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { fetchLesson, type LessonDetail } from './api.ts';
import { calendarKey, lessonKey, lessonsKey } from './keys.ts';
import { EditForm } from './LessonDialogs.tsx';
import { dateAndTime, lessonControlsShown, PhaseWord, seriesRule } from './LessonPage.tsx';
import { lessonPageTextLoaders } from './lessonPageTexts.ts';
import { audienceLabel } from './LessonParts.tsx';
import { dialogOutdated, phaseOf, useLessonClock } from './lessonTiming.ts';

interface CardProps {
  readonly id: string;
  readonly me: Me;
  readonly opener: RefObject<HTMLAnchorElement | null>;
  readonly close: () => void;
}

export default function LessonCard({ id, me, opener, close }: CardProps): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('lessonPage', lessonPageTextLoaders);
  const client = useApiClient();
  const queries = useQueryClient();
  const query = useQuery({ queryKey: lessonKey(id), queryFn: () => fetchLesson(client, id), retry: false });
  const lesson = query.isError ? undefined : query.data;
  const now = useLessonClock(lesson);
  const heading = useId();
  const action = useAction();
  const [edit, setEdit] = useState<{ readonly lesson: LessonDetail; readonly moving: boolean } | null>(null);
  const [stale, setStale] = useState(false);
  const first = useRef<HTMLInputElement>(null);
  const dismiss = useRef<HTMLButtonElement>(null);
  if (query.isError && edit !== null) setEdit(null);
  function refresh(): void {
    void queries.invalidateQueries({ queryKey: calendarKey });
    void queries.invalidateQueries({ queryKey: lessonsKey });
  }
  function back(): void {
    action.reset();
    setEdit(null);
  }
  if (!texts.ready)
    return (
      <ModalDialog open busy={false} labelledBy={heading} returnFocus={opener} onClose={close}>
        <h2 id={heading} className="text-heading">
          {t('section.schedule')}
        </h2>
        {texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />}
        <button type="button" onClick={close} className={actionClass}>
          {t('frame.moreClose')}
        </button>
      </ModalDialog>
    );
  const outdated = edit !== null && !action.busy && dialogOutdated(edit.lesson, lesson, now);
  const editing = edit !== null && !outdated && lesson !== undefined;
  return (
    <ModalDialog
      key={editing ? 'edit' : 'card'}
      open
      busy={action.busy}
      labelledBy={heading}
      returnFocus={opener}
      initialFocus={editing ? first : dismiss}
      closeOnOutsideClick
      onClose={close}
    >
      {editing ? (
        <EditForm
          lesson={edit.lesson}
          moving={edit.moving}
          back={back}
          me={me}
          headingId={heading}
          firstField={first}
          action={action}
          handlers={{
            onDismiss: close,
            onSaved: () => {
              refresh();
              close();
            },
            onStale: () => {
              back();
              setStale(true);
              refresh();
            },
          }}
        />
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="flex min-h-11 min-w-0 flex-wrap items-center gap-3">
              <h2 id={heading} dir="auto" className="break-words text-heading">
                {!lesson || query.isError ? t('section.schedule') : audienceLabel(t, lesson.audience)}
              </h2>
              {lesson && !query.isError ? <PhaseWord phase={phaseOf(lesson, now)} lesson={lesson} me={me} /> : null}
            </div>
            <button
              ref={dismiss}
              type="button"
              aria-label={t('lessonPage.closeCard')}
              onClick={close}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-hover"
            >
              <CrossIcon size={20} />
            </button>
          </div>
          {stale || outdated ? <p role="alert">{t('lessonPage.changedMeanwhile')}</p> : null}
          {query.isError ? (
            <LoadFailed
              error={asApiError(query.error)}
              onRetry={() => {
                void query.refetch();
              }}
            />
          ) : lesson === undefined ? (
            <DelayedLoading />
          ) : (
            <>
              <p className="break-words text-small text-text-muted" dir="auto">
                {lesson.title}
              </p>
              <div className="mt-4 grid gap-3 border-y border-border py-4">
                <div className="flex items-center gap-3 [&>svg]:shrink-0 [&>svg]:text-icon">
                  <CalendarIcon />
                  <span>
                    {dateAndTime(t, lesson, me)} ·{' '}
                    {me.timezone === 'Europe/Moscow' && me.language === 'ru'
                      ? t('lessonPage.moscowZone')
                      : utcOffsetText(Date.parse(lesson.starts_at), me.timezone)}
                  </span>
                </div>
                <div className="flex items-center gap-3 [&>svg]:shrink-0 [&>svg]:text-icon">
                  <ClockIcon />
                  <span>
                    {lesson.series === null
                      ? t('lessonPage.once', { minutes: lesson.duration_minutes })
                      : seriesRule(t, lesson.series, lesson, me)}
                  </span>
                </div>
              </div>
              <div
                className={
                  lessonControlsShown(me, lesson, now)
                    ? 'mt-5 grid grid-cols-2 gap-2 tablet:flex tablet:flex-wrap tablet:justify-end'
                    : 'mt-5 flex justify-end'
                }
              >
                <Link className={actionClass} to={`/lessons/${encodeURIComponent(id)}`}>
                  <ChevronRightIcon />
                  {t('lessonPage.openCard')}
                </Link>
                {lessonControlsShown(me, lesson, now) ? (
                  <>
                    <button
                      className={`${primaryButtonClass} gap-2`}
                      type="button"
                      onClick={() => {
                        action.reset();
                        setEdit({ lesson, moving: true });
                      }}
                    >
                      <CalendarIcon />
                      {t('lessonPage.move')}
                    </button>
                    <button
                      className={`${actionClass} col-span-2`}
                      aria-label={t('lessonPage.edit')}
                      type="button"
                      onClick={() => {
                        action.reset();
                        setEdit({ lesson, moving: false });
                      }}
                    >
                      <PencilIcon />
                      {t('lessonPage.editShort')}
                    </button>
                  </>
                ) : null}
              </div>
            </>
          )}
        </>
      )}
    </ModalDialog>
  );
}
