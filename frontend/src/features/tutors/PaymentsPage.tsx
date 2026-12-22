import {
  type UseInfiniteQueryResult,
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { type ReactElement, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useParams, useSearchParams } from 'react-router';

import { useLocalToday } from '../../app/clock.ts';
import { primaryButtonClass } from '../../components/ui/Form.tsx';
import { FocusedNotice, LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { RouteTabs } from '../../components/ui/Tabs.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import { studentFinanceKey } from '../../lib/api/financeKeys.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { type TextLoaders, useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { NotFoundContent, NotFoundPage } from '../../routes/NotFoundPage.tsx';
import { retryHistory, useReceiptRefresh } from '../finance/shared/history.ts';
import { signedMoney } from '../finance/shared/money.ts';
import { type HeldMark, MarkDialog } from './MarkDialog.tsx';
import { historyRows, PaymentHistory } from './PaymentHistory.tsx';
import { historyRange, PaymentRange } from './PaymentRange.tsx';
import { RemoveMark } from './RemoveMark.tsx';
import { TutorsLoadFailed, useMyTutors } from './TutorList.tsx';

const loaders: TextLoaders<'payments'> = {
  en: async () => (await import('./payments.en.ts')).paymentsTexts,
  ru: async () => (await import('./payments.ru.ts')).paymentsTexts,
};

function Balance({ amount }: { readonly amount: number }): ReactElement {
  const { t } = useTranslation();
  const { language } = useSignedInAccount();
  const sign = amount < 0 ? t('payments.minus') : amount > 0 ? t('payments.plus') : '';
  const spoken = new Intl.NumberFormat(language, {
    style: 'currency',
    currency: 'RUB',
    currencyDisplay: 'name',
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(Math.abs(amount) / 100);
  return (
    <div className="grid gap-1">
      <h2 className="text-title tabular wrap-anywhere" aria-label={[t('payments.balance'), sign, spoken].join(' ')}>
        {t('payments.balance')} {signedMoney(amount, language)}
      </h2>
      <p className="text-text-muted">{t('payments.hint')}</p>
    </div>
  );
}

function useHistory(
  tutorId: string,
  range: ReturnType<typeof historyRange>,
): UseInfiniteQueryResult<InfiniteData<components['schemas']['StudentFinance']>> {
  const client = useApiClient();
  const { from, to } = range;
  const historyKey = [...studentFinanceKey, 'history', tutorId, from, to];
  const query = useInfiniteQuery({
    queryKey: historyKey,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, response, error } = await client.GET('/api/v1/me/finance/tutors/{tutor_id}', {
        params: {
          path: { tutor_id: tutorId },
          query: { from, to, ...(pageParam === null ? {} : { cursor: pageParam }) },
        },
      });
      if (data === undefined) throw apiErrorFrom(response.status, error);
      return data;
    },
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: true,
  });
  useReceiptRefresh(historyKey, query.data?.pages[0]);
  return query;
}

type Outcome = 'saved' | 'changed' | 'reused' | 'deleted' | 'cancel';

function Ledger({
  tutorId,
  relationshipId,
  name,
  range,
  query,
  held,
  remember,
}: {
  readonly tutorId: string;
  readonly relationshipId: string;
  readonly name: string;
  readonly range: ReturnType<typeof historyRange>;
  readonly held: HeldMark | undefined;
  readonly remember: (request: HeldMark | undefined) => void;
  readonly query: ReturnType<typeof useHistory>;
}): ReactElement {
  const { t } = useTranslation();
  const cache = useQueryClient();
  const [params] = useSearchParams();
  const tab = params.get('tab') === 'lessons' ? 'lessons' : 'payments';

  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<string>();
  const [notice, setNotice] = useState<Exclude<Outcome, 'cancel'>>();
  const opener = useRef<HTMLButtonElement>(null);
  const removeButton = useRef<HTMLButtonElement | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const pages = query.isPlaceholderData ? [] : (query.data?.pages ?? []);
  const rows = historyRows(pages, tab);
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLDivElement>(
    rows.length,
    '[data-row]',
    query.isFetching,
    heading,
  );
  const tabs = (['payments', 'lessons'] as const).map((key) => {
    const next = new URLSearchParams(params);
    next.set('tab', key);
    return { key, label: t(`payments.${key}`), to: '?' + next.toString() };
  });
  const returnTarget = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    if (creating || removing !== undefined) return;
    const target = returnTarget.current;
    returnTarget.current = null;
    target?.focus();
  }, [creating, removing]);

  function close(outcome: Outcome): void {
    setCreating(false);
    setRemoving(undefined);
    if (outcome === 'cancel' || outcome === 'saved') {
      returnTarget.current = creating ? opener.current : removeButton.current;
    }
    if (outcome === 'cancel') return;
    setNotice(outcome);
    void cache.invalidateQueries({ queryKey: studentFinanceKey });
  }
  useEffect(() => {
    if (notice === 'deleted') heading.current?.focus();
  }, [notice]);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Balance amount={query.data?.pages[0]?.balance ?? 0} />
        <button
          type="button"
          ref={opener}
          className={primaryButtonClass}
          onClick={() => {
            setNotice(undefined);
            setCreating(true);
          }}
        >
          {t('payments.mark.title')}
        </button>
      </div>
      {notice === 'changed' || notice === 'reused' ? (
        <FocusedNotice message={t(`payments.${notice}`)} />
      ) : (
        <LiveNotice message={notice === undefined ? null : t(`payments.${notice}`)} />
      )}
      <PaymentRange range={range} />
      <RouteTabs label={t('payments.history')} current={tab} tabs={tabs} />
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-heading" tabIndex={-1} ref={heading}>
          {t(`payments.${tab}`)}
        </h2>
        <p role="status" className="text-small text-text-muted">
          {query.isPlaceholderData ? null : t('payments.shown', { total: rows.length })}
        </p>
      </div>
      {query.isError ? (
        <RefetchFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void retryHistory(query, loadingMore);
          }}
        />
      ) : null}
      <div ref={listRef}>
        {query.isPlaceholderData ? (
          <DelayedLoading />
        ) : rows.length === 0 ? (
          <p className="text-text-muted">{t('payments.empty')}</p>
        ) : (
          <PaymentHistory
            rows={rows}
            onRemove={(mark, button) => {
              removeButton.current = button;
              setNotice(undefined);
              setRemoving(mark.id);
            }}
          />
        )}
      </div>
      {query.hasNextPage && !query.isPlaceholderData ? (
        <ShowMoreButton
          busy={query.isFetching}
          onMore={() => {
            loadingMore();
            void loadNextPage(query);
          }}
        />
      ) : null}
      {creating ? (
        <MarkDialog
          tutorId={tutorId}
          relationshipId={relationshipId}
          name={name}
          held={held}
          remember={remember}
          returnFocus={opener}
          onClose={close}
        />
      ) : null}
      {removing !== undefined ? (
        <RemoveMark
          id={removing}
          vanished={!pages.at(-1)?.marks.some((mark) => mark.id === removing && mark.state === 'pending')}
          returnFocus={removeButton}
          onClose={close}
        />
      ) : null}
    </>
  );
}

