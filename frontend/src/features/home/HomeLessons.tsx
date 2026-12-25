import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useId, useMemo, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { CalendarIcon } from '../../components/ui/icons.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { SectionHead } from '../../components/ui/SectionHead.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import type { Me } from '../../lib/api/session.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { type CalendarItem, fetchLesson } from '../schedule/api.ts';
import { formatClock } from '../schedule/calendarFormat.ts';
import { type JoinLesson, JoinControl } from '../schedule/JoinControl.tsx';
import { lessonKey } from '../schedule/keys.ts';
import { LessonList, lessonWhen } from '../schedule/LessonList.tsx';
import { LessonMovedWord, LessonStatusWord, LessonTitle, TutorLabel, audienceLabel } from '../schedule/LessonParts.tsx';
import { phaseOf, stillOnUntil, useLessonClock } from '../schedule/lessonTiming.ts';
import { useTodayClock } from './LeadLesson.tsx';
import { homeworkPanelTextLoaders } from './panelTexts.ts';
import { type HomeRefetch, useRefetchAt } from './refetchAt.ts';

const weekMilliseconds = 7 * 24 * 60 * 60 * 1000;

function upcoming(items: readonly CalendarItem[], now: number): CalendarItem[] {
  return items.filter(
    (item) =>
      item.status !== 'ended' && (item.status === 'cancelled' ? Date.parse(item.starts_at) : stillOnUntil(item)) > now,
  );
}

function NextLessonJoin({ item, me }: { readonly item: CalendarItem; readonly me: Me }): ReactElement {
  const client = useApiClient();
  const phase = phaseOf(item, useLessonClock(item));
  const roomMayOpen = phase === 'window' || phase === 'live';
  const detail = useQuery({
    queryKey: lessonKey(item.id),
    queryFn: () => fetchLesson(client, item.id),
    enabled: roomMayOpen,
    retry: false,
  });
  const fromCalendar: JoinLesson = {
    id: item.id,
    status: item.status,
    starts_at: item.starts_at,
    ends_at: item.ends_at,
    room_open: false,
  };
  const lesson: JoinLesson =
    roomMayOpen && detail.data !== undefined
      ? {
          id: item.id,
          status: detail.data.status,
          starts_at: detail.data.starts_at,
          ends_at: detail.data.ends_at,
          room_open: detail.data.room_open,
        }
      : fromCalendar;
  if (roomMayOpen && detail.isError && detail.data === undefined) {
    return (
      <LoadFailed
        error={asApiError(detail.error)}
        onRetry={() => {
          void detail.refetch();
        }}
      />
    );
  }
  return <JoinControl key={item.id} lesson={lesson} me={me} showsOpensAt />;
}

function ScheduleLink({ address }: { readonly address: string | null }): ReactElement | null {
  const { t } = useTranslation();
  if (address === null) {
    return null;
  }
  return (
    <Link to={address} aria-label={t('home.openSchedule')} className={actionClass}>
      <CalendarIcon />
      {t('section.schedule')}
    </Link>
  );
}

function NoNextLesson({ scheduleAddress }: { readonly scheduleAddress: string | null }): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('homeworkPanels', homeworkPanelTextLoaders);
  if (!texts.ready) {
    return texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />;
  }
  return (
    <EmptyState level={3} title={t('home.noNextLesson')} sentence={t('homeworkPanels.noNextLessonSentence')}>
      {scheduleAddress === null ? undefined : <ScheduleLink address={scheduleAddress} />}
    </EmptyState>
  );
}

