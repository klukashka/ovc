import { type ReactElement, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useScheduler, watchPageReturns } from '../../app/clock.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import type { Me } from '../../lib/api/session.ts';
import type { CalendarItem } from '../schedule/api.ts';
import { formatClock } from '../schedule/calendarFormat.ts';
import { JoinControl } from '../schedule/JoinControl.tsx';
import { audienceLabel } from '../schedule/LessonParts.tsx';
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

function isLive(lesson: CalendarItem): boolean {
  return lesson.status === 'live';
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
  const live = isLive(lesson);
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
  const time = formatClock(lesson.starts_at, me.language, me.timezone);
  const state = live
    ? minutes > 0
      ? t('homeworkPanels.minutesLeft', { count: minutes })
      : t('lesson.status.live')
    : t(Date.parse(lesson.starts_at) <= now ? 'homeworkPanels.startedAt' : 'homeworkPanels.startsAt', { time });
  const label = audienceLabel(t, lesson.audience);
  return (
    <section aria-labelledby="lead-lesson-heading" className="rounded-lg border border-border bg-surface p-5">
      <div data-part="lesson-summary" className="flex flex-wrap items-center gap-4">
        <Avatar
          name={lesson.audience.label_kind === null ? label : ''}
          avatarId={null}
          colour={lesson.audience.colour}
          size="large"
        />
        <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          <h2 id="lead-lesson-heading" tabIndex={-1} className="text-small font-medium text-text-muted outline-none">
            {t(live ? 'homeworkPanels.lessonNow' : 'homeworkPanels.nextLesson')}
          </h2>
          <p className="text-heading">
            <bdi>{label}</bdi>
          </p>
          <p className="text-small text-text-muted">
            <bdi>{lesson.title}</bdi>
          </p>
          <p className="tabular text-small text-text-muted">
            {t('lesson.timeRange', { start: time, end: formatClock(lesson.ends_at, me.language, me.timezone) })}
          </p>
          <p className={live ? 'text-small text-live' : 'text-small text-text-muted'}>{state}</p>
        </div>
      </div>
      <JoinControl key={lesson.id} lesson={{ ...lesson, room_open: live }} me={me} showsOpensAt emphasis="filled" />
      <p role="status" data-part="lesson-status" className="sr-only">
        {announcement.text}
      </p>
    </section>
  );
}
