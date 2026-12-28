import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';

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
      <ul className="flex flex-col gap-2">
        {boards.data.map((board) => (
          <li
            key={board.id}
            className="flex flex-wrap items-baseline justify-between gap-3 rounded-lg border border-border bg-surface px-4 py-3"
          >
            <span dir="auto" className="min-w-0 break-words font-medium">
              {board.title}
            </span>
            <time dateTime={board.created_at} className="text-small text-text-muted">
              {dates.format(Date.parse(board.created_at))}
            </time>
          </li>
        ))}
      </ul>
      {embedded ? null : <p className="text-small text-text-muted">{t('library.whiteboardsReuse')}</p>}
    </section>
  );
}
