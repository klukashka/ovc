import { type ReactElement, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentMinute, useScheduler } from '../../app/clock.ts';

import type { Language } from '../../lib/i18n/resources.ts';
import type { CalendarItem } from './api.ts';
import { formatGridDay, formatLongDay } from './calendarFormat.ts';
import { type LocalDate, localDateOf, localMinutesOf, localTimeOf } from '../../lib/time/localDates.ts';
import { type CalendarRange, dayMinutes, daySegments } from './calendarTime.ts';
import { type BlockLayout, LessonBlock } from './LessonParts.tsx';

import { type SelectedSlot, endMinute, relativeMinute } from './lessonRange.ts';
import { type SlotChosen, useRangeDrag } from './useRangeDrag.ts';

const slotMinutes = 30;
const hours = Array.from({ length: 24 }, (_, hour) => hour);
const slots = Array.from({ length: dayMinutes / slotMinutes }, (_, index) => index * slotMinutes);
const firstShownHour = 8;
const openingLeadHours = 1;
const shortBlockMinutes = 45;
const fullBlockMinutes = 60;
const minimumBlockMinutes = 30;
const minimumLanePixels = 64;
const hourPixels = 84;
const hourLabelPixels = 18;
const nowLabelPixels = 20;
const labelGapPixels = 2;

function hourCoveredByNow(minutes: number): number | null {
  const minutesPerPixel = 60 / hourPixels;
  const reachAbove = (nowLabelPixels / 2 + labelGapPixels) * minutesPerPixel;
  const reachBelow = (nowLabelPixels / 2 + hourLabelPixels + labelGapPixels) * minutesPerPixel;
  const hour = Math.round(minutes / 60);
  const offset = minutes - hour * 60;
  if (hour >= hours.length || offset <= -reachAbove || offset >= reachBelow) {
    return null;
  }
  return hour;
}

export function openingHour(
  range: CalendarRange,
  items: readonly CalendarItem[],
  timeZone: string,
  now: number,
): number {
  if (range.days.includes(localDateOf(now, timeZone))) {
    return Math.max(0, localMinutesOf(now, timeZone) / 60 - openingLeadHours);
  }
  const ordered = [...items].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  const target = ordered.find((item) => Date.parse(item.ends_at) > now) ?? ordered[0];
  if (target === undefined) {
    return firstShownHour;
  }
  const startsAt = Date.parse(target.starts_at);
  if (!range.days.includes(localDateOf(startsAt, timeZone))) {
    return 0;
  }
  return Math.max(0, localMinutesOf(startsAt, timeZone) / 60 - openingLeadHours);
}

function blockLayoutOf(minutes: number): BlockLayout {
  if (minutes < shortBlockMinutes) {
    return 'compact';
  }
  return minutes < fullBlockMinutes ? 'short' : 'fill';
}

function percent(minutes: number): string {
  return `${String((minutes / dayMinutes) * 100)}%`;
}

function NowLine({
  now,
  days,
  timeZone,
}: {
  readonly now: number;
  readonly days: readonly LocalDate[];
  readonly timeZone: string;
}): ReactElement | null {
  const column = days.indexOf(localDateOf(now, timeZone));
  if (column === -1) {
    return null;
  }
  const minutes = localMinutesOf(now, timeZone);
  return (
    <div
      aria-hidden="true"
      data-part="now-line"
      className="pointer-events-none absolute inset-x-0 z-10 flex -translate-y-1/2 items-center"
      style={{ top: percent(minutes) }}
    >
      <span className="flex w-12 justify-end pr-0.5">
        <span data-part="now-time" className="rounded-full bg-live px-1 py-px text-label font-semibold text-bg">
          {localTimeOf(minutes)}
        </span>
      </span>
      <span data-part="now-track" className="relative h-0.5 flex-1">
        <span
          data-part="now-bar"
          className="absolute inset-y-0 bg-live"
          style={{ left: `${String((column / days.length) * 100)}%`, width: `${String(100 / days.length)}%` }}
        >
          <span className="absolute top-1/2 left-0 size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-live" />
        </span>
      </span>
    </div>
  );
}

function HourLabels({
  now,
  days,
  timeZone,
}: {
  readonly now: number;
  readonly days: readonly LocalDate[];
  readonly timeZone: string;
}): ReactElement {
  const covered = days.includes(localDateOf(now, timeZone)) ? hourCoveredByNow(localMinutesOf(now, timeZone)) : null;
  return (
    <div aria-hidden="true" className="flex flex-col">
      {hours.map((hour) => (
        <span
          key={hour}
          className={`h-21 pr-2 text-right text-label font-medium text-text-muted ${hour === covered ? 'invisible' : ''}`}
        >
          {localTimeOf(hour * 60)}
        </span>
      ))}
    </div>
  );
}

function HoursAndNowLine({
  days,
  timeZone,
}: {
  readonly days: readonly LocalDate[];
  readonly timeZone: string;
}): ReactElement {
  const now = useCurrentMinute();
  return (
    <>
      <NowLine now={now} days={days} timeZone={timeZone} />
      <HourLabels now={now} days={days} timeZone={timeZone} />
    </>
  );
}

