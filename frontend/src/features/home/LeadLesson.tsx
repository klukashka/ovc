import { type ReactElement, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useScheduler, watchPageReturns } from '../../app/clock.ts';
import { pageHeading, useFocusAfterRemovedControl } from '../../components/ui/liveRows.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import type { Me } from '../../lib/api/session.ts';
import type { CalendarItem } from '../schedule/api.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { formatClock } from '../schedule/calendarFormat.ts';
import { JoinControl } from '../schedule/JoinControl.tsx';
import { audienceLabel, LessonMovedWord } from '../schedule/LessonParts.tsx';
import { phaseOf } from '../schedule/lessonTiming.ts';

export function useTodayClock(lessons: readonly CalendarItem[]): number {
  const scheduler = useScheduler();
  const [now, setNow] = useState(() => scheduler.wallClock());
  useEffect(() => {
    let cancel = (): void => undefined;
    const refresh = (): void => {
      cancel();
      const current = scheduler.wallClock();
      setNow(current);
      const boundaries = lessons.flatMap((lesson) => [
        Date.parse(lesson.starts_at) - 600_000,
        Date.parse(lesson.starts_at),
        Date.parse(lesson.ends_at),
      ]);
      const next = Math.min(current + 60_000, ...boundaries.filter((time) => time > current));
      cancel = scheduler.schedule(next - current, refresh);
    };
    cancel = scheduler.schedule(0, refresh);
    const stopWatching = watchPageReturns(refresh);
    return (): void => {
      cancel();
      stopWatching();
    };
  }, [lessons, scheduler]);
  return now;
}

export function useLeadLesson(lessons: readonly CalendarItem[], now: number): CalendarItem | undefined {
  const [leadId, setLeadId] = useState<string | null>(null);
  const previous = lessons.find((lesson) => lesson.id === leadId);
  const phase = previous === undefined ? null : phaseOf(previous, now);
  const lead =
    phase === 'live' || phase === 'window'
      ? previous
      : (lessons.find((lesson) => lesson.status === 'live') ??
        lessons.find((lesson) => ['before', 'window'].includes(phaseOf(lesson, now))));
  if ((lead?.id ?? null) !== leadId) {
    setLeadId(lead?.id ?? null);
  }
  return lead;
}

export function LeadLesson({
  lesson,
  me,
  now,
}: {
  readonly lesson: CalendarItem;
  readonly me: Me;
  readonly now: number;
}): ReactElement {
  const { t } = useTranslation();
  const details = useFocusAfterRemovedControl<HTMLAnchorElement>(pageHeading);
  const live = lesson.status === 'live';
  const phase = phaseOf(lesson, now);
  const available = phase === 'live' || phase === 'window';
  const [announcement, setAnnouncement] = useState({ live, available, text: '' });
  if (announcement.live !== live || announcement.available !== available) {
    setAnnouncement({
      live,
      available,
      text:
        live && !announcement.live
          ? t('lesson.status.live')
          : available && !announcement.available
            ? t('lesson.join')
            : announcement.text,
    });
  }
  const minutes = Math.max(0, Math.ceil((Date.parse(lesson.ends_at) - now) / 60_000));
  let original: string | undefined;
  if (me.role === 'student' && lesson.timezone !== me.timezone) {
    try {
      original =
        formatDateTime(lesson.starts_at, me.language, lesson.timezone) +
        ' – ' +
        formatDateTime(lesson.ends_at, me.language, lesson.timezone);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
    }
  }
  const time = formatClock(lesson.starts_at, me.language, me.timezone);
  const state = live
    ? minutes > 0
      ? t('homeworkPanels.minutesLeft', { count: minutes })
      : t('lesson.status.live')
    : Date.parse(lesson.starts_at) <= now
      ? t('homeworkPanels.startedAt', { time })
      : null;
  const label = audienceLabel(t, lesson.audience);
  return (
    <section aria-labelledby="lead-lesson-heading" className="rounded-lg border border-border bg-surface p-5">
      <h2 id="lead-lesson-heading" tabIndex={-1} className="text-small font-semibold text-accent-text outline-none">
        {t(live ? 'homeworkPanels.lessonNow' : 'homeworkPanels.nextLesson')}
      </h2>
      <div className="mt-2 flex flex-col gap-2 tablet:flex-row tablet:items-center tablet:justify-between tablet:gap-5">
        <Link
          to={`/lessons/${encodeURIComponent(lesson.id)}`}
          ref={details}
          data-part="lesson-summary"
          className="tablet:-mx-3 flex min-w-0 items-center gap-3 rounded-action px-3 py-2.5 hover:bg-hover"
        >
          <Avatar
            name={lesson.audience.label_kind === null ? label : ''}
            avatarId={null}
            colour={lesson.audience.colour}
            size="large"
          />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="tabular text-strong">
              {t('lesson.timeRange', { start: time, end: formatClock(lesson.ends_at, me.language, me.timezone) })}
            </p>
            <p className="text-heading">
              <bdi>{label}</bdi>
            </p>
            <p className="text-small text-text-muted">
              <bdi>{lesson.title}</bdi>
            </p>
            <LessonMovedWord moved={lesson.moved} />
            {state === null ? null : (
              <p className={live ? 'text-small text-live' : 'text-small text-text-muted'}>{state}</p>
            )}
          </div>
        </Link>
        <JoinControl key={lesson.id} lesson={{ ...lesson, room_open: live }} me={me} showsOpensAt emphasis="filled" />
      </div>
      {original !== undefined ? (
        <details className="text-small text-text-muted">
          <summary className="cursor-pointer rounded-action px-3 py-3 hover:bg-hover">
            {t('homeworkPanels.localLesson')} · {me.timezone}
          </summary>
          <p className="px-3">
            {t('homeworkPanels.sourceLesson')} ({lesson.timezone}) · {original}
          </p>
        </details>
      ) : null}
      <p role="status" data-part="lesson-status" className="sr-only">
        {announcement.text}
      </p>
    </section>
  );
}
