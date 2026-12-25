import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import { type ReactElement, useState } from 'react';
import { ChevronRightIcon } from '../../../components/ui/icons.tsx';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { useDebouncedValue, useLocalToday } from '../../../app/clock.ts';
import { phoneLayoutQuery, useMediaQuery } from '../../../app/context.ts';
import {
  DataTable,
  cellClass,
  primaryCellClass,
  rowLinkClass,
  tableRowClass,
} from '../../../components/ui/DataTable.tsx';
import { linkClass } from '../../../components/ui/Form.tsx';
import { useFocusAfterRemovedRow } from '../../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../../components/ui/moreRows.ts';
import { Page } from '../../../components/ui/Page.tsx';
import { SearchField } from '../../../components/ui/SearchField.tsx';
import { ShowMoreButton } from '../../../components/ui/ShowMoreButton.tsx';
import { asApiError, useApiClient } from '../../../lib/api/client.ts';
import { balancesKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatDate } from '../../../lib/format/dates.ts';
import { useFeatureTexts } from '../../../lib/i18n/featureTexts.ts';
import type { Language } from '../../../lib/i18n/resources.ts';
import { formatMoney } from '../shared/money.ts';
import { type Balance, type BalanceSummary, searchBalances } from './api.ts';
import { RouteTabs } from '../../../components/ui/Tabs.tsx';
import { MonthlyReport, MonthSwitcher, selectedMonth } from './MonthlyReport.tsx';
import type { RecordHold } from './recordsApi.ts';
import { Records } from './Records.tsx';
import { financeTextLoaders } from './texts.ts';

export function Totals({
  summary,
  language,
}: {
  readonly summary: BalanceSummary;
  readonly language: Language;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <p className="flex flex-col gap-1 tabular wrap-anywhere">
      <span className="text-strong">
        {t('finance.debtTotal', { amount: formatMoney(summary.debt_total, language), count: summary.debtor_count })}
      </span>
      <span>{t('finance.prepaidTotal', { amount: formatMoney(summary.prepaid_total, language) })}</span>
      {summary.former_debt_total > 0 ? (
        <span className="text-text-muted">
          {t('finance.formerDebt', { amount: formatMoney(summary.former_debt_total, language) })}
        </span>
      ) : null}
    </p>
  );
}

function rowKey(row: Balance): string {
  return row.kind + '/' + row.relationship_id;
}

