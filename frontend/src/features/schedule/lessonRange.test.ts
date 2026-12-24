import { describe, expect, it } from 'vitest';

import { draggedSlot, endMinute, type SelectedSlot } from './lessonRange.ts';

describe('Lesson range', () => {
  const slot: SelectedSlot = { date: '2026-12-31', start: '23:00', durationMinutes: 60 };

  it('extends the bottom edge to the following year and preserves the start', () => {
    const midnight = 1440;

    const extended = draggedSlot(slot.date, slot, 'end', midnight, midnight + 60, 'Europe/Moscow');

    expect(extended).toEqual({ ...slot, durationMinutes: 120 });
  });

  it('keeps the end fixed when the upper edge goes back across midnight', () => {
    const morning: SelectedSlot = { ...slot, start: '00:00' };

    const extended = draggedSlot(slot.date, morning, 'start', 0, -60, 'Europe/Moscow');

    expect(extended).toEqual({ date: '2026-12-30', start: '23:00', durationMinutes: 120 });
  });

  it('keeps duration and pointer offset when moving the whole draft', () => {
    const middle = 1410;

    const moved = draggedSlot(slot.date, slot, 'move', middle, middle + 1500, 'Europe/Moscow');

    expect(moved).toEqual({ date: '2027-01-02', start: '00:00', durationMinutes: 60 });
  });

  it('uses elapsed minutes between endpoints across the spring transition', () => {
    const spring: SelectedSlot = { date: '2027-03-28', start: '01:30', durationMinutes: 60 };

    const range = draggedSlot(spring.date, spring, 'end', 150, 210, 'Europe/Berlin');

    expect(range.durationMinutes).toBe(60);
    expect(endMinute(spring.date, range, 'Europe/Berlin')).toBe(210);
  });

  it('retains the end when the shortest interval starts inside the repeated hour', () => {
    const autumn: SelectedSlot = { date: '2027-10-31', start: '01:05', durationMinutes: 180 };

    const range = draggedSlot(autumn.date, autumn, 'start', 65, 180, 'Europe/Berlin');

    expect(range).toEqual({ ...autumn, start: '02:50', durationMinutes: 75 });
    expect(endMinute(autumn.date, range, 'Europe/Berlin')).toBe(185);
  });

  it('bounds both directions of a new selection', () => {
    const noon = 720;

    const short = draggedSlot(slot.date, slot, 'select', noon, noon + 5, 'Europe/Moscow');
    const long = draggedSlot(slot.date, slot, 'select', noon, noon - 300, 'Europe/Moscow');

    expect(short.durationMinutes).toBe(15);
    expect(long).toEqual({ ...slot, start: '08:00', durationMinutes: 240 });
  });
});
