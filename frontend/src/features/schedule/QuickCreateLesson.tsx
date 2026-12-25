import type { Recurrence } from './seriesPreview.ts';
import { RepeatPicker, intervalOf } from './RepeatPicker.tsx';
import type { TFunction } from 'i18next';
import { type ReactElement, type RefObject, type SyntheticEvent, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type ActionState, useAction } from '../../components/ui/action.ts';
import { CloseButton } from '../../components/ui/CloseButton.tsx';
import { DraftPanel } from './DraftPanel.tsx';
import { RangeFields } from './RangeFields.tsx';
import { type SelectedSlot } from './lessonRange.ts';
import { isoWeekday } from '../../lib/time/localDates.ts';
import { DescriptionField, SeriesFields } from './LessonDetails.tsx';
import { MaterialsField } from './MaterialPicker.tsx';
import { type PickedMaterial, idsOf } from './materials.ts';
import { useMaterialTexts } from './materialTexts.ts';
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
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { lessonDurationLimits } from './api.ts';
import { type Audience, AudiencePicker } from './AudiencePicker.tsx';
import { formatDay } from './calendarFormat.ts';
import {
  defaultTitle,
  durationPresets,
  isLessonDuration,
  lessonBody,
  lessonRefusal,
  serverProblems,
  useLessonCreation,
} from './lessonCreate.ts';
import { InputField, titleLimit } from './LessonFields.tsx';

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

export function QuickCreateTexts({ onReady }: { readonly onReady: (ready: boolean | null) => void }): null {
  const texts = useFeatureTexts('newLessonForm', newLessonFormTextLoaders);
  useEffect((): void => {
    onReady(texts.pending ? null : texts.ready);
  }, [texts.pending, texts.ready, onReady]);
  return null;
}

