import { Calendar } from '../shared/Calendar.tsx';
import { useQuery } from '@tanstack/react-query';
import { type ReactElement, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router';
import { backButtonClass } from '../../../components/ui/BackButton.tsx';
import { fieldClass } from '../../../components/ui/Form.tsx';
import { ChevronLeftIcon, ChevronRightIcon } from '../../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../../components/ui/LoadState.tsx';
import { Tooltip } from '../../../components/ui/Tooltip.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import type { components } from '../../../lib/api/schema.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { dateTimeFormat } from '../../../lib/format/dates.ts';
import type { Language } from '../../../lib/i18n/resources.ts';
import { formatMoney } from '../shared/money.ts';

type Report = components['schemas']['FinanceReport'];
type Metric = Exclude<keyof Report['current'], 'month'>;
const money = ['earned', 'received', 'other_income', 'expenses', 'net'] as const;
const lessons = ['held', 'cancelled', 'load_minutes'] as const;
const adjustments = ['corrections_up', 'corrections_down'] as const;
const cards = [...money, ...lessons];
const metrics = [...cards, ...adjustments];
function shift(month: string, offset: number): string {
  const start = new Date(month + '-01T12:00:00Z');
  start.setUTCMonth(start.getUTCMonth() + offset);
  return start.toISOString().slice(0, 7);
}
export function selectedMonth(current: string, value: string | null, records = false): string {
  return value !== null &&
    /^\d{4}-(0[1-9]|1[0-2])$/u.test(value) &&
    !value.startsWith('0000') &&
    (records || (value >= shift(current, -12) && value <= shift(current, 12)))
    ? value
    : current;
}
export function MonthSwitcher({
  month,
  current,
  tab,
}: {
  readonly month: string;
  readonly current: string;
  readonly tab: string;
}): ReactElement {
  const { t } = useTranslation();
  const { language } = useSignedInAccount();
  const [, setParams] = useSearchParams();
  const date = new Date(month + '-01T12:00:00Z');
  const name = dateTimeFormat(language, { month: 'long', timeZone: 'UTC' }).format(date);
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    if (field.current !== null) field.current.value = name + ' ' + month.slice(0, 4);
  }, [month, name]);
  function applyMonth(input: HTMLInputElement): void {
    const value = input.value;
    if (value !== month && selectedMonth(current, value, true) === value) {
      setParams({ tab, month: value }, { preventScrollReset: true });
    } else input.value = name + ' ' + month.slice(0, 4);
  }
  function button(direction: number): ReactElement {
    const label = direction < 0 ? t('finance.prevMonth') : t('finance.nextMonth');
    const next = shift(month, direction);
    const disabled = selectedMonth(current, next, tab === 'records') !== next;
    return (
      <Tooltip text={label}>
        <button
          type="button"
          className={backButtonClass + ' aria-disabled:opacity-50'}
          aria-label={label}
          aria-disabled={disabled}
          onClick={(event) => {
            event.currentTarget.focus({ preventScroll: true });
            if (!disabled) setParams({ tab, month: next }, { preventScrollReset: true });
          }}
        >
          {direction < 0 ? <ChevronLeftIcon /> : <ChevronRightIcon />}
        </button>
      </Tooltip>
    );
  }
  return (
    <div className="flex items-center gap-2">
      {button(-1)}
      <h2
        aria-live="polite"
        aria-atomic="true"
        className={tab === 'records' ? 'sr-only' : 'min-w-0 w-44 text-center text-strong capitalize'}
      >
        {name} {month.slice(0, 4)}
      </h2>
      {tab === 'records' ? (
        <input
          ref={field}
          className={fieldClass + ' min-w-0 max-w-44 capitalize'}
          type="text"
          autoComplete="off"
          onFocus={(event) => {
            event.currentTarget.value = month;
            event.currentTarget.select();
          }}
          aria-label={t('finance.recordsMonth')}
          placeholder={t('finance.monthFormat')}
          defaultValue={name + ' ' + month.slice(0, 4)}

          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              applyMonth(event.currentTarget);
            }
          }}
          onBlur={(event) => {
            applyMonth(event.currentTarget);
          }}
        />
      ) : null}
      <Calendar
        months
        label={tab === 'records' ? t('finance.recordsMonth') : t('finance.calendar.report')}
        value={month}
        min={tab === 'records' ? '0001-01' : shift(current, -12)}
        max={tab === 'records' ? '9999-12' : shift(current, 12)}
        onChoose={(next) => {
          if (next !== month) setParams({ tab, month: next }, { preventScrollReset: true });
        }}
      />
      {button(1)}
    </div>
  );
}
function valueText(key: Metric, value: number, language: Language): string {
  if (key === 'held' || key === 'cancelled') return String(value);
  if (key === 'load_minutes')
    return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(value / 60);
  return formatMoney(value, language);
}
export function Figures({ report, language }: { readonly report: Report; readonly language: Language }): ReactElement {
  const { t } = useTranslation();
  const { current, previous, forecast } = report;
  const month = t('finance.comparisonMonth', { index: Number(previous.month.slice(5)) });
  const empty = metrics.every((k) => current[k] === 0) && !forecast?.lessons;
  function tile(key: Metric, compact = false): ReactElement {
    const diff = current[key] - previous[key];
    const change = t(diff === 0 ? 'finance.sameAs' : diff > 0 ? 'finance.moreThan' : 'finance.lessThan', {
      month,
      delta: valueText(key, Math.abs(diff), language),
    });
    return (
      <div
        key={key}
        className={
          compact
            ? 'flex flex-wrap items-baseline gap-x-2 gap-y-1'
            : 'flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-surface p-3 wrap-anywhere tablet:p-4'
        }
      >
        <dt className="text-small text-text-muted">{t(`finance.${key}`)}</dt>
        <dd className={compact ? 'contents' : 'flex flex-1 flex-col gap-1'}>
          <span className={'tabular font-semibold ' + (compact ? 'text-small' : 'text-strong tablet:text-heading')}>
            {valueText(key, current[key], language)}
          </span>
          {key === 'net' && current.net < 0 ? (
            <small className="text-small text-text-muted">{t('finance.negativeNet')}</small>
          ) : null}
          <span className="mt-auto text-small text-text-muted">{change}</span>
        </dd>
      </div>
    );
  }
  return (
    <>
      {empty ? (
        <p role="status" className="text-text-muted">
          {t('finance.emptyMonth')}
        </p>
      ) : null}
      <dl className="grid grid-cols-2 gap-2 tablet:gap-3 wide:grid-cols-4">{cards.map((k) => tile(k))}</dl>
      <dl className="flex flex-wrap gap-x-6 gap-y-2">{adjustments.map((k) => tile(k, true))}</dl>
      {forecast === null ? null : (
        <section className="rounded-lg border border-border bg-mine p-4 wrap-anywhere">
          <h3 className="text-strong">{t('finance.forecast')}</h3>
          <p className="tabular">
            {t('finance.estimate', { amount: formatMoney(forecast.amount, language), count: forecast.lessons })}
          </p>
          {forecast.unpriced > 0 ? <p>{t('finance.unpriced', { count: forecast.unpriced })}</p> : null}
          {forecast.awaiting_charge > 0 ? (
            <p>{t('finance.awaitingCharge', { count: forecast.awaiting_charge })}</p>
          ) : null}
        </section>
      )}
    </>
  );
}
export function MonthlyReport({ month }: { readonly month: string }): ReactElement {
  const client = useApiClient();
  const { language } = useSignedInAccount();
  const query = useQuery({
    queryKey: [...tutorFinanceKey, 'report', month],
    retry: false,
    queryFn: async ({ signal }) => {
      const { data, error, response } = await client.GET('/api/v1/finance/report', {
        params: { query: { month } },
        signal,
      });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data;
    },
  });
  const retry = (): void => {
    void query.refetch();
  };
  if (query.isPending) return <DelayedLoading />;
  if (query.data === undefined) return <LoadFailed error={asApiError(query.error)} onRetry={retry} />;
  return (
    <>
      {query.isError ? <RefetchFailed error={asApiError(query.error)} onRetry={retry} /> : null}
      <Figures language={language} report={query.data} />
    </>
  );
}
