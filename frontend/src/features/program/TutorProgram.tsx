import { ProgramMaterials } from './ProgramMaterials.tsx';
import { useMutation, useQuery } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  ActionButton,
  errorMessage,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
  SubmitButton,
} from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';

import { useSearchParams } from 'react-router';
import { ProgramHomework } from './ProgramHomework.tsx';
type Draft = components['schemas']['ProgramDraftItem'];

export function TutorProgram({
  scope,
  id,
  name,
}: {
  readonly scope: 'students' | 'groups';
  readonly id: string;
  readonly name: string;
}): ReactElement {
  const { t } = useTranslation();
  const api = useApiClient();
  const path = { scope, id };
  const [params, setParams] = useSearchParams();
  const selected = params.get('lesson');
  function select(lesson: string): void {
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        next.set('lesson', lesson);
        return next;
      },
      { replace: true },
    );
  }
  const [edit, setEdit] = useState<Draft | null>(null);
  const query = useQuery({
    queryKey: ['program', scope, id],
    queryFn: async ({ signal }) => {
      const { response, data, error } = await api.GET('/api/v1/programs/{scope}/{id}/lessons', {
        params: { path },
        signal,
      });
      if (!data) throw apiErrorFrom(response.status, error);
      return data.lessons;
    },
    retry: false,
  });
  const save = useMutation({
    mutationFn: async (draft: Draft) => {
      const { response, error } = await api.PUT('/api/v1/programs/{scope}/{id}/lessons/{lesson_id}', {
        params: { path: { ...path, lesson_id: draft.id } },
        body: { title: draft.title, body: draft.body, version: draft.version },
      });
      if (!response.ok) throw apiErrorFrom(response.status, error);
    },
    onSuccess: async (_, draft) => {
      await query.refetch();
      select(draft.id);
      setEdit(null);
    },
    retry: false,
  });
  const publish = useMutation({
    mutationFn: async (draft: Draft) => {
      const { response, error } = await api.POST('/api/v1/programs/{scope}/{id}/lessons/{lesson_id}/publication', {
        params: { path: { ...path, lesson_id: draft.id } },
        body: { version: draft.version },
      });
      if (!response.ok) throw apiErrorFrom(response.status, error);
    },
    onSuccess: async () => {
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
  if (!query.data) return <DelayedLoading />;
  const active = query.data.find((lesson) => lesson.id === selected) ?? query.data[0];
  return (
    <div className="grid min-w-0 gap-6 desktop:grid-cols-[minmax(0,1fr)_var(--container-aside)] desktop:items-start">
      <section className="flex min-w-0 flex-col items-start gap-3 rounded-lg border border-border bg-surface p-4">
        {edit ? (
          <form
            className="flex w-full flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!save.isPending) save.mutate(edit);
            }}
          >
            <label>
              {t('homework.program.title')}
              <input
                required
                maxLength={200}
                className={fieldClass}
                value={edit.title}
                disabled={save.isPending}
                onChange={(event) => {
                  setEdit({ ...edit, title: event.target.value });
                }}
              />
            </label>
            <label>
              {t('homework.program.body')}
              <textarea
                rows={8}
                maxLength={10000}
                className={fieldClass}
                value={edit.body}
                disabled={save.isPending}
                onChange={(event) => {
                  setEdit({ ...edit, body: event.target.value });
                }}
              />
            </label>
            {save.isError ? <p role="alert">{errorMessage(t, asApiError(save.error), null)}</p> : null}
            <div className="flex flex-wrap gap-2">
              <SubmitButton busy={save.isPending}>{t('homework.program.save')}</SubmitButton>
              <ActionButton
                busy={save.isPending}
                className={quietButtonClass}
                onClick={() => {
                  save.reset();
                  setEdit(null);
                }}
              >
                {t('homework.program.cancel')}
              </ActionButton>
            </div>
          </form>
        ) : active ? (
          <>
            <h2 dir="auto" className="font-serif text-title [overflow-wrap:anywhere]">
              {active.title}
            </h2>
            <p className="text-small text-text-muted">
              {active.published_version === 0
                ? t('homework.program.draft')
                : active.published_version === active.version
                  ? t('homework.program.published')
                  : t('homework.program.changed')}
            </p>
            <p dir="auto" className="whitespace-pre-wrap [overflow-wrap:anywhere]">
              {active.body}
            </p>
            <ProgramMaterials
              key={active.id + '-materials'}
              program={active.program_id}
              lesson={active.id}
              editor={{ scope, id, version: active.version, refresh: () => query.refetch() }}
            />
            <ProgramHomework
              key={active.id}
              scope={scope}
              id={id}
              name={name}
              lesson={active}
              refresh={async () => {
                await query.refetch();
              }}
            />
            {active.published_version !== active.version && (
              <ActionButton
                className={primaryButtonClass}
                busy={publish.isPending}
                onClick={() => {
                  publish.mutate(active);
                }}
              >
                {active.published_version > 0
                  ? t('homework.program.republish')
                  : scope === 'groups'
                    ? t('homework.program.publishGroup')
                    : t('homework.program.publishStudent')}
              </ActionButton>
            )}
            {publish.isError && <p role="alert">{errorMessage(t, asApiError(publish.error), null)}</p>}
            <button
              disabled={publish.isPending}
              className={quietButtonClass}
              type="button"
              onClick={() => {
                save.reset();
                setEdit(active);
              }}
            >
              {t('homework.program.edit')}
            </button>
          </>
        ) : (
          <p>{t('homework.program.empty')}</p>
        )}
      </section>
      <aside aria-label={t('homework.program.lessons')} className="flex min-w-0 flex-col gap-3">
        <h2 className="text-heading">{t('homework.program.lessons')}</h2>
        <ol>
          {query.data.map((lesson) => (
            <li key={lesson.id}>
              <button
                disabled={edit !== null}
                type="button"
                aria-current={lesson.id === active?.id ? 'step' : undefined}
                className="min-h-11 w-full rounded-sm px-3 text-start [overflow-wrap:anywhere] hover:bg-hover aria-current:bg-accent-soft"
                onClick={() => {
                  publish.reset();
                  select(lesson.id);
                }}
              >
                {lesson.title}
              </button>
            </li>
          ))}
        </ol>
        <button
          type="button"
          disabled={edit !== null}
          className={quietButtonClass}
          onClick={() => {
            save.reset();
            setEdit({
              program_id: active?.program_id ?? '',
              id: crypto.randomUUID(),
              title: '',
              body: '',
              version: 0,
              published_version: 0,
            });
          }}
        >
          {t('homework.program.add')}
        </button>
      </aside>
    </div>
  );
}
