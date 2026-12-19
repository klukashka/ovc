import { act, cleanup, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider, createMemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../../app/clock.ts';
import { type ManualScheduler, manualScheduler } from '../../lib/api/fakeTransport.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { LocalDate } from '../../lib/time/localDates.ts';
import type { CalendarItem } from './api.ts';
import { daySegments, rangeOf } from './calendarTime.ts';
import { schedulePageTexts as englishSchedulePageTexts } from './schedulePageTexts.en.ts';
import { schedulePageTexts as russianSchedulePageTexts } from './schedulePageTexts.ru.ts';
import { WeekGrid, openingHour } from './WeekGrid.tsx';

afterEach(() => {
  cleanup();
});

function lesson(id: string, title: string, startsAt: string, endsAt: string): CalendarItem {
  return {
    id,
    title,
    starts_at: startsAt,
    ends_at: endsAt,
    status: 'scheduled',
    took_place: false,
    moved: false,
    timezone: 'Europe/Berlin',
    audience: { kind: 'one_to_one', label: 'Анна', label_kind: null, colour: 'moss' },
    tutor: null,
  };
}

function shownWeek(): ReturnType<typeof rangeOf> {
  return rangeOf('week', '2026-10-21', 'Europe/Berlin');
}

async function showWeek(
  items: readonly CalendarItem[],
  scheduler: ManualScheduler = manualScheduler(),
  today: LocalDate = '2026-10-21',
  timeZone = 'Europe/Berlin',
): Promise<() => void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('en', 'translation', { schedulePage: englishSchedulePageTexts }, true, true);
  i18n.addResourceBundle('ru', 'translation', { schedulePage: russianSchedulePageTexts }, true, true);
  const range = rangeOf('week', today, timeZone);
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: <WeekGrid range={range} items={items} timeZone={timeZone} language="ru" today={today} onSlot={null} />,
      },
    ],
    { initialEntries: ['/schedule'] },
  );
  let unmount = (): void => undefined;
  await act(async () => {
    unmount = render(
      <SchedulerContext value={scheduler}>
        <I18nextProvider i18n={i18n}>
          <RouterProvider router={router} />
        </I18nextProvider>
      </SchedulerContext>,
    ).unmount;
    await Promise.resolve();
  });
  return unmount;
}

function schedulerAt(instant: string): ManualScheduler {
  const scheduler = manualScheduler();
  scheduler.suspend(Date.parse(instant));
  return scheduler;
}

function nowLine(): HTMLElement {
  const line = document.querySelector<HTMLElement>('[data-part="now-line"]');
  if (line === null) {
    throw new Error('the week shows no now-line');
  }
  return line;
}

function hourLabel(text: string): HTMLElement {
  const label = [...document.querySelectorAll<HTMLElement>('[data-part="hours"] span')].find(
    (span) => span.textContent === text && span.closest('[data-part="now-line"]') === null,
  );
  if (label === undefined) {
    throw new Error(`the hours column has no ${text} label`);
  }
  return label;
}

function hiddenHourLabels(): string[] {
  return [...document.querySelectorAll<HTMLElement>('[data-part="hours"] span')]
    .filter((span) => span.closest('[data-part="now-line"]') === null && span.classList.contains('invisible'))
    .map((span) => span.textContent);
}

function blockOf(title: string): HTMLElement {
  const link = screen.getByRole('link', { name: new RegExp(title) });
  const block = link.closest<HTMLElement>('[data-lesson]');
  if (block === null) {
    throw new Error(`${title} is not placed in the grid`);
  }
  return block;
}

