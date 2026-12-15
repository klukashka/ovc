import { useQuery } from '@tanstack/react-query';
import { type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { linkClass } from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
type Location = { readonly program: string; readonly lesson: string } | { readonly submission: string };
export function StudentHomeworkLinks(location: Location): ReactElement | null {
  const api = useApiClient();
  const { t } = useTranslation();
  const filter = 'submission' in location ? { submission: location.submission } : { program: location.program };
  const query = useQuery({
    queryKey: ['published-program-homework', filter],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET('/api/v1/my/program-homework', {
        params: { query: filter },
        signal,
      });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.items;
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
  if (!query.data) return <DelayedLoading />;
  if ('submission' in location)
    return (
      <>
        {query.data.map((item) => (
          <Link
            className={linkClass}
            key={item.program_id + item.lesson_id}
            to={'/programs/' + item.program_id + '?lesson=' + item.lesson_id}
          >
            {t('assignment.programLesson', { title: item.lesson_title })}
          </Link>
        ))}
      </>
    );
  const items = query.data.filter((item) => item.lesson_id === location.lesson);
  return (
    <section>
      <h3 className="text-heading">{t('myTutors.homework')}</h3>
      {items.length === 0 ? (
        <p>{t('myTutors.noHomework')}</p>
      ) : (
        <ul>
          {items.map((item) => (
            <li key={item.submission_id}>
              <Link className={linkClass} to={'/homework/' + item.submission_id}>
                {item.title}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
