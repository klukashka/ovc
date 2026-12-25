import { quietButtonClass } from '../../components/ui/Form.tsx';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { InputField, descriptionLimit } from './LessonFields.tsx';
import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { isLocalDate } from '../../lib/time/localDates.ts';
import { formatFullDate, formatWeekdayName } from './calendarFormat.ts';
import { usePreview, type Recurrence } from './seriesPreview.ts';
export const weekdays = [1, 2, 3, 4, 5, 6, 7];

export function SeriesFields({
  message,
  when,
  chosenWeekdays,
  onSuggested,
}: {
  readonly message: (field: string) => string | undefined;
  readonly when: Recurrence;
  readonly onSuggested: (date: string) => void;
  readonly chosenWeekdays: readonly number[];
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const dates = usePreview(when);
  const offer = !when.openEnded && (dates?.length === 0 || when.endDate < when.date);
  const fallback = usePreview(offer ? { ...when, openEnded: true } : { ...when, weekdays: [] });
  const first = offer ? fallback?.[0] : undefined;
  const endField = useRef<HTMLInputElement>(null);
  const endPicker = useId();
  const [open, setOpen] = useState(false);
  const weekdaysId = useId();
  const weekdaysErrorId = useId();
  const weekdaysError = message('weekdays');
  return (
    <div className="flex flex-col gap-4">
      <fieldset
        aria-labelledby={weekdaysId}
        aria-describedby={weekdaysError === undefined ? undefined : weekdaysErrorId}
        className="flex flex-col gap-2"
      >
        <legend id={weekdaysId} className="text-label">
          {t('newLessonForm.weekdays')}
        </legend>
        <ul className="flex flex-wrap gap-2">
          {weekdays.map((weekday) => (
            <li key={weekday}>
              <label className="inline-flex min-h-11 items-center gap-2 rounded-md border border-border-strong px-3 text-small has-checked:border-accent has-checked:text-strong">
                <input
                  type="checkbox"
                  name="weekday"
                  value={weekday}
                  defaultChecked={chosenWeekdays.includes(weekday)}
                  className="size-4 accent-accent"
                />
                <span aria-hidden="true">{formatWeekdayName(weekday, me.language, 'short')}</span>
                <span className="sr-only">{formatWeekdayName(weekday, me.language, 'long')}</span>
              </label>
            </li>
          ))}
        </ul>
        {when.weekdays.length === 0 && weekdaysError === undefined ? (
          <p className="text-small text-text-muted">{t('newLessonForm.daysHint')}</p>
        ) : null}
        {weekdaysError === undefined ? null : (
          <p id={weekdaysErrorId} className="text-small text-danger">
            {weekdaysError}
          </p>
        )}
      </fieldset>
      <div className="flex flex-col gap-1">
        <label htmlFor={endPicker} className="text-label">
          {t('newLessonForm.ends')}
        </label>
        <div className="relative">
          <select
            id={endPicker}
            name="series_end"
            className={selectClass}
            value={open ? 'never' : 'date'}
            onChange={(event) => {
              setOpen(event.target.value === 'never');
            }}
          >
            <option value="date">{t('newLessonForm.endsOn')}</option>
            <option value="never">{t('newLessonForm.neverEnds')}</option>
          </select>
          <SelectChevron />
        </div>
      </div>
      {open ? null : (
        <InputField
          label={t('newLessonForm.endDate')}
          name="end_date"
          inputRef={endField}
          type="date"
          defaultValue={when.endDate}
          error={message('end_date')}
        />
      )}
      {first !== undefined && isLocalDate(first) && first > when.endDate ? (
        <button
          type="button"
          className={quietButtonClass}
          onClick={() => {
            const field = endField.current;
            if (!field) return;
            field.value = first;
            field.focus();
            onSuggested(first);
          }}
        >
          {t('newLessonForm.useDate', { date: formatFullDate(first, me.language) })}
        </button>
      ) : null}
      <p aria-live="polite" className="text-small text-text-muted">
        {dates === null ? null : dates.length === 0 ? (
          t('newLessonForm.noDates')
        ) : (
          <>
            {t('newLessonForm.upcoming')} ·{' '}
            {dates.map((date) => (isLocalDate(date) ? formatFullDate(date, me.language) : '')).join(' · ')}
          </>
        )}
      </p>
    </div>
  );
}

export function DescriptionField({ error }: { readonly error: string | undefined }): ReactElement {
  const { t } = useTranslation();
  const descriptionId = useId();
  const errorId = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const [opened, setOpened] = useState(false);
  const focusOnOpen = useRef(false);
  const shown = opened || error !== undefined;

  useEffect(() => {
    if (focusOnOpen.current) {
      field.current?.focus();
    }
    focusOnOpen.current = false;
  });

  if (!shown) {
    return (
      <p>
        <button
          type="button"
          onClick={() => {
            focusOnOpen.current = true;
            setOpened(true);
          }}
          className={quietButtonClass}
        >
          {t('newLessonForm.addDescription')}
        </button>
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={descriptionId} className="text-label">
        {t('newLesson.description')} <span className="font-normal text-text-muted">{t('form.optional')}</span>
      </label>
      <textarea
        ref={field}
        id={descriptionId}
        name="description"
        dir="auto"
        rows={3}
        maxLength={descriptionLimit}
        aria-invalid={error === undefined ? undefined : true}
        aria-describedby={error === undefined ? undefined : errorId}
        className="min-h-22 w-full rounded-md border border-border-strong bg-field px-3 py-2 text-body-phone text-text tablet:text-body"
      />
      {error === undefined ? null : (
        <p id={errorId} className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