describe('week grid', () => {
  test('the first hour after Cairo skips midnight starts at 01:00 and occupies one grid hour', async () => {
    const first = lesson('a', 'Первый урок', '2027-04-29T22:00:00Z', '2027-04-29T23:00:00Z');
    const day = '2027-04-30';
    const zone = 'Africa/Cairo';

    const segments = daySegments([first], day, zone, 30);
    await showWeek([first], manualScheduler(), day, zone);

    expect(segments).toMatchObject([{ top: 60, bottom: 120 }]);
    const block = blockOf('Первый урок');
    expect(block.closest('[data-day]')?.getAttribute('data-day')).toBe(day);
    expect(within(block).getByText('01:00–02:00')).toBeDefined();
    expect((parseFloat(block.style.top) / 100) * 24 * 84).toBeCloseTo(84);
    expect((parseFloat(block.style.height) / 100) * 24 * 84).toBeCloseTo(84);
  });

  test('an ordinary Cairo midnight still starts at the top of the grid', () => {
    const first = lesson('a', 'Первый урок', '2027-04-28T22:00:00Z', '2027-04-28T23:00:00Z');

    const segments = daySegments([first], '2027-04-29', 'Africa/Cairo', 30);

    expect(segments).toMatchObject([{ top: 0, bottom: 60 }]);
  });

  test('a lesson spanning the skipped midnight resumes at the first local minute of the new day', () => {
    const overnight = lesson('a', 'Ночной урок', '2027-04-29T21:30:00Z', '2027-04-29T23:00:00Z');

    const before = daySegments([overnight], '2027-04-29', 'Africa/Cairo', 30);
    const after = daySegments([overnight], '2027-04-30', 'Africa/Cairo', 30);

    expect(before).toMatchObject([{ top: 1410, bottom: 1440 }]);
    expect(after).toMatchObject([{ top: 60, bottom: 120 }]);
  });

  test('opens one hour before the current time in the week that contains today, whatever its lessons', () => {
    const early = lesson('e', 'Ранний урок', '2026-10-21T05:00:00Z', '2026-10-21T06:00:00Z');
    const late = lesson('l', 'Поздний урок', '2026-10-21T19:00:00Z', '2026-10-21T20:00:00Z');

    const hour = openingHour(shownWeek(), [late, early], 'Europe/Berlin', Date.parse('2026-10-21T10:30:00Z'));

    expect(hour).toBe(11.5);
  });

  test('opens one hour before the first lesson of a later week', () => {
    const early = lesson('e', 'Ранний урок', '2026-10-21T05:00:00Z', '2026-10-21T06:00:00Z');
    const late = lesson('l', 'Поздний урок', '2026-10-21T19:00:00Z', '2026-10-21T20:00:00Z');

    const hour = openingHour(shownWeek(), [late, early], 'Europe/Berlin', Date.parse('2026-10-12T10:00:00Z'));

    expect(hour).toBe(6);
  });

  test('opens one hour before the earliest lesson when every lesson of the week has ended', () => {
    const early = lesson('e', 'Ранний урок', '2026-10-19T05:30:00Z', '2026-10-19T06:30:00Z');
    const late = lesson('l', 'Поздний урок', '2026-10-21T19:00:00Z', '2026-10-21T20:00:00Z');

    const hour = openingHour(shownWeek(), [late, early], 'Europe/Berlin', Date.parse('2026-10-26T10:00:00Z'));

    expect(hour).toBe(6.5);
  });

  test('opens at 08:00 in a week without lessons, and at midnight for a lesson that starts the day before', () => {
    const overnight = lesson('o', 'Ночной урок', '2026-10-18T21:30:00Z', '2026-10-18T23:30:00Z');

    const empty = openingHour(shownWeek(), [], 'Europe/Berlin', Date.parse('2026-10-28T10:00:00Z'));
    const crossing = openingHour(shownWeek(), [overnight], 'Europe/Berlin', Date.parse('2026-10-18T10:00:00Z'));

    expect(empty).toBe(8);
    expect(crossing).toBe(0);
  });

  test("places lessons in the viewer's timezone across a daylight-saving change", async () => {
    const beforeChange = lesson('a', 'Перед переводом', '2026-10-24T16:00:00Z', '2026-10-24T17:00:00Z');
    const afterChange = lesson('b', 'После перевода', '2026-10-25T17:00:00Z', '2026-10-25T18:00:00Z');

    await showWeek([beforeChange, afterChange]);

    const saturday = blockOf('Перед переводом');
    const sunday = blockOf('После перевода');
    expect(saturday.closest('[data-day]')?.getAttribute('data-day')).toBe('2026-10-24');
    expect(sunday.closest('[data-day]')?.getAttribute('data-day')).toBe('2026-10-25');
    expect(saturday.style.top).toBe(sunday.style.top);
    expect(saturday.style.top).toBe(`${String((18 / 24) * 100)}%`);
    expect(saturday.style.height).toBe(`${String((1 / 24) * 100)}%`);
    expect(within(saturday).getByText('18:00–19:00')).toBeDefined();
    expect(within(sunday).getByText('18:00–19:00')).toBeDefined();
  });

  test('a scheduled 15-minute lesson shows its time without a status icon or word', async () => {
    const short = lesson('c', 'Короткий урок', '2026-10-21T07:00:00Z', '2026-10-21T07:15:00Z');

    await showWeek([short]);

    const link = within(blockOf('Короткий урок')).getByRole('link', { name: /Короткий урок/ });
    expect(link.getAttribute('title')).toBe('09:00–09:15 · \u2068Короткий урок\u2069 · \u2068Анна\u2069');
    expect(link.querySelector('[data-part="time"]')?.textContent).toBe('09:00');
    expect(link.querySelector('[data-part="status"]')).toBeNull();
    expect(link.textContent).not.toContain('Запланирован');
  });

  test('a moved 15-minute lesson names the mark without a status icon', async () => {
    const short = { ...lesson('m', 'Перенесённый урок', '2026-10-21T07:00:00Z', '2026-10-21T07:15:00Z'), moved: true };

    await showWeek([short]);

    const link = within(blockOf('Перенесённый урок')).getByRole('link', { name: /Перенесённый урок.*Перенесён/ });
    expect(link.getAttribute('title')).toBe(
      '09:00–09:15 · \u2068Перенесённый урок\u2069 · \u2068Анна\u2069 · Перенесён',
    );
    expect(link.querySelector('[data-part="moved"]')).toBeNull();
  });

  test('a moved one-hour lesson shows the mark in its block', async () => {
    const moved = { ...lesson('n', 'Длинный урок', '2026-10-21T07:00:00Z', '2026-10-21T08:00:00Z'), moved: true };

    await showWeek([moved]);

    const link = within(blockOf('Длинный урок')).getByRole('link', { name: /Длинный урок.*Перенесён/ });
    expect(link.querySelector('[data-part="moved"]')?.textContent).toBe('Перенесён');
  });

  test('a live moved one-hour lesson shows its status word and the mark on one line', async () => {
    const live = {
      ...lesson('l', 'Живой урок', '2026-10-21T07:00:00Z', '2026-10-21T08:00:00Z'),
      status: 'live' as const,
      moved: true,
    };

    await showWeek([live]);

    const link = within(blockOf('Живой урок')).getByRole('link', { name: /Живой урок.*Идёт сейчас.*Перенесён/ });
    const word = link.querySelector('[data-part="word"]');
    const moved = link.querySelector('[data-part="moved"]');
    expect(word?.textContent).toBe('Идёт сейчас');
    expect(moved?.textContent).toBe('Перенесён');
    expect(word?.parentElement).toBe(moved?.parentElement);
  });

  test('a moved 50-minute lesson shows the mark under its time', async () => {
    const moved = { ...lesson('s', 'Средний урок', '2026-10-21T07:00:00Z', '2026-10-21T07:50:00Z'), moved: true };

    await showWeek([moved]);

    const link = within(blockOf('Средний урок')).getByRole('link', { name: /Средний урок.*Перенесён/ });
    expect(link.getAttribute('data-layout')).toBe('short');
    expect(link.querySelector('[data-part="moved"]')?.textContent).toBe('Перенесён');
  });

  test('a 15-minute lesson keeps a 24 px link with its time and status icon that never covers the next lesson', async () => {
    const short = {
      ...lesson('c', 'Короткий урок', '2026-10-21T07:00:00Z', '2026-10-21T07:15:00Z'),
      status: 'cancelled' as const,
    };
    const next = lesson('d', 'Следующий урок', '2026-10-21T07:15:00Z', '2026-10-21T08:15:00Z');

    await showWeek([short, next]);

    const columnHeight = 24 * 84;
    const shortBlock = blockOf('Короткий урок');
    const nextBlock = blockOf('Следующий урок');
    const [shortBox, nextBox] = [shortBlock, nextBlock].map((block) => ({
      top: parseFloat(block.style.top),
      bottom: parseFloat(block.style.top) + parseFloat(block.style.height),
      left: parseFloat(block.style.left),
      right: parseFloat(block.style.left) + parseFloat(block.style.width),
    }));
    const heightInPixels = Math.round((parseFloat(shortBlock.style.height) / 100) * columnHeight * 1000) / 1000;
    const coversVertically = shortBox !== undefined && nextBox !== undefined && shortBox.bottom > nextBox.top;
    const coversHorizontally =
      shortBox !== undefined && nextBox !== undefined && shortBox.right > nextBox.left && nextBox.right > shortBox.left;
    expect(heightInPixels).toBeGreaterThanOrEqual(24);
    expect(coversVertically && coversHorizontally).toBe(false);
    const link = within(shortBlock).getByRole('link', { name: /Короткий урок.*Отменён/ });
    expect(link.getAttribute('data-layout')).toBe('compact');
    expect(link.getAttribute('title')).toBe('09:00–09:15 · \u2068Короткий урок\u2069 · \u2068Анна\u2069 · Отменён');
    expect(link.className.split(' ')).toContain('h-full');
    expect([...shortBlock.classList, ...link.classList].filter((name) => /^(p|py|pt|pb)-/.test(name))).toEqual([]);
    expect(link.querySelector('[data-part="time"]')?.textContent).toBe('09:00');
    expect(link.querySelector('[data-part="status"] svg')).not.toBeNull();
  });

  test('a tutor\u2019s compact block shows the audience and its start on one line', async () => {
    const short = lesson('c', 'Короткий урок', '2026-10-21T07:00:00Z', '2026-10-21T07:30:00Z');

    await showWeek([short]);

    const link = within(blockOf('Короткий урок')).getByRole('link');
    expect(link.querySelector('[data-part="label"]')?.textContent).toBe('Анна');
    expect(link.querySelector('[data-part="label"]')?.getAttribute('dir')).toBe('auto');
    expect(link.querySelector('[data-part="time"]')?.textContent).toBe('09:00');
  });

  test('a student\u2019s 45-minute block shows the status icon and the title first, with the status word in its name', async () => {
    const shortened = {
      ...lesson('s', 'Урок', '2026-10-21T07:00:00Z', '2026-10-21T07:45:00Z'),
      status: 'cancelled' as const,
      audience: { kind: 'one_to_one' as const, label: null, label_kind: 'individual' as const, colour: null },
      tutor: { name: 'Мария', colour: 'moss' as const },
    };

    await showWeek([shortened]);

    const link = within(blockOf('Урок')).getByRole('link', { name: /Отменён/ });
    expect(link.getAttribute('data-layout')).toBe('short');
    expect(link.querySelector('[data-part="status"] svg')).not.toBeNull();
    expect(link.querySelector('[data-part="label"]')?.textContent).toBe('Урок');
    expect(link.querySelector('[data-part="time"]')?.textContent).toBe('09:00–09:45');
  });

  test('a tooltip removes bidirectional controls from the title and the audience before isolating them', async () => {
    const spoofing = {
      ...lesson('b', 'x\u2069\u202eкоротко', '2026-10-21T07:00:00Z', '2026-10-21T07:15:00Z'),
      audience: { kind: 'one_to_one' as const, label: 'Ан\u202eна', label_kind: null, colour: 'moss' as const },
    };

    await showWeek([spoofing]);

    const link = screen.getByRole('link', { name: /коротко/ });
    expect(link.getAttribute('title')).toBe('09:00–09:15 · \u2068xкоротко\u2069 · \u2068Анна\u2069');
  });

  test('a live lesson keeps its audience edge and gains the live tint', async () => {
    const live = {
      ...lesson('v', 'Идущий урок', '2026-10-21T07:00:00Z', '2026-10-21T08:00:00Z'),
      status: 'live' as const,
    };

    await showWeek([live]);

    const link = within(blockOf('Идущий урок')).getByRole('link');
    expect(link.getAttribute('data-status')).toBe('live');
    expect(link.className.split(' ')).toEqual(expect.arrayContaining(['bg-live-tint', 'border-l-moss']));
  });

  test('the now-line sits at the current minute in today\u2019s column and moves with each minute', async () => {
    const scheduler = schedulerAt('2026-10-21T16:26:00Z');
    await showWeek([], scheduler);
    const before = nowLine().style.top;

    act(() => {
      scheduler.pass(60_000);
    });

    expect(before).toBe(`${String(((18 * 60 + 26) / (24 * 60)) * 100)}%`);
    expect(nowLine().style.top).toBe(`${String(((18 * 60 + 27) / (24 * 60)) * 100)}%`);
    expect(nowLine().getAttribute('aria-hidden')).toBe('true');
    expect(nowLine().textContent).toBe('18:27');
  });

  test('the now-line\u2019s bar spans only today\u2019s column and every drawn part of it belongs to that bar', async () => {
    const scheduler = schedulerAt('2026-10-21T16:26:00Z');

    await showWeek([], scheduler);

    const days = shownWeek().days;
    const todayColumn = days.indexOf('2026-10-21');
    const track = nowLine().querySelector<HTMLElement>('[data-part="now-track"]');
    const bar = nowLine().querySelector<HTMLElement>('[data-part="now-bar"]');
    const time = nowLine().querySelector<HTMLElement>('[data-part="now-time"]');
    const drawnParts = [...nowLine().querySelectorAll<HTMLElement>('[class*="bg-"]')].filter(
      (part) => time?.contains(part) !== true,
    );
    expect(todayColumn).toBeGreaterThan(0);
    expect(track?.contains(time ?? null)).toBe(false);
    expect(bar?.style.left).toBe(`${String((todayColumn / days.length) * 100)}%`);
    expect(bar?.style.width).toBe(`${String(100 / days.length)}%`);
    expect(track?.className.split(' ').filter((name) => name.startsWith('bg-'))).toEqual([]);
    expect(drawnParts.length).toBeGreaterThan(0);
    expect(drawnParts.every((part) => bar?.contains(part) === true)).toBe(true);
  });

  test('the current time hides the hour label it would cover, and only that one', async () => {
    const scheduler = schedulerAt('2026-10-20T22:10:00Z');

    await showWeek([], scheduler);

    expect(nowLine().textContent).toBe('00:10');
    expect(hiddenHourLabels()).toEqual(['00:00']);
  });

  test('the current time hides the next hour\u2019s label shortly before that hour', async () => {
    const scheduler = schedulerAt('2026-10-20T22:52:00Z');

    await showWeek([], scheduler);

    expect(nowLine().textContent).toBe('00:52');
    expect(hiddenHourLabels()).toEqual(['01:00']);
  });

  test('the current time in the last half hour of the day hides no hour label', async () => {
    const scheduler = schedulerAt('2026-10-21T21:55:00Z');

    await showWeek([], scheduler);

    expect(nowLine().textContent).toBe('23:55');
    expect(hiddenHourLabels()).toEqual([]);
  });

  test('a covered hour label comes back once the current time moves past it', async () => {
    const scheduler = schedulerAt('2026-10-20T22:10:00Z');
    await showWeek([], scheduler);

    act(() => {
      scheduler.pass(30 * 60_000);
    });

    expect(nowLine().textContent).toBe('00:40');
    expect(hourLabel('00:00').className.split(' ')).not.toContain('invisible');
  });

  test('the now-line follows the profile timezone after a daylight-saving change', async () => {
    const scheduler = schedulerAt('2026-10-25T17:00:00Z');

    await showWeek([], scheduler);

    expect(nowLine().style.top).toBe(`${String((18 / 24) * 100)}%`);
  });

  test('the now-line and a lesson that starts at the current minute share one scale', async () => {
    const scheduler = schedulerAt('2026-10-21T16:00:00Z');
    const current = lesson('c', 'Текущий урок', '2026-10-21T16:00:00Z', '2026-10-21T17:00:00Z');

    await showWeek([current], scheduler);

    expect(nowLine().style.top).toBe(blockOf('Текущий урок').style.top);
  });

  test('unmounting the week stops the now-line timer', async () => {
    const scheduler = schedulerAt('2026-10-21T16:26:30Z');
    const unmount = await showWeek([], scheduler);

    act(() => {
      unmount();
    });

    expect(scheduler.pendingDelays()).toEqual([]);
  });

  test('a week that does not contain today shows no now-line', async () => {
    const scheduler = schedulerAt('2026-10-28T16:26:00Z');

    await showWeek([], scheduler);

    expect(document.querySelector('[data-part="now-line"]')).toBeNull();
  });

  test('a week that does not contain today hides no hour label at a time that would cover one', async () => {
    const scheduler = schedulerAt('2026-10-28T22:10:00Z');

    await showWeek([], scheduler);

    expect(hiddenHourLabels()).toEqual([]);
  });
});
