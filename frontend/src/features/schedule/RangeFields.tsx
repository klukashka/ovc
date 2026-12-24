import { type ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { fieldClass } from '../../components/ui/Form.tsx';
import {
  addDays,
  isLocalDate,
  localInstant,
  localDateOf,
  localTimeOf,
  localMinutesOf,
} from '../../lib/time/localDates.ts';
import { type SelectedSlot, clockMinutes } from './lessonRange.ts';
import { isLessonDuration } from './lessonCreate.ts';

export function RangeFields({
  slot,
  zone,
  onRange,
  onInvalid,
}: {
  readonly slot: SelectedSlot;
  readonly zone: string;
  readonly onRange: (value: SelectedSlot) => void;
  readonly onInvalid: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const from = localInstant(slot.date, clockMinutes(slot.start), zone);
  const to = from + slot.durationMinutes * 60000;
  const endDate = localDateOf(to, zone);
  const endTime = localTimeOf(localMinutesOf(to, zone));
  function changeEnd(date: string, time: string): void {
    if (!isLocalDate(date) || !time) {
      onInvalid();
      return;
    }
    const durationMinutes = (localInstant(date, clockMinutes(time), zone) - from) / 60000;
    if (!isLessonDuration(durationMinutes)) {
      onInvalid();
      return;
    }
    onRange({ ...slot, durationMinutes });
  }
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2 text-label">
      <label>
        {t('newLesson.date')}
        <input
          className={fieldClass}
          type="date"
          name="date"
          value={slot.date}
          onChange={(event) => {
            const date = event.target.value;
            if (isLocalDate(date)) onRange({ ...slot, date });
          }}
        />
      </label>
      <label>
        {t('newLesson.start')}
        <input
          className={fieldClass}
          type="time"
          name="start"
          value={slot.start}
          step={300}
          onChange={(event) => {
            const start = event.target.value;
            if (start && clockMinutes(start) % 5 === 0) onRange({ ...slot, start });
            else onInvalid();
          }}
        />
      </label>
      <label>
        {t('newLessonForm.quick.endDate')}
        <input
          className={fieldClass}
          type="date"
          value={endDate}
          onChange={(event) => {
            changeEnd(event.target.value, endTime);
          }}
        />
      </label>
      <label>
        {t('newLessonForm.quick.endTime')}
        <input
          className={fieldClass}
          type="time"
          step={300}
          value={endTime}
          onChange={(event) => {
            const time = event.target.value;
            changeEnd(time < slot.start ? addDays(slot.date, 1) : slot.date, time);
          }}
        />
      </label>
    </div>
  );
}
