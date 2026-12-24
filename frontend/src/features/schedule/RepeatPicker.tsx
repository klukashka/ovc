import { type ReactElement, useState, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { InputField } from './LessonFields.tsx';

export function RepeatPicker({
  initialWeeks,
  onRepeat,
  message,
}: {
  readonly initialWeeks: number;
  readonly onRepeat: (enabled: boolean) => void;
  readonly message: (field: string) => string | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  const [mode, setMode] = useState(initialWeeks > 2 ? 'custom' : String(initialWeeks));
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-label">
        {t('newLessonForm.repeat')}
      </label>
      <div className="relative">
        <select
          id={id}
          className={selectClass}
          name="frequency"
          value={mode}
          onChange={(event) => {
            setMode(event.target.value);
            onRepeat(event.target.value !== '0');
          }}
        >
          <option value="0">{t('newLessonForm.once')}</option>
          <option value="1">{t('newLessonForm.weekly')}</option>
          <option value="2">{t('newLessonForm.fortnightly')}</option>
          <option value="custom">{t('newLessonForm.custom')}</option>
        </select>
        <SelectChevron />
      </div>
      {mode === 'custom' ? (
        <InputField
          name="interval_weeks"
          type="number"
          min={1}
          max={52}
          defaultValue={String(Math.max(initialWeeks, 3))}
          label={t('newLessonForm.interval')}
          error={message('interval_weeks')}
        />
      ) : null}
    </div>
  );
}

export function intervalOf(data: FormData): number {
  const value = data.get('frequency');
  return Number(value === 'custom' ? (data.get('interval_weeks') ?? 3) : value);
}
