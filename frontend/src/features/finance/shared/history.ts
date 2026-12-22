import { focusManager, type QueryKey, useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { useScheduler } from '../../../app/clock.ts';
import { loadNextPage, type PagedQuery } from '../../../components/ui/moreRows.ts';

const refreshMilliseconds = 240000;

export function useReceiptRefresh(queryKey: QueryKey, firstPage: unknown): void {
  const scheduler = useScheduler();
  const client = useQueryClient();
  const query = client.getQueryCache().find({ queryKey, exact: true });
  useEffect(() => {
    if (query === undefined) return;
    let cancel = (): void => undefined;
    const refresh = (): void => {
      if (focusManager.isFocused()) {
        void client.refetchQueries({ queryKey: query.queryKey, exact: true, type: 'active' });
      }
      cancel = scheduler.schedule(refreshMilliseconds, refresh);
    };
    cancel = scheduler.schedule(refreshMilliseconds, refresh);
    return (): void => {
      cancel();
    };
  }, [client, scheduler, query, firstPage]);
}

interface HistoryQuery<Page> extends PagedQuery<Page> {
  readonly isFetchNextPageError: boolean;
  readonly refetch: () => Promise<unknown>;
}

export async function retryHistory<Page>(query: HistoryQuery<Page>, loadingMore: () => void): Promise<void> {
  if (query.isFetchNextPageError) {
    loadingMore();
    await loadNextPage(query);
  } else {
    await query.refetch();
  }
}
