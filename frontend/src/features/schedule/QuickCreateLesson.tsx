import type { TFunction } from 'i18next';
import { type ReactElement, type RefObject, type SyntheticEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type ActionState, useAction } from '../../components/ui/action.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { type FieldProblem, namedField, useFieldProblems } from '../../components/ui/FormProblems.tsx';
import { Refusal } from '../../components/ui/Refusal.tsx';
import { CrossIcon } from '../../components/ui/icons.tsx';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { lessonDurationLimits } from './api.ts';
import { type Audience, AudiencePicker } from './AudiencePicker.tsx';
import { formatDay } from './calendarFormat.ts';
import {
  defaultDurationMinutes,
  defaultTitle,
  durationPresets,
  isLessonDuration,
  lessonBody,
  lessonRefusal,
  serverProblems,
  useLessonCreation,
} from './lessonCreate.ts';
import { InputField, titleLimit } from './LessonFields.tsx';
import type { LessonPrefill } from './newLesson.ts';
import { newLessonFormTextLoaders } from './newLessonTexts.ts';
import { OverlapWarning } from './OverlapWarning.tsx';

const ownFields: readonly string[] = ['title', 'duration_minutes'];

function isOwnField(field: string): boolean {
  return ownFields.includes(field);
}

function chosenDuration(field: HTMLInputElement | null): number | null {
  if (field === null || field.value === '') {
    return null;
  }
  const minutes = Number(field.value);
  return isLessonDuration(minutes) ? minutes : null;
}

function quickRefusal(t: TFunction, state: ActionState): string | null {
  if (state.kind !== 'refused') {
    return null;
  }
  const fieldProblems = serverProblems(t, state.error);
  if (fieldProblems.length === 0) {
    return lessonRefusal(t, state, null);
  }
  const absentFieldMessages = fieldProblems
    .filter((problem): boolean => !isOwnField(problem.field))
    .map((problem): string => problem.message);
  return absentFieldMessages.length === 0 ? null : absentFieldMessages.join(' ');
}

export function QuickCreateTexts({ onReady }: { readonly onReady: (ready: boolean) => void }): null {
  const texts = useFeatureTexts('newLessonForm', newLessonFormTextLoaders);
  useEffect((): void => {
    onReady(texts.ready);
  }, [texts.ready, onReady]);
  return null;
}

