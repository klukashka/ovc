import { type KeyboardEvent, type ReactElement, useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useCurrentMinute, useScheduler } from '../../app/clock.ts';
import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import type { Language } from '../../lib/i18n/resources.ts';
import { matchingChoices, timezoneChoices } from './timezoneChoices.ts';

function keepFormFromSubmitting(event: KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') {
    event.preventDefault();
  }
}

export function TimezoneField({
  name,
  defaultValue,
  language,
  error,
  legendHidden = false,
}: {
  readonly name: string;
  readonly defaultValue: string;
  readonly language: Language;
  readonly error: string | undefined;
  readonly legendHidden?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const scheduler = useScheduler();
  const now = useCurrentMinute();
  const searchId = useId();
  const legendId = useId();
  const emptyId = useId();
  const errorId = useId();
  const [openedAt] = useState(() => scheduler.wallClock());
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState(defaultValue);
  const choices = useMemo(() => timezoneChoices(defaultValue, language, openedAt), [defaultValue, language, openedAt]);
  const shown = matchingChoices(choices, search, selected);
  let shownTime: string | undefined;
  try {
    shownTime = new Intl.DateTimeFormat(language, { timeZone: selected, hour: '2-digit', minute: '2-digit' }).format(
      now,
    );
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  const nothingFound = search.trim() !== '' && shown.every((choice) => choice.zone === selected);
  const described = [nothingFound ? emptyId : null, error === undefined ? null : errorId]
    .filter((id) => id !== null)
    .join(' ');

  return (
    <fieldset className="flex w-full max-w-sm flex-col gap-1">
      <legend id={legendId} className={legendHidden ? 'sr-only' : 'mb-1 text-label'}>
        {t('settings.timezone')}
      </legend>
      <label htmlFor={searchId} className="sr-only">
        {t('settings.timezoneSearch')}
      </label>
      <SearchField
        id={searchId}
        value={search}
        placeholder={t('settings.timezoneSearch')}
        clearLabel={t('settings.timezoneClearSearch')}
        autoComplete="off"
        onValueChange={setSearch}
        onKeyDown={keepFormFromSubmitting}
        {...(nothingFound ? { describedBy: emptyId } : {})}
      />
      <div className="relative">
        <select
          aria-labelledby={legendId}
          name={name}
          value={selected}
          onChange={(event) => {
            setSelected(event.target.value);
          }}
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={described === '' ? undefined : described}
          className={selectClass}
        >
          {shown.map((choice) => (
            <option key={choice.zone} value={choice.zone}>
              {choice.label}
            </option>
          ))}
        </select>
        <SelectChevron />
      </div>
      {shownTime === undefined ? null : (
        <p className="text-small text-text-muted">{t('settings.localTime', { time: shownTime })}</p>
      )}
      <p id={emptyId} aria-live="polite" className={nothingFound ? 'text-small text-text-muted' : 'sr-only'}>
        {nothingFound ? t('settings.timezoneNothingFound') : null}
      </p>
      {error === undefined ? null : (
        <p id={errorId} className="text-small text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
