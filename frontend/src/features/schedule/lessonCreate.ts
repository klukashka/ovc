import { intervalOf } from './RepeatPicker.tsx';
import { useQueryClient } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type Action, type ActionState, done, refusedBy } from '../../components/ui/action.ts';
import { fieldMessage, stringField } from '../../components/ui/Form.tsx';
import type { FieldProblem } from '../../components/ui/FormProblems.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { type ApiError, useApiClient } from '../../lib/api/client.ts';
import { type NewLesson, lessonDurationLimits } from './api.ts';
import type { Audience } from './AudiencePicker.tsx';
import { calendarKey } from './keys.ts';

export const defaultDurationMinutes = 60;
export const durationPresets = [45, 60, 90] as const;

export function isLessonDuration(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= lessonDurationLimits.minimum &&
    minutes <= lessonDurationLimits.maximum &&
    minutes % lessonDurationLimits.step === 0
  );
}

export function defaultTitle(t: TFunction, audience: Audience | null): string {
  return audience?.kind === 'group'
    ? t('newLessonForm.defaultGroupTitle', { group: audience.name })
    : t('newLessonForm.defaultTitle');
}

export function lessonRefusal(t: TFunction, state: ActionState, materialGone: string | null): string | null {
  if (state.kind !== 'refused' || state.error.code === 'lesson_overlap' || state.error.code === 'email_not_verified') {
    return null;
  }
  const error = state.error;
  if (error.fieldCode('body') === 'too_many') {
    return t('newLesson.tooMany');
  }
  if (error.code === 'not_found' && materialGone !== null) {
    return materialGone;
  }
  if (error.code === 'audience_not_active' || error.code === 'not_found') {
    return t('newLessonForm.audienceChanged');
  }
  return refusalText(t, error, state.retryAfter, undefined);
}

export function lessonBody(
  data: FormData,
  audience: Audience,
  title: string,
  repeat: boolean,
  materialIds: readonly string[],
): NewLesson {
  const description = data.has('description') ? stringField(data, 'description') : '';
  const target = audience.kind === 'group' ? { group_id: audience.id } : { relationship_id: audience.id };
  const lesson: NewLesson = {
    ...target,
    title,
    date: stringField(data, 'date'),
    start: stringField(data, 'start'),
    duration_minutes: Number(stringField(data, 'duration_minutes')),
    ...(description === '' ? {} : { description }),
    ...(materialIds.length === 0 ? {} : { material_ids: [...materialIds] }),
  };
  if (!repeat) {
    return lesson;
  }
  const chosenDays = data
    .getAll('weekday')
    .flatMap((value): number[] => (typeof value === 'string' ? [Number(value)] : []));
  return {
    ...lesson,
    weekdays: chosenDays,
    interval_weeks: intervalOf(data),
    ...(data.get('series_end') === 'never' ? { open_ended: true } : { end_date: stringField(data, 'end_date') }),
  };
}

export const serverFields = [
  'title',
  'date',
  'start',
  'duration_minutes',
  'weekdays',
  'interval_weeks',
  'end_date',
  'description',
] as const;

export function serverProblems(t: TFunction, error: ApiError): readonly FieldProblem[] {
  return serverFields.flatMap((field): FieldProblem[] => {
    const message = fieldMessage(t, error, field);
    return message === undefined ? [] : [{ field, message, source: 'server' as const }];
  });
}

export interface LessonCreation {
  readonly refusals: number;
  readonly overlap: ApiError | null;
  readonly startedBy: 'submit' | 'anyway';
  readonly send: (body: NewLesson, allowOverlap: boolean) => void;
}

export function useLessonCreation(
  action: Action,
  onProblems: (problems: readonly FieldProblem[]) => void,
): LessonCreation {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [idempotencyKey] = useState((): string => crypto.randomUUID());
  const [refusals, setRefusals] = useState(0);
  const [conflictingDraft, setConflictingDraft] = useState<NewLesson | null>(null);
  const [lastOverlap, setLastOverlap] = useState<ApiError | null>(null);
  const [startedBy, setStartedBy] = useState<'submit' | 'anyway'>('submit');
  const error = action.state.kind === 'refused' ? action.state.error : null;
  const overlap = error?.code === 'lesson_overlap' ? error : action.busy && startedBy === 'anyway' ? lastOverlap : null;

  function send(body: NewLesson, confirm: boolean): void {
    const allowOverlap =
      confirm && error?.code === 'lesson_overlap' && JSON.stringify(body) === JSON.stringify(conflictingDraft);
    setStartedBy(confirm ? 'anyway' : 'submit');
    const submitted: NewLesson = { ...body, ...(allowOverlap ? { allow_overlap: true } : {}) };
    action.run(async (): Promise<ActionState> => {
      const {
        data: created,
        error: problem,
        response,
      } = await client.POST('/api/v1/lessons', {
        params: { header: { 'Idempotency-Key': idempotencyKey } },
        body: submitted,
      });
      await queryClient.invalidateQueries({ queryKey: calendarKey });
      if (created === undefined) {
        const refused = refusedBy(response, problem);
        setRefusals((count): number => count + 1);
        setConflictingDraft(refused.kind === 'refused' && refused.error.code === 'lesson_overlap' ? body : null);
        setLastOverlap(refused.kind === 'refused' && refused.error.code === 'lesson_overlap' ? refused.error : null);
        if (refused.kind === 'refused') {
          onProblems(serverProblems(t, refused.error));
        }
        return refused;
      }
      return done;
    });
  }

  return { refusals, overlap, startedBy, send };
}
