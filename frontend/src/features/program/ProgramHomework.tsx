import { loadNextPage } from '../../components/ui/moreRows.ts';
import { useInfiniteQuery, useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { linkClass, quietButtonClass, errorMessage } from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { issueAddress } from '../homework/api.ts';
import { IssueAssignmentButton } from '../homework/IssueAssignment.tsx';

export function ProgramHomework({
  scope,
  id,
  name,
  lesson,
  refresh,
}: {
  readonly scope: 'students' | 'groups';
  readonly id: string;
  readonly name: string;
  readonly lesson: components['schemas']['ProgramDraftItem'];
  readonly refresh: () => Promise<void>;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const cache = useQueryClient();
  const [choosing, setChoosing] = useState(false);
  const path = { scope, id, lesson_id: lesson.id };
  const key = ['program-homework', scope, id, lesson.id];
  const query = useInfiniteQuery({
    queryKey: [...key, choosing, lesson.version],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }) => {
      const { data, response, error } = await api.GET('/api/v1/programs/{scope}/{id}/lessons/{lesson_id}/homework', {
        params: { path, query: { attached_only: !choosing, ...(pageParam ? { after: pageParam } : {}) } },
        signal,
      });
      if (!data) throw apiErrorFrom(response.status, error);
      return data;
    },
    getNextPageParam: (page) => page.next,
    retry: false,
  });
  const set = useMutation({
    mutationFn: async (item: components['schemas']['ProgramChoice']) => {
      const { response, error } = await api.PUT('/api/v1/programs/{scope}/{id}/lessons/{lesson_id}/homework', {
        params: { path },
        body: { issue_id: item.id, version: lesson.version, attached: !item.attached },
      });
      if (!response.ok) throw apiErrorFrom(response.status, error);
    },
    onSettled: async () => {
      await refresh();
      await cache.invalidateQueries({ queryKey: key });
    },
    retry: false,
  });
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <section className="flex w-full flex-col items-start gap-2">
      {scope === 'groups' && lesson.published_version > 0 && (
        <GroupReaders group={id} lesson={lesson.id} version={lesson.published_version} />
      )}
      <h3 className="text-heading">{t('homework.program.homework')}</h3>
      {query.isError ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.isPending ? (
        <DelayedLoading />
      ) : items.length === 0 ? (
        <p>{t(choosing ? 'homework.program.noChoices' : 'homework.program.noHomework')}</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-3">
              {item.title ? (
                <Link className={linkClass} to={issueAddress(item.id)} dir="auto">
                  {item.title}
                </Link>
              ) : (
                t('homework.program.erasing')
              )}
              {choosing && (
                <button
                  type="button"
                  className={quietButtonClass}
                  disabled={set.isPending}
                  onClick={() => {
                    set.mutate(item);
                  }}
                >
                  {t(item.attached ? 'homework.program.detach' : 'homework.program.attach')}
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <button
          type="button"
          className={quietButtonClass}
          disabled={query.isFetchingNextPage}
          onClick={() => void loadNextPage(query)}
        >
          {t('homework.program.more')}
        </button>
      )}
      {set.isError && <p role="alert">{errorMessage(t, asApiError(set.error), null)}</p>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={quietButtonClass}
          onClick={() => {
            set.reset();
            setChoosing(!choosing);
          }}
        >
          {t(choosing ? 'homework.program.done' : 'homework.program.chooseIssue')}
        </button>
        <IssueAssignmentButton
          opener={'program-issue-' + lesson.id}
          preset={{
            audience: { kind: scope === 'groups' ? 'group' : 'one_to_one', id, name },
            program: { program_id: lesson.program_id, lesson_id: lesson.id, version: lesson.version },
          }}
        />
      </div>
    </section>
  );
}

function GroupReaders({
  group,
  lesson,
  version,
}: {
  readonly group: string;
  readonly lesson: string;
  readonly version: number;
}): ReactElement | null {
  const api = useApiClient();
  const { t } = useTranslation();
  const query = useQuery({
    queryKey: ['program-new-readers', group, lesson, version],
    queryFn: async ({ signal }) => {
      const { data, response, error } = await api.GET('/api/v1/program-group-readers', {
        params: { query: { group, lesson } },
        signal,
      });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.items;
    },
    retry: false,
  });
  const grant = useMutation({
    mutationFn: async (relationship: string) => {
      const { response, error } = await api.POST('/api/v1/program-group-readers', {
        body: { group_id: group, lesson_id: lesson, relationship_id: relationship, published_version: version },
      });
      if (!response.ok) throw apiErrorFrom(response.status, error);
    },
    onSettled: async () => {
      await query.refetch();
    },
    retry: false,
  });
  if (query.isError)
    return (
      <LoadFailed
        error={asApiError(query.error)}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  if (!query.data?.length) return null;
  return (
    <section>
      <h3 className="text-heading">{t('homework.program.newReaders')}</h3>
      <ul>
        {query.data.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center gap-2">
            <span dir="auto">{person.name}</span>
            <button
              type="button"
              className={quietButtonClass}
              disabled={grant.isPending}
              onClick={() => {
                grant.mutate(person.id);
              }}
            >
              {t('homework.program.addReader', { name: person.name })}
            </button>
          </li>
        ))}
      </ul>
      {grant.isError && (
        <p role="alert">
          {asApiError(grant.error).code === 'conflict'
            ? t('homework.program.readerConflict')
            : errorMessage(t, asApiError(grant.error), null)}
        </p>
      )}
    </section>
  );
}
