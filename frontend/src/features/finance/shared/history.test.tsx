import { QueryClientProvider, useInfiniteQuery } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, expect, test } from 'vitest';

import { SchedulerContext } from '../../../app/clock.ts';
import { FollowingQueryClient } from '../../../app/queryClient.ts';
import { loadNextPage, useFocusOnFirstNewRow } from '../../../components/ui/moreRows.ts';
import { type ManualScheduler, manualScheduler } from '../../../lib/api/fakeTransport.ts';
import { retryHistory, useReceiptRefresh } from './history.ts';

afterEach(cleanup);

function History({
  pages,
  reads,
}: {
  readonly pages: ReadonlyMap<number, string>;
  readonly reads: number[];
}): ReactElement {
  const historyKey = ['history'];
  const query = useInfiniteQuery({
    queryKey: historyKey,
    initialPageParam: 0,
    queryFn: ({ pageParam }) => {
      reads.push(pageParam);
      const row = pages.get(pageParam);
      if (row === undefined) throw new Error('Page unavailable');
      return row;
    },
    getNextPageParam: (_, loaded) => loaded.length,
    retry: false,
    refetchOnWindowFocus: true,
  });
  useReceiptRefresh(historyKey, query.data?.pages[0]);
  const rows = query.data?.pages ?? [];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLUListElement>(rows.length, 'li', query.isFetching);
  return (
    <>
      <ul ref={listRef}>
        {rows.map((row) => (
          <li key={row} tabIndex={-1}>
            {row}
          </li>
        ))}
      </ul>
      <button
        type="button"
        onClick={() => {
          if (query.isError) void retryHistory(query, loadingMore);
          else {
            loadingMore();
            void loadNextPage(query);
          }
        }}
      >
        {query.isError ? 'Retry' : 'More'}
      </button>
    </>
  );
}

function historyList(): {
  scheduler: ManualScheduler;
  client: FollowingQueryClient;
  pages: Map<number, string>;
  reads: number[];
} {
  const scheduler = manualScheduler();
  const client = new FollowingQueryClient();
  const pages = new Map([[0, 'Payment']]);
  const reads: number[] = [];
  render(
    <QueryClientProvider client={client}>
      <SchedulerContext value={scheduler}>
        <History pages={pages} reads={reads} />
      </SchedulerContext>
    </QueryClientProvider>,
  );
  return { scheduler, client, pages, reads };
}

test('retry after a failed next page uses its cursor and focuses the first appended entry', async () => {
  const { pages, reads } = historyList();
  await screen.findByText('Payment');
  fireEvent.click(screen.getByText('More'));
  const retry = await screen.findByText('Retry');
  retry.focus();
  pages.set(1, 'Charge');

  fireEvent.click(retry);

  await waitFor(() => {
    expect(document.activeElement).toBe(screen.getByText('Charge'));
  });
  expect(screen.getByText('Payment')).toBeDefined();
  expect(reads).toEqual([0, 1, 1]);
});

test('retry after a failed history refresh reloads the current page without advancing', async () => {
  const { client, pages, reads } = historyList();
  await screen.findByText('Payment');
  pages.clear();
  await client.refetchQueries();
  const retry = await screen.findByText('Retry');
  pages.set(0, 'Correction');

  fireEvent.click(retry);

  await screen.findByText('Correction');
  expect(screen.queryByText('Payment')).toBeNull();
  expect(reads).toEqual([0, 0, 0]);
});

test('returning to a stale history refreshes receipts between four-minute refreshes', async () => {
  const { client, pages, reads } = historyList();
  await screen.findByText('Payment');
  pages.set(0, 'Updated receipt');

  client.getQueryCache().onFocus();

  await screen.findByText('Updated receipt');
  expect(reads).toEqual([0, 0]);
});

test('loading more after three minutes leaves one minute before both pages refresh', async () => {
  const { scheduler, pages, reads } = historyList();
  await screen.findByText('Payment');
  scheduler.pass(180000);
  pages.set(1, 'Charge');
  fireEvent.click(screen.getByText('More'));
  await screen.findByText('Charge');
  pages.set(0, 'Renewed payment receipt');
  pages.set(1, 'Renewed charge');

  act(() => {
    scheduler.pass(60000);
  });

  await screen.findByText('Renewed payment receipt');
  expect(screen.getByText('Renewed charge')).toBeDefined();
  expect(reads).toEqual([0, 1, 0, 1]);
});
