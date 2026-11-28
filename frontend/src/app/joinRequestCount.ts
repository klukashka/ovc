import { useQuery } from '@tanstack/react-query';

import { apiErrorFrom, useApiClient } from '../lib/api/client.ts';
import type { Me } from '../lib/api/session.ts';

export const joinRequestCountKey = ['join-requests', 'count'] as const;

export function useJoinRequestCount(me: Me): number {
  const client = useApiClient();
  const enabled = me.role === 'tutor' && me.email_verified;
  const query = useQuery({
    queryKey: joinRequestCountKey,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await client.GET('/api/v1/join-requests/count', { signal });
      if (data === undefined) {
        throw apiErrorFrom(response.status, error);
      }
      return data.count;
    },
    enabled,
    retry: false,
  });
  return enabled ? (query.data ?? 0) : 0;
}
