import { useInfiniteQuery } from '@tanstack/react-query';
import {
  type Dispatch,
  type SetStateAction,
  type ReactElement,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ActionMenu } from '../../../components/ui/ActionMenu.tsx';
import {
  DataTable,
  cellClass,
  primaryCellClass,
  secondaryCellClass,
  endCellClass,
  tableRowClass,
} from '../../../components/ui/DataTable.tsx';
import { returnFocusTo } from '../../../components/ui/Dialog.tsx';
import { linkClass, primaryButtonClass } from '../../../components/ui/Form.tsx';
import { MoreIcon } from '../../../components/ui/icons.tsx';
import { FocusedNotice, LiveNotice } from '../../../components/ui/LiveNotice.tsx';
import { useFocusAfterRemovedRow } from '../../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../../components/ui/moreRows.ts';
import { ShowMoreButton } from '../../../components/ui/ShowMoreButton.tsx';
import { asApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatDate } from '../../../lib/format/dates.ts';
import { retryHistory, useReceiptRefresh } from '../shared/history.ts';
import { signedMoney } from '../shared/money.ts';
import { RecordDialog, type RecordChoice } from './RecordDialog.tsx';
import { readRecords, type FinanceRecord, type RecordFilter, type RecordHold } from './recordsApi.ts';

function RecordRow({
  row,
  open,
}: {
  readonly row: FinanceRecord;
  readonly open: (choice: RecordChoice) => void;
}): ReactElement {
  const { t } = useTranslation();
  const { language } = useSignedInAccount();
  const button = useRef<HTMLButtonElement>(null);
  const income = row.kind === 'income';
  const date = <time dateTime={row.occurred_on}>{formatDate(row.occurred_on, language, 'UTC')}</time>;
  const amount = (
    <span className="tabular">
      {t(income ? 'finance.recordIncome' : 'finance.recordExpense')}{' '}
      <strong>{signedMoney(income ? row.amount : -row.amount, language)}</strong>
    </span>
  );
  const note = (
    <bdi dir="auto" className="whitespace-pre-wrap">
      {row.note}
    </bdi>
  );
  return (
    <tr data-row={row.id} className={tableRowClass}>
      <td className={secondaryCellClass}>{date}</td>
      <th scope="row" className={primaryCellClass}>
        <bdi dir="auto" className="text-strong">
          {row.category}
        </bdi>
        <span className="flex flex-col gap-1 text-small tablet:hidden">
          {date}
          {amount}
          {note}
        </span>
      </th>
      <td className={secondaryCellClass}>{amount}</td>
      <td className={secondaryCellClass}>{note}</td>
      <td className={cellClass}>
        {row.receipt === null ? null : (
          <a href={row.receipt.address} className={linkClass + ' min-w-11'} target="_blank" rel="noopener noreferrer">
            {t('finance.receipt')}
          </a>
        )}
      </td>
      <td className={endCellClass}>
        <ActionMenu
          label={t('finance.entryMenu')}
          buttonRef={button}
          unavailable={false}
          items={[
            {
              label: t('finance.recordEdit') + '…',
              onChoose: (): void => {
                open({ row, remove: false, opener: button });
              },
            },
            {
              label: t('finance.recordDelete') + '…',
              danger: true,
              onChoose: (): void => {
                open({ row, remove: true, opener: button });
              },
            },
          ]}
        >
          <MoreIcon />
        </ActionMenu>
      </td>
    </tr>
  );
}

