import { useCallback, useEffect, useRef, useState } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { type BankKind, type BankRefusal, type SearchFilters, asBankRefusal, searchBank } from './api.ts';
import { type TaskView, earliestExpiry, taskView } from './taskView.ts';

export interface SearchResults {
  readonly bank: BankKind;
  readonly filters: SearchFilters;
  readonly tasks: readonly TaskView[];
  readonly nextCursor: string | null;
  readonly total: number;
  readonly pages: number;
  readonly searchId: number;
}

export type SearchLoad = 'search' | 'more' | 'refresh';

export type SearchOutcome =
  | { readonly kind: 'shown' }
  | { readonly kind: 'superseded' }
  | { readonly kind: 'refused'; readonly refusal: BankRefusal };

export interface BankSearch {
  readonly results: SearchResults | null;
  readonly loading: SearchLoad | null;
  readonly search: (bank: BankKind, filters: SearchFilters) => Promise<SearchOutcome>;
  readonly more: () => Promise<SearchOutcome>;
  readonly refresh: () => Promise<SearchOutcome>;
}

interface PendingLoad {
  readonly load: SearchLoad;
  readonly settled: Promise<SearchOutcome>;
}

const superseded: SearchOutcome = { kind: 'superseded' };

const expiryMarginMilliseconds = 30_000;
const minimumRefreshMilliseconds = 30_000;

export function useBankSearch(): BankSearch {
  const client = useApiClient();
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState<SearchLoad | null>(null);
  const running = useRef<AbortController | null>(null);
  const pending = useRef<PendingLoad | null>(null);
  const shown = useRef<SearchResults | null>(null);
  const searches = useRef(0);

  useEffect(
    () => (): void => {
      running.current?.abort();
    },
    [],
  );

  const run = useCallback(
    (load: SearchLoad, work: (signal: AbortSignal) => Promise<SearchResults>): Promise<SearchOutcome> => {
      running.current?.abort();
      const controller = new AbortController();
      running.current = controller;
      setLoading(load);
      const settled = (async (): Promise<SearchOutcome> => {
        try {
          const next = await work(controller.signal);
          if (controller.signal.aborted) {
            return superseded;
          }
          shown.current = next;
          setResults(next);
          return { kind: 'shown' };
        } catch (thrown: unknown) {
          return controller.signal.aborted ? superseded : { kind: 'refused', refusal: asBankRefusal(thrown) };
        } finally {
          if (running.current === controller) {
            running.current = null;
            pending.current = null;
            setLoading(null);
          }
        }
      })();
      pending.current = { load, settled };
      return settled;
    },
    [],
  );

  const pages = useCallback(
    async (
      bank: BankKind,
      filters: SearchFilters,
      count: number,
      searchId: number,
      signal: AbortSignal,
    ): Promise<SearchResults> => {
      let tasks: readonly TaskView[] = [];
      let cursor: string | null = null;
      let total = 0;
      let loaded = 0;
      do {
        const page = await searchBank(client, bank, filters, cursor, signal);
        tasks = [...tasks, ...page.tasks.map(taskView)];
        cursor = page.nextCursor;
        total = page.total;
        loaded += 1;
      } while (loaded < count && cursor !== null);
      return { bank, filters, tasks, nextCursor: cursor, total, pages: loaded, searchId };
    },
    [client],
  );

  const search = useCallback(
    (bank: BankKind, filters: SearchFilters): Promise<SearchOutcome> => {
      searches.current += 1;
      const searchId = searches.current;
      return run('search', (signal) => pages(bank, filters, 1, searchId, signal));
    },
    [run, pages],
  );

  const more = useCallback(async (): Promise<SearchOutcome> => {
    const current = shown.current;
    const cursor = current?.nextCursor ?? null;
    if (current === null || cursor === null) {
      return superseded;
    }
    return run('more', async (signal) => {
      const page = await searchBank(client, current.bank, current.filters, cursor, signal);
      return {
        ...current,
        tasks: [...current.tasks, ...page.tasks.map(taskView)],
        nextCursor: page.nextCursor,
        total: page.total,
        pages: current.pages + 1,
      };
    });
  }, [run, client]);

  const refresh = useCallback(async (): Promise<SearchOutcome> => {
    for (let waiting = pending.current; waiting !== null; waiting = pending.current) {
      if (waiting.load === 'refresh') {
        return waiting.settled;
      }
      const outcome = await waiting.settled;
      if (waiting.load === 'search' && outcome.kind !== 'superseded') {
        return superseded;
      }
      if (outcome.kind === 'superseded' && pending.current === null) {
        return superseded;
      }
    }
    const current = shown.current;
    if (current === null) {
      return superseded;
    }
    return run('refresh', (signal) => pages(current.bank, current.filters, current.pages, current.searchId, signal));
  }, [run, pages]);

  return { results, loading, search, more, refresh };
}

export function useAddressRefresh(
  results: SearchResults | null,
  refresh: () => Promise<SearchOutcome>,
  onRefused: (refusal: BankRefusal | null) => void,
): (address: string) => void {
  const scheduler = useScheduler();
  const failedAddresses = useRef(new Set<string>());

  useEffect(() => {
    const expiry = results === null ? null : earliestExpiry(results.tasks);
    if (expiry === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefreshMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, () => {
      void refresh().then((outcome) => {
        if (outcome.kind !== 'superseded') {
          onRefused(outcome.kind === 'refused' ? outcome.refusal : null);
        }
      });
    });
  }, [results, refresh, scheduler, onRefused]);

  return (address: string): void => {
    if (!failedAddresses.current.has(address)) {
      failedAddresses.current.add(address);
      void refresh().then((outcome) => {
        if (outcome.kind === 'superseded') {
          failedAddresses.current.delete(address);
          return;
        }
        onRefused(outcome.kind === 'refused' ? outcome.refusal : null);
      });
    }
  };
}
