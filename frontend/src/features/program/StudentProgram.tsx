import { ProgramMaterials } from './ProgramMaterials.tsx';
import { useQuery } from '@tanstack/react-query';
import { type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { StudentHomeworkLinks } from './StudentHomeworkLinks.tsx';
import { Link, useSearchParams } from 'react-router';
import { quietButtonClass } from '../../components/ui/Form.tsx';
import { ChevronLeftIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';

export function StudentProgram({
  relationship,
  programId,
}: {
  readonly relationship: string;
  readonly programId?: string;
}): ReactElement {
  const api = useApiClient();
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const selectedLesson = params.get('lesson');
  const selectedProgram = programId ?? params.get('lesson_program');
  const query = useQuery({
    queryKey: ['published-program', relationship],
    queryFn: async ({ signal }) => {
      const { data, response, error } = await api.GET('/api/v1/my/program', {
        params: { query: { relationship_id: relationship } },
        signal,
      });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.lessons;
    },
    retry: false,
  });
  const lessons = (query.data ?? []).filter((lesson) => !programId || lesson.program_id === programId);
  const active =
    lessons.find((lesson) => lesson.id === selectedLesson && lesson.program_id === selectedProgram) ?? lessons[0];
  return (
    <div className="flex flex-col gap-4">
      <Link className={quietButtonClass + ' self-start gap-2 no-underline'} to={programId ? '/programs' : '?'}>
        <ChevronLeftIcon />
        {programId ? t('section.programs') : t('myTutors.programBack')}
      </Link>
      {!programId && <h2 className="text-heading">{t('myTutors.program')}</h2>}
      {query.isError ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : query.isPending ? (
        <DelayedLoading />
      ) : active ? (
        <div className="grid min-w-0 gap-6 desktop:grid-cols-[minmax(0,1fr)_var(--container-aside)] desktop:items-start">
          <article className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-4">
            {active.group_name && (
              <p dir="auto" className="text-small text-text-muted">
                {active.group_name}
              </p>
            )}
            <h2 dir="auto" className="font-serif text-title [overflow-wrap:anywhere]">
              {active.title}
            </h2>
            <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {active.body}
            </p>
            <ProgramMaterials key={active.program_id + active.id} program={active.program_id} lesson={active.id} />
            <StudentHomeworkLinks program={active.program_id} lesson={active.id} />
          </article>
          <aside aria-label={t('myTutors.lessons')}>
            <h2 className="text-heading">{t('myTutors.lessons')}</h2>
            <ol>
              {lessons.map((lesson) => (
                <li key={lesson.program_id + '/' + lesson.id}>
                  <button
                    type="button"
                    className="min-h-11 w-full px-2 text-start [overflow-wrap:anywhere] hover:bg-hover aria-current:bg-accent-soft"
                    aria-current={lesson === active ? 'step' : undefined}
                    onClick={() => {
                      const next = new URLSearchParams(params);
                      next.set('lesson', lesson.id);
                      if (!programId) next.set('lesson_program', lesson.program_id);
                      setParams(next);
                    }}
                  >
                    {lesson.group_name && lesson.group_name + ' · '}
                    {lesson.title}
                  </button>
                </li>
              ))}
            </ol>
          </aside>
        </div>
      ) : (
        <p>{t('myTutors.programEmpty')}</p>
      )}
    </div>
  );
}