export function QuickCreateLesson({
  slot,
  anchor,
  returnFocus,
  onClose,
  onCreated,
  onMoreOptions,
  onDuration,
}: {
  readonly slot: LessonPrefill;
  readonly anchor: HTMLElement;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly onCreated: () => void;
  readonly onMoreOptions: (prefill: LessonPrefill) => void;
  readonly onDuration: (minutes: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const [open, setOpen] = useState(true);
  const [audience, setAudience] = useState<Audience | null>(null);
  const [title, setTitle] = useState((): string => defaultTitle(t, null));
  const [titleEdited, setTitleEdited] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const durationField = useRef<HTMLInputElement>(null);
  const handoff = useRef<LessonPrefill | null>(null);
  const created = useRef(false);
  const headingId = useId();
  const slotId = useId();
  const titleId = useId();
  const titleHintId = useId();
  const titleErrorId = useId();
  const problems = useFieldProblems();
  const action = useAction((settled): void => {
    if (settled.kind === 'done') {
      created.current = true;
      setOpen(false);
    }
  });
  const creation = useLessonCreation(action, (refused: readonly FieldProblem[]): void => {
    problems.refuse(refused);
    if (refused.some((problem): boolean => !isOwnField(problem.field))) {
      return;
    }
    const first = ownFields.find((field): boolean => refused.some((problem): boolean => problem.field === field));
    if (first !== undefined) {
      namedField(form.current, first)?.focus();
    }
  });
  const error = action.state.kind === 'refused' ? action.state.error : null;
  const refusal = quickRefusal(t, action.state);
  const titleError = problems.message('title');

  function durationChanged(): void {
    problems.edited('duration_minutes', undefined);
    const minutes = chosenDuration(durationField.current);
    if (minutes !== null) {
      onDuration(minutes);
    }
  }

  function inputChanged(event: SyntheticEvent<HTMLFormElement>): void {
    if (event.target instanceof HTMLInputElement && event.target.name === 'duration_minutes') {
      durationChanged();
    }
  }

  function send(allowOverlap: boolean): void {
    if (action.busy || form.current === null) {
      return;
    }
    if (audience === null) {
      action.reset();
      problems.refuse([{ field: 'audience', message: t('newLessonForm.audienceRequired'), source: 'client' }]);
      searchField.current?.focus();
      return;
    }
    const data = new FormData(form.current);
    data.set('date', slot.date);
    data.set('start', slot.start);
    problems.cleared();
    creation.send(lessonBody(data, audience, title, false, []), allowOverlap);
  }

  function submit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    event.preventDefault();
    send(false);
  }

  function close(): void {
    if (!action.busy) {
      setOpen(false);
    }
  }

  function closed(): void {
    if (handoff.current !== null) {
      onMoreOptions(handoff.current);
    } else if (created.current) {
      onCreated();
    } else {
      onClose();
    }
  }

  return (
    <ModalDialog
      open={open}
      busy={action.busy}
      labelledBy={headingId}
      describedBy={slotId}
      anchor={anchor}
      closeOnOutsideClick
      returnFocus={returnFocus}
      initialFocus={searchField}
      onClose={closed}
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="text-heading">
            {t('schedule.newLesson')}
          </h2>
          <ActionButton
            busy={false}
            unavailable={action.busy}
            label={t('newLessonForm.quick.close')}
            onClick={close}
            className={`${quietButtonClass} size-11 shrink-0 px-0`}
          >
            <CrossIcon />
          </ActionButton>
        </div>
        <p id={slotId} className="text-small text-text-muted">
          {t('newLessonForm.quick.slot', { date: formatDay(slot.date, me.language), time: slot.start })}
        </p>
        <form ref={form} onSubmit={submit} onInput={inputChanged} noValidate className="flex flex-col gap-4">
          <AudiencePicker
            chosen={audience}
            preselected={null}
            searchField={searchField}
            changeButton={changeButton}
            error={problems.message('audience')}
            onChoose={(chosen): void => {
              setAudience(chosen);
              problems.edited('audience', undefined);
              if (!titleEdited) {
                setTitle(defaultTitle(t, chosen));
              }
            }}
            onClear={(): void => {
              setAudience(null);
              if (!titleEdited) {
                setTitle(defaultTitle(t, null));
              }
            }}
          />
          <div className="flex flex-col gap-1">
            <label htmlFor={titleId} className="text-label">
              {t('newLesson.lessonTitle')}
            </label>
            <p id={titleHintId} className="text-small text-text-muted">
              {t('newLesson.titleHint')}
            </p>
            <input
              id={titleId}
              name="title"
              type="text"
              autoComplete="off"
              maxLength={titleLimit}
              dir="auto"
              value={title}
              aria-invalid={titleError === undefined ? undefined : true}
              aria-describedby={titleError === undefined ? titleHintId : `${titleHintId} ${titleErrorId}`}
              onChange={(event): void => {
                setTitle(event.target.value);
                setTitleEdited(true);
                problems.edited('title', undefined);
              }}
              className={fieldClass}
            />
            {titleError === undefined ? null : (
              <p id={titleErrorId} className="text-small text-danger">
                {titleError}
              </p>
            )}
          </div>
          <InputField
            label={t('newLesson.duration')}
            name="duration_minutes"
            type="number"
            defaultValue={String(defaultDurationMinutes)}
            inputRef={durationField}
            min={lessonDurationLimits.minimum}
            max={lessonDurationLimits.maximum}
            step={lessonDurationLimits.step}
            error={problems.message('duration_minutes')}
          />
          <ul aria-label={t('newLessonForm.durationPresets')} className="flex flex-wrap gap-2">
            {durationPresets.map((preset): ReactElement => (
              <li key={preset}>
                <button
                  type="button"
                  className="min-h-11 rounded-md border border-border-strong px-3 text-small hover:border-accent"
                  onClick={(): void => {
                    if (durationField.current !== null) {
                      durationField.current.value = String(preset);
                      durationChanged();
                    }
                  }}
                >
                  {t('newLessonForm.minutes', { count: preset })}
                </button>
              </li>
            ))}
          </ul>
          {error?.code === 'email_not_verified' ? <Refusal state={action.state} confirmation="schedule" /> : null}
          {refusal === null ? null : <FormAlert key={creation.refusals}>{refusal}</FormAlert>}
          {creation.overlap === null ? null : (
            <OverlapWarning
              key={creation.refusals}
              error={creation.overlap}
              language={me.language}
              timeZone={me.timezone}
              busy={action.busy && creation.startedBy === 'anyway'}
              unavailable={action.busy}
              onConfirm={(): void => {
                send(true);
              }}
            />
          )}
          <FormActions>
            <ActionButton
              type="submit"
              busy={action.busy && creation.startedBy === 'submit'}
              unavailable={action.busy}
              className={primaryButtonClass}
            >
              {t('newLessonForm.submit')}
            </ActionButton>
            <ActionButton
              busy={false}
              unavailable={action.busy}
              className={quietButtonClass}
              onClick={(): void => {
                const durationMinutes = chosenDuration(durationField.current);
                handoff.current = {
                  date: slot.date,
                  start: slot.start,
                  ...(durationMinutes === null ? {} : { durationMinutes }),
                  ...(audience === null ? {} : { audience }),
                  ...(titleEdited ? { title } : {}),
                };
                close();
              }}
            >
              {t('newLessonForm.quick.moreOptions')}
            </ActionButton>
          </FormActions>
        </form>
      </div>
    </ModalDialog>
  );
}
