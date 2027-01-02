import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { useAction } from '../../components/ui/action.ts';
import { ActionMenu, type MenuItem } from '../../components/ui/ActionMenu.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { fieldClass, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import {
  CalendarIcon,
  ChatIcon,
  CheckIcon,
  ChevronRightIcon,
  ClockIcon,
  CrossIcon,
  DashIcon,
  MoreIcon,
  PencilIcon,
} from '../../components/ui/icons.tsx';
import { useFormResult, useFormReturned, useOpenFormRoute, useReturnFocus } from '../../components/ui/formRoute.ts';
import { FocusedNotice, LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { ReturnedNotice } from '../../components/ui/ReturnedNotice.tsx';
import {
  DelayedLoading,
  LoadFailed,
  RefetchFailed,
  TextsLoadingPage,
  focusHeadingIfLost,
} from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { PageColumns } from '../../components/ui/PageColumns.tsx';
import { useStoredValue, valueAccess } from '../../components/ui/serverValue.ts';
import { StatusPill } from '../../components/ui/StatusPill.tsx';
import { type PaletteColour, paletteDotClass } from '../../components/ui/palette.ts';
import { BackButton } from '../../components/ui/BackButton.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { tutorFinanceKey } from '../../lib/api/financeKeys.ts';
import { type Me, useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { formatDate, formatDateTime, localeOf } from '../../lib/format/dates.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { type LocalDate, isLocalDate, localDateOf, utcOffsetText } from '../../lib/time/localDates.ts';
import { cityOf } from '../../lib/time/timezoneCities.ts';
import { NotFoundContent } from '../../routes/NotFoundPage.tsx';
import {
  type ChangedLessons,
  type LessonDetail,
  type LessonSeries,
  type LessonView,
  fetchLesson,
  savePrivateNote,
} from './api.ts';
import type { Audience } from './AudiencePicker.tsx';
import { formatClock, formatFullDate, formatLongDay, formatWeekdayName } from './calendarFormat.ts';
import { calendarKey, lessonKey, lessonsKey } from './keys.ts';
import { CancelLessonDialog, EditForm, EditLessonDialog } from './LessonDialogs.tsx';
import { audienceLabel } from './LessonParts.tsx';
import { LessonWork } from '../assignment/LessonWork.tsx';
import { IssuedNotice, useIssuedResult } from '../homework/IssueAssignment.tsx';
import { LessonIssues } from '../homework/LessonIssues.tsx';
import { discardLessonDraft, useLessonAutosave } from './lessonAutosave.ts';
import { withIssuesOf } from './lessonCache.ts';
import { studentWorkOf, tutorIssuesOf } from './lessonIssues.ts';
import { LessonMaterials } from './LessonMaterials.tsx';
import { lessonPageTextLoaders } from './lessonPageTexts.ts';
import { type LiveLessonActions, type RoomEntry, LessonRoom, useLiveLessonActions } from './LessonRoom.tsx';
import { useMediaPreview } from './mediaPreview.ts';
import { type LessonPhase, dialogOutdated, isEditable, phaseOf, useLessonClock } from './lessonTiming.ts';
import { addressRenewalDelay } from './materials.ts';
import { useRoomEntry } from './roomEntry.ts';
import { type LessonPrefill, newLessonAddress } from './newLesson.ts';
import { seriesTimingIn } from './seriesTiming.ts';

const LessonFinance = lazy(() => import('../finance/tutor/lesson/LessonFinance.tsx'));

type DialogKind = 'move' | 'edit' | 'cancel' | 'endSeries';

interface OpenDialog {
  readonly kind: DialogKind;
  readonly lesson: LessonDetail;
}

interface PageNotice {
  readonly lessonId: string;
  readonly kind: 'changed' | 'cancelled' | 'ended';
  readonly count: number;
  readonly afterRouteChange?: boolean;
}

const noticeKeys = {
  changed: 'lessonPage.changedMeanwhile',
  cancelled: 'lessonPage.cancelledNotice',
  ended: 'lessonPage.endedNotice',
} as const;

function ColourDot({ colour }: { readonly colour: PaletteColour | null }): ReactElement | null {
  return colour === null ? null : (
    <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${paletteDotClass[colour]}`} />
  );
}

function PhaseWord({
  phase,
  lesson,
  me,
}: {
  readonly phase: LessonPhase;
  readonly lesson: LessonDetail;
  readonly me: Me;
}): ReactElement {
  const { t } = useTranslation();
  switch (phase) {
    case 'before':
      return <StatusPill tone="info" icon={<CalendarIcon />} label={t('lesson.status.scheduled')} />;
    case 'window':
      return <StatusPill tone="info" icon={<ClockIcon />} label={t('lessonPage.startingSoon')} />;
    case 'live':
      return (
        <StatusPill
          tone="live"
          icon={<span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-live motion-safe:animate-pulse" />}
          label={t('lesson.status.live')}
        />
      );
    case 'past':
    case 'ended':
      return lesson.took_place ? (
        <StatusPill tone="success" icon={<CheckIcon />} label={t('lesson.status.ended')} />
      ) : (
        <StatusPill tone="muted" icon={<DashIcon />} label={t('lesson.didNotTakePlace')} />
      );
    case 'cancelled':
      return (
        <StatusPill
          tone="danger"
          icon={<CrossIcon />}
          label={
            lesson.cancelled_at === null
              ? t('lesson.status.cancelled')
              : t('lessonPage.cancelledOn', { date: formatDate(lesson.cancelled_at, me.language, me.timezone) })
          }
        />
      );
  }
}

function dateAndTime(t: TFunction, lesson: LessonDetail, me: Me): string {
  const startDay = localDateOf(Date.parse(lesson.starts_at), me.timezone);
  const endDay = localDateOf(Date.parse(lesson.ends_at), me.timezone);
  if (startDay !== endDay) {
    const start = formatDateTime(lesson.starts_at, me.language, me.timezone);
    const end = formatDateTime(lesson.ends_at, me.language, me.timezone);
    return `${start} – ${end}`;
  }
  const day = formatLongDay(startDay, me.language);
  const times = t('lesson.timeRange', {
    start: formatClock(lesson.starts_at, me.language, me.timezone),
    end: formatClock(lesson.ends_at, me.language, me.timezone),
  });
  return `${day}, ${times}`;
}

export function otherZoneTime(t: TFunction, lesson: LessonDetail, me: Me): string | null {
  const zone = lesson.other_timezone;
  if (zone === null) {
    return null;
  }
  const time = formatClock(lesson.starts_at, me.language, zone);
  const local = formatClock(lesson.starts_at, me.language, me.timezone);
  const city = cityOf(zone, me.language);
  return city === null
    ? t('time.other_offset', { time, offset: utcOffsetText(Date.parse(lesson.starts_at), zone), local })
    : t('time.other_zone', { time, city, local });
}

function seriesRule(t: TFunction, series: LessonSeries, lesson: LessonDetail, me: Me): string {
  const weekdays = new Intl.ListFormat(localeOf(me.language), { style: 'long', type: 'conjunction' }).format(
    series.weekdays.map((weekday) => formatWeekdayName(weekday, me.language, 'long')),
  );
  const frequency = t('lessonPage.frequency', { interval: series.interval_weeks });
  const values = { frequency, weekdays, time: series.start };
  const rule =
    series.count !== null
      ? t('lessonPage.seriesCount', { ...values, count: series.count })
      : isLocalDate(series.end_date)
        ? t('lessonPage.seriesUntil', { ...values, date: formatFullDate(series.end_date, me.language) })
        : t('lessonPage.seriesWeekly', values);
  if (series.timezone === me.timezone) {
    return rule;
  }
  const city = cityOf(series.timezone, me.language);
  return city === null
    ? t('lessonPage.seriesOffset', { rule, offset: utcOffsetText(Date.parse(lesson.starts_at), series.timezone) })
    : t('lessonPage.seriesZone', { rule, city });
}

function Detail({ term, children }: { readonly term: string; readonly children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col gap-0.5 border-t border-border py-3">
      <dt className="text-small text-text-muted">{term}</dt>
      <dd className="break-words">{children}</dd>
    </div>
  );
}

export function MemberLabel({
  label,
  kind,
}: {
  readonly label: string | null;
  readonly kind: 'deleted_account' | 'removed_student' | 'former_student' | null;
}): ReactElement {
  const { t } = useTranslation();
  const kindText = kind === null ? null : t(`lesson.${kind}`);
  if (label === null || label === '') {
    return <span>{kindText}</span>;
  }
  return (
    <>
      <span dir="auto">{label}</span>
      {kindText === null ? null : <span className="text-small text-text-muted"> · {kindText}</span>}
    </>
  );
}

function AboutLesson({
  lesson,
  me,
  finance,
}: {
  readonly lesson: LessonDetail;
  readonly me: Me;
  readonly finance: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const group = lesson.audience.kind === 'group';
  const audienceDetailShown = me.role === 'tutor' || group;

  const members = lesson.audience.members;
  return (
    <div className="flex flex-col gap-2">
      <h2 className="text-heading">{t('lessonPage.about')}</h2>
      <dl className="border-b border-border">
        {audienceDetailShown ? (
          <Detail term={t(group ? 'lessonPage.groupName' : 'lessonPage.student')}>
            <span dir="auto" className="font-semibold">
              {audienceLabel(t, lesson.audience)}
            </span>
          </Detail>
        ) : null}
        {lesson.tutor === null ? null : (
          <Detail term={t('lessonPage.tutor')}>
            <span className="inline-flex items-center gap-1.5">
              <ColourDot colour={lesson.tutor.colour} />
              <span dir="auto" className="font-semibold">
                {lesson.tutor.name}
              </span>
            </span>
          </Detail>
        )}
        <Detail term={t('lessonPage.format')}>
          {audienceDetailShown
            ? t(group ? 'lessonPage.formatGroup' : 'lessonPage.formatIndividual')
            : audienceLabel(t, lesson.audience)}
        </Detail>
        {members === null || members.length === 0 ? null : (
          <Detail term={t('lessonPage.members')}>
            <ul className="flex flex-col gap-1">
              {members.map((member, index) => (
                <li key={`${member.label ?? member.label_kind ?? ''}-${String(index)}`}>
                  <MemberLabel label={member.label} kind={member.label_kind} />
                </li>
              ))}
            </ul>
          </Detail>
        )}
        {lesson.series === null ? null : (
          <Detail term={t('lessonPage.series')}>{seriesRule(t, lesson.series, lesson, me)}</Detail>
        )}
        {finance}
      </dl>
    </div>
  );
}

function discardedAudience(lesson: LessonDetail): boolean {
  const kind = lesson.audience.label_kind;
  return kind === 'removed_student' || kind === 'former_student';
}

function LessonNotes({ lesson, me }: { readonly lesson: LessonDetail; readonly me: Me }): ReactElement {
  const { t } = useTranslation();
  const heading = useId();
  const hint = useId();
  const session = useSession();
  const discarded = discardedAudience(lesson);
  useEffect(() => {
    if (discarded) discardLessonDraft(session, lesson.id);
  }, [discarded, session, lesson.id]);
  const editable = me.state === 'active' && me.email_verified && !discarded;
  useHeadingWhenControlsLeave(editable);
  return (
    <section aria-labelledby={heading} className="flex flex-col gap-3">
      <h2 id={heading} className="text-heading">
        {t('lessonPage.notes')}
      </h2>
      <p id={hint} className="text-small text-text-muted">
        {t('lessonPage.notesHint')}
      </p>
      {editable ? (
        <NoteEditor id={lesson.id} stored={lesson.private_note ?? ''} heading={heading} hint={hint} />
      ) : (
        <p dir="auto" className="break-words whitespace-pre-wrap">
          {discarded ? null : lesson.private_note}
        </p>
      )}
    </section>
  );
}

function NoteEditor({
  id,
  stored,
  heading,
  hint,
}: {
  readonly id: string;
  readonly stored: string;
  readonly heading: string;
  readonly hint: string;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queries = useQueryClient();

  const session = useSession();
  const [epoch] = useState(() => session.currentEpoch());
  const sameSession = (): boolean => session.currentEpoch() === epoch;
  const autosave = useLessonAutosave(id, stored, async (note) => {
    if (!sameSession() || !(await savePrivateNote(client, id, note)) || !sameSession()) return false;
    queries.setQueryData<LessonView>(lessonKey(id), (current) =>
      current === undefined || discardedAudience(current) ? undefined : { ...current, private_note: note },
    );
    void queries.invalidateQueries({ queryKey: lessonKey(id) });
    return true;
  });
  const notes = useStoredValue<HTMLTextAreaElement>(autosave.unsaved ? undefined : stored, 0, valueAccess);
  const failed = autosave.status === 'failed';
  return (
    <>
      <textarea
        autoComplete="off"
        ref={notes}
        rows={6}
        maxLength={2000}
        defaultValue={autosave.initial}
        aria-labelledby={heading}
        aria-describedby={hint}
        onChange={(event) => {
          autosave.changed(event.currentTarget.value);
        }}
        onBlur={autosave.left}
        className={`${fieldClass} py-2`}
      />
      <div className="flex min-h-11 flex-wrap items-center gap-3">
        <p role="status" className={failed ? 'text-small text-danger' : 'text-small text-text-muted'}>
          {failed
            ? t('lessonPage.notesFailed')
            : autosave.status === 'saved'
              ? t('lessonPage.notesSaved')
              : autosave.status === 'saving'
                ? t('lessonPage.notesSaving')
                : null}
        </p>
        {failed ? (
          <button
            type="button"
            className={quietButtonClass}
            onClick={() => {
              notes.current?.focus();
              autosave.retry();
            }}
          >
            {t('lessonPage.notesRetry')}
          </button>
        ) : null}
      </div>
    </>
  );
}

export function lessonControlsShown(me: Me, lesson: LessonDetail | undefined, now: number): boolean {
  return me.role === 'tutor' && me.state === 'active' && lesson !== undefined && isEditable(lesson, now);
}

export function useHeadingWhenControlsLeave(shown: boolean): void {
  const shownBefore = useRef(shown);
  useEffect(() => {
    if (shownBefore.current && !shown) {
      focusHeadingIfLost();
    }
    shownBefore.current = shown;
  }, [shown]);
}

export function LessonView({
  lesson,
  me,
  now,
  room = null,
  materials = null,
  assignments = null,
  notes = null,
  finance = null,
}: {
  readonly lesson: LessonDetail;
  readonly me: Me;
  readonly now: number;
  readonly room?: ReactNode;
  readonly materials?: ReactNode;
  readonly assignments?: ReactNode;
  readonly notes?: ReactNode;
  readonly finance?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const phase = phaseOf(lesson, now);
  const other = otherZoneTime(t, lesson, me);
  return (
    <div className="flex flex-col gap-4">
      <PageColumns
        asideLabel={t('lessonPage.about')}
        main={
          <>
            <div data-part="join" className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-surface p-4">
                <strong dir="auto" className="min-w-0 break-words">
                  {me.role === 'student' && lesson.audience.kind === 'one_to_one'
                    ? lesson.tutor?.name
                    : audienceLabel(t, lesson.audience)}
                </strong>
                <div className="text-small text-text-muted">
                  <span>{dateAndTime(t, lesson, me)}</span>
                  {other === null ? null : <span className="block">{other}</span>}
                </div>
                <p role="status" className="flex">
                  <PhaseWord phase={phase} lesson={lesson} me={me} />
                </p>
              </div>
              {room}
            </div>
            {lesson.description === null ? null : (
              <p dir="auto" data-part="description" className="max-w-running-text break-words whitespace-pre-line">
                {lesson.description}
              </p>
            )}
            {materials == null ? null : (
              <div className="rounded-lg border border-border bg-surface p-4 empty:hidden">{materials}</div>
            )}
            {assignments == null ? null : (
              <div className="rounded-lg border border-border bg-surface p-4 empty:hidden">{assignments}</div>
            )}
          </>
        }
        aside={
          <>
            {notes == null ? null : (
              <div className="rounded-lg border border-border bg-surface p-4 empty:hidden">{notes}</div>
            )}
            <div className="rounded-lg border border-border bg-surface p-4">
              <AboutLesson lesson={lesson} me={me} finance={finance} />
            </div>
          </>
        }
      />
    </div>
  );
}

function sameAudience(t: TFunction, audience: LessonDetail['audience']): Audience | null {
  const name = audienceLabel(t, audience);
  if (audience.relationship_id !== undefined) {
    return { kind: 'one_to_one', id: audience.relationship_id, name };
  }
  if (audience.group_id !== undefined) {
    return { kind: 'group', id: audience.group_id, name };
  }
  return null;
}

interface EndedOccurrence {
  readonly lesson: LessonDetail;
  readonly series: LessonSeries;
  readonly date: LocalDate;
}

function endedOccurrenceOf(lesson: LessonDetail): EndedOccurrence | null {
  const date = lesson.occurrence_date ?? null;
  if (lesson.series === null || !isLocalDate(date)) {
    return null;
  }
  return { lesson, series: lesson.series, date };
}

function nextSeriesPrefill(t: TFunction, ended: EndedOccurrence, timeZone: string): LessonPrefill {
  const { lesson, series } = ended;
  const audience = sameAudience(t, lesson.audience);
  const timing = seriesTimingIn(series, ended.date, timeZone);
  return {
    date: timing.date,
    start: timing.start,
    durationMinutes: series.duration_minutes,
    weekdays: timing.weekdays,
    ...(series.interval_weeks > 1 ? { intervalWeeks: series.interval_weeks } : {}),
    ...(audience === null ? {} : { audience }),
  };
}

function seriesEndsBefore(changed: ChangedLessons, occurrenceDate: LocalDate): boolean {
  const ended = changed.series;
  return ended !== null && ended.count === null && ended.end_date !== null && ended.end_date < occurrenceDate;
}

export function nextSeriesAfterEnding(
  t: TFunction,
  lesson: LessonDetail,
  changed: ChangedLessons,
  timeZone: string,
): LessonPrefill | null {
  const ended = endedOccurrenceOf(lesson);
  if (ended === null || !seriesEndsBefore(changed, ended.date)) {
    return null;
  }
  return nextSeriesPrefill(t, ended, timeZone);
}

export function LessonEditButton({
  editButton,
  onOpen,
}: {
  readonly editButton: RefObject<HTMLButtonElement | null>;
  readonly onOpen: (kind: DialogKind) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      ref={editButton}
      type="button"
      onClick={() => {
        onOpen('edit');
      }}
      className={actionClass}
    >
      <PencilIcon />
      {t('lessonPage.edit')}
    </button>
  );
}

const lessonActionsOpener = 'lesson-actions';
const nextSeriesContext = 'next-series';

export function LessonActionsMenu({
  menuButton,
  series,
  onOpen,
  live = null,
  onFine = null,
}: {
  readonly menuButton: RefObject<HTMLButtonElement | null>;
  readonly series: boolean;
  readonly onOpen: (kind: DialogKind) => void;
  readonly onFine?: (() => void) | null;
  readonly live?: Pick<LiveLessonActions, 'items' | 'unavailable'> | null;
}): ReactElement {
  const { t } = useTranslation();
  useReturnFocus(lessonActionsOpener, menuButton, onFine === null);
  const cancel: MenuItem = {
    label: t('lessonPage.cancel'),
    danger: true,
    onChoose: (): void => {
      onOpen('cancel');
    },
  };
  const endSeries: MenuItem = {
    label: t('lessonPage.endSeries'),
    danger: true,
    onChoose: (): void => {
      onOpen('endSeries');
    },
  };
  return (
    <ActionMenu
      label={t('lessonPage.actions')}
      unavailable={live?.unavailable ?? false}
      items={
        onFine !== null
          ? [{ label: t('lessonPage.fine'), onChoose: onFine }]
          : live === null
            ? series
              ? [cancel, endSeries]
              : [cancel]
            : live.items
      }
      buttonRef={menuButton}
    >
      <MoreIcon />
    </ActionMenu>
  );
}

export function headingOf(lesson: LessonDetail | undefined, notFound: boolean): Parameters<typeof Page>[0] {
  if (notFound) {
    return { title: 'page.notFound', focusTitle: true };
  }
  return lesson === undefined ? {} : { headingText: lesson.title, headingDir: 'auto' };
}

export function LessonPage(): ReactElement {
  const { lessonId = '' } = useParams();
  const texts = useFeatureTexts('lessonPage', lessonPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} />;
  }
  return <LessonPageFor key={lessonId} lessonId={lessonId} />;
}

function LessonPageFor({ lessonId }: { readonly lessonId: string }): ReactElement {
  const me = useSignedInAccount();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const scheduler = useScheduler();
  const { t } = useTranslation();
  const key = lessonKey(lessonId);
  const moveButton = useRef<HTMLButtonElement>(null);
  const [fromMove, setFromMove] = useState(false);
  const editButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const openNewLesson = useOpenFormRoute(me.id);
  const nextSeriesReturned = useFormReturned(nextSeriesContext);
  const nextSeriesScheduled = useFormResult('lessonScheduled');
  const issuedId = useIssuedResult();
  const [notice, setNotice] = useState<PageNotice | null>(() =>
    nextSeriesReturned ? { lessonId, kind: 'cancelled', count: 1, afterRouteChange: true } : null,
  );
  const [announcement, setAnnouncement] = useState<string | null>(() =>
    nextSeriesScheduled === null ? null : t('schedule.scheduled'),
  );
  const [issued] = useState<{ readonly lessonId: string; readonly count: number } | null>(() =>
    issuedId === null ? null : { lessonId, count: 1 },
  );
  const action = useAction();
  const originalEntry = useRoomEntry(lessonId);
  const { issueRead, observeRead } = originalEntry;
  const query = useQuery({
    queryKey: key,
    queryFn: async (): Promise<LessonView> => {
      const issued = issueRead();
      const read = await fetchLesson(client, lessonId);
      observeRead({ lesson: read, issued });
      return read;
    },
    retry: false,
    refetchInterval: (current) => addressRenewalDelay(current.state.data, scheduler.wallClock()),
  });
  const now = useLessonClock(query.data);
  const queryError = query.isError ? asApiError(query.error) : null;
  const refetchError =
    queryError !== null && queryError.code !== 'not_found' && query.data !== undefined ? queryError : null;
  const error = refetchError === null ? queryError : null;
  const notFound = error?.code === 'not_found';
  const lesson = error === null ? query.data : undefined;
  const shownNotice = notice !== null && notice.lessonId === lessonId && !notFound ? notice : null;
  const controlsShown = lessonControlsShown(me, lesson, now);
  const preview = useMediaPreview();
  const { session, enter, leaveRoom: leave, observeLesson, observeCachedLesson } = originalEntry;
  const entry = useMemo(
    (): RoomEntry => ({
      session,
      leaveRoom: leave,
      observeLesson,
      observeCachedLesson,
      issueRead,
      observeRead,
      enter: (path, viaTab): ReturnType<RoomEntry['enter']> => {
        preview.stop();
        return enter(path, viaTab);
      },
    }),
    [session, enter, leave, observeLesson, observeCachedLesson, issueRead, observeRead, preview],
  );
  if (lesson !== undefined) {
    entry.observeCachedLesson(lesson);
  }
  const lessonShown = lesson !== undefined;
  const { leaveRoom } = entry;
  const shownBefore = useRef(false);
  useEffect(() => {
    if (lessonShown) {
      shownBefore.current = true;
      return;
    }
    if (shownBefore.current) {
      shownBefore.current = false;
      leaveRoom();
    }
  }, [lessonShown, leaveRoom]);

  const noticeOf = useCallback(
    (kind: PageNotice['kind']): void => {
      setNotice((previous) => ({ lessonId, kind, count: (previous?.count ?? 0) + 1 }));
    },
    [lessonId],
  );
  const roomChangedMeanwhile = useCallback((): void => {
    noticeOf('changed');
  }, [noticeOf]);
  const roomEnded = useCallback((): void => {
    noticeOf('ended');
  }, [noticeOf]);
  const liveActions = useLiveLessonActions({
    lessonId,
    lesson,
    me,
    entry,
    menuButton,
    onChangedMeanwhile: roomChangedMeanwhile,
    onEnded: roomEnded,
  });
  const liveMenuShown = !controlsShown && liveActions.items.length > 0;
  const [fineOpen, setFineOpen] = useState(false);
  const financeShown = me.role === 'tutor' && me.email_verified && me.state === 'active';
  const fineShown = financeShown && lesson?.status === 'cancelled';
  const menuShown = controlsShown || liveMenuShown || fineShown;
  useHeadingWhenControlsLeave(controlsShown);
  useHeadingWhenControlsLeave(menuShown);

  if (dialog !== null && !action.busy && dialogOutdated(dialog.lesson, lesson, now)) {
    setDialog(null);
    noticeOf('changed');
  }

  function open(kind: DialogKind): void {
    if (lesson === undefined) {
      return;
    }
    action.reset();
    setAnnouncement(null);
    setNotice(null);
    setFromMove(kind === 'move');
    setDialog({ kind, lesson });
  }

  function saved(kind: DialogKind, changed: ChangedLessons): void {
    const updated = changed.lessons.find((candidate) => candidate.id === lessonId);
    if (updated !== undefined) {
      queryClient.setQueryData(key, (previous: LessonView | undefined) => withIssuesOf(previous, updated));
    }
    void queryClient.invalidateQueries({ queryKey: calendarKey });
    void queryClient.invalidateQueries({ queryKey: lessonsKey, refetchType: 'none' });
    setDialog(null);
    if (kind === 'edit' || kind === 'move') {
      setAnnouncement(t('lessonPage.changed'));
    }
    if (kind !== 'edit' && kind !== 'move') {
      void queryClient.invalidateQueries({
        queryKey: tutorFinanceKey,
        refetchType: kind === 'endSeries' ? 'none' : 'active',
      });
    }
    if (kind === 'cancel') {
      noticeOf('cancelled');
    }
  }

  function seriesEnded(lesson: LessonDetail, changed: ChangedLessons): void {
    const prefill = nextSeriesAfterEnding(t, lesson, changed, me.timezone);
    if (prefill === null) {
      stale();
      return;
    }
    saved('endSeries', changed);
    openNewLesson(newLessonAddress(), lessonActionsOpener, prefill, nextSeriesContext);
  }

  function stale(): void {
    setDialog(null);
    noticeOf('changed');
    void queryClient.invalidateQueries({ queryKey: key });
    void queryClient.invalidateQueries({ queryKey: calendarKey });
  }

  function dismissed(): void {
    setDialog(null);
  }

  useEffect(() => {
    if (issuedId !== null) {
      void queryClient.invalidateQueries({ queryKey: key });
    }
  }, [issuedId, key, queryClient]);

  const tutor = me.role === 'tutor';
  const issueAudience = lesson === undefined ? null : sameAudience(t, lesson.audience);

  function body(): ReactElement {
    if (error !== null) {
      return notFound ? (
        <NotFoundContent />
      ) : (
        <LoadFailed
          error={error}
          onRetry={() => {
            void query.refetch();
          }}
        />
      );
    }
    if (lesson === undefined) {
      return <DelayedLoading />;
    }
    return (
      <LessonView
        lesson={lesson}
        me={me}
        now={now}
        notes={tutor ? <LessonNotes lesson={lesson} me={me} /> : null}
        finance={
          financeShown ? (
            <Suspense fallback={null}>
              <LessonFinance
                lessonId={lessonId}
                fineOpen={fineOpen}
                onCloseFine={() => {
                  setFineOpen(false);
                }}
                menuButton={menuButton}
                cancelled={fineShown}
              />
            </Suspense>
          ) : null
        }
        room={
          <LessonRoom
            key={lesson.id}
            lesson={lesson}
            me={me}
            phase={phaseOf(lesson, now)}
            entry={entry}
            preview={preview}
            dialogOpen={liveActions.dialogOpen}
          />
        }
        materials={
          <LessonMaterials
            lesson={lesson}
            me={me}
            handlers={{
              onSaved: (updated) => {
                queryClient.setQueryData(key, (previous: LessonView | undefined) => withIssuesOf(previous, updated));
              },
              onStale: stale,
            }}
          />
        }
        assignments={
          tutor ? (
            <LessonIssues
              issues={tutorIssuesOf(lesson.issues)}
              now={now}
              preset={
                me.email_verified && issueAudience !== null
                  ? {
                      audience: issueAudience,
                      lesson: { id: lesson.id, title: lesson.title, startsAt: lesson.starts_at },
                    }
                  : null
              }
            />
          ) : (
            <LessonWork work={studentWorkOf(lesson.issues)} now={now} />
          )
        }
      />
    );
  }

  return (
    <Page
      {...headingOf(lesson, notFound)}
      actionsBelowTitleOnPhones
      back={<BackButton to="/schedule" label={t('lessonPage.back')} />}
      action={
        <>
          {lesson?.channel_id != null ? (
            <Link to={`/messages/${encodeURIComponent(lesson.channel_id)}`} className={actionClass}>
              <ChatIcon />
              {t('section.messages')}
            </Link>
          ) : null}
          {controlsShown ? (
            <>
              <button
                ref={moveButton}
                type="button"
                className={actionClass}
                onClick={() => {
                  open('move');
                }}
              >
                <CalendarIcon />
                {t('lessonPage.move')}
              </button>
              <LessonEditButton editButton={editButton} onOpen={open} />
            </>
          ) : null}
        </>
      }
      menu={
        menuShown && lesson !== undefined ? (
          <LessonActionsMenu
            menuButton={menuButton}
            series={lesson.series !== null}
            onOpen={open}
            live={liveMenuShown ? liveActions : null}
            onFine={
              fineShown
                ? (): void => {
                    setNotice(null);
                    setFineOpen(true);
                  }
                : null
            }
          />
        ) : null
      }
    >
      {shownNotice === null ? null : shownNotice.afterRouteChange === true ? (
        <ReturnedNotice key={shownNotice.count} message={t(noticeKeys[shownNotice.kind])} />
      ) : (
        <FocusedNotice key={shownNotice.count} message={t(noticeKeys[shownNotice.kind])} />
      )}
      {issued?.lessonId !== lessonId || notFound ? null : <IssuedNotice key={issued.count} issueId={null} />}
      {refetchError === null ? null : (
        <RefetchFailed
          error={refetchError}
          onRetry={() => {
            void query.refetch();
          }}
        />
      )}
      <LiveNotice message={announcement} />
      {body()}
      {liveActions.dialogs}
      {tutor ? (
        <>
          <EditLessonDialog
            moving={dialog?.kind === 'move'}
            lesson={dialog?.kind === 'edit' || dialog?.kind === 'move' ? dialog.lesson : null}
            me={me}
            action={action}
            returnFocus={fromMove ? moveButton : editButton}
            handlers={{
              onDismiss: dismissed,
              onSaved: (changed) => {
                saved(dialog?.kind === 'move' ? 'move' : 'edit', changed);
              },
              onStale: stale,
            }}
          />
          <CancelLessonDialog
            lesson={dialog?.kind === 'cancel' ? dialog.lesson : null}
            action={action}
            returnFocus={menuButton}
            handlers={{
              onDismiss: dismissed,
              onSaved: (changed) => {
                saved('cancel', changed);
              },
              onStale: stale,
            }}
          />
          <CancelLessonDialog
            lesson={dialog?.kind === 'endSeries' ? dialog.lesson : null}
            purpose="endSeries"
            action={action}
            returnFocus={menuButton}
            handlers={{
              onDismiss: dismissed,
              onSaved: (changed) => {
                if (dialog !== null) {
                  seriesEnded(dialog.lesson, changed);
                }
              },
              onStale: stale,
            }}
          />
        </>
      ) : null}
    </Page>
  );
}

interface CardProps {
  readonly id: string;
  readonly me: Me;
  readonly opener: RefObject<HTMLAnchorElement | null>;
  readonly close: () => void;
}

export function LessonCard({ id, me, opener, close }: CardProps): ReactElement {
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
