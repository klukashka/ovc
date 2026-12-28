import { type ReactElement, useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { paletteDotClass } from '../../components/ui/palette.ts';
import { CalendarIcon, ChevronRightIcon } from '../../components/ui/icons.tsx';
import { pageHeading, useFocusAfterRemovedControl, useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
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
  const remaining = lessons.filter((lesson) => lesson.id !== leadId);
  const focusedLesson = useRef<HTMLLIElement | null>(null);
  useLayoutEffect(() => {
    function track(event: FocusEvent): void {
      focusedLesson.current =
        event.target instanceof Element && list.current?.contains(event.target) === true
          ? event.target.closest<HTMLLIElement>('li[data-row]')
          : null;
    }
    document.addEventListener('focusin', track);
    return (): void => {
      document.removeEventListener('focusin', track);
    };
  }, []);
  useLayoutEffect(() => {
    const row = focusedLesson.current;
    if (row !== null && !row.isConnected && row.dataset.row === leadId && document.activeElement === document.body) {
      pageHeading()?.focus();
    }
  }, [leadId]);
  useFocusAfterRemovedRow(
    list,
    remaining.map((item) => item.id),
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
              : 'inline-flex min-h-11 items-center gap-2 rounded-action px-3 text-small text-accent-text hover:bg-hover'
          }
        >
          <CalendarIcon />
          {t('section.schedule')}
        </Link>
      </div>
      {lessons.length === 0 ? (
        <p>{t('homeworkPanels.noLessons')}</p>
      ) : remaining.length === 0 ? (
        <p className="text-small text-text-muted">{t('homeworkPanels.noMoreLessons')}</p>
      ) : (
        <ul data-agenda="" ref={list} aria-labelledby={headingId} className="flex flex-col gap-2">
          {remaining.map((item) => (
            <li key={item.id} data-row={item.id} className="rounded-lg border border-border px-2 py-1">
              <Link
                to={`/lessons/${encodeURIComponent(item.id)}`}
                className="flex min-h-11 items-center gap-3 rounded-action px-3 py-2.5 hover:bg-hover focus-visible:-outline-offset-2"
              >
                <span className="shrink-0 tabular text-small font-semibold">
                  {formatClock(item.starts_at, me.language, me.timezone)}
                </span>
                {item.audience.colour === null ? null : (
                  <span
                    aria-hidden="true"
                    className={`w-1 shrink-0 self-stretch rounded-full ${paletteDotClass[item.audience.colour]}`}
                  />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1 [overflow-wrap:anywhere]">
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
                <ChevronRightIcon />
              </Link>

              <JoinControl
                key={item.id}
                lesson={{ ...item, room_open: item.status === 'live' }}
                me={me}
                showsOpensAt={false}
                emphasis="quiet"
              />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
