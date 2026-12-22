import { CloseButton } from '../../../components/ui/CloseButton.tsx';
import { type ReactElement, type RefObject, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { phoneLayoutQuery, useMediaQuery } from '../../../app/context.ts';
import { useLocalToday } from '../../../app/clock.ts';
import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import { fieldClass } from '../../../components/ui/Form.tsx';
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon } from '../../../components/ui/icons.tsx';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { dateTimeFormat } from '../../../lib/format/dates.ts';

export function calendarDate(text: string): string {
  const iso = text.trim().replace(/^(\d{2})\.(\d{2})\.(\d{4})$/u, '$3-$2-$1');
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(iso) || iso.startsWith('0000')) return '';
  const date = new Date(iso + 'T12:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().startsWith(iso) ? iso : '';
}

function part(n: number): string {
  return String(n).padStart(2, '0');
}

interface Picker {
  readonly value: string;
  readonly min: string;
  readonly max: string;
  readonly label: string;
  readonly onChoose: (value: string) => void;
  readonly months?: boolean;
}

const action =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md text-accent-text hover:bg-hover disabled:opacity-40';

export function Calendar({ value, min, max, label, onChoose, months = false }: Picker): ReactElement {
  const { t } = useTranslation();
  const phone = useMediaQuery(phoneLayoutQuery);
  const account = useSignedInAccount();
  const section = account.role === 'student' ? 'payments' : 'finance';
  const today = useLocalToday(account.timezone);
  const now = months ? today.slice(0, 7) : today;
  const [period, setPeriod] = useState('');
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const active = useRef<HTMLButtonElement>(null);
  const id = useId();
  const length = months ? 4 : 7;
  const page = period || (value >= min && value <= max ? value : now).slice(0, length);
  const base = new Date(page + (months ? '-01-01' : '-01') + 'T12:00:00Z');
  const offset = (base.getUTCDay() + 6) % 7;
  const end = new Date(base);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const count = months ? 12 : end.getUTCDate();
  const monthName = dateTimeFormat(account.language, { month: 'long', timeZone: 'UTC' });
  const dayName = dateTimeFormat(account.language, { weekday: 'short', timeZone: 'UTC' });
  const longDay = dateTimeFormat(account.language, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  function close(): void {
    setPeriod('');
  }
  function choose(next: string): void {
    onChoose(next);
    close();
  }
  function navigation(delta: number): ReactElement {
    const other = new Date(base);
    other.setUTCMonth(other.getUTCMonth() + delta * (months ? 12 : 1));
    const next = other.toISOString().slice(0, length);
    const disabled =
      other.getUTCFullYear() < 1 ||
      other.getUTCFullYear() > 9999 ||
      next < min.slice(0, length) ||
      next > max.slice(0, length);
    return (
      <button
        type="button"
        className={action + ' aria-disabled:opacity-40'}
        data-hint=""
        aria-disabled={disabled}
        aria-label={
          months
            ? delta < 0
              ? t(`${section}.calendar.prevYear`)
              : t(`${section}.calendar.nextYear`)
            : delta < 0
              ? t(`${section}.calendar.prevMonth`)
              : t(`${section}.calendar.nextMonth`)
        }
        onClick={() => {
          if (!disabled) setPeriod(next);
        }}
      >
        {delta < 0 ? <ChevronLeftIcon /> : <ChevronRightIcon />}
      </button>
    );
  }
  const selected = value.startsWith(page) && value >= min && value <= max ? value : page + '-01';
  return (
    <>
      <button
        type="button"
        className={action}
        ref={opener}
        data-hint=""
        aria-haspopup="dialog"
        aria-expanded={period !== ''}
        aria-label={t(`${section}.calendar.open`, { label })}
        onClick={(event) => {
          setAnchor(event.currentTarget);
          setPeriod(page);
        }}
      >
        <CalendarIcon size={19} />
      </button>
      {anchor !== null && (
        <ModalDialog
          open={period !== ''}
          busy={false}
          labelledBy={id}
          returnFocus={opener}
          initialFocus={active}
          {...(phone ? {} : { anchor })}
          closeOnOutsideClick
          onClose={close}
        >
          <div className="mx-auto grid w-full max-w-sm gap-3">
            <div className="flex items-center justify-between">
              <div className="flex flex-1 items-center justify-between">
                {navigation(-1)}
                <h2 id={id} className="text-strong capitalize" aria-live="polite">
                  {months ? page : monthName.format(base) + ' ' + page.slice(0, 4)}
                </h2>
                {navigation(1)}
              </div>
              <CloseButton label={t(`${section}.calendar.close`)} onClick={close} />
            </div>
            <div className={months ? 'grid grid-cols-3 gap-y-1' : '-mx-3 grid grid-cols-7 gap-y-1'}>
              {!months &&
                Array.from({ length: 7 }, (_, i) => (
                  <span className="text-center text-small text-text-muted" key={i}>
                    {dayName.format(new Date(Date.UTC(2024, 0, 1 + i)))}
                  </span>
                ))}
              {!months && Array.from({ length: offset }, (_, i) => <span key={'gap' + String(i)} />)}
              {Array.from({ length: count }, (_, i) => {
                const key = page + '-' + part(i + 1);
                const date = new Date(key + (months ? '-01' : '') + 'T12:00:00Z');
                const text = months ? monthName.format(date) : String(i + 1);
                return (
                  <button
                    key={key}
                    type="button"
                    ref={selected === key ? active : undefined}
                    disabled={key < min || key > max}
                    aria-label={months ? text : longDay.format(date)}
                    aria-pressed={value === key}
                    aria-current={key === now ? 'date' : undefined}
                    className="min-h-11 min-w-0 rounded-lg text-body capitalize hover:bg-hover tabular border border-transparent aria-[current=date]:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent disabled:opacity-40"
                    onKeyDown={(event) => {
                      const stride = months ? 3 : 7;
                      const delta =
                        event.key === 'ArrowLeft'
                          ? -1
                          : event.key === 'ArrowRight'
                            ? 1
                            : event.key === 'ArrowUp'
                              ? -stride
                              : event.key === 'ArrowDown'
                                ? stride
                                : 0;
                      if (delta === 0) return;
                      event.preventDefault();
                      event.currentTarget.parentElement?.querySelectorAll('button')[i + delta]?.focus();
                    }}
                    onClick={() => {
                      choose(key);
                    }}
                  >
                    {text}
                  </button>
                );
              })}
            </div>
            <div className="flex justify-center border-t border-border">
              <button
                className={action}
                type="button"
                disabled={now < min || now > max}
                onClick={() => {
                  choose(now);
                }}
              >
                {months ? t(`${section}.calendar.current`) : t(`${section}.calendar.today`)}
              </button>
            </div>
          </div>
        </ModalDialog>
      )}
    </>
  );
}

export function DateField({
  label,
  value,
  onChange,
  invalid,
  min = '0001-01-01',
  max = '9999-12-31',
  inputRef,
}: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (date: string) => void;
  readonly invalid: boolean;
  readonly min?: string;
  readonly max?: string;
  readonly inputRef?: RefObject<HTMLInputElement | null>;
}): ReactElement {
  const id = useId();
  const { t } = useTranslation();
  const section = useSignedInAccount().role === 'student' ? 'payments' : 'finance';
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <div className="grid min-w-0 gap-1">
      <label htmlFor={id}>{label}</label>
      <div className="relative flex items-center">
        <input
          id={id}
          ref={inputRef}
          data-finance-date=""
          type="text"
          required
          autoComplete="off"
          placeholder={t(`${section}.calendar.format`)}
          className={fieldClass + ' pe-12'}
          aria-invalid={invalid}
          value={editing ?? value.split('-').reverse().join('.')}
          onChange={(event) => {
            const text = event.currentTarget.value;
            setEditing(text);
            onChange(calendarDate(text));
          }}
          onBlur={() => {
            if (value !== '') setEditing(null);
          }}
        />
        <div className="absolute end-0">
          <Calendar
            label={label}
            value={value}
            min={min}
            max={max}
            onChoose={(next) => {
              setEditing(null);
              onChange(next);
            }}
          />
        </div>
      </div>
    </div>
  );
}
