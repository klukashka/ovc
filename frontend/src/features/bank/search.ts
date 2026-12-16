import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { retryAfterSeconds } from '../../components/ui/Form.tsx';
import { apiErrorFrom, useApiClient } from '../../lib/api/client.ts';
import { studentFileAddress } from '../../lib/files/downloadAddress.ts';
import {
  type BankKind,
  BankRefusal,
  type Bookmark,
  type SearchFilters,
  type SearchPage,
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

export interface BookmarkActions {
  readonly added: (view: TaskView, bookmark: Bookmark) => Promise<void>;
  readonly removed: (id: string, removedId: string) => void;
  readonly reload: (id: string) => Promise<void>;
}

export interface BankSearch {
  readonly bookmarks: BookmarkActions;
  readonly results: SearchResults | null;
  readonly loading: SearchLoad | null;
  readonly search: (bank: BankKind, filters: SearchFilters) => Promise<SearchOutcome>;
  readonly more: () => Promise<SearchOutcome>;
  readonly refresh: () => Promise<SearchOutcome>;
}

type ReadPage = (bank: BankKind, filters: SearchFilters, cursor: string | null) => Promise<SearchPage>;

interface BookmarkChange {
  readonly order: number;
  readonly fromRead?: boolean;
  readonly apply: (current: Bookmark | undefined) => Bookmark | undefined;
}

interface BookmarkRead {
  readonly controller: AbortController;
  readonly removed: Set<string>;
  generation: number;
  settled: Promise<void>;
}

interface PendingLoad {
  readonly bookmarks: Map<string, BookmarkChange[]>;
  readonly load: SearchLoad;
  readonly settled: Promise<SearchOutcome>;
}

const superseded: SearchOutcome = { kind: 'superseded' };

const expiryMarginMilliseconds = 30_000;
const minimumRefreshMilliseconds = 30_000;

function withBookmarks(
  results: SearchResults,
  changes: ReadonlyMap<string, readonly BookmarkChange[]>,
  pageOrders?: ReadonlyMap<string, number>,
): SearchResults {
  if (results.bank !== 'shared' || changes.size === 0) return results;
  return {
    ...results,
    tasks: results.tasks.map((task) => {
      const updates = changes.get(task.id);
      if (updates === undefined) return task;
      const pageOrder = pageOrders?.get(task.id) ?? 0;
      let bookmark = task.bookmark;
      for (const update of updates) {
        const candidate = update.apply(bookmark);
        if (candidate !== undefined && candidate.id === bookmark?.id) {
          if (candidate.version > bookmark.version) bookmark = candidate;
        } else if (update.order > pageOrder) {
          bookmark = candidate;
        }
      }
      return { ...task, bookmark };
    }),
  };
}

export function useBankSearch(): BankSearch {
  const client = useApiClient();
  const [results, setResults] = useState<SearchResults | null>(null);
  const [loading, setLoading] = useState<SearchLoad | null>(null);
  const running = useRef<AbortController | null>(null);
  const pending = useRef<PendingLoad | null>(null);
  const shown = useRef<SearchResults | null>(null);
  const searches = useRef(0);
  const order = useRef(0);
  const reads = useRef(new Map<string, BookmarkRead>());

  useEffect(() => {
    const activeReads = reads.current;
    return (): void => {
      running.current?.abort();
      for (const read of activeReads.values()) read.controller.abort();
    };
  }, []);

  const apply = useCallback((id: string, change: BookmarkChange): void => {
    const load = pending.current;
    if (load !== null) {
      const updates = load.bookmarks.get(id) ?? [];
      updates.push(change);
      load.bookmarks.set(id, updates);
    }
    const current = shown.current;
    if (current?.bank !== 'shared') return;
    const next = withBookmarks(current, new Map([[id, [change]]]));
    shown.current = next;
    setResults(next);
  }, []);

  const removed = useCallback(
    (id: string, removedId: string): void => {
      reads.current.get(id)?.removed.add(removedId);
      order.current += 1;
      apply(id, { order: order.current, apply: (current) => (current?.id === removedId ? undefined : current) });
    },
    [apply],
  );

  const reload = useCallback(
    (id: string): Promise<void> => {
      const active = reads.current.get(id);
      if (active !== undefined) {
        active.generation += 1;
        return active.settled;
      }
      const controller = new AbortController();
      const read: BookmarkRead = { controller, removed: new Set(), generation: 0, settled: Promise.resolve() };
      reads.current.set(id, read);
      read.settled = (async (): Promise<void> => {
        try {
          let generation: number;
          do {
            generation = read.generation;
            order.current += 1;
            const started = order.current;
            const { data, error, response } = await client.GET('/api/v1/bank/shared/tasks/{id}', {
              params: { path: { id } },
              signal: controller.signal,
            });
            controller.signal.throwIfAborted();
            if (data === undefined) {
              throw new BankRefusal(apiErrorFrom(response.status, error), retryAfterSeconds(response));
            }
            if (generation !== read.generation) continue;
            const bookmark = data.bookmark;
            if (bookmark !== undefined && read.removed.has(bookmark.id)) return;
            apply(id, { order: started, fromRead: true, apply: () => bookmark });
          } while (generation !== read.generation);
        } finally {
          reads.current.delete(id);
        }
      })();
      return read.settled;
    },
    [client, apply],
  );

  const added = useCallback(
    async (view: TaskView, bookmark: Bookmark): Promise<void> => {
      const load = pending.current;
      if (
        shown.current?.tasks.find((task) => task.id === view.id) !== view ||
        (load !== null && load.load !== 'more') ||
        reads.current.has(view.id)
      ) {
        await reload(view.id);
        return;
      }
      order.current += 1;
      apply(view.id, { order: order.current, apply: () => bookmark });
    },
    [apply, reload],
  );

  const run = useCallback(
    (load: SearchLoad, work: (readPage: ReadPage) => Promise<SearchResults>): Promise<SearchOutcome> => {
      running.current?.abort();
      const controller = new AbortController();
      running.current = controller;
      const bookmarks = new Map<string, BookmarkChange[]>();
      const pageOrders = new Map<string, number>();
      const readPage: ReadPage = async (bank, filters, cursor) => {
        order.current += 1;
        const pageOrder = order.current;
        const page = await searchBank(client, bank, filters, cursor, controller.signal);
        if (bank === 'shared') {
          for (const task of page.tasks) pageOrders.set(task.id, pageOrder);
        }
        return page;
      };
      setLoading(load);
      const settled = (async (): Promise<SearchOutcome> => {
        try {
          const result = await work(readPage);
          if (controller.signal.aborted) return superseded;
          for (const task of result.tasks) {
            if (!pageOrders.has(task.id)) continue;
            const last = bookmarks.get(task.id)?.at(-1);
            if (last?.fromRead === true && last.apply(task.bookmark)?.id !== task.bookmark?.id) {
              await reload(task.id);
              controller.signal.throwIfAborted();
            }
          }
          for (const id of pageOrders.keys()) {
            const read = reads.current.get(id);
            if (read !== undefined) read.generation += 1;
          }
          const next = withBookmarks(result, bookmarks, pageOrders);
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
      pending.current = { load, settled, bookmarks };
      return settled;
    },
    [client, reload],
  );

  const pages = useCallback(
    async (
      bank: BankKind,
      filters: SearchFilters,
      count: number,
      searchId: number,
      readPage: ReadPage,
    ): Promise<SearchResults> => {
      let tasks: readonly TaskView[] = [];
      let cursor: string | null = null;
      let total = 0;
      let loaded = 0;
      do {
        const page = await readPage(bank, filters, cursor);
        tasks = [...tasks, ...page.tasks.map(taskView)];
        cursor = page.nextCursor;
        total = page.total;
        loaded += 1;
      } while (loaded < count && cursor !== null);
      return { bank, filters, tasks, nextCursor: cursor, total, pages: loaded, searchId, pictureRevision: 0 };
    },
    [],
  );

  const search = useCallback(
    (bank: BankKind, filters: SearchFilters): Promise<SearchOutcome> => {
      searches.current += 1;
      const searchId = searches.current;
      return run('search', (readPage) => pages(bank, visibleFilters(bank, filters), 1, searchId, readPage));
    },
    [run, pages],
  );

  const more = useCallback(async (): Promise<SearchOutcome> => {
    const current = shown.current;
    const cursor = current?.nextCursor ?? null;
    if (current === null || cursor === null) {
      return superseded;
    }
    return run('more', async (readPage) => {
      const page = await readPage(current.bank, current.filters, cursor);
      return {
        ...current,
        tasks: [...current.tasks, ...page.tasks.map(taskView)],
        nextCursor: page.nextCursor,
        total: page.total,
        pages: current.pages + 1,
      };
    });
  }, [run]);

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
    return run('refresh', async (readPage) => ({
      ...(await pages(current.bank, current.filters, current.pages, current.searchId, readPage)),
      pictureRevision: current.pictureRevision + 1,
    }));
  }, [run, pages]);

  return { results, loading, search, more, refresh, bookmarks: { added, removed, reload } };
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
