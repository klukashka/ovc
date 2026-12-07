import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type ReactElement, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { useScheduler } from '../../app/clock.ts';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { FormAlert, linkClass, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../components/ui/LoadState.tsx';
import { useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { SegmentedControl } from '../../components/ui/Tabs.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { assignmentTextLoaders } from '../assignment/texts.ts';
import { HomeworkTabs, homeworkTextLoaders } from '../homework/IssueAssignment.tsx';
import {
  type BankKind,
  type BankNode,
  type BankRefusal,
  type SearchFilters,
  bankAddress,
  bankNodesKey,
  basketAddress,
  fetchNodes,
  isBankKind,
  newOwnTaskAddress,
  noFilters,
  sameFilters,
} from './api.ts';
import { BankFilters } from './BankFilters.tsx';
import { BankTaskSection, GoneTask } from './BankTaskSection.tsx';
import { useBasket } from './basket.ts';
import { ConfirmBankPrompt } from './ConfirmBankPrompt.tsx';
import { placeNames } from './nodes.ts';
import { bankRefusalText } from './refusals.ts';
import { type SearchOutcome, type SearchResults, useBankSearch } from './search.ts';
import { bankTextLoaders } from './texts.ts';
import { earliestExpiry } from './taskView.ts';

const expiryMarginMilliseconds = 30_000;
const minimumRefreshMilliseconds = 30_000;
const banks: readonly BankKind[] = ['shared', 'own'];

function appliedEntries(t: TFunction, nodes: readonly BankNode[], filters: SearchFilters): readonly string[] {
  return [
    ...placeNames(nodes, filters),
    ...(filters.part === null ? [] : [t('bank.partNumber', { number: filters.part })]),
    ...(filters.line === null ? [] : [t('bank.lineNumber', { number: filters.line })]),
    ...(filters.blockType === null ? [] : [t(`bank.types.${filters.blockType}`)]),
    ...(filters.query.trim() === '' ? [] : [t('bank.query', { query: filters.query.trim() })]),
  ];
}

function AppliedFilters({
  nodes,
  filters,
  resetButton,
  onReset,
}: {
  readonly nodes: readonly BankNode[];
  readonly filters: SearchFilters;
  readonly resetButton: RefObject<HTMLButtonElement | null>;
  readonly onReset: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const entries = appliedEntries(t, nodes, filters);
  const nothingApplied = sameFilters(filters, noFilters);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      {entries.length === 0 ? null : (
        <p className="min-w-0 text-small text-text-muted [overflow-wrap:anywhere]">
          <span className="sr-only">{t('bank.applied')}: </span>
          {entries.join(' › ')}
        </p>
      )}
      <button
        ref={resetButton}
        type="button"
        aria-disabled={nothingApplied}
        onClick={() => {
          if (!nothingApplied) {
            onReset();
          }
        }}
        className={quietButtonClass}
      >
        {t('bank.reset')}
      </button>
    </div>
  );
}

function useAddressRefresh(
  results: SearchResults | null,
  refresh: () => Promise<SearchOutcome>,
  onRefused: (refusal: BankRefusal | null) => void,
): (address: string) => void {
  const scheduler = useScheduler();
  const failedAddresses = useRef(new Set<string>());

  useEffect(() => {
    const expiry = results === null ? null : earliestExpiry(results.tasks);
    if (expiry === null) {
      return undefined;
    }
    const wait = Math.max(minimumRefreshMilliseconds, expiry - expiryMarginMilliseconds - scheduler.wallClock());
    return scheduler.schedule(wait, () => {
      void refresh().then((outcome) => {
        onRefused(outcome.kind === 'refused' ? outcome.refusal : null);
      });
    });
  }, [results, refresh, scheduler, onRefused]);

  return (address: string): void => {
    if (!failedAddresses.current.has(address)) {
      failedAddresses.current.add(address);
      void refresh().then((outcome) => {
        onRefused(outcome.kind === 'refused' ? outcome.refusal : null);
      });
    }
  };
}

function TaskList({
  results,
  loadingMore,
  onMore,
  onAddressFailed,
}: {
  readonly results: SearchResults;
  readonly loadingMore: boolean;
  readonly onMore: () => void;
  readonly onAddressFailed: (address: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const { listRef, loadingMore: markLoadingMore } = useFocusOnFirstNewRow<HTMLOListElement>(
    results.tasks.length,
    ':scope > li [data-task-anchor]',
    loadingMore,
  );
  return (
    <div className="flex flex-col items-start gap-4">
      <ol ref={listRef} aria-label={t('bank.tasks')} className="flex w-full flex-col">
        {results.tasks.map((view, index) => (
          <li key={view.id}>
            {gone.has(view.id) ? (
              <GoneTask />
            ) : (
              <BankTaskSection
                view={view}
                number={index + 1}
                onGone={() => {
                  setGone((previous) => new Set(previous).add(view.id));
                }}
                onAddressFailed={onAddressFailed}
              />
            )}
          </li>
        ))}
      </ol>
      {results.nextCursor === null ? null : (
        <button
          type="button"
          aria-disabled={loadingMore}
          aria-busy={loadingMore}
          onClick={() => {
            if (!loadingMore) {
              markLoadingMore();
              onMore();
            }
          }}
          className={quietButtonClass}
        >
          {t('bank.showMore')}
        </button>
      )}
    </div>
  );
}

function BankBrowser({ bank, nodes }: { readonly bank: BankKind; readonly nodes: readonly BankNode[] }): ReactElement {
  const { t } = useTranslation();
  const [, setSearchParams] = useSearchParams();
  const { results, loading, search, more, refresh } = useBankSearch();
  const [draft, setDraft] = useState<SearchFilters>(noFilters);
  const [applied, setApplied] = useState<SearchFilters>(noFilters);
  const [queryProblem, setQueryProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<BankRefusal | null>(null);
  const [refreshProblem, setRefreshProblem] = useState<BankRefusal | null>(null);
  const showButton = useRef<HTMLButtonElement>(null);
  const resetButton = useRef<HTMLButtonElement>(null);
  const onAddressFailed = useAddressRefresh(results, refresh, setRefreshProblem);

  useEffect(() => {
    let active = true;
    void search(bank, applied).then((outcome) => {
      if (!active || outcome.kind === 'superseded') {
        return;
      }
      if (outcome.kind === 'shown') {
        setProblem(null);
        setRefreshProblem(null);
        return;
      }
      if (outcome.refusal.error.status === 422 && outcome.refusal.error.fieldCode('q') !== undefined) {
        setQueryProblem(t('bank.enterWord'));
        return;
      }
      setProblem(outcome.refusal);
    });
    return (): void => {
      active = false;
    };
  }, [bank, applied, search, t]);

  function show(): void {
    if (draft.query !== '' && draft.query.trim() === '') {
      setQueryProblem(t('bank.enterWord'));
      return;
    }
    setQueryProblem(null);
    setApplied({ ...draft });
  }

  function reset(): void {
    setDraft(noFilters);
    setQueryProblem(null);
    setApplied(noFilters);
  }

  const shown = results?.bank === bank ? results : null;
  const stale = shown === null || !sameFilters(draft, shown.filters);
  const emptyOwn = shown !== null && shown.bank === 'own' && shown.total === 0 && sameFilters(shown.filters, noFilters);

  return (
    <>
      <SegmentedControl
        name={{ label: t('bank.switch') }}
        segments={banks.map((value) => ({ value, label: t(`bank.${value}`) }))}
        chosen={bank}
        onChoose={(value) => {
          setSearchParams(value === 'own' ? { bank: 'own' } : {});
        }}
      />
      <BankFilters
        nodes={nodes}
        draft={draft}
        stale={stale}
        queryProblem={queryProblem}
        showButton={showButton}
        onChange={(next) => {
          setDraft(next);
          if (next.query !== draft.query) {
            setQueryProblem(null);
          }
        }}
        onShow={show}
      />
      <AppliedFilters nodes={nodes} filters={shown?.filters ?? noFilters} resetButton={resetButton} onReset={reset} />
      {problem === null ? null : <FormAlert>{bankRefusalText(t, problem)}</FormAlert>}
      {refreshProblem === null ? null : (
        <RefetchFailed
          error={refreshProblem.error}
          onRetry={() => {
            void refresh().then((outcome) => {
              setRefreshProblem(outcome.kind === 'refused' ? outcome.refusal : null);
            });
          }}
        />
      )}
      <p aria-live="polite" className={shown?.total === 0 ? 'sr-only' : 'text-small text-text-muted'}>
        {shown === null || emptyOwn ? null : t('bank.found', { count: shown.total })}
      </p>
      {shown === null ? (
        loading === null ? null : (
          <DelayedLoading />
        )
      ) : emptyOwn ? (
        <EmptyState title={t('bank.emptyOwn')} sentence={t('bank.emptyOwnBody')}>
          <Link to={bankAddress('shared')} className={linkClass}>
            {t('bank.openShared')}
          </Link>
        </EmptyState>
      ) : shown.tasks.length === 0 ? (
        <EmptyState title={t('bank.nothingFound')} sentence={t('bank.nothingFoundBody')}>
          <button
            type="button"
            onClick={() => {
              reset();
              resetButton.current?.focus();
            }}
            className={quietButtonClass}
          >
            {t('bank.reset')}
          </button>
        </EmptyState>
      ) : (
        <div aria-busy={loading === 'search' || loading === 'refresh'} className="w-full">
          <TaskList
            key={shown.searchId}
            results={shown}
            loadingMore={loading === 'more'}
            onMore={() => {
              void more().then((outcome) => {
                setProblem(outcome.kind === 'refused' ? outcome.refusal : null);
              });
            }}
            onAddressFailed={onAddressFailed}
          />
        </div>
      )}
    </>
  );
}

function BankContent({ bank }: { readonly bank: BankKind }): ReactElement {
  const client = useApiClient();
  const nodes = useQuery({
    queryKey: bankNodesKey,
    queryFn: ({ signal }) => fetchNodes(client, signal),
    retry: false,
  });
  if (nodes.data === undefined) {
    return nodes.isError ? (
      <LoadFailed
        error={asApiError(nodes.error)}
        onRetry={() => {
          void nodes.refetch();
        }}
      />
    ) : (
      <DelayedLoading />
    );
  }
  return <BankBrowser bank={bank} nodes={nodes.data} />;
}

function BasketLink(): ReactElement {
  const { t } = useTranslation();
  const basket = useBasket();
  const count = basket.data?.entries.length ?? null;
  return (
    <>
      <Link to={basketAddress} className={linkClass}>
        {count === null ? t('bank.basket.link') : t('bank.basket.linkCount', { count })}
      </Link>
      <span role="status" className="sr-only">
        {count === null ? null : t('bank.basket.announcedCount', { count })}
      </span>
    </>
  );
}

export function BankPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const [params] = useSearchParams();
  const requested = params.get('bank');
  const bank: BankKind = isBankKind(requested) ? requested : 'shared';
  const bankTexts = useFeatureTexts('bank', bankTextLoaders);
  const homeworkTexts = useFeatureTexts('homework', homeworkTextLoaders);
  const assignmentTexts = useFeatureTexts('assignment', assignmentTextLoaders);
  const ready = bankTexts.ready && homeworkTexts.ready && assignmentTexts.ready;
  const failed = bankTexts.failed || homeworkTexts.failed || assignmentTexts.failed;

  return (
    <Page
      width="fluid"
      action={
        ready && me.email_verified ? (
          <>
            <BasketLink />
            {bank === 'own' ? (
              <Link to={newOwnTaskAddress} className={primaryButtonClass}>
                {t('bank.newTask')}
              </Link>
            ) : null}
          </>
        ) : undefined
      }
    >
      {ready ? (
        <>
          <HomeworkTabs current="bank" />
          {me.email_verified ? <BankContent bank={bank} /> : <ConfirmBankPrompt />}
        </>
      ) : failed ? (
        <LoadFailed
          error={asApiError(undefined)}
          onRetry={() => {
            bankTexts.retry();
            homeworkTexts.retry();
            assignmentTexts.retry();
          }}
        />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
