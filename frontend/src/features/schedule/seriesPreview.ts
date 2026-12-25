import { useQuery } from '@tanstack/react-query';

import { apiErrorFrom, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSession, useSessionState } from '../../lib/api/session.ts';
import { isLocalDate } from '../../lib/time/localDates.ts';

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
  const session = useSession();
  const state = useSessionState();
  const accountId = state.kind === 'signedIn' ? state.me.id : null;
  const epoch = session.currentEpoch();
  const body = previewBody(rule);
  const enabled = accountId !== null && body !== null;
  const query = useQuery({
    queryKey: ['lesson-preview', accountId, epoch, body],
    enabled,
    retry: false,
    gcTime: 0,
    queryFn: async (): Promise<string[] | null> => {
      const ownsRequest = (): boolean => {
        const current = session.snapshot();
        return current.kind === 'signedIn' && current.me.id === accountId && session.currentEpoch() === epoch;
      };
      if (body === null || !ownsRequest()) return null;
      const { data, error, response } = await client.POST('/api/v1/lessons/preview', { body });
      if (!ownsRequest()) return null;
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data.dates.filter(isLocalDate);
    },
  });
  return !enabled || query.isFetching ? null : (query.data ?? null);
}
