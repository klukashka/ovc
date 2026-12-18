import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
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
import { ActionMenu, type MenuItem } from '../../../components/ui/ActionMenu.tsx';
import { returnFocusTo } from '../../../components/ui/Dialog.tsx';
import { primaryButtonClass, quietButtonClass } from '../../../components/ui/Form.tsx';
import { MoreIcon } from '../../../components/ui/icons.tsx';
import { FocusedNotice, LiveNotice } from '../../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../../components/ui/moreRows.ts';
import { asApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatDate } from '../../../lib/format/dates.ts';
import { useFeatureTexts } from '../../../lib/i18n/featureTexts.ts';
import { formatMoney } from '../shared/money.ts';
import { type Entry, readCard, readEntries, readFines } from './api.ts';
import { type Hold, type Kind, type Snapshot, options } from './draft.ts';
import { AttendanceDialog, useAttendanceHolds } from './lesson/AttendanceDialog.tsx';
import { Operation, type Outcome } from './Operation.tsx';
import { Details, ledgerLabel } from './Presentation.tsx';
import { financeTextLoaders } from './texts.ts';

function RowMenu({
  entry,
  choose,
}: {
  readonly entry: Entry;
  readonly choose: (ref: RefObject<HTMLButtonElement | null>) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  const charge = entry.kind === 'charge' && entry.lesson_id !== null;
  if (!charge && !entry.can_undo) return null;
  const action = charge ? 'attendance' : entry.kind === 'transfer_out' ? 'undo' : 'reverse';
  return (
    <ActionMenu
      label={t('finance.entryMenu')}
      buttonRef={button}
      unavailable={false}
      items={[
        {
          label: t(`finance.${action}`) + '…',
          danger: !charge,
          onChoose: (): void => {
            choose(button);
          },
        },
      ]}
    >
      <MoreIcon />
    </ActionMenu>
  );
}
interface Current {
  readonly snapshot: Snapshot;
  readonly subject: string;
  readonly opener: RefObject<HTMLButtonElement | null>;
}
export function useFinanceHolds(): {
  readonly operations: readonly [ReadonlyMap<string, Hold>, Dispatch<SetStateAction<ReadonlyMap<string, Hold>>>];
  readonly attendance: ReturnType<typeof useAttendanceHolds>;
} {
  return { operations: useState<ReadonlyMap<string, Hold>>(new Map()), attendance: useAttendanceHolds() };
}
export function CardFinance({
  id,
  memory,
}: {
  readonly id: string;
  readonly memory: ReturnType<typeof useFinanceHolds>;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const texts = useFeatureTexts('finance', financeTextLoaders);
  const key = [...tutorFinanceKey, 'card', id];
  const account = useQuery({ queryKey: key, queryFn: ({ signal }) => readCard(client, id, signal), retry: false });
  const history = useInfiniteQuery({
    queryKey: [...key, 'entries'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) => readEntries(client, id, pageParam, signal),
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
  });
  const fines = useQuery({
    queryKey: [...key, 'fines'],
    queryFn: ({ signal }) => readFines(client, id, signal),
    retry: false,
  });
  const entries = history.data?.pages.flatMap((page) => page.entries) ?? [];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLUListElement>(
    entries.length,
    ':scope > li',
    history.isFetching,
  );
  const menu = useRef<HTMLButtonElement>(null);
  const payment = useRef<HTMLButtonElement>(null);
  const settings = useRef<HTMLButtonElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [current, setCurrent] = useState<Current | null>(null);
  const attendanceFocus = useRef<HTMLButtonElement>(null);
  const [attendance, setAttendance] = useState<{ lesson: string; opener: RefObject<HTMLButtonElement | null> } | null>(
    null,
  );
  const [notice, setNotice] = useState<Outcome | null>(null);
  const [holds, setHolds] = memory.operations;
  const restore = useRef<RefObject<HTMLElement | null> | null>(null);
  useEffect(() => {
    if (current === null && restore.current !== null) {
      returnFocusTo(restore.current.current);
      restore.current = null;
    }
  }, [current]);
  if (!texts.ready)
    return texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />;
  const card = account.data;
  const error = account.error ?? history.error ?? fines.error;
  function retry(): void {
    void account.refetch();
    void history.refetch();
    void fines.refetch();
  }
  if (error !== null && (card === undefined || [401, 403, 404].includes(asApiError(error).status)))
    return <LoadFailed error={asApiError(error)} onRetry={retry} />;
  if (card === undefined) return <DelayedLoading />;
  const ledgers = card.ledgers;
  const canCarry =
    card.shared_ledger_id !== null && card.recipient_account_id !== null && options(card, true).length > 0;
  const price = card.settings.default_price;
  const threshold = card.settings.low_balance_threshold;
  const money = (n: number): string => formatMoney(n, me.language);
  const balance = card.balance;
  const label = balance < 0 ? 'debt' : balance > 0 ? 'credit' : 'balance';
  function finish(result: Outcome | null): void {
    if (current === null) return;
    setCurrent(null);
    setNotice(result);
    if (result?.focus !== true)
      restore.current = result !== null && current.snapshot.entry !== null ? heading : current.opener;
  }
  const open = (kind: Kind, opener: RefObject<HTMLButtonElement | null>, entry: Entry | null = null): void => {
    setNotice(null);
    const subject = kind + ':' + (entry?.id ?? id);
    const snapshot = {
      kind,
      entry,
      card: kind === 'penalty' ? null : card,
      lessons: kind === 'penalty' ? (fines.data ?? []) : [],
    };
    setCurrent({ subject, opener, snapshot: holds.get(subject)?.snapshot ?? snapshot });
  };
  const items: MenuItem[] = [
    {
      label: t('finance.penalty') + '…',
      unavailable: fines.data === undefined,
      onChoose: (): void => {
        open('penalty', menu);
      },
    },
    {
      label: t('finance.correction') + '…',
      onChoose: (): void => {
        open('correction', menu);
      },
    },
    ...(canCarry || holds.has('carry:' + id)
      ? [
          {
            label: t('finance.carry') + '…',
            onChoose: (): void => {
              open('carry', menu);
            },
          },
        ]
      : []),
  ];
  const original = current?.snapshot.entry;
  const vanished =
    original != null
      ? !entries.some((e) => e.id === original.id && e.can_undo)
      : current?.snapshot.kind === 'carry' && !canCarry;
  return (
    <section className="grid min-w-0 gap-4 wrap-anywhere">
      {notice?.focus === true ? (
        <FocusedNotice message={notice.message} />
      ) : (
        <LiveNotice message={notice?.message ?? null} />
      )}
      {error === null ? null : <RefetchFailed error={asApiError(error)} onRetry={retry} />}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-1">
          <h2 className="text-heading">
            {t(`finance.${label}`)}: {money(Math.abs(balance))}
          </h2>
          <p>{price === null ? t('finance.noPrice') : t('finance.price') + ': ' + money(price)}</p>
          {threshold === null ? null : (
            <p>
              {t('finance.threshold')} {money(threshold)}
            </p>
          )}
          <button
            type="button"
            className="min-h-11 text-start text-accent-text hover:underline"
            ref={settings}
            onClick={() => {
              open('settings', settings);
            }}
          >
            {t('finance.settings')}…
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            ref={payment}
            type="button"
            className={primaryButtonClass}
            onClick={() => {
              open('pay', payment);
            }}
          >
            {t('finance.pay')}
          </button>
          <ActionMenu label={t('finance.actions')} buttonRef={menu} items={items} unavailable={false} align="fit">
            <MoreIcon />
          </ActionMenu>
        </div>
      </div>
      {ledgers.length > 1 ? (
        <ul className="grid gap-2 rounded-lg border border-border bg-surface p-4">
          {ledgers.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2">
              <span>{ledgerLabel(t, l, card.student_access)}</span>
              <span className="text-strong">{money(l.balance)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <h3 ref={heading} tabIndex={-1} className="text-heading">
        {t('finance.entries')}
      </h3>
      {history.isPending ? (
        <DelayedLoading />
      ) : entries.length === 0 && !history.isError ? (
        <p>{t('finance.empty')}</p>
      ) : null}
      <ul ref={listRef}>
        {entries.map((entry) => {
          const ledger = ledgers.find((l) => l.id === entry.ledger_id);
          return (
            <li key={entry.id} tabIndex={-1} className="flex items-start gap-2 border-t border-border py-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-strong">{t(`finance.${entry.kind}`)}</span>
                  {entry.kind === 'charge' ? (
                    <span className="text-small text-text-muted">{t('finance.automatic')}</span>
                  ) : null}
                </div>
                <p className="text-small text-text-muted">
                  {formatDate(
                    entry.payment_date === null ? entry.created_at : entry.payment_date + 'T00:00:00Z',
                    me.language,
                    entry.payment_date === null ? me.timezone : 'UTC',
                  )}
                </p>
                <Details
                  title={entry.lesson_title}
                  id={entry.lesson_id}
                  note={entry.note}
                  label={
                    ledgers.length > 1 && ledger?.kind === 'tutor_only'
                      ? ledgerLabel(t, ledger, card.student_access)
                      : null
                  }
                />
                {entry.reversed_at === null ? null : (
                  <p>
                    {t('finance.reversed')} · {formatDate(entry.reversed_at, me.language, me.timezone)}
                  </p>
                )}
              </div>
              <span className="text-strong">
                {entry.signed_amount > 0 ? '+' : ''}
                {money(entry.signed_amount)}
              </span>
              <RowMenu
                entry={entry}
                choose={(opener) => {
                  if (entry.kind === 'charge' && entry.lesson_id !== null) {
                    attendanceFocus.current = opener.current;
                    setAttendance({ lesson: entry.lesson_id, opener });
                  } else open(entry.kind === 'transfer_out' ? 'undo' : 'reverse', opener, entry);
                }}
              />
            </li>
          );
        })}
      </ul>
      {history.hasNextPage ? (
        <button
          type="button"
          className={quietButtonClass}
          aria-disabled={history.isFetching}
          onClick={() => {
            if (!history.isFetching) {
              loadingMore();
              void loadNextPage(history);
            }
          }}
        >
          {t('finance.more')}
        </button>
      ) : null}
      {current === null ? null : (
        <Operation
          snapshot={current.snapshot}
          returnFocus={current.opener}
          finish={finish}
          vanished={vanished}
          liveLessons={fines.data}
          held={holds.get(current.subject)}
          remember={(held) => {
            setHolds((previous) => {
              const next = new Map(previous);
              if (held === undefined) next.delete(current.subject);
              else next.set(current.subject, held);
              return next;
            });
          }}
        />
      )}
      <AttendanceDialog
        memory={memory.attendance}
        lessonId={attendance?.lesson ?? null}
        returnFocus={attendanceFocus}
        onClose={() => {
          setAttendance(null);
        }}
      />
    </section>
  );
}