export function BalanceRow({
  row,
  language,
  phone,
}: {
  readonly row: Balance;
  readonly language: Language;
  readonly phone: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const former = row.kind === 'former';
  const label = row.balance < 0 ? 'debt' : row.balance > 0 ? 'credit' : 'balance';
  const balance = (
    <span className="tabular text-strong">
      {t(`finance.${label}`)}: {formatMoney(Math.abs(row.balance), language)}
    </span>
  );
  const date = row.last_payment_date;
  const payment = date === null ? '—' : <time dateTime={date}>{formatDate(date, language, 'UTC')}</time>;
  const price = row.default_price === null ? '—' : formatMoney(row.default_price, language);
  return (
    <tr data-row={rowKey(row)} className={tableRowClass}>
      <th scope="row" className={primaryCellClass}>
        {former ? (
          <span data-balance-target="" tabIndex={-1}>
            {row.label === 'withdrawn_student' ? t('finance.withdrawn_student') : t('finance.former_student')}
          </span>
        ) : (
          <Link
            data-balance-target=""
            className={rowLinkClass + ' max-desktop:min-w-11'}
            dir="auto"
            to={`/students/${encodeURIComponent(row.relationship_id)}?tab=finance`}
          >
            <bdi>{row.name}</bdi>
            <span className="ms-1 inline-flex align-middle text-icon">
              <ChevronRightIcon size={16} />
            </span>
          </Link>
        )}
        {!former && row.pending_marks > 0 ? (
          <span className="block text-small text-info">{t('finance.pendingMarks', { count: row.pending_marks })}</span>
        ) : null}
        {phone ? (
          <span className="flex flex-col gap-1 text-small text-text-muted">
            {balance}
            {former ? null : (
              <>
                <span>
                  {t('finance.lastPayment')}: {payment}
                </span>
                <span>
                  {t('finance.price')}: {price}
                </span>
              </>
            )}
          </span>
        ) : null}
      </th>
      {phone ? null : (
        <>
          <td className={cellClass}>{balance}</td>
          <td className={cellClass}>{payment}</td>
          <td className={cellClass}>{price}</td>
        </>
      )}
    </tr>
  );
}

function Balances(): ReactElement {
  const { t } = useTranslation();
  const { language } = useSignedInAccount();
  const client = useApiClient();
  const phone = useMediaQuery(phoneLayoutQuery);
  const [params, setParams] = useSearchParams();
  const debt = params.get('debt') === '1';
  const [text, setText] = useState('');
  const search = useDebouncedValue(text.trim(), 300);
  const query = useInfiniteQuery({
    queryKey: [...balancesKey, search, debt],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => searchBalances(client, search, debt, pageParam, signal),
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
    retry: false,
  });
  const summary = query.data?.pages[0]?.summary;
  const pending = query.isPending || query.isPlaceholderData;
  const balances = new Map<string, Balance>();
  for (const page of pending ? [] : (query.data?.pages ?? [])) {
    for (const row of page.rows) balances.set(row.relationship_id, row);
  }
  const rows = Array.from(balances.values());
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLTableSectionElement>(
    rows.length,
    '[data-balance-target]',
    query.isFetching,
  );
  const columns = [
    { key: 'student', label: t('finance.student'), width: 'tablet:w-4/12' },
    { key: 'balance', label: t('finance.balance'), width: 'w-4/12' },
    { key: 'payment', label: t('finance.lastPayment'), width: 'w-2/12' },
    { key: 'price', label: t('finance.price'), width: 'w-2/12' },
  ];
  const empty = search !== '' ? 'noResults' : debt ? 'noDebt' : 'noStudents';
  const students = rows.filter((row) => row.kind === 'student');
  const former = rows.filter((row) => row.kind === 'former');
  useFocusAfterRemovedRow(listRef, [...students, ...former].map(rowKey), '[data-balance-target]');
  const renderRow = (row: Balance): ReactElement => (
    <BalanceRow key={row.relationship_id} row={row} language={language} phone={phone} />
  );
  return (
    <>
      {summary === null || summary === undefined ? null : <Totals summary={summary} language={language} />}
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label={t('finance.filters')} className="flex gap-2">
          {[false, true].map((value) => (
            <button
              key={String(value)}
              type="button"
              aria-pressed={debt === value}
              onClick={() => {
                if (debt !== value) setParams(value ? { debt: '1' } : {});
              }}
              className="inline-flex min-h-11 items-center rounded-full border border-border-strong px-3 text-small whitespace-nowrap hover:bg-hover aria-pressed:border-accent aria-pressed:bg-mine aria-pressed:font-semibold"
            >
              {value ? t('finance.owing') : t('finance.all')}
            </button>
          ))}
        </div>
        <div className="w-full tablet:w-72">
          <SearchField
            value={text}
            label={t('finance.search')}
            clearLabel={t('finance.clear')}
            autoComplete="off"
            maxLength={200}
            dir="auto"
            onValueChange={setText}
          />
        </div>
        <p role="status" className="tabular text-small text-text-muted">
          {pending || query.data === undefined ? null : t('finance.shown', { count: rows.length })}
        </p>
      </div>
      {query.isError ? (
        query.data === undefined ? (
          <LoadFailed
            error={asApiError(query.error)}
            onRetry={() => {
              void query.refetch();
            }}
          />
        ) : (
          <RefetchFailed
            error={asApiError(query.error)}
            onRetry={() => {
              if (query.isFetchNextPageError) {
                loadingMore();
                void loadNextPage(query);
              } else {
                void query.refetch();
              }
            }}
          />
        )
      ) : null}
      {pending ? <DelayedLoading /> : null}
      {rows.length > 0 ? (
        <DataTable label={t('page.finances')} columns={phone ? columns.slice(0, 1) : columns} bodyRef={listRef}>
          {students.map(renderRow)}
          {former.length > 0 ? (
            <tr>
              <th colSpan={phone ? 1 : columns.length} className="px-2 pt-6 pb-3 text-left">
                <h2 className="text-strong">{t('finance.former')}</h2>
              </th>
            </tr>
          ) : null}
          {former.map(renderRow)}
        </DataTable>
      ) : !pending && query.isSuccess ? (
        <p className="text-text-muted">{t(`finance.${empty}`)}</p>
      ) : null}
      {!pending && query.hasNextPage ? (
        <ShowMoreButton
          busy={query.isFetchingNextPage}
          onMore={() => {
            loadingMore();
            void loadNextPage(query);
          }}
        />
      ) : null}
    </>
  );
}

export function FinancesPage(): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('finance', financeTextLoaders);
  const me = useSignedInAccount();
  return (
    <Page width="fluid">
      {texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : !texts.ready ? (
        <DelayedLoading />
      ) : me.state === 'unverified' ? (
        <p>
          {t('finance.confirm')}{' '}
          <Link className={linkClass} to="/verify-email">
            {t('confirmationPrompt.action')}
          </Link>
        </p>
      ) : (
        <FinanceTabs />
      )}
    </Page>
  );
}

function FinanceTabs(): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const [held, remember] = useState<RecordHold>();
  const today = useLocalToday(useSignedInAccount().timezone);
  const current = today.slice(0, 7);
  const requested = params.get('tab');
  const tab = requested === 'report' || requested === 'records' ? requested : 'students';
  const month = selectedMonth(current, params.get('month'), tab === 'records');
  const tabs = [
    { key: 'students', label: t('finance.studentsTab'), to: '/finances' },
    { key: 'report', label: t('finance.reportTab'), to: '/finances?tab=report&month=' + selectedMonth(current, month) },
    { key: 'records', label: t('finance.recordsTab'), to: '/finances?tab=records&month=' + month },
  ];
  return (
    <>
      <RouteTabs label={t('finance.tabs')} tabs={tabs} current={tab} onPhones="scroll" />
      {tab === 'students' ? (
        <Balances />
      ) : (
        <>
          <MonthSwitcher month={month} current={current} tab={tab} />
          {tab === 'report' ? (
            <MonthlyReport month={month} />
          ) : (
            <Records key={month} month={month} held={held} remember={remember} />
          )}
        </>
      )}
    </>
  );
}
