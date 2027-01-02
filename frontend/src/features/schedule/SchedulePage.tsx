import { keepPreviousData, useQuery } from '@tanstack/react-query';
import {
  lazy,
  Suspense,
  type FocusEvent,
  type ReactElement,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';

import { useDebouncedValue, useLocalToday, useScheduler } from '../../app/clock.ts';
import { phoneLayoutQuery, useMediaQuery } from '../../app/context.ts';
import { ConfirmationPrompt } from '../../components/ui/ConfirmationPrompt.tsx';
import { SelectChevron, quietButtonClass, selectClass } from '../../components/ui/Form.tsx';
import { ChevronLeftIcon, ChevronRightIcon, PlusIcon } from '../../components/ui/icons.tsx';
import { useOpenFormRoute, useReturnFocus } from '../../components/ui/formRoute.ts';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { pageHeading } from '../../components/ui/liveRows.ts';
import {
  DelayedLoading,
  LoadFailed,
  RefetchFailed,
  TextsLoadingPage,
  focusIsLost,
  focusHeadingIfLost,
  loadingDelayMilliseconds,
} from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { SegmentedControl } from '../../components/ui/Tabs.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { type Me, useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { fetchMyTutors, myTutorsKey } from '../tutors/api.ts';
import { Agenda } from './Agenda.tsx';
import { type Calendar, calendarRangeKey, fetchCalendar } from './api.ts';
import { formatRangeTitle } from './calendarFormat.ts';
import { type LocalDate, isLocalDate } from '../../lib/time/localDates.ts';
import {
  type CalendarRange,
  type CalendarView,
  calendarViewOf,
  calendarViews,
  rangeOf,
  shifted,
  weekLong,
} from './calendarTime.ts';

import { LessonFocusContext } from './LessonParts.tsx';
import { MonthGrid } from './MonthGrid.tsx';
import { type LessonPrefill, newLessonAddress, nextFullHour } from './newLesson.ts';
import { QuickCreateLesson, QuickCreateTexts } from './QuickCreateLesson.tsx';
import { useLessonScheduled } from './ScheduleLessonAction.tsx';
import { schedulePageTextLoaders } from './schedulePageTexts.ts';
import { defaultDurationMinutes } from './lessonCreate.ts';
import type { SelectedSlot } from './lessonRange.ts';
import type { SlotChosen } from './useRangeDrag.ts';
import { WeekGrid } from './WeekGrid.tsx';

const tabletQuery = '(min-width: 768px)';
const timeGridQuery = '(min-width: 1024px) and (pointer: fine)';

function TutorFilter({
  tutor,
  onChange,
}: {
  readonly tutor: string | null;
  readonly onChange: (tutor: string | null) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const selectId = useId();
  const account = useSignedInAccount();
  const { data: tutors } = useQuery({ queryKey: myTutorsKey, queryFn: () => fetchMyTutors(client), retry: false });
  if (tutors === undefined) {
    return null;
  }
  const oneTutor = tutors.length === 1;
  if (oneTutor && tutor === null) {
    return (
      <p className="text-small text-text-muted">
        <bdi>{tutors[0]?.tutor.name}</bdi> · {account.timezone}
      </p>
    );
  }
  return (
    <div className="flex w-full flex-col gap-1 tablet:w-auto">
      <label htmlFor={selectId} className="text-label">
        {t('schedulePage.tutorFilter')}
      </label>
      <div className="relative w-full tablet:w-64 tablet:max-w-full">
        <select
          id={selectId}
          value={tutor ?? ''}
          onChange={(event) => {
            const next = event.currentTarget.value || null;
            if (next === null && oneTutor && document.activeElement === event.currentTarget) pageHeading()?.focus();
            onChange(next);
          }}
          className={selectClass}
        >
          <option value="">{t('schedulePage.allTutors')}</option>
          {tutors.map((relationship) => (
            <option key={relationship.relationship_id} value={relationship.relationship_id}>
              {relationship.tutor.name}
            </option>
          ))}
        </select>
        <SelectChevron />
      </div>
    </div>
  );
}

function controlName(element: Element): string | null {
  return element instanceof HTMLButtonElement ? (element.getAttribute('aria-label') ?? element.textContent) : null;
}

function Toolbar({
  range,
  me,
  today,
  onView,
  onDate,
}: {
  readonly range: CalendarRange;
  readonly me: Me;
  readonly today: LocalDate;
  readonly onView: (view: CalendarView) => void;
  readonly onDate: (date: LocalDate) => void;
}): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(phoneLayoutQuery);
  const week = weekLong(range.view);
  const toolbar = useRef<HTMLDivElement>(null);
  const focusedControl = useRef<string | null>(null);
  const rememberFocus = (event: FocusEvent<HTMLButtonElement>): void => {
    focusedControl.current = controlName(event.currentTarget);
  };

  useLayoutEffect(() => {
    const name = focusedControl.current;
    if (name === null || !focusIsLost()) {
      return;
    }
    const buttons = toolbar.current?.querySelectorAll('button') ?? [];
    [...buttons].find((button) => controlName(button) === name)?.focus();
  }, [phone]);

  const views = (
    <div key="views" className="w-full tablet:w-auto">
      <SegmentedControl
        name={{ label: t('schedulePage.views') }}
        chosen={range.view}
        onChoose={onView}
        onSegmentFocus={rememberFocus}
        segments={calendarViews.map((view) => ({ value: view, label: t(`schedulePage.${view}`) }))}
      />
    </div>
  );
  const moves = (
    <div key="moves" className="inline-flex gap-1 tablet:gap-3">
      <button
        type="button"
        onClick={() => {
          onDate(today);
        }}
        onFocus={rememberFocus}
        className={quietButtonClass}
      >
        {t('schedulePage.today')}
      </button>
      <div className="inline-flex gap-1">
        <button
          type="button"
          data-hint=""
          aria-label={t(week ? 'schedulePage.previousWeek' : 'schedulePage.previousMonth')}
          onClick={() => {
            onDate(shifted(range.view, range.anchor, -1));
          }}
          onFocus={rememberFocus}
          className={`${quietButtonClass} w-11 px-0`}
        >
          <ChevronLeftIcon />
        </button>
        <button
          type="button"
          data-hint=""
          aria-label={t(week ? 'schedulePage.nextWeek' : 'schedulePage.nextMonth')}
          onClick={() => {
            onDate(shifted(range.view, range.anchor, 1));
          }}
          onFocus={rememberFocus}
          className={`${quietButtonClass} w-11 px-0`}
        >
          <ChevronRightIcon />
        </button>
      </div>
    </div>
  );
  const heading = (
    <h2 key="heading" className="text-heading">
      {formatRangeTitle(range, me.language)}
    </h2>
  );
  return (
    <div
      ref={toolbar}
      role="group"
      aria-label={t('schedulePage.toolbar')}
      className="flex flex-wrap items-center gap-3"
    >
      {phone ? [views, moves, heading] : [moves, heading, views]}
    </div>
  );
}

const LessonCard = lazy(async () => ({ default: (await import('./LessonPage.tsx')).LessonCard }));
export function CalendarBody({
  onLesson,
  calendar,
  range,
  me,
  today,
  onSlot,
  selected,
}: {
  readonly onLesson?: ((link: HTMLAnchorElement) => void) | undefined;
  readonly calendar: Calendar;
  readonly range: CalendarRange;
  readonly me: Me;
  readonly today: LocalDate;
  readonly onSlot: SlotChosen | null;
  readonly selected?: SelectedSlot | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const wide = useMediaQuery(tabletQuery);
  const timeGrid = useMediaQuery(timeGridQuery);
  const shared = { range, items: calendar.items, timeZone: me.timezone, language: me.language, today };
  const layout =
    range.view === 'month' ? (wide ? 'month' : 'list') : range.view === 'week' && timeGrid ? 'grid' : 'list';
  const container = useRef<HTMLDivElement>(null);
  const focusedLesson = useRef<string | null>(null);

  useEffect(() => {
    const lesson = focusedLesson.current;
    if (lesson === null || !focusIsLost()) {
      return;
    }
    const links = container.current?.querySelectorAll<HTMLElement>('a[data-lesson-id]') ?? [];
    [...links].find((link) => link.dataset.lessonId === lesson)?.focus();
  }, [layout]);

  return (
    <LessonFocusContext
      value={(lesson) => {
        focusedLesson.current = lesson;
      }}
    >
      <div
        ref={container}
        className="flex flex-col gap-6"
        onClickCapture={(event) => {
          if (
            !onLesson ||
            event.button !== 0 ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey ||
            event.defaultPrevented ||
            !(event.target instanceof Element)
          )
            return;
          const link = event.target.closest('a[data-lesson-id]');
          if (link instanceof HTMLAnchorElement) {
            event.preventDefault();
            onLesson(link);
          }
        }}
      >
        {calendar.truncated ? <p className="text-small text-text-muted">{t('schedulePage.truncated')}</p> : null}
        {layout === 'grid' ? (
          <WeekGrid onJump={onLesson} {...shared} onSlot={onSlot} selected={selected} />
        ) : layout === 'month' ? (
          <MonthGrid {...shared} />
        ) : (
          <Agenda {...shared} />
        )}
      </div>
    </LessonFocusContext>
  );
}

function shownRange(requested: CalendarRange, fetched: CalendarRange): CalendarRange {
  return requested.from === fetched.from && requested.to === fetched.to ? requested : fetched;
}

interface ShownCalendar {
  readonly range: CalendarRange;
  readonly calendar: Calendar;
}

const scheduleNewLessonOpener = 'schedule-new-lesson';

export function SchedulePage(): ReactElement {
  const texts = useFeatureTexts('schedulePage', schedulePageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="fluid" />;
  }
  return <ScheduleContent />;
}

function ScheduleContent(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const client = useApiClient();
  const scheduler = useScheduler();
  const [params, setParams] = useSearchParams();
  const phone = useMediaQuery(phoneLayoutQuery);
  const openNewLesson = useOpenFormRoute(me.id);
  const scheduled = useLessonScheduled();
  const [announcement, setAnnouncement] = useState(scheduled !== null);
  const [textsReady, setTextsReady] = useState<boolean | null>(null);
  const [quick, setQuick] = useState<{
    readonly folded: boolean;
    readonly slot: SelectedSlot;
    readonly element: HTMLElement;
  } | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const opener = useRef<HTMLAnchorElement>(null);
  function showLesson(link: HTMLAnchorElement): void {
    opener.current = link;
    setCard(link.dataset.lessonId ?? null);
  }
  const newLessonButton = useRef<HTMLButtonElement>(null);
  const today = useLocalToday(me.timezone);
  const requestedDate = params.get('date');
  const [undatedAnchor, setUndatedAnchor] = useState({ requestedDate, day: today });
  if (undatedAnchor.requestedDate !== requestedDate) {
    setUndatedAnchor({ requestedDate, day: today });
  }
  const view = calendarViewOf(params.get('view'));
  const anchor = isLocalDate(requestedDate) ? requestedDate : undatedAnchor.day;
  const tutor = me.role === 'student' ? params.get('tutor') : null;
  const range = useMemo(() => rangeOf(view, anchor, me.timezone), [view, anchor, me.timezone]);
  const rangeKey = calendarRangeKey(range, tutor);
  const query = useQuery({
    queryKey: rangeKey,
    queryFn: async (): Promise<ShownCalendar> => ({ range, calendar: await fetchCalendar(client, range, tutor) }),
    placeholderData: keepPreviousData,
    retry: false,
  });
  const awaitedRange = query.isPlaceholderData ? JSON.stringify(rangeKey) : null;
  const longAwaitedRange = useDebouncedValue(awaitedRange, loadingDelayMilliseconds);
  const stillLoading = awaitedRange !== null && longAwaitedRange === awaitedRange;
  const tutorCanSchedule = me.role === 'tutor' && me.state === 'active';
  useReturnFocus(scheduleNewLessonOpener, newLessonButton, tutorCanSchedule);

  function changed(name: string, value: string | null): void {
    setParams((current) => {
      const next = new URLSearchParams(current);
      if (value === null) {
        next.delete(name);
      } else {
        next.set(name, value);
      }
      return next;
    });
  }

  function openDialog(prefill: LessonPrefill): void {
    openNewLesson(newLessonAddress(prefill.date), scheduleNewLessonOpener, prefill);
  }

  const newLesson = tutorCanSchedule ? (
    <button
      ref={newLessonButton}
      disabled={phone && textsReady === null}
      type="button"
      onClick={() => {
        if (quick !== null) {
          setQuick({ ...quick, folded: false });
          return;
        }
        const prefill = nextFullHour(scheduler.wallClock(), me.timezone);
        const element = newLessonButton.current;
        if (phone && textsReady && element) {
          setAnnouncement(false);
          setQuick({ element, folded: false, slot: { ...prefill, durationMinutes: defaultDurationMinutes } });
          return;
        }
        openDialog(prefill);
      }}
      aria-label={t('schedulePage.newLesson')}
      title={t('schedulePage.newLesson')}
      className="grid size-11 place-items-center rounded-full bg-accent text-on-accent hover:bg-accent-hover"
    >
      <PlusIcon size={22} />
    </button>
  ) : undefined;

  return (
    <Page width="fluid" action={newLesson}>
      {card !== null && me.role === 'tutor' ? (
        <Suspense fallback={<DelayedLoading />}>
          <LessonCard
            key={card}
            id={card}
            me={me}
            opener={opener}
            close={() => {
              setCard(null);
              requestAnimationFrame(() => {
                if (opener.current?.isConnected) opener.current.focus();
                else focusHeadingIfLost();
              });
            }}
          />
        </Suspense>
      ) : null}
      {tutorCanSchedule ? <QuickCreateTexts onReady={setTextsReady} /> : null}
      {quick === null ? null : (
        <QuickCreateLesson
          folded={quick.folded}
          onFold={() => {
            setQuick((current) => (current ? { ...current, folded: true } : null));
          }}
          onRange={(slot) => {
            setQuick((current) => (current ? { ...current, slot } : null));
          }}
          slot={quick.slot}
          anchor={quick.element}
          returnFocus={newLessonButton}
          onClose={(): void => {
            setQuick(null);
          }}
          onCreated={(): void => {
            setQuick(null);
            setAnnouncement(true);
          }}
          onDuration={(durationMinutes): void => {
            setQuick((current): typeof current =>
              current === null ? null : { ...current, slot: { ...current.slot, durationMinutes } },
            );
          }}
        />
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Toolbar
          range={range}
          me={me}
          today={today}
          onView={(chosen) => {
            changed('view', chosen);
          }}
          onDate={(date) => {
            changed('date', date);
          }}
        />
        {me.role === 'student' ? (
          <TutorFilter
            tutor={tutor}
            onChange={(chosen) => {
              changed('tutor', chosen);
            }}
          />
        ) : tutorCanSchedule ? null : (
          <ConfirmationPrompt reason="schedule" />
        )}
      </div>
      <LiveNotice message={announcement ? t('schedule.scheduled') : null} />
      {query.data === undefined ? null : query.isError ? (
        <RefetchFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : null}
      {query.isPending ? (
        <DelayedLoading />
      ) : query.data === undefined ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : (
        <div className="flex flex-col gap-3">
          <LiveNotice message={stillLoading ? t('session.loading') : null} />
          <div aria-busy={query.isPlaceholderData} className="transition-opacity aria-busy:opacity-60">
            <CalendarBody
              onLesson={me.role === 'tutor' && !query.isPlaceholderData ? showLesson : undefined}
              calendar={query.data.calendar}
              range={shownRange(range, query.data.range)}
              me={me}
              today={today}
              selected={quick?.slot}
              onSlot={
                tutorCanSchedule && textsReady
                  ? (slot, element): void => {
                      setAnnouncement(false);
                      setQuick({
                        slot,
                        element,
                        folded: false,
                      });
                    }
                  : null
              }
            />
          </div>
        </div>
      )}
    </Page>
  );
}
