import { quietButtonClass } from '../../components/ui/Form.tsx';
import { type ReactElement, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { InputField, descriptionLimit } from './LessonFields.tsx';
import { seriesCountLimit } from './api.ts';
import { formatWeekdayName } from './calendarFormat.ts';
export const weekdays = [1, 2, 3, 4, 5, 6, 7];

export type SeriesEnd = 'date' | 'count';

export const defaultSeriesCount = '8';

export function SeriesFields({
  message,
  readFirstDate,
  chosenWeekdays,
}: {
  readonly message: (field: string) => string | undefined;
  readonly readFirstDate: () => string;
  readonly chosenWeekdays: readonly number[];
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const [end, setEnd] = useState<SeriesEnd>('count');
  const [endDefault, setEndDefault] = useState('');
  const weekdaysId = useId();
  const endsId = useId();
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
        {weekdaysError === undefined ? null : (
          <p id={weekdaysErrorId} className="text-small text-danger">
            {weekdaysError}
          </p>
        )}
      </fieldset>
      <fieldset aria-labelledby={endsId} className="flex flex-col gap-2">
        <legend id={endsId} className="text-label">
          {t('newLessonForm.ends')}
        </legend>
        <label className="inline-flex min-h-11 items-center gap-2 text-small">
          <input
            type="radio"
            name="series_end"
            value="count"
            checked={end === 'count'}
            onChange={() => {
              setEnd('count');
            }}
            className="size-4 accent-accent"
          />
          {t('newLessonForm.afterCount')}
        </label>
        <label className="inline-flex min-h-11 items-center gap-2 text-small">
          <input
            type="radio"
            name="series_end"
            value="date"
            checked={end === 'date'}
            onChange={() => {
              setEndDefault(readFirstDate());
              setEnd('date');
            }}
            className="size-4 accent-accent"
          />
          {t('newLessonForm.endsOn')}
        </label>
        {end === 'count' ? (
          <InputField
            key="count"
            label={t('newLessonForm.count')}
            name="count"
            type="number"
            defaultValue={defaultSeriesCount}
            min={1}
            max={seriesCountLimit}
            step={1}
            error={message('count')}
          />
        ) : (
          <InputField
            key="end_date"
            label={t('newLessonForm.endDate')}
            name="end_date"
            type="date"
            defaultValue={endDefault}
            error={message('end_date')}
          />
        )}
      </fieldset>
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