function sourceLessonTime(item: CalendarItem, me: Me): string | null {
  if (item.timezone === me.timezone) return null;
  try {
    const start = formatDateTime(item.starts_at, me.language, item.timezone);
    const end = formatDateTime(item.ends_at, me.language, item.timezone);
    return `${start} – ${end}`;
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

function LeadPanel({ next, me }: { readonly next: CalendarItem; readonly me: Me }): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('homeworkPanels', homeworkPanelTextLoaders);
  const list = useRef<HTMLUListElement>(null);
  const lessons = useMemo((): readonly CalendarItem[] => [next], [next]);
  const now = useTodayClock(lessons);
  useFocusAfterRemovedRow(list, [next.id], ':scope > a', null);
  const live = next.status === 'live';
  const minutes = Math.max(0, Math.ceil((Date.parse(next.ends_at) - now) / 60_000));
  const time = formatClock(next.starts_at, me.language, me.timezone);
  const original = texts.ready ? sourceLessonTime(next, me) : null;
  const state = live
    ? minutes > 0
      ? t('homeworkPanels.minutesLeft', { count: minutes })
      : null
    : t(Date.parse(next.starts_at) <= now ? 'homeworkPanels.startedAt' : 'homeworkPanels.startsAt', { time });
  return (
    <ul ref={list} aria-label={t('home.nextLesson')}>
      <li
        key={next.id}
        data-row={next.id}
        data-part="lead-card"
        className="rounded-lg border border-border bg-surface p-5"
      >
        <Link
          to={`/lessons/${encodeURIComponent(next.id)}`}
          className="flex min-h-11 min-w-0 items-start gap-4 rounded-sm"
        >
          <span aria-hidden="true">
            <Avatar name={next.tutor?.name ?? ''} colour={next.tutor?.colour ?? null} avatarId={null} size="large" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-1 [overflow-wrap:anywhere]">
            <span className="tabular text-small font-semibold">{lessonWhen(t, next, me)}</span>
            <span className="text-heading">
              <LessonTitle title={next.title} cancelled={next.status === 'cancelled'} />
            </span>
            <span dir="auto" className="text-small text-text-muted">
              {audienceLabel(t, next.audience)}
            </span>
            <TutorLabel item={next} />
            <LessonStatusWord lesson={next} />
            <LessonMovedWord moved={next.moved} />
          </span>
        </Link>
        {texts.ready && state !== null ? (
          <p data-part="lead-state" className={live ? 'mt-3 text-small text-live' : 'mt-3 text-small text-text-muted'}>
            {state}
          </p>
        ) : null}
        <NextLessonJoin key={next.id} item={next} me={me} />
        {original === null ? null : (
          <details className="text-small text-text-muted">
            <summary className="cursor-pointer rounded-action px-3 py-3 hover:bg-hover">
              {t('homeworkPanels.localLesson')} · {me.timezone}
            </summary>
            <p className="px-3">
              {t('homeworkPanels.sourceLesson')} ({next.timezone}) · {original}
            </p>
          </details>
        )}
      </li>
    </ul>
  );
}

export function NextLesson({
  me,
  item,
  homeRefetch,
  scheduleAddress,
}: {
  readonly me: Me;
  readonly item: CalendarItem | null;
  readonly homeRefetch: HomeRefetch;
  readonly scheduleAddress: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const next = item ?? undefined;
  useRefetchAt(next === undefined ? null : new Date(stillOnUntil(next)).toISOString(), homeRefetch);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <SectionHead headingId={headingId} title={t('home.nextLesson')} />
      {next === undefined ? <NoNextLesson scheduleAddress={scheduleAddress} /> : <LeadPanel next={next} me={me} />}
    </section>
  );
}

export function NextSevenDays({
  me,
  items,
  scheduleAddress,
}: {
  readonly me: Me;
  readonly items: readonly CalendarItem[];
  readonly scheduleAddress: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const scheduler = useScheduler();
  const now = scheduler.wallClock();
  const week = upcoming(items, now).filter((item) => Date.parse(item.starts_at) < now + weekMilliseconds);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <SectionHead
        headingId={headingId}
        title={t('home.nextSevenDays')}
        heading={heading}
        action={<ScheduleLink address={scheduleAddress} />}
      />
      {week.length === 0 ? <p>{t('home.noLessonsThisWeek')}</p> : null}
      <LessonList
        heading={heading}
        items={week}
        label={t('home.nextSevenDays')}
        me={me}
        showAudience={false}
        showTutor
      />
    </section>
  );
}
