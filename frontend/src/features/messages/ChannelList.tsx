import { useQueries, useQueryClient } from '@tanstack/react-query';
import {
  type ReactElement,
  useState,
  useRef,
  useLayoutEffect,
  useCallback,
  useSyncExternalStore,
  useEffect,
  useId,
} from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';

import { useDebouncedValue, useScheduler, useLocalToday } from '../../app/clock.ts';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, focusIsLost } from '../../components/ui/LoadState.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession, useSignedInAccount } from '../../lib/api/session.ts';
import { GroupIcon } from '../../components/ui/icons.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { ChannelFilters } from './ChannelFilters.tsx';
import { type ChannelFilter, channelFilter, channelFilterSearch } from './filters.ts';
import { compactTime } from './compactTime.ts';
import { ReadTicksIcon } from './icons.tsx';
import { type ChannelItem, type ChannelPage, fetchChannels } from './api.ts';
import { channelScopeRevision, channelsScopeRevisionKey } from './cache.ts';
import { channelLabel } from './channelLabel.ts';
import { channelPageKey } from './keys.ts';
import { useFirstChannelPage } from './firstPage.ts';
import { ChannelPresence } from './PresenceSummary.tsx';
import type { ChatTexts } from './translations.ts';

export const selectedRowClass = 'bg-accent-soft';

export function ChannelList({ texts }: { readonly texts: ChatTexts }): ReactElement {
  const searchId = useId();
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search, 200);
  const location = useLocation();
  const navigate = useNavigate();
  const filter = channelFilter(location.search);
  const first = useFirstChannelPage(q, filter);
  const me = useSignedInAccount();
  const container = useRef<HTMLDivElement>(null);
  const focusedInside = useRef(false);
  const previousFilter = useRef(filter);
  useEffect(() => {
    const record = (event: FocusEvent): void => {
      focusedInside.current = event.target instanceof Node && container.current?.contains(event.target) === true;
    };
    document.addEventListener('focusin', record);
    return (): void => {
      document.removeEventListener('focusin', record);
    };
  }, []);
  useLayoutEffect(() => {
    if (previousFilter.current === filter) return;
    previousFilter.current = filter;
    if (focusedInside.current && focusIsLost()) {
      container.current?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]')?.focus();
    }
  }, [filter]);
  return (
    <div ref={container} className="flex min-w-0 flex-col gap-3">
      <ChannelFilters
        filter={filter}
        student={me.role === 'student'}
        texts={texts}
        onChange={(next) => {
          if (next === filter) return;
          void navigate({ pathname: location.pathname, search: channelFilterSearch(next) });
        }}
      />
      <div className="flex flex-col gap-1">
        <label htmlFor={searchId}>{texts.search}</label>
        <SearchField id={searchId} value={search} clearLabel={texts.clearSearch} onValueChange={setSearch} />
      </div>
      <ChannelPages
        key={JSON.stringify([q, filter])}
        texts={texts}
        q={q}
        filter={filter}
        first={first}
        rawSearch={search}
      />
    </div>
  );
}