export function QuickCreateLesson({
  slot,
  anchor,
  returnFocus,
  onClose,
  onCreated,
  folded,
  onFold,
  onRange,
  onDuration,
}: {
  readonly slot: SelectedSlot;
  readonly anchor: HTMLElement;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
  readonly onCreated: () => void;
  readonly folded: boolean;
  readonly onFold: () => void;
  readonly onRange: (value: SelectedSlot) => void;
  readonly onDuration: (minutes: number) => void;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const [repeat, setRepeat] = useState(false);
  const [rule, setRule] = useState<Omit<Recurrence, 'date' | 'start'>>({
    interval: 1,
    weekdays: [isoWeekday(slot.date)],
    openEnded: false,
    endDate: slot.date,
  });
  function readRule(event: SyntheticEvent<HTMLFormElement>): void {
    const data = new FormData(event.currentTarget);
    if (data.get('frequency') === '0') return;
    const endDate = data.get('end_date');
    setRule({
      interval: intervalOf(data),
      weekdays: data.has('series_end') ? data.getAll('weekday').map(Number) : [isoWeekday(slot.date)],
      openEnded: data.get('series_end') === 'never',
      endDate: typeof endDate === 'string' ? endDate : slot.date,
    });
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) {
      const name = event.target.name;
      problems.edited(
        name === 'weekday'
          ? 'weekdays'
          : name === 'frequency'
            ? 'interval_weeks'
            : name === 'series_end'
              ? 'end_date'
              : name,
        undefined,
      );
    }
  }
  const [materials, setMaterials] = useState<readonly PickedMaterial[]>([]);
  const texts = useMaterialTexts();
  const [invalidSlot, setInvalidSlot] = useState<{ slot: SelectedSlot; field: 'start' | 'end' | 'duration' } | null>(
    null,
  );
  const invalid = invalidSlot?.slot === slot ? invalidSlot.field : null;
  const [audience, setAudience] = useState<Audience | null>(null);
  const [title, setTitle] = useState((): string => defaultTitle(t, null));
  const [titleEdited, setTitleEdited] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const changeButton = useRef<HTMLButtonElement>(null);
  const durationField = useRef<HTMLInputElement>(null);
  const headingId = useId();
  const slotId = useId();
  const titleId = useId();
  const titleHintId = useId();
  const titleErrorId = useId();
  const problems = useFieldProblems();
  const action = useAction((settled): void => {
    if (settled.kind === 'done') {
      onCreated();
      returnFocus.current?.focus();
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
  const refusal =
    materials.length > 0 && error?.code === 'not_found' ? texts.materialGone : quickRefusal(t, action.state);
  const titleError = problems.message('title');

  useEffect((): void => {
    const field = durationField.current;
    if (field && Number(field.value) !== slot.durationMinutes) field.value = String(slot.durationMinutes);
  }, [slot.durationMinutes]);

  function durationChanged(): void {
    setInvalidSlot(null);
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
    if (repeat && !data.has('weekday')) {
      problems.refuse([{ field: 'weekdays', message: t('newLessonForm.weekdaysRequired'), source: 'client' }]);
      return;
    }
    if (invalid === 'end' || invalid === 'start') {
      form.current
        .querySelector<HTMLInputElement>(invalid === 'start' ? '[name="start"]' : '[data-range-end="time"]')
        ?.focus();
      return;
    }
    if (chosenDuration(durationField.current) === null) {
      setInvalidSlot({ slot, field: 'duration' });
      durationField.current?.focus();
      return;
    }
    creation.send(lessonBody(data, audience, title, repeat, idsOf(materials)), allowOverlap);
  }

  function submit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    event.preventDefault();
    send(false);
  }

  function close(): void {
    if (!action.busy) {
      onClose();
      returnFocus.current?.focus();
    }
  }
  return (
    <DraftPanel
      folded={folded}
      onFold={onFold}
      busy={action.busy}
      labelledBy={headingId}
      describedBy={slotId}
      anchor={anchor}
      returnFocus={returnFocus}
      initialFocus={searchField}
      fallbackFocus={changeButton}
      onClose={close}
    >
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id={headingId} className="text-heading">
            {t('schedulePage.newLesson')}
          </h2>
          <CloseButton unavailable={action.busy} label={t('newLessonForm.quick.close')} onClick={close} />
        </div>
        <p id={slotId} className="text-small text-text-muted">
          {t('newLessonForm.quick.slot', { date: formatDay(slot.date, me.language), time: slot.start })}
        </p>
        <form
          ref={form}
          onSubmit={submit}
          onInput={inputChanged}
          onChange={readRule}
          noValidate
          className="flex flex-col gap-2"
        >
          <AudiencePicker
            purpose="lesson"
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
          <RangeFields
            invalid={invalid === 'end'}
            invalidStart={invalid === 'start'}
            slot={slot}
            zone={me.timezone}
            onRange={(value) => {
              setInvalidSlot(null);
              onRange(value);
            }}
            onInvalid={(field) => {
              setInvalidSlot({ slot, field });
            }}
          />

          <InputField
            label={t('newLesson.duration')}
            name="duration_minutes"
            type="number"
            defaultValue={String(slot.durationMinutes)}
            inputRef={durationField}
            min={lessonDurationLimits.minimum}
            max={lessonDurationLimits.maximum}
            step={lessonDurationLimits.step}
            error={
              invalid === 'duration' ? t('newLessonForm.quick.invalidRange') : problems.message('duration_minutes')
            }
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
          <RepeatPicker initialWeeks={0} onRepeat={setRepeat} message={problems.message} />
          {repeat ? (
            <SeriesFields
              onSuggested={(date) => {
                setRule((previous) => ({ ...previous, endDate: date }));
                problems.edited('end_date', undefined);
              }}
              message={problems.message}
              when={{ ...rule, date: slot.date, start: slot.start }}
              chosenWeekdays={[isoWeekday(slot.date)]}
            />
          ) : null}
          <DescriptionField error={problems.message('description')} />
          <details>
            <summary className="cursor-pointer py-3 text-label">{texts.materials}</summary>
            <MaterialsField busy={action.busy} chosen={materials} onChange={setMaterials} />
          </details>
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
          <div className="sticky -bottom-4 z-10 -mx-4 -mb-4 border-t border-border bg-surface px-4 py-4">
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
                onClick={() => {
                  onFold();
                  returnFocus.current?.focus({ preventScroll: true });
                }}
              >
                {t('newLessonForm.quick.fold')}
              </ActionButton>
            </FormActions>
          </div>
        </form>
      </div>
    </DraftPanel>
  );
}
