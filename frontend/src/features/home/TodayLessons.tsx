import { type ReactElement, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { CalendarIcon } from '../../components/ui/icons.tsx';
import { useFocusAfterRemovedControl, useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import type { Me } from '../../lib/api/session.ts';
import type { CalendarItem } from '../schedule/api.ts';
import { formatClock } from '../schedule/calendarFormat.ts';
import { JoinControl } from '../schedule/JoinControl.tsx';
import { LessonMovedWord, LessonStatusWord, audienceLabel } from '../schedule/LessonParts.tsx';

export function TodayLessons({
  me,
  lessons,
  leadId,
}: {
  readonly me: Me;
  readonly lessons: readonly CalendarItem[];
  readonly leadId: string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const schedule = useFocusAfterRemovedControl<HTMLAnchorElement>(() => document.querySelector<HTMLElement>('main h1'));
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    list,
    lessons.map((item) => item.id),
    ':scope > a',
    heading,
  );
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 ref={heading} id={headingId} tabIndex={-1} className="text-heading outline-none">
          {t('homeworkPanels.agenda')}
        </h2>
        <Link
          ref={schedule}
          to="/schedule"
          aria-label={t('homeworkPanels.openSchedule')}
          className={
            lessons.length === 0
              ? actionClass
              : 'inline-flex min-h-11 items-center text-small text-text-muted hover:text-text'
          }
        >
          {lessons.length === 0 ? <CalendarIcon /> : null}
          {t('section.schedule')}
        </Link>
      </div>
      {lessons.length === 0 ? (
        <p>{t('homeworkPanels.noLessons')}</p>
      ) : (
        <ul ref={list} aria-labelledby={headingId} className="divide-y divide-border">
          {lessons.map((item) => (
            <li key={item.id} data-row={item.id} className="py-2">
              <Link
                to={`/lessons/${encodeURIComponent(item.id)}`}
                className="-mx-3 flex min-h-11 gap-3 rounded-sm px-3 py-1 hover:bg-hover focus-visible:-outline-offset-2"
              >
                <span className="shrink-0 tabular text-small font-semibold">
                  {formatClock(item.starts_at, me.language, me.timezone)}
                </span>
                <span className="flex min-w-0 flex-col gap-1 [overflow-wrap:anywhere]">
                  <bdi className="text-strong">{audienceLabel(t, item.audience)}</bdi>
                  <bdi className={item.status === 'cancelled' ? 'text-small line-through' : 'text-small'}>
                    {item.title}
                  </bdi>
                  <span className="text-small text-text-muted">
                    {t('homeworkPanels.duration', {
                      count: Math.round((Date.parse(item.ends_at) - Date.parse(item.starts_at)) / 60_000),
                    })}
                  </span>
                  <LessonStatusWord lesson={item} />
                  <LessonMovedWord moved={item.moved} />
                </span>
              </Link>
              {item.id === leadId ? null : (
                <JoinControl
                  key={item.id}
                  lesson={{ ...item, room_open: item.status === 'live' }}
                  me={me}
                  showsOpensAt={false}
                  emphasis="quiet"
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
