import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { apiErrorFrom, useApiClient } from '../../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../../lib/api/financeKeys.ts';
import type { components } from '../../../../lib/api/schema.ts';

export type FinanceLesson = components['schemas']['FinanceLesson'];
export type Participant = FinanceLesson['attendance'][number];
export type Mark = components['schemas']['AttendanceChange'];

export function useLessonFinance(id: string): UseQueryResult<FinanceLesson> {
  const client = useApiClient();
  return useQuery({
    queryKey: [...tutorFinanceKey, 'lesson', id],
    enabled: id !== '',
    retry: false,
    queryFn: async ({ signal }): Promise<FinanceLesson> => {
      const { data, error, response } = await client.GET('/api/v1/finance/lessons/{id}', {
        params: { path: { id } },
        signal,
      });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data;
    },
  });
}