export function Records({
  month,
  held,
  remember,
}: {
  readonly month: string;
  readonly held: RecordHold | undefined;
  readonly remember: Dispatch<SetStateAction<RecordHold | undefined>>;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const [filter, setFilter] = useState<RecordFilter>('all');
  const [choice, setChoice] = useState<RecordChoice | null>(null);
  const [notice, setNotice] = useState<{ message: string; focus: boolean } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const restore = useRef<RefObject<HTMLElement | null> | null>(null);
  const historyKey = [...tutorFinanceKey, 'records', month, filter];
  const query = useInfiniteQuery({
    queryKey: historyKey,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => readRecords(client, month, filter, pageParam, signal),
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
    refetchOnWindowFocus: true,
  });
  useReceiptRefresh(historyKey, query.data?.pages[0]);
  const rows = new Map<string, FinanceRecord>();
  for (const page of query.data?.pages ?? []) for (const row of page.items) rows.set(row.id, row);
  const selector = 'button[aria-expanded]';
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLTableSectionElement>(
    rows.size,
    selector,
    query.isFetching,
    heading,
  );
  useFocusAfterRemovedRow(listRef, Array.from(rows.keys()), selector, heading, choice !== null);
  useEffect(() => {
    if (choice === null && restore.current !== null) {
      returnFocusTo(restore.current.current ?? heading.current);
      restore.current = null;
    }
  }, [choice]);
  function open(next: RecordChoice): void {
    setNotice(null);
    setChoice(next);
  }
  function retry(): void {
    void retryHistory(query, loadingMore);
  }
  const columns = [
    { key: 'date', label: t('finance.date'), secondary: true, width: 'tablet:w-2/12' },
    { key: 'category', label: t('finance.recordCategory') },
    { key: 'amount', label: t('finance.amount'), secondary: true, width: 'tablet:w-3/12' },
    { key: 'note', label: t('finance.note'), secondary: true },
    { key: 'receipt', label: t('finance.receipt'), width: 'w-20' },
    { key: 'actions', label: t('finance.actions'), width: 'w-16', visuallyHidden: true },
  ];
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 tabIndex={-1} ref={heading} className="text-heading">
          {t('finance.entries')}
        </h2>
        <div role="group" aria-label={t('finance.recordFilter')} className="flex flex-wrap gap-2">
          {(['all', 'income', 'expense'] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setNotice(null);
              }}
              className="inline-flex min-h-11 items-center rounded-full border border-border-strong px-3 text-small whitespace-nowrap hover:bg-hover aria-pressed:border-accent aria-pressed:bg-mine aria-pressed:font-semibold"
            >
              {t(
                value === 'all'
                  ? 'finance.all'
                  : value === 'income'
                    ? 'finance.recordIncomes'
                    : 'finance.recordExpenses',
              )}
            </button>
          ))}
        </div>
        <button
          type="button"
          ref={add}
          className={primaryButtonClass}
          onClick={() => {
            open({ row: null, remove: false, opener: add });
          }}
        >
          {t('finance.recordAdd')}
        </button>
      </div>
      {notice?.focus === true ? (
        <FocusedNotice message={notice.message} />
      ) : (
        <LiveNotice message={notice?.message ?? null} />
      )}
      {query.isError ? (
        query.data === undefined ? (
          <LoadFailed error={asApiError(query.error)} onRetry={retry} />
        ) : (
          <RefetchFailed error={asApiError(query.error)} onRetry={retry} />
        )
      ) : null}
      {query.isPending ? <DelayedLoading /> : null}
      {rows.size > 0 ? (
        <DataTable label={t('finance.recordsTab')} columns={columns} bodyRef={listRef}>
          {Array.from(rows.values(), (row) => (
            <RecordRow key={row.id} row={row} open={open} />
          ))}
        </DataTable>
      ) : query.isSuccess ? (
        <p className="text-text-muted">{t(filter === 'all' ? 'finance.emptyMonth' : 'finance.noResults')}</p>
      ) : null}
      {query.hasNextPage ? (
        <ShowMoreButton
          busy={query.isFetchingNextPage}
          onMore={() => {
            loadingMore();
            void loadNextPage(query);
          }}
        />
      ) : null}
      {choice === null ? null : (
        <RecordDialog
          choice={choice}
          held={choice.row === null ? held : undefined}
          remember={remember}
          vanished={choice.row !== null && query.data !== undefined && !rows.has(choice.row.id)}
          finish={(result) => {
            setChoice(null);
            setNotice(result);
            if (result?.focus === true) return;
            const saved = result?.saved;
            const moved =
              saved !== undefined &&
              (saved.occurred_on.slice(0, 7) !== month || (filter !== 'all' && saved.kind !== filter));
            restore.current = (choice.remove && result !== null) || moved ? heading : choice.opener;
          }}
        />
      )}
    </>
  );
}
