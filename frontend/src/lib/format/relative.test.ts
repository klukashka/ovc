import { expect, test } from 'vitest';

import type { Language } from '../i18n/languages.ts';
import { calendarDayHint } from './relative.ts';

interface DayCase {
  readonly name: string;
  readonly now: string;
  readonly instant: string;
  readonly timeZone: string;
  readonly ru: string;
  readonly en: string;
}

const cases: readonly DayCase[] = [
  {
    name: 'thirty hours ahead across two local dates is the day after tomorrow',
    now: '2026-11-01T20:00:00Z',
    instant: '2026-11-03T02:00:00Z',
    timeZone: 'Europe/Moscow',
    ru: 'послезавтра',
    en: 'in 2 days',
  },
  {
    name: 'a later hour of the same local date is today',
    now: '2026-11-01T00:00:00Z',
    instant: '2026-11-01T20:00:00Z',
    timeZone: 'Europe/Moscow',
    ru: 'сегодня',
    en: 'today',
  },
  {
    name: 'the previous local date is yesterday',
    now: '2026-11-01T00:00:00Z',
    instant: '2026-10-31T20:00:00Z',
    timeZone: 'Europe/Moscow',
    ru: 'вчера',
    en: 'yesterday',
  },
  {
    name: 'a deadline across a month and a year boundary',
    now: '2026-12-31T20:00:00Z',
    instant: '2027-01-01T00:00:00Z',
    timeZone: 'Europe/Moscow',
    ru: 'завтра',
    en: 'tomorrow',
  },
  {
    name: 'a 23-hour day still counts one calendar day',
    now: '2026-03-08T05:00:00Z',
    instant: '2026-03-09T04:00:00Z',
    timeZone: 'America/New_York',
    ru: 'завтра',
    en: 'tomorrow',
  },
  {
    name: 'a 25-hour day still counts one calendar day',
    now: '2026-11-01T04:00:00Z',
    instant: '2026-11-02T05:00:00Z',
    timeZone: 'America/New_York',
    ru: 'завтра',
    en: 'tomorrow',
  },
  {
    name: 'the same instant counts different days in Moscow and New York: Moscow',
    now: '2026-11-01T20:00:00Z',
    instant: '2026-11-01T22:00:00Z',
    timeZone: 'Europe/Moscow',
    ru: 'завтра',
    en: 'tomorrow',
  },
  {
    name: 'the same instant counts different days in Moscow and New York: New York',
    now: '2026-11-01T20:00:00Z',
    instant: '2026-11-01T22:00:00Z',
    timeZone: 'America/New_York',
    ru: 'сегодня',
    en: 'today',
  },
];

test.each(
  cases.flatMap((item): readonly (DayCase & { readonly language: Language; readonly expected: string })[] => [
    { ...item, language: 'ru', expected: item.ru },
    { ...item, language: 'en', expected: item.en },
  ]),
)('$name ($language)', ({ instant, now, timeZone, language, expected }): void => {
  const clock = Date.parse(now);

  const hint = calendarDayHint(instant, language, timeZone, clock);

  expect(hint).toBe(expected);
});
