import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { type ReactElement, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { DeleteBoardCopy } from './boards/DeleteBoardCopy.tsx';

type WhiteboardItems = readonly components['schemas']['WhiteboardMetadata'][];

function searchValue(text: string): string {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[«»„“”‟]/gu, '"')
    .replace(/[‘’‚‛′‹›]/gu, "'")
    .replace(/[‐‑‒–—―−]/gu, '-')
    .trim()
    .replace(/\s+/gu, ' ');
}

export function useLibraryWhiteboards(
  account: string,
  search: string | null,
  enabled: boolean,
): UseQueryResult<WhiteboardItems> {
  const client = useApiClient();
  const term = search === null ? null : searchValue(search);
  return useQuery<WhiteboardItems>({
    queryKey: ['library', 'whiteboards', account],
    enabled,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await client.GET('/api/v1/library/whiteboards', { signal });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data.items ?? [];
    },
    select: (items) => (term === null ? items : items.filter((item) => searchValue(item.title).includes(term))),
    retry: false,
  });
}

export function WhiteboardLibrary({
  boards,
  searching,
  embedded = false,
}: {
  readonly boards: UseQueryResult<WhiteboardItems>;
  readonly searching: boolean;
  readonly embedded?: boolean;
}): ReactElement | null {
  const { t, i18n } = useTranslation();
  const { id: account } = useSignedInAccount();
  const list = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    list,
    (boards.data ?? []).map(({ id }) => id),
    '[data-row-link]',
  );
  const dates = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  if (boards.isError) {
    return (
      <LoadFailed
        error={asApiError(boards.error)}
        onRetry={() => {
          void boards.refetch();
        }}
      />
    );
  }
  if (boards.data === undefined) {
    return <DelayedLoading />;
  }
  if (boards.data.length === 0) {
    return embedded ? null : <p>{t(searching ? 'library.nothingFound' : 'library.whiteboardsEmpty')}</p>;
  }
  return (
    <section aria-label={t('library.boardsTab')} className="flex flex-col gap-2">
      {embedded ? <h2 className="text-heading">{t('library.boardsTab')}</h2> : null}
      <ul ref={list} className="flex flex-col gap-2">
        {boards.data.map((board) => (
          <li
            key={board.id}
            data-row={board.id}
            className="relative isolate flex flex-wrap items-baseline justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3"
          >
            <div className="flex min-w-0 grow basis-40 flex-col gap-1">
              <Link
                to={`/homework/library/whiteboards/${encodeURIComponent(board.id)}`}
                data-row-link=""
                dir="auto"
                className="w-fit max-w-full break-words font-medium hover:underline after:absolute after:inset-0 after:rounded-lg after:content-['']"
              >
                {board.title}
              </Link>
              {board.is_copy === true ? (
                <span className="text-small text-text-muted">{t('library.boardLessonCopy')}</span>
              ) : null}
            </div>
            <time dateTime={board.created_at} className="text-small text-text-muted">
              {dates.format(Date.parse(board.created_at))}
            </time>
            {board.is_copy === true ? (
              <div className="relative z-10">
                <DeleteBoardCopy id={board.id} title={board.title} account={account} />
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {embedded ? null : <p className="text-small text-text-muted">{t('library.whiteboardsReuse')}</p>}
    </section>
  );
}
