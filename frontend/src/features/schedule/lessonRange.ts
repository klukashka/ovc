import {
  addDays,
  daysBetween,
  type LocalDate,
  localTimeOf,
  localDateOf,
  localMinutesOf,
  localInstant,
} from '../../lib/time/localDates.ts';
import { lessonDurationLimits } from './api.ts';
import { dayMinutes } from './calendarTime.ts';

export interface SelectedSlot {
  readonly date: LocalDate;
  readonly start: string;
  readonly durationMinutes: number;
}

export type RangeGesture = 'select' | 'move' | 'start' | 'end';

export function clockMinutes(time: string): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function relativeMinute(origin: LocalDate, slot: SelectedSlot): number {
  return daysBetween(origin, slot.date) * dayMinutes + clockMinutes(slot.start);
}

export function atMinute(origin: LocalDate, minute: number): Pick<SelectedSlot, 'date' | 'start'> {
  const offset = Math.floor(minute / dayMinutes);
  return { date: addDays(origin, offset), start: localTimeOf(minute - offset * dayMinutes) };
}

function bounded(minutes: number): number {
  return Math.max(lessonDurationLimits.minimum, Math.min(lessonDurationLimits.maximum, minutes));
}

const minuteMs = 60_000;

function instant(origin: LocalDate, minute: number, zone: string): number {
  const point = atMinute(origin, minute);
  return localInstant(point.date, clockMinutes(point.start), zone);
}

function position(origin: LocalDate, timestamp: number, zone: string): number {
  return daysBetween(origin, localDateOf(timestamp, zone)) * dayMinutes + localMinutesOf(timestamp, zone);
}

export function endMinute(origin: LocalDate, slot: SelectedSlot, zone: string): number {
  const start = localInstant(slot.date, clockMinutes(slot.start), zone);
  return position(origin, start + slot.durationMinutes * minuteMs, zone);
}

export function draggedSlot(
  origin: LocalDate,
  slot: SelectedSlot,
  gesture: RangeGesture,
  anchor: number,
  cursor: number,
  zone: string,
): SelectedSlot {
  const start = relativeMinute(origin, slot);
  if (gesture === 'move') {
    return { ...atMinute(origin, start + cursor - anchor), durationMinutes: slot.durationMinutes };
  }
  const pointer = instant(origin, cursor, zone);
  const first = instant(origin, start, zone);
  if (gesture === 'start' || (gesture === 'select' && cursor < anchor)) {
    const end = gesture === 'start' ? first + slot.durationMinutes * minuteMs : instant(origin, anchor, zone);
    const durationMinutes = bounded((end - pointer) / minuteMs);
    const canonical = position(origin, end - durationMinutes * minuteMs, zone);
    const elapsed = (end - instant(origin, canonical, zone)) / minuteMs;
    if (bounded(elapsed) !== elapsed || elapsed % lessonDurationLimits.step !== 0) return slot;
    return { ...atMinute(origin, canonical), durationMinutes: elapsed };
  }
  return { ...slot, durationMinutes: bounded((pointer - first) / minuteMs) };
}
