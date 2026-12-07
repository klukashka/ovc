import { describe, expect, test } from 'vitest';

import { boundedCount, countTotal, onePerRow, rowProblem, totalProblem, withCount } from './variant.ts';

describe('the variant dialog arithmetic', () => {
  test('a count is cut to whole numbers from 0 to 10', () => {
    const values = [-3, 0, 4.7, 10, 11, Number.NaN];

    const bounded = values.map(boundedCount);

    expect(bounded).toEqual([0, 0, 4, 10, 10, 0]);
  });

  test('the running total adds every row', () => {
    const counts = withCount(withCount(new Map<string, number>(), 'line-1', 3), 'line-2', 12);

    const total = countTotal(counts);

    expect(total).toBe(13);
  });

  test('one from each line sets every row of the part to 1 and leaves other rows', () => {
    const counts = new Map([
      ['line-1', 4],
      ['line-2', 0],
      ['line-9', 7],
    ]);

    const next = onePerRow(counts, ['line-1', 'line-2']);

    expect([...next.entries()]).toEqual([
      ['line-1', 1],
      ['line-2', 1],
      ['line-9', 7],
    ]);
  });

  test('a count above the available tasks is a row problem, and an unknown availability never is', () => {
    const cases = [
      [3, 2],
      [2, 2],
      [10, null],
    ] as const;

    const problems = cases.map(([count, available]) => rowProblem(count, available));

    expect(problems).toEqual(['aboveAvailable', null, null]);
  });

  test('a total of nothing or above 100 is a total problem', () => {
    const totals = [0, 1, 100, 101];

    const problems = totals.map(totalProblem);

    expect(problems).toEqual(['empty', null, null, 'aboveLimit']);
  });
});