function HistoryPage({ tutorId }: { readonly tutorId: string }): ReactElement {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const me = useSignedInAccount();
  const today = useLocalToday(me.timezone);
  const range = historyRange(params, today);
  const texts = useFeatureTexts('payments', loaders);
  const tutors = useMyTutors();
  const query = useHistory(tutorId, range);
  const first = query.data?.pages[0];
  const tutor = tutors.data?.find((row) => row.relationship_id === first?.relationship_id && row.state === 'active');
  const missing =
    (query.isError && asApiError(query.error).status === 404) ||
    (first !== undefined && tutors.data !== undefined && tutor === undefined);
  const [saved, setSaved] = useState<{ relationship: string; request: HeldMark }>();
  const relationship = first?.relationship_id;
  if (saved !== undefined && (missing || (relationship !== undefined && saved.relationship !== relationship)))
    setSaved(undefined);
  const name = tutor?.tutor.name ?? t('page.tutors');
  return (
    <Page headingText={missing ? t('page.notFound') : name} headingDir="auto" focusTitle={missing}>
      {!missing && tutors.isError && tutors.data !== undefined ? (
        <RefetchFailed
          error={asApiError(tutors.error)}
          onRetry={() => {
            void tutors.refetch();
          }}
        />
      ) : null}
      {missing ? (
        <NotFoundContent />
      ) : texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : tutors.isError && tutors.data === undefined ? (
        <TutorsLoadFailed query={tutors} />
      ) : query.isError && first === undefined ? (
        <LoadFailed
          error={asApiError(query.error)}
          onRetry={() => {
            void query.refetch();
          }}
        />
      ) : !texts.ready || first === undefined || tutor === undefined ? (
        <DelayedLoading />
      ) : (
        <Ledger
          key={first.relationship_id}
          held={saved?.relationship === first.relationship_id ? saved.request : undefined}
          remember={(request) => {
            setSaved(request === undefined ? undefined : { relationship: first.relationship_id, request });
          }}
          tutorId={tutorId}
          relationshipId={first.relationship_id}
          name={name}
          range={range}
          query={query}
        />
      )}
    </Page>
  );
}

export function PaymentsPage(): ReactElement {
  const { tutorId = '' } = useParams();
  const me = useSignedInAccount();
  if (
    me.role !== 'student' ||
    me.state === 'unverified' ||
    !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/iu.test(tutorId)
  )
    return <NotFoundPage />;
  return <HistoryPage key={me.id + ':' + tutorId} tutorId={tutorId} />;
}
