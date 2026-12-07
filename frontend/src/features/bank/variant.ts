export const rowMax = 10;

export const variantLimit = 100;

export type Counts = ReadonlyMap<string, number>;

export function boundedCount(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(rowMax, Math.max(0, Math.trunc(value)));
}

export function withCount(counts: Counts, key: string, value: number): Counts {
  const next = new Map(counts);
  next.set(key, boundedCount(value));
  return next;
}

export function onePerRow(counts: Counts, keys: readonly string[]): Counts {
  const next = new Map(counts);
  for (const key of keys) {
    next.set(key, 1);
  }
  return next;
}

export function countTotal(counts: Counts): number {
  let total = 0;
  for (const count of counts.values()) {
    total += count;
  }
  return total;
}

export type RowProblem = 'aboveAvailable' | null;

export function rowProblem(count: number, available: number | null): RowProblem {
  return available !== null && count > available ? 'aboveAvailable' : null;
}

export type TotalProblem = 'empty' | 'aboveLimit' | null;

export function totalProblem(total: number): TotalProblem {
  if (total === 0) {
    return 'empty';
  }
  return total > variantLimit ? 'aboveLimit' : null;
}
