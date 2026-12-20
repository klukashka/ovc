import { type ReactElement, useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';

import { quietButtonClass } from '../../components/ui/Form.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { formatDate, formatDateTime } from '../../lib/format/dates.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { formatMoney, signedMoney } from '../finance/shared/money.ts';

type Entry = components['schemas']['StudentFinanceEntry'];
type Mark = components['schemas']['PaymentMark'];
type Tab = 'payments' | 'lessons';
type Row = Mark | (Entry & { readonly originalTab?: Tab });

function newestFirst(a: Row, b: Row): number {
  const difference = Date.parse(b.created_at) - Date.parse(a.created_at);
  if (difference !== 0) return difference;
  const fractions = (value: string): string => (/\.(\d+)/u.exec(value)?.[1] ?? '').padEnd(9, '0');
  return fractions(b.created_at).localeCompare(fractions(a.created_at)) || b.id.localeCompare(a.id);
}

function entryTab(entry: Entry): Tab {
  return entry.kind === 'payment' ? 'payments' : 'lessons';
}

export function historyRows(pages: readonly components['schemas']['StudentFinance'][], tab: Tab): Row[] {
  const last = pages.at(-1);
  if (!last) return [];
  const entries = pages.flatMap((page) => page.entries);
  const rows: Row[] = entries.filter((entry) => entryTab(entry) === tab);
  if (tab === 'lessons') {
    const originals = new Map(entries.map((entry) => [entry.id, entryTab(entry)]));
    return rows.map((row) => {
      if (!('kind' in row) || row.reversed_entry_id === null) return row;
      const originalTab = originals.get(row.reversed_entry_id);
      return originalTab === undefined ? row : { ...row, originalTab };
    });
  }
  const oldest = last.next_cursor === null ? undefined : entries.at(-1);
  for (const mark of last.marks) {
    if (mark.state !== 'confirmed' && (oldest === undefined || newestFirst(mark, oldest) <= 0)) rows.push(mark);
  }
  return rows.sort(newestFirst);
}

interface HistoryProps {
  readonly rows: readonly Row[];
  readonly onRemove: (mark: Mark, button: HTMLButtonElement) => void;
}

interface Locale {
  readonly language: Language;
  readonly timezone: string;
}

const linkClass = 'inline-flex min-h-11 items-center text-accent-text underline';

function OriginalLink({ id, tab }: { readonly id: string; readonly tab: Tab }): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const hash = '#history-' + id;
  if (tab === 'lessons')
    return (
      <a className={linkClass} href={hash}>
        {t('payments.original')}
      </a>
    );
  const search = new URLSearchParams(params);
  search.set('tab', tab);
  return (
    <Link className={linkClass} to={{ search: search.toString(), hash }}>
      {t('payments.original')}
    </Link>
  );
}

function EntryDetails({ entry, language, timezone }: { readonly entry: Entry } & Locale): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      {entry.kind === 'charge' && (
        <>
          {entry.lesson_title && (
            <p dir="auto" className="wrap-anywhere">
              {entry.lesson_title}
            </p>
          )}
          <div className="flex flex-wrap gap-x-3 text-small">
            {entry.starts_at && (
              <time dateTime={entry.starts_at}>{formatDateTime(entry.starts_at, language, timezone)}</time>
            )}
            {entry.group && <span className="rounded-md bg-hover px-2">{t('payments.group')}</span>}
            {entry.price !== null && (
              <span>
                {t('payments.price')}: {formatMoney(entry.price, language)}
              </span>
            )}
            {entry.attendance && <span>{t(`payments.${entry.attendance}`)}</span>}
          </div>
        </>
      )}
      {(entry.kind === 'charge' || entry.kind === 'fine') && !entry.group && entry.reason && (
        <p>{t(`payments.${entry.reason}`)}</p>
      )}
      {entry.kind === 'correction' && entry.note && (
        <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
          {entry.note}
        </p>
      )}
    </>
  );
}

export function HistoryList({ rows, onRemove, language, timezone }: HistoryProps & Locale): ReactElement {
  const { t } = useTranslation();
  const list = useRef<HTMLUListElement>(null);
  const { hash } = useLocation();
  useEffect(() => {
    if (!hash.startsWith('#history-')) return;
    const target = document.getElementById(hash.slice(1));
    if (target && list.current?.contains(target)) target.focus();
  }, [hash]);
  useFocusAfterRemovedRow(
    list,
    rows.map((row) => row.id),
    null,
  );
  return (
    <ul ref={list} className="divide-y divide-border border-y border-border">
      {rows.map((row) => {
        const mark = 'state' in row ? row : null;
        const receipt = mark?.state === 'pending' || ('kind' in row && row.kind === 'payment') ? row.receipt : null;
        return (
          <li key={row.id} data-row={row.id} id={'history-' + row.id} tabIndex={-1} className="grid min-w-0 gap-1 py-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2 text-strong">
              <span>{'kind' in row ? t(`payments.${row.kind}`) : t('payments.payment')}</span>
              <span className="tabular-nums">
                {mark ? formatMoney(row.amount, language) : signedMoney(row.amount, language)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-3 text-small">
              <time className="text-text-muted" dateTime={mark?.paid_on ?? row.created_at}>
                {mark ? formatDate(mark.paid_on, language, 'UTC') : formatDate(row.created_at, language, timezone)}
              </time>
              {mark?.state === 'pending' && <span className="text-info">{t('payments.pending')}</span>}
              {mark?.state === 'rejected' && <span className="text-danger">{t('payments.rejected')}</span>}
            </div>
            {'kind' in row && <EntryDetails entry={row} language={language} timezone={timezone} />}
            {mark?.note && (
              <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
                {mark.note}
              </p>
            )}
            {mark?.state === 'rejected' && mark.reject_reason && (
              <p dir="auto" className="wrap-anywhere whitespace-pre-wrap">
                {mark.reject_reason}
              </p>
            )}
            {'originalTab' in row && row.reversed_entry_id && (
              <OriginalLink id={row.reversed_entry_id} tab={row.originalTab} />
            )}
            {(receipt !== null || mark?.state === 'pending') && (
              <div className="flex flex-wrap items-center gap-x-4">
                {receipt && (
                  <a href={receipt.address} target="_blank" rel="noopener noreferrer" className={linkClass}>
                    {t('payments.receipt')}
                  </a>
                )}
                {mark?.state === 'pending' && (
                  <button
                    type="button"
                    className={quietButtonClass}
                    onClick={(event) => {
                      onRemove(mark, event.currentTarget);
                    }}
                  >
                    {t('payments.remove')}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function PaymentHistory(props: HistoryProps): ReactElement {
  const me = useSignedInAccount();
  return <HistoryList {...props} language={me.language} timezone={me.timezone} />;
}
