import { DateField } from '../finance/shared/Calendar.tsx';
import { type ReactElement, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { FormActions, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { addDays, daysBetween, isLocalDate, type LocalDate } from '../../lib/time/localDates.ts';

interface Range {
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly days: number | null;
}

function valid(from: LocalDate, to: LocalDate): boolean {
  return from <= to && daysBetween(from, to) <= 366;
}

export function historyRange(params: URLSearchParams, today: LocalDate): Range {
  const from = params.get('from');
  const to = params.get('to');
  if (isLocalDate(from) && isLocalDate(to) && valid(from, to)) return { from, to, days: null };
  const raw = params.get('range');
  const days = raw === '90' ? 90 : raw === '60' ? 60 : 30;
  return { from: addDays(today, 1 - days), to: today, days };
}

const choice =
  'inline-flex min-h-11 items-center rounded-full border border-border-strong px-3 text-small whitespace-nowrap hover:bg-hover aria-pressed:border-accent aria-pressed:bg-mine aria-pressed:font-semibold';

export function PaymentRange({ range }: { readonly range: Range }): ReactElement {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const opener = useRef<HTMLButtonElement>(null);
  const start = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState<string>(range.from);
  const [to, setTo] = useState<string>(range.to);
  const [open, setOpen] = useState(false);
  const [invalid, setInvalid] = useState(false);
  const id = useId();
  function closePeriod(): void {
    setOpen(false);
    queueMicrotask(() => {
      opener.current?.focus();
    });
  }
  function apply(selection: Record<string, string>): void {
    const next = new URLSearchParams(params);
    for (const key of ['range', 'from', 'to']) next.delete(key);
    for (const [key, value] of Object.entries(selection)) next.set(key, value);
    if (open) closePeriod();
    setParams(next);
  }
  return (
    <>
      <div role="group" aria-label={t('payments.period')} className="flex flex-wrap gap-2">
        {[30, 60, 90].map((days) => (
          <button
            key={days}
            type="button"
            aria-pressed={range.days === days}
            className={choice}
            onClick={(event) => {
              event.currentTarget.focus();
              if (days !== range.days) apply({ range: String(days) });
            }}
          >
            {t('payments.days', { days })}
          </button>
        ))}
        <button
          type="button"
          ref={opener}
          className={choice}
          aria-pressed={range.days === null}
          onClick={() => {
            setInvalid(false);
            setFrom(range.from);
            setTo(range.to);
            setOpen(true);
          }}
        >
          {t('payments.custom')}
        </button>
      </div>
      {open && (
        <ModalDialog
          open
          busy={false}
          labelledBy={id}
          returnFocus={opener}
          initialFocus={start}
          onClose={() => {
            closePeriod();
          }}
        >
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();

              if (isLocalDate(from) && isLocalDate(to) && valid(from, to)) {
                apply({ from, to });
                return;
              }
              setInvalid(true);
              start.current?.focus();
            }}
          >
            <h2 id={id} className="text-heading">
              {t('payments.period')}
            </h2>
            <DateField
              min="0100-01-01"
              label={t('payments.from')}
              value={from}
              onChange={(next) => {
                setFrom(next);
              }}
              invalid={invalid}
              inputRef={start}
            />
            <DateField
              min="0100-01-01"
              label={t('payments.to')}
              value={to}
              onChange={(next) => {
                setTo(next);
              }}
              invalid={invalid}
            />
            {invalid && (
              <p role="alert" className="text-danger">
                {t('payments.invalid')}
              </p>
            )}
            <FormActions>
              <button type="submit" className={primaryButtonClass}>
                {t('payments.apply')}
              </button>
              <button
                type="button"
                className={quietButtonClass}
                onClick={() => {
                  closePeriod();
                }}
              >
                {t('payments.cancel')}
              </button>
            </FormActions>
          </form>
        </ModalDialog>
      )}
    </>
  );
}
