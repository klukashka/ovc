import { expect, it } from 'vitest';
import { formatMoney, parseMoney } from './money.ts';
it.each([
  ['1500', 150000],
  ['1 500', 150000],
  ['1500,5', 150050],
  ['1500.50', 150050],
  ['0.29', 29],
  ['1 000 000', 100000000],
] as const)('reads %s in kopecks', (input, amount) => {
  expect(parseMoney(input)).toBe(amount);
});
it.each(['0', '-1', '1,234', '1500,505', 'abc', '1000000.01', '12 34', '1e3', '1.', ''])('rejects %s', (input) => {
  expect(parseMoney(input)).toBeNull();
});
it('allows zero for a reminder', () => {
  expect(parseMoney('0', true)).toBe(0);
});
it('shows nonzero kopecks only', () => {
  expect(formatMoney(150000, 'ru').replace(/\s/gu, ' ')).toBe('1 500 ₽');
  expect(formatMoney(150050, 'ru').replace(/\s/gu, ' ')).toBe('1 500,50 ₽');
});
