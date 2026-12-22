import { expect, it } from 'vitest';
import { calendarDate } from './Calendar.tsx';

it.each([
  ['29.02.2024', '2024-02-29'],
  ['2024-12-31', '2024-12-31'],
  ['01.01.0001', '0001-01-01'],
  ['31.12.9999', '9999-12-31'],
  ['29.02.2100', ''],
  ['2025-02-30', ''],
  ['2025-13-01', ''],
  ['0000-01-01', ''],
  ['', ''],
])('reads the financial date %s', (text, expected) => {
  const result = calendarDate(text);

  expect(result).toBe(expected);
});
