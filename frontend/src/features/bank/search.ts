import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useScheduler } from '../../app/clock.ts';
import { type ApiClient, apiErrorFrom, useApiClient } from '../../lib/api/client.ts';
import { studentFileAddress } from '../../lib/files/downloadAddress.ts';
import {
  type BankKind,
  type BankRefusal,
  type Basket,
  type Bookmark,
  type SearchFilters,
  asBankRefusal,
  basketKey,
  copySharedTask,
  removeBookmark,
  searchBank,
  visibleFilters,
} from './api.ts';
import { entryOf } from './basket.ts';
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

interface BookmarkPage {
  readonly start: number;
  readonly views: readonly TaskView[];
}

interface BookmarkReads {
  readonly start: () => number;
  readonly accept: (pages: readonly BookmarkPage[], tasks: readonly TaskView[]) => void;
}

interface BookmarkState {
  readonly copy: Bookmark | null;
  readonly revision: number;
  readonly busy: boolean;
  readonly notice: 'added' | 'removed' | 'conflict' | null;
  readonly failure: BankRefusal | null;
  readonly retry: BookmarkOutcome | null;
  readonly gone: boolean;
}

export interface BankBookmarks {
  readonly reads: BookmarkReads;
  readonly states: ReadonlyMap<string, BookmarkState>;
  readonly toggle: (source: string, observed: Bookmark | null, confirm: () => boolean) => Promise<void>;
  readonly retry: (source: string) => Promise<void>;
}

function sameCopy(a: Bookmark | null, b: Bookmark | null): boolean {
  return a?.id === b?.id && a?.version === b?.version;
}

function latestCopy(copy: Bookmark | null, previous: Bookmark | null): Bookmark | null {
  return copy !== null && previous?.id === copy.id && previous.version > copy.version ? previous : copy;
}

function observedCopy(copy: Bookmark | null, revision: number): BookmarkState {
  return { copy, revision, busy: false, notice: null, failure: null, retry: null, gone: false };
}

interface BookmarkOutcome {
  readonly versions: Map<string, number>;
  failure: BankRefusal | null;
  added: string | null;
  removed: boolean;
  conflict: boolean;
}

interface BookmarkOperation extends BookmarkOutcome {
  readonly controller: AbortController;
  pages: number;
}

function verifiedCopy(copy: Bookmark | null, revision: number, outcome: BookmarkOutcome): BookmarkState {
  const version = copy === null ? 0 : (outcome.versions.get(copy.id) ?? 0);
  const accepted = copy !== null && version > copy.version ? { id: copy.id, version } : copy;
  const state = { ...observedCopy(accepted, revision), failure: outcome.failure };
  if (outcome.conflict) return { ...state, notice: 'conflict' };
  if (outcome.removed && copy === null) return { ...state, notice: 'removed' };
  if (copy?.id === outcome.added) return { ...state, notice: 'added' };
  return state;
}

function remember(operation: BookmarkOutcome, copy: Bookmark | null): void {
  if (copy !== null) operation.versions.set(copy.id, Math.max(copy.version, operation.versions.get(copy.id) ?? 0));
}

