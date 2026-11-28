import type { IssueItem } from '../homework/api.ts';

export function earliestDeadline(items: readonly IssueItem[]): string | null {
  let earliest: string | null = null;
  for (const item of items) {
    if (item.deadline_at !== null && (earliest === null || Date.parse(item.deadline_at) < Date.parse(earliest))) {
      earliest = item.deadline_at;
    }
  }
  return earliest;
}