function DayColumn({
  day,
  items,
  timeZone,
  language,
  onSlot,
  selected,
}: {
  readonly day: LocalDate;
  readonly items: readonly CalendarItem[];
  readonly timeZone: string;
  readonly language: Language;
  readonly onSlot: SlotChosen | null;
  readonly selected: SelectedSlot | undefined;
}): ReactElement {
  const start = selected ? relativeMinute(day, selected) : 0;
  const end = selected ? endMinute(day, selected, timeZone) : 0;
  const segments = daySegments(items, day, timeZone, minimumBlockMinutes);
  const lanes = Math.max(1, ...segments.map((segment) => segment.lanes));
  return (
    <div data-day={day} className="relative h-504 overflow-x-auto overflow-y-hidden border-l border-border">
      <h3 className="sr-only">{formatLongDay(day, language)}</h3>
      <div className="relative h-full" style={{ minWidth: `${String(lanes * minimumLanePixels)}px` }}>
        {onSlot === null
          ? null
          : slots.map((minutes) => (
              <button
                key={minutes}
                type="button"
                tabIndex={-1}
                aria-hidden="true"
                data-slot={`${day}T${localTimeOf(minutes)}`}
                className="block h-10.5 w-full touch-pan-y cursor-crosshair border-b border-border/50"
              />
            ))}
        {selected && start < dayMinutes && end > 0 ? (
          <div
            aria-hidden="true"
            data-part="selected-slot"
            className="absolute inset-x-0 z-10 cursor-grab touch-none rounded-md border-2 border-dashed border-accent bg-accent/10 px-1 text-small text-accent-text select-none"
            style={{
              top: percent(Math.max(start, 0)),
              height: percent(Math.max(5, Math.min(end, dayMinutes) - Math.max(0, start))),
            }}
          >
            {start >= 0 ? (
              <span data-edge="start" className="absolute -top-1.5 inset-x-0 flex h-3 cursor-ns-resize justify-center">
                <span className="pointer-events-none h-2 w-7 rounded-full border-2 border-accent bg-surface" />
              </span>
            ) : null}
            <span className="pointer-events-none block truncate">
              {selected.start}–{localTimeOf(end % dayMinutes)}
            </span>
            {end <= dayMinutes ? (
              <span
                data-edge="end"
                className="absolute -bottom-1.5 inset-x-0 flex h-3 cursor-ns-resize items-end justify-center"
              >
                <span className="pointer-events-none h-2 w-7 rounded-full border-2 border-accent bg-surface" />
              </span>
            ) : null}
          </div>
        ) : null}
        {segments.map((segment) => (
          <div
            key={segment.item.id}
            data-lesson={segment.item.id}
            className="absolute overflow-hidden px-0.5"
            style={{
              top: percent(segment.top),
              height: percent(segment.bottom - segment.top),
              left: `${String((segment.lane / segment.lanes) * 100)}%`,
              width: `${String(100 / segment.lanes)}%`,
            }}
          >
            <LessonBlock
              item={segment.item}
              language={language}
              timeZone={timeZone}
              layout={blockLayoutOf(segment.bottom - segment.top)}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function WeekGrid({
  range,
  items,
  timeZone,
  language,
  today,
  onSlot,
  selected,
  onJump,
}: {
  readonly onJump?: ((link: HTMLAnchorElement) => void) | undefined;
  readonly range: CalendarRange;
  readonly items: readonly CalendarItem[];
  readonly timeZone: string;
  readonly language: Language;
  readonly today: LocalDate;
  readonly onSlot: SlotChosen | null;
  readonly selected?: SelectedSlot | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const scheduler = useScheduler();
  const scroller = useRef<HTMLDivElement>(null);
  const minute = useCurrentMinute();
  const next = items
    .filter((item) => (item.status === 'live' || item.status === 'scheduled') && Date.parse(item.ends_at) > minute)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0];
  function jump(): void {
    const link = Array.from(scroller.current?.querySelectorAll<HTMLAnchorElement>('a[data-lesson-id]') ?? []).find(
      (el) => el.dataset.lessonId === next?.id,
    );
    link?.focus({ preventScroll: true });
    link?.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (link) onJump?.(link);
  }
  const openedWeek = useRef<LocalDate | null>(null);
  const weekStart = range.days[0] ?? null;
  const { handlers, preview } = useRangeDrag(range.days[0], selected, onSlot, timeZone);

  useLayoutEffect(() => {
    const element = scroller.current;
    if (element === null || openedWeek.current === weekStart) {
      return;
    }
    openedWeek.current = weekStart;
    element.scrollTop =
      (element.scrollHeight / hours.length) * openingHour(range, items, timeZone, scheduler.wallClock());
  }, [weekStart, range, items, timeZone, scheduler]);

  return (
    <section aria-label={t('schedulePage.weekGrid')} className="flex flex-col">
      {next === undefined ? null : (
        <button
          type="button"
          onClick={jump}
          className="min-h-11 self-end rounded-full px-3 text-small text-accent-text hover:bg-hover"
        >
          {t('schedulePage.jump')}
        </button>
      )}
      <ol className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] border-b border-border">
        <li aria-hidden="true" />
        {range.days.map((day) => (
          <li
            key={day}
            aria-current={day === today ? 'date' : undefined}
            className={`truncate px-1 py-2 text-center text-small ${day === today ? 'text-strong text-accent-text' : 'text-text-muted'}`}
          >
            {formatGridDay(day, language)}
          </li>
        ))}
      </ol>
      <div
        ref={scroller}
        data-part="hours"
        className="max-h-[36rem] overflow-y-auto desktop:max-h-[calc(100dvh-(--spacing(70)))]"
      >
        <div {...handlers} className="relative grid grid-cols-[3rem_repeat(7,minmax(0,1fr))] select-none bg-surface">
          <HoursAndNowLine days={range.days} timeZone={timeZone} />
          {range.days.map((day) => (
            <DayColumn
              key={day}
              day={day}
              items={items}
              timeZone={timeZone}
              language={language}
              onSlot={onSlot}
              selected={preview ?? selected}
            />
          ))}
        </div>
      </div>
    </section>
  );
}
