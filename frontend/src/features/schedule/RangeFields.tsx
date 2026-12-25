import { type ReactElement, useId, useState } from 'react';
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
  invalid,
  invalidStart,
}: {
  readonly slot: SelectedSlot;
  readonly zone: string;
  readonly onRange: (value: SelectedSlot) => void;
  readonly invalidStart: boolean;
  readonly onInvalid: (field: 'start' | 'end') => void;
  readonly invalid: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const startProblem = useId();
  const [attemptedStart, setAttemptedStart] = useState('');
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
          value={invalidStart ? attemptedStart : slot.start}
          aria-invalid={invalidStart}
          aria-describedby={invalidStart ? startProblem : undefined}
          step={300}
          onChange={(event) => {
            const start = event.target.value;
            if (start && clockMinutes(start) % 5 === 0) onRange({ ...slot, start });
            else {
              setAttemptedStart(start);
              onInvalid('start');
            }
          }}
        />
      </label>
      {invalidStart ? (
        <p className="col-span-2 text-small text-danger" id={startProblem} role="alert">
          {t('newLessonForm.quick.invalidStart')}
        </p>
      ) : null}
      <EndFields
        invalid={invalid}
        slot={slot}
        zone={zone}
        onRange={onRange}
        onInvalid={() => {
          onInvalid('end');
        }}
      />
    </div>
  );
}

export function rangeEnd(slot: SelectedSlot, zone: string): number {
  return localInstant(slot.date, clockMinutes(slot.start), zone) + slot.durationMinutes * 60000;
}
export function EndFields({
  slot,
  zone,
  onRange,
  onInvalid,
  invalid,
}: {
  readonly slot: SelectedSlot;
  readonly zone: string;
  readonly onRange: (value: SelectedSlot) => void;
  readonly onInvalid: () => void;
  readonly invalid: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const from = localInstant(slot.date, clockMinutes(slot.start), zone);
  const to = rangeEnd(slot, zone);
  const [attempt, setAttempt] = useState<{ date: string; time: string } | null>(null);
  const errorId = useId();
  const endDate = invalid && attempt !== null ? attempt.date : localDateOf(to, zone);
  const endTime = invalid && attempt !== null ? attempt.time : localTimeOf(localMinutesOf(to, zone));
  const description = invalid ? errorId : undefined;
  function changeEnd(date: string, time: string): void {
    setAttempt({ date, time });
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
    <>
      <label>
        {t('newLessonForm.quick.endDate')}
        <input
          className={fieldClass}
          type="date"
          value={endDate}
          aria-invalid={invalid}
          aria-describedby={description}
          data-range-end="date"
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
          aria-invalid={invalid}
          aria-describedby={description}
          data-range-end="time"
          onChange={(event) => {
            const time = event.target.value;
            changeEnd(time < slot.start ? addDays(slot.date, 1) : slot.date, time);
          }}
        />
      </label>
      {invalid ? (
        <p id={errorId} role="alert" className="col-span-2 text-small text-danger">
          {t('newLessonForm.quick.invalidRange')}
        </p>
      ) : null}
    </>
  );
}
