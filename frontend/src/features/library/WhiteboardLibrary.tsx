import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';

export function WhiteboardLibrary({ account }: { readonly account: string }): ReactElement {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const client = useApiClient();
  const boards = useQuery({
    queryKey: ['library', 'whiteboards', account],
    enabled: expanded,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await client.GET('/api/v1/library/whiteboards', { signal });
      if (data === undefined) {
        throw apiErrorFrom(response.status, error);
      }
      return data.items ?? [];
    },
  });
  const dates = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });

  return (
    <details
      open={expanded}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open);
      }}
      className="rounded-lg border border-border"
    >
      <summary className="cursor-pointer rounded-lg px-4 py-3 font-semibold">{t('library.whiteboards')}</summary>
      <div className="flex flex-col gap-3 px-4 pb-4">
        {expanded && boards.isLoading ? <DelayedLoading /> : null}
        {boards.isError ? (
          <LoadFailed
            error={asApiError(boards.error)}
            onRetry={() => {
              void boards.refetch();
            }}
          />
        ) : null}
        {boards.data?.length === 0 ? (
          <p>{t('library.whiteboardsEmpty')}</p>
        ) : boards.data !== undefined ? (
          <>
            <p>{t('library.whiteboardsReuse')}</p>
            <ul className="divide-y divide-border">
              {boards.data.map((board) => (
                <li key={board.id} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2">
                  <span className="min-w-0 whitespace-normal break-words font-medium">{board.title}</span>
                  <time dateTime={board.created_at}>{dates.format(new Date(board.created_at))}</time>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </div>
    </details>
  );
}