function bookmarkController(
  client: ApiClient,
  publish: (states: ReadonlyMap<string, BookmarkState>) => void,
  refreshBasket: (ids: readonly string[]) => void,
): Omit<BankBookmarks, 'states'> & { readonly mount: () => () => void } {
  const states = new Map<string, BookmarkState>();
  const operations = new Map<string, BookmarkOperation>();
  let revision = 0;
  let active = false;

  function begin(source: string, state: BookmarkState, writing = false): BookmarkOperation {
    const notice = writing ? null : state.notice;
    const added = notice === 'added' ? state.copy?.id : null;
    const operation: BookmarkOperation = {
      controller: new AbortController(),
      versions: new Map(state.retry?.versions),
      pages: 0,
      failure: state.retry?.failure ?? null,
      added: state.retry?.added ?? added ?? null,
      removed: state.retry ? state.retry.removed : notice === 'removed',
      conflict: state.retry ? state.retry.conflict : notice === 'conflict',
    };
    remember(operation, state.copy);
    operations.set(source, operation);
    states.set(source, { ...state, busy: true, notice, failure: null, retry: null });
    publish(new Map(states));
    return operation;
  }

  function finish(source: string, operation: BookmarkOperation, next: BookmarkState): void {
    if (operations.get(source) !== operation) return;
    operations.delete(source);
    const previous = states.get(source)?.copy;
    states.set(source, { ...next, revision: ++revision });
    publish(new Map(states));
    if (previous && (operation.removed || previous.id !== next.copy?.id)) refreshBasket([previous.id]);
  }

  async function reconcile(source: string, operation: BookmarkOperation): Promise<void> {
    const signal = operation.controller.signal;
    while (operations.get(source) === operation) {
      const pages = operation.pages;
      try {
        const { data, response, error } = await client.GET('/api/v1/bank/shared/tasks/{id}', {
          params: { path: { id: source } },
          signal,
        });
        if (data === undefined) throw apiErrorFrom(response.status, error);
        const found = data.bookmark ?? null;
        remember(operation, found);
        if (pages !== operation.pages) continue;
        finish(source, operation, verifiedCopy(found, revision, operation));
        return;
      } catch (thrown: unknown) {
        if (signal.aborted) return;
        if (pages !== operation.pages) continue;
        const failure = asBankRefusal(thrown);
        const gone = failure.error.status === 404;
        const next = observedCopy(states.get(source)?.copy ?? null, revision);
        finish(source, operation, { ...next, failure, gone, retry: gone ? null : operation });
        return;
      }
    }
  }

  async function toggle(source: string, observed: Bookmark | null, confirm: () => boolean): Promise<void> {
    const state = states.get(source);
    if (!active || !state || state.busy || state.retry || state.gone || !sameCopy(state.copy, observed)) return;
    if (observed !== null && observed.version > 1 && !confirm()) return;
    if (states.get(source) !== state) return;
    const operation = begin(source, state, true);
    try {
      if (observed === null) {
        const task = await copySharedTask(client, source);
        operation.added = task.id;
        remember(operation, task);
      } else {
        await removeBookmark(client, source, observed);
        operation.removed = true;
      }
    } catch (thrown: unknown) {
      const failure = asBankRefusal(thrown);
      const status = failure.error.status;
      if (observed !== null && (status === 404 || status === 409)) {
        operation.conflict = true;
      } else if (status !== 0 && status < 500 && operation.pages === 0) {
        finish(source, operation, { ...state, failure, notice: null, gone: status === 404 });
        return;
      } else {
        operation.failure = failure;
      }
    }
    await reconcile(source, operation);
  }

  async function retry(source: string): Promise<void> {
    const state = states.get(source);
    if (active && state?.retry) await reconcile(source, begin(source, state));
  }

  function accept(pages: readonly BookmarkPage[], tasks: readonly TaskView[]): void {
    if (!active) return;
    const visible = new Set(tasks.filter((task) => task.bank === 'shared').map((task) => task.id));
    for (const id of states.keys()) {
      if (!visible.has(id) && !operations.has(id)) states.delete(id);
    }
    const removed: string[] = [];
    for (const { start, views } of pages) {
      for (const { id, bookmark } of views) {
        const current = states.get(id);
        const operation = operations.get(id);
        if (operation) {
          remember(operation, bookmark ?? null);
          operation.pages += 1;
        } else if (current && current.revision > start) {
          const pending = begin(id, current);
          remember(pending, bookmark ?? null);
          void reconcile(id, pending);
        } else {
          const copy = latestCopy(bookmark ?? null, current?.copy ?? null);
          if (current?.retry) {
            states.set(id, verifiedCopy(copy, revision, current.retry));
          } else {
            const notice = current && current.copy?.id === copy?.id ? current.notice : null;
            states.set(id, { ...observedCopy(copy, revision), notice });
          }
          if (current?.copy && current.copy.id !== copy?.id) removed.push(current.copy.id);
        }
      }
    }
    publish(new Map(states));
    if (removed.length > 0) refreshBasket(removed);
  }

  function mount(): () => void {
    active = true;
    return () => {
      active = false;
      for (const operation of operations.values()) operation.controller.abort();
      operations.clear();
      states.clear();
    };
  }

  return { reads: { start: (): number => revision, accept }, toggle, retry, mount };
}

export function useBankBookmarks(): BankBookmarks {
  const client = useApiClient();
  const queries = useQueryClient();
  const [states, publish] = useState<ReadonlyMap<string, BookmarkState>>(new Map());
  const controller = useMemo(
    () =>
      bookmarkController(client, publish, (ids) => {
        const basket = queries.getQueryData<Basket>(basketKey);
        if (ids.some((id) => entryOf(basket, 'own', id) !== undefined)) {
          void queries.refetchQueries({ queryKey: basketKey, exact: true });
        }
      }),
    [client, queries],
  );
  useLayoutEffect(() => controller.mount(), [controller]);
  return { states, reads: controller.reads, toggle: controller.toggle, retry: controller.retry };
}

export function useBankSearch(reads?: BookmarkReads): BankSearch {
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
      append?: SearchResults,
    ): Promise<SearchResults> => {
      const tasks = [...(append?.tasks ?? [])];
      const observations: BookmarkPage[] = [];
      let cursor: string | null = append?.nextCursor ?? null;
      let total = 0;
      let loaded = append?.pages ?? 0;
      do {
        const start = reads?.start() ?? 0;
        const page = await searchBank(client, bank, filters, cursor, signal);
        const views = page.tasks.map(taskView);
        tasks.push(...views);
        if (bank === 'shared') observations.push({ start, views });
        cursor = page.nextCursor;
        total = page.total;
        loaded += 1;
      } while (loaded < count && cursor !== null);
      if (!signal.aborted) reads?.accept(observations, tasks);
      const pictureRevision = append?.pictureRevision ?? 0;
      return { bank, filters, tasks, nextCursor: cursor, total, pages: loaded, searchId, pictureRevision };
    },
    [client, reads],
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
    const current = shown.current;
    const cursor = current?.nextCursor ?? null;
    if (current === null || cursor === null) {
      return superseded;
    }
    return run('more', (signal) =>
      pages(current.bank, current.filters, current.pages + 1, current.searchId, signal, current),
    );
  }, [run, pages]);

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
