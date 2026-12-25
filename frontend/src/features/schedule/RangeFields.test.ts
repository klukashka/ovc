import { expect, test } from 'vitest';
import { rangeEnd } from './RangeFields.tsx';

test('both editors keep the elapsed duration across midnight', () => {
  const slot = { date: '2026-12-31', start: '23:00', durationMinutes: 120 } as const;

  const end = rangeEnd(slot, 'Europe/Moscow');

  expect(end).toBe(Date.parse('2027-01-01T01:00:00+03:00'));
});

test('the end reflects the skipped hour at a spring clock change', () => {
  const slot = { date: '2026-03-29', start: '01:30', durationMinutes: 60 } as const;

  const end = rangeEnd(slot, 'Europe/Berlin');

  expect(end).toBe(Date.parse('2026-03-29T03:30:00+02:00'));
});
