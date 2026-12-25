import { useQuery } from '@tanstack/react-query';
import { type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router';
import { ChevronRightIcon } from '../../components/ui/icons.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { useApiClient, apiErrorFrom, asApiError } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { myTutorsTextLoaders } from '../tutors/texts.ts';
import { StudentProgram } from './StudentProgram.tsx';

export function MyProgramsPage(): ReactElement {
  const api = useApiClient();
  const { t } = useTranslation();
  const texts = useFeatureTexts('myTutors', myTutorsTextLoaders);
  const { programId } = useParams();
  const query = useQuery({
    queryKey: ['my-programs'],
    queryFn: async ({ signal }) => {
      const { data, error, response } = await api.GET('/api/v1/my/programs', { signal });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.programs;
    },
    retry: false,
  });
  const selected = query.data?.find((program) => program.program_id === programId);
  return (
    <Page headingText={selected ? selected.group_name || selected.tutor_name : t('page.programs')}>
      {texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : query.isError ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : !texts.ready || !query.data ? (
        <DelayedLoading />
      ) : selected ? (
        <StudentProgram
          key={selected.program_id}
          relationship={selected.relationship_id}
          programId={selected.program_id}
        />
      ) : query.data.length === 0 ? (
        <div className="flex max-w-reading flex-col items-start gap-3">
          <p>{t('myTutors.programEmpty')}</p>
          <p className="text-text-muted">{t('myTutors.programHelp')}</p>
          <Link
            className="inline-flex min-h-11 items-center rounded-action px-3 text-accent-text hover:bg-hover"
            to="/schedule"
          >
            {t('section.schedule')}
          </Link>
        </div>
      ) : (
        <ul className="grid max-w-3xl gap-3">
          {query.data.map((program) => (
            <li key={program.program_id}>
              <Link
                to={'/programs/' + program.program_id}
                className="flex min-h-11 items-center justify-between gap-4 rounded-lg border border-border-strong bg-surface px-4 py-3 text-text no-underline hover:border-accent hover:bg-hover active:bg-accent-soft"
              >
                <span className="grid min-w-0 gap-1 [overflow-wrap:anywhere]">
                  <strong dir="auto">{program.group_name || t('myTutors.individualProgram')}</strong>
                  <span dir="auto" className="text-small text-text-muted">
                    {program.tutor_name}
                  </span>
                </span>
                <span className="shrink-0 text-accent-text">
                  <ChevronRightIcon />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
