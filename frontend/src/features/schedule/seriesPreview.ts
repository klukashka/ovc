import { useQuery } from '@tanstack/react-query';
import { apiErrorFrom, useApiClient } from '../../lib/api/client.ts';
import { isLocalDate } from '../../lib/time/localDates.ts';
import type { components } from '../../lib/api/schema.ts';

export interface Recurrence {
  readonly date: string;
  readonly start: string;
  readonly interval: number;
  readonly weekdays: readonly number[];
  readonly endDate: string;
  readonly openEnded: boolean;
}

export function previewBody(rule: Recurrence): components['schemas']['LessonPreview'] | null {
  if (
    !isLocalDate(rule.date) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(rule.start) ||
    !Number.isInteger(rule.interval) ||
    rule.interval < 1 ||
    rule.interval > 52 ||
    !rule.weekdays.length ||
    (!rule.openEnded && (!isLocalDate(rule.endDate) || rule.endDate < rule.date))
  )
    return null;
  return {
    date: rule.date,
    start: rule.start,
    interval_weeks: rule.interval,
    weekdays: [...rule.weekdays],
    ...(rule.openEnded ? { open_ended: true } : { end_date: rule.endDate }),
  };
}

export function usePreview(rule: Recurrence): readonly string[] | null {
  const client = useApiClient();
  const body = previewBody(rule);
  const query = useQuery({
    queryKey: ['lesson-preview', body],
    enabled: body !== null,
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }): Promise<string[]> => {
      if (body === null) return [];
      const { data, error, response } = await client.POST('/api/v1/lessons/preview', { body, signal });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data.dates.filter(isLocalDate);
    },
  });
  return body === null || query.isFetching ? null : (query.data ?? null);
}