function ChannelPages({
  texts,
  q,
  rawSearch,
  filter,
  first,
}: {
  readonly texts: ChatTexts;
  readonly q: string;
  readonly rawSearch: string;
  readonly filter: ChannelFilter;
  readonly first: ReturnType<typeof useFirstChannelPage>;
}): ReactElement {
  const client = useApiClient();
  const me = useSignedInAccount();
  const session = useSession();
  const { channelId: openChannelId } = useParams();
  const cache = useQueryClient();
  const scheduler = useScheduler();
  useLocalToday(me.timezone);
  const subscribeScope = useCallback(
    (changed: () => void): (() => void) =>
      cache.getQueryCache().subscribe((event) => {
        const key: unknown = event.query.queryKey;
        if (Array.isArray(key) && key.length === 1 && key[0] === channelsScopeRevisionKey[0]) changed();
      }),
    [cache],
  );
  const readScope = useCallback((): number => channelScopeRevision(cache), [cache]);
  const scope = useSyncExternalStore(subscribeScope, readScope);
  const currentBoundary = first.data?.next_cursor;
  const [boundary, setBoundary] = useState<string | null | undefined>(undefined);
  const [cursors, setCursors] = useState<readonly string[]>([]);
  const [cursorScope, setCursorScope] = useState(scope);
  const [pagination, setPagination] = useState<{
    readonly cursor: string;
    readonly rawSearch: string;
    readonly boundary: string | null | undefined;
    readonly scope: number;
    readonly epoch: number;
    readonly shown: ReadonlySet<string>;
  } | null>(null);
  const focusedPagination = useRef<ReadonlySet<string> | null>(null);
  const freshFirst = first.data?.fetchedScopeRevision === scope;
  const firstReady = first.isSuccess && first.isFetchedAfterMount && freshFirst;
  const [lastFailure, setLastFailure] = useState<Error | null>(null);
  if (first.isError && first.error !== lastFailure) setLastFailure(first.error);
  if (firstReady && lastFailure !== null) setLastFailure(null);
  const activeCursors = boundary === currentBoundary && cursorScope === scope && freshFirst ? cursors : [];
  if (boundary !== currentBoundary || cursorScope !== scope) {
    setCursorScope(scope);
    setBoundary(currentBoundary);
    setCursors([]);
  }
  const tails = useQueries({
    queries: activeCursors.map((cursor) => ({
      queryKey: channelPageKey(q, filter, scope, cursor),
      queryFn: ({ signal }: { readonly signal: AbortSignal }): Promise<ChannelPage> =>
        fetchChannels(client, q, cursor, signal, filter),
      retry: false,
      refetchOnMount: 'always' as const,
    })),
  });
  const queries = [first, ...tails];
  const last = queries.at(-1);
  const byId = new Map<string, ChannelItem>();
  for (const query of queries) {
    if (!firstReady || !query.isSuccess || !query.isFetchedAfterMount) break;
    for (const item of query.data.items) {
      if (!byId.has(item.id)) byId.set(item.id, item);
    }
  }
  const channels = [...byId.values()];
  const list = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    list,
    channels.map((item) => item.id),
    'a',
  );
  const failure =
    !firstReady && lastFailure !== null && first.fetchStatus === 'idle'
      ? { error: lastFailure, refetch: first.refetch }
      : queries.find((query) => query.isError);
  const intent = pagination;
  const continuation = intent === null ? undefined : tails[activeCursors.indexOf(intent.cursor)];
  const continuationBusy = continuation?.isFetching === true;
  const pendingContinuation = intent !== null && (continuation?.isPending === true || continuation?.isError === true);
  const next = pendingContinuation ? intent.cursor : last?.data?.next_cursor;
  const validIntent =
    intent !== null &&
    intent.boundary === currentBoundary &&
    intent.rawSearch === rawSearch &&
    intent.scope === scope &&
    intent.epoch === session.currentEpoch();
  if (intent !== null && (!validIntent || !freshFirst)) setPagination(null);
  useLayoutEffect(() => {
    const pending = pagination;
    if (pending === null || focusedPagination.current === pending.shown || !validIntent || !freshFirst) return;
    if (continuation?.isSuccess !== true || continuation.isFetching || !continuation.isFetchedAfterMount) return;
    focusedPagination.current = pending.shown;
    const rows = [...(list.current?.querySelectorAll<HTMLAnchorElement>(':scope > [data-row] > a') ?? [])];
    const added = rows.find((row) => {
      const key = row.parentElement?.getAttribute('data-row');
      return key !== undefined && key !== null && !pending.shown.has(key);
    });
    if (added !== undefined) added.focus();
    else if (next === null || next === undefined) {
      const target = rows.at(-1) ?? document.querySelector<HTMLElement>('main h1');
      target?.focus();
    }
  }, [pagination, continuation, currentBoundary, freshFirst, next, scope, validIntent]);
  return (
    <section aria-label={texts.list} className="flex min-w-0 flex-col gap-3 border-t border-border">
      {!firstReady && failure === undefined ? <DelayedLoading /> : null}
      {failure === undefined ? null : (
        <LoadFailed
          error={asApiError(failure.error)}
          onRetry={() => {
            void failure.refetch();
          }}
        />
      )}
      {firstReady && channels.length === 0 ? (
        <p>
          {q !== '' || filter === 'all'
            ? texts.empty
            : filter === 'group'
              ? texts.emptyGroups
              : me.role === 'student'
                ? texts.emptyTutors
                : texts.emptyStudents}
        </p>
      ) : null}
      <ul ref={list} className="flex flex-col gap-2 pt-2 empty:hidden">
        {channels.map((channel) => {
          const selected = channel.id === openChannelId;
          return (
            <li key={channel.id} data-row={channel.id}>
              <Link
                to={`/messages/${encodeURIComponent(channel.id)}${channelFilterSearch(filter)}`}
                aria-current={selected ? 'page' : undefined}
                className={`flex min-h-14 min-w-0 items-center gap-2 rounded-lg border border-border px-3 py-2 ${selected ? selectedRowClass : channel.writable ? 'bg-surface hover:bg-hover' : 'bg-hover text-text-muted'}`}
              >
                <span className="relative inline-flex shrink-0">
                  <Avatar
                    name={channel.label_kind === null ? channelLabel(channel, texts) : ''}
                    avatarId={null}
                    size="medium"
                    colour={channel.colour}
                  />
                  {channel.kind === 'group' ? (
                    <span className="absolute -end-1 -bottom-1 inline-flex size-5 items-center justify-center rounded-full border border-surface bg-accent-soft text-accent-text">
                      <GroupIcon size={14} />
                    </span>
                  ) : null}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1">
                    <span
                      dir="auto"
                      data-chat-label=""
                      className={`min-w-0 flex-1 truncate ${channel.unread_count > 0 ? 'font-semibold' : ''}`}
                    >
                      {channelLabel(channel, texts)}
                    </span>
                    {channel.unread_count > 0 ? <span className="sr-only">{texts.unreadMark}</span> : null}
                    <ChannelPresence
                      channel={channel}
                      me={me}
                      revision={
                        queries.find((query) => query.data?.items.some((item) => item.id === channel.id))
                          ?.dataUpdatedAt ?? 0
                      }
                      onlineLabel={texts.online}
                    />
                    {channel.last_message?.peer_read == null ? null : (
                      <span
                        data-ticks={channel.last_message.peer_read ? 'read' : 'sent'}
                        className="flex shrink-0 items-center text-text-muted"
                      >
                        <ReadTicksIcon read={channel.last_message.peer_read} />
                        <span className="sr-only">
                          {channel.last_message.peer_read ? texts.readTick : texts.sentTick}
                        </span>
                      </span>
                    )}
                    {channel.last_message === null ? null : (
                      <time
                        dateTime={channel.last_message.created_at}
                        className="shrink-0 text-caption text-text-muted"
                      >
                        {compactTime(channel.last_message.created_at, me.language, me.timezone, scheduler.wallClock())}
                      </time>
                    )}
                  </span>
                  <span data-preview="" className="flex min-w-0 items-center gap-1 text-small text-text-muted">
                    <span dir="auto" className="min-w-0 flex-1 truncate">
                      {channel.tutor === null || channel.last_message?.sender_is_tutor === true ? null : (
                        <>
                          <bdi>{channel.tutor.name}</bdi> ·{' '}
                        </>
                      )}
                      {channel.unconfirmed ? (
                        <>
                          <span>{texts.unconfirmed}</span> ·{' '}
                        </>
                      ) : null}
                      {!channel.writable ? (
                        <>
                          <span>{texts.readonly}</span> ·{' '}
                        </>
                      ) : null}
                      {channel.last_message === null ? null : (
                        <span>
                          {channel.kind === 'group' ? (
                            <>
                              <bdi>
                                {channel.last_message.own
                                  ? texts.you
                                  : (channel.last_message.sender_label ?? texts.deletedUser)}
                              </bdi>
                              {': '}
                            </>
                          ) : null}
                          <bdi dir="ltr">
                            {channel.last_message.preview ??
                              (channel.last_message.attachment_count > 0 ? texts.attachment : texts.deleted)}
                          </bdi>
                        </span>
                      )}
                    </span>
                    {channel.unread_count > 0 ? (
                      <span aria-hidden="true" data-unread="" className="size-2.5 shrink-0 rounded-full bg-accent" />
                    ) : null}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {firstReady &&
      (!first.isFetching || (validIntent && pendingContinuation)) &&
      next !== undefined &&
      next !== null ? (
        <ShowMoreButton
          busy={continuationBusy}
          blocked={pendingContinuation || last?.isFetching === true}
          onMore={() => {
            setPagination({
              cursor: next,
              rawSearch,
              boundary: currentBoundary,
              scope,
              epoch: session.currentEpoch(),
              shown: new Set(channels.map((item) => item.id)),
            });
            setCursors((previous) => (previous.includes(next) ? previous : [...previous, next]));
          }}
        />
      ) : null}
    </section>
  );
}
