import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { studentFileAddress } from '../../lib/files/downloadAddress.ts';
import {
  type BankKind,
  type BankRefusal,
  type SearchFilters,
  asBankRefusal,
  searchBank,
  visibleFilters,
} from './api.ts';
import { type TaskView, earliestExpiry, taskView } from './taskView.ts';

export interface SearchResults {
  readonly bank: BankKind;
  readonly filters: SearchFilters;
  readonly tasks: readonly TaskView[];
  readonly nextCursor: string | null;
  readonly total: number;
  readonly pages: number;
  readonly searchId: number;
  readonly pictureRevision: number;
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

export function useListFocus(showButton: RefObject<HTMLButtonElement | null>): RefObject<HTMLDivElement | null> {
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = container.current;
    const submit = showButton.current;
    return (): void => {
      if (list?.contains(document.activeElement) === true && submit?.isConnected === true) {
        submit.focus();
      }
    };
  }, [showButton]);
  return container;
}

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
      return { bank, filters, tasks, nextCursor: cursor, total, pages: loaded, searchId, pictureRevision: 0 };
    },
    [client],
  );

  const search = useCallback(
    (bank: BankKind, filters: SearchFilters): Promise<SearchOutcome> => {
      searches.current += 1;
      const searchId = searches.current;
      return run('search', (signal) => pages(bank, visibleFilters(bank, filters), 1, searchId, signal));
    },
    [run, pages],
  );

  const more = useCallback(async (): Promise<SearchOutcome> => {
    if (pending.current?.load === 'search') {
      return superseded;
    }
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
    return run('refresh', async (signal) => ({
      ...(await pages(current.bank, current.filters, current.pages, current.searchId, signal)),
      pictureRevision: current.pictureRevision + 1,
    }));
  }, [run, pages]);

  return { results, loading, search, more, refresh };
}

export interface PictureRecovery {
  readonly revision: number;
  readonly onFailed: (picture: string, address: string) => void;
  readonly onLoaded: (picture: string, address: string) => void;
  readonly onRemoved: (task: string) => void;
}

export function pictureKey(task: string, block: string, index: number): string {
  return `${task}:${block}:${String(index)}`;
}

function pictureAddresses(results: SearchResults | null): ReadonlyMap<string, string> {
  const addresses = new Map<string, string>();
  for (const task of results?.tasks ?? []) {
    for (const block of task.blocks) {
      if (block.type === 'instruction' || block.type === 'material') {
        continue;
      }
      block.images.forEach((image, index) => {
        const address = studentFileAddress(image.url, window.location.origin);
        if (address !== null) {
          addresses.set(pictureKey(task.id, block.id, index), address);
        }
      });
    }
  }
  return addresses;
}

export function useAddressRefresh(
  results: SearchResults | null,
  refresh: () => Promise<SearchOutcome>,
  onRefused: (refusal: BankRefusal | null) => void,
): { readonly pictures: PictureRecovery; readonly imageFailed: boolean; readonly retry: () => void } {
  const scheduler = useScheduler();
  const attempted = useRef(new Set<string>());
  const current = useRef(results);
  const mounted = useRef(false);
  const retries = useRef(0);
  const [failures, setFailures] = useState<{
    readonly results: SearchResults | null;
    readonly pictures: ReadonlySet<string>;
  }>({ results: null, pictures: new Set() });
  const addresses = useMemo(() => pictureAddresses(results), [results]);
  const currentAddresses = useRef(addresses);

  if (results !== null && failures.results !== results) {
    setFailures({
      results,
      pictures: new Set(
        failures.results?.searchId === results.searchId
          ? [...failures.pictures].filter((picture) => addresses.has(picture))
          : [],
      ),
    });
  }

  useLayoutEffect(() => {
    if (current.current?.searchId !== results?.searchId) {
      attempted.current.clear();
    }
    current.current = results;
    currentAddresses.current = addresses;
    mounted.current = true;
    return (): void => {
      mounted.current = false;
    };
  }, [results, addresses]);

  const retry = useCallback((): void => {
    const searchId = results?.searchId;
    if (
      !mounted.current ||
      searchId === undefined ||
      current.current?.searchId !== searchId ||
      current.current.pictureRevision !== results?.pictureRevision
    ) {
      return;
    }
    retries.current += 1;
    const attempt = retries.current;
    void refresh().then((outcome) => {
      if (
        mounted.current &&
        retries.current === attempt &&
        current.current?.searchId === searchId &&
        outcome.kind !== 'superseded'
      ) {
        onRefused(outcome.kind === 'refused' ? outcome.refusal : null);
      }
    });
  }, [results, refresh, onRefused]);

  useEffect(() => {
    const expiry = results === null ? null : earliestExpiry(results.tasks);
    if (expiry === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefreshMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, retry);
  }, [results, scheduler, retry]);

  function accepts(picture: string, address: string): boolean {
    return (
      mounted.current &&
      results !== null &&
      current.current?.searchId === results.searchId &&
      current.current.pictureRevision === results.pictureRevision &&
      currentAddresses.current.get(picture) === address
    );
  }

  return {
    imageFailed:
      failures.results?.searchId === results?.searchId &&
      [...failures.pictures].some((picture) => addresses.has(picture)),
    retry,
    pictures: {
      revision: results?.pictureRevision ?? failures.results?.pictureRevision ?? 0,
      onFailed: (picture, address): void => {
        if (!accepts(picture, address) || results === null) {
          return;
        }
        setFailures((previous) => ({
          results,
          pictures: new Set(previous.results?.searchId === results.searchId ? previous.pictures : []).add(picture),
        }));
        if (!attempted.current.has(address)) {
          attempted.current.add(address);
          retry();
        }
      },
      onRemoved: (task): void => {
        if (!mounted.current || results === null || current.current?.searchId !== results.searchId) {
          return;
        }
        const prefix = `${task}:`;
        currentAddresses.current = new Map(
          [...currentAddresses.current].filter(([picture]) => !picture.startsWith(prefix)),
        );
        setFailures((previous) => ({
          ...previous,
          pictures: new Set([...previous.pictures].filter((picture) => !picture.startsWith(prefix))),
        }));
      },
      onLoaded: (picture, address): void => {
        if (!accepts(picture, address) || results === null) {
          return;
        }
        setFailures((previous) => {
          if (previous.results?.searchId !== results.searchId || !previous.pictures.has(picture)) {
            return previous;
          }
          const next = new Set(previous.pictures);
          next.delete(picture);
          return { results, pictures: next };
        });
      },
    },
  };
}
