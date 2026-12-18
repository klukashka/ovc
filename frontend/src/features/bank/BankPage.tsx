import { useQuery } from '@tanstack/react-query';
import type { TFunction } from 'i18next';
import { type ReactElement, type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { CountBadge, FilterChip, IconButton, actionClass } from '../../components/ui/Actions.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { FormAlert, primaryButtonClass } from '../../components/ui/Form.tsx';
import { BankIcon, BasketIcon, FilterOffIcon, PlusIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../components/ui/LoadState.tsx';
import { useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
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
  applyVisibleFilters,
  sameFilters,
  visibleFilters,
} from './api.ts';
import { BankFilters } from './BankFilters.tsx';
import { BankTaskSection, GoneTask } from './BankTaskSection.tsx';
import { useBasket } from './basket.ts';
import { ConfirmBankPrompt } from './ConfirmBankPrompt.tsx';
import { type PlaceField, choose, nodeName } from './nodes.ts';
import { bankRefusalText } from './refusals.ts';
import { type PictureRecovery, type SearchResults, useAddressRefresh, useBankSearch } from './search.ts';
import { bankTextLoaders } from './texts.ts';

const banks: readonly BankKind[] = ['shared', 'own'];

function HeldEmptyState({
  held,
  busy,
  children,
}: {
  readonly held: boolean;
  readonly busy: boolean;
  readonly children: ReactElement;
}): ReactElement {
  return held ? (
    <div aria-busy={busy} inert className="w-full opacity-60">
      {children}
    </div>
  ) : (
    children
  );
}

type FilterKey = 'collection' | 'first' | PlaceField | 'blockType' | 'query';

interface AppliedChip {
  readonly key: FilterKey;
  readonly label: string;
}

function appliedChips(t: TFunction, nodes: readonly BankNode[], filters: SearchFilters): readonly AppliedChip[] {
  const named = (key: 'subjectId' | 'examId' | 'sectionId' | 'topicId'): readonly AppliedChip[] => {
    const name = nodeName(nodes, filters[key]);
    return name === null ? [] : [{ key, label: name }];
  };
  const query = filters.query.trim();
  return [
    ...(filters.collection === null ? [] : [{ key: 'collection' as const, label: t(`bank.${filters.collection}`) }]),
    ...(filters.first === null ? [] : [{ key: 'first' as const, label: t(`bank.first_${filters.first}`) }]),
    ...named('subjectId'),
    ...named('examId'),
    ...named('sectionId'),
    ...named('topicId'),
    ...(filters.part === null ? [] : [{ key: 'part' as const, label: t('bank.partNumber', { number: filters.part }) }]),
    ...(filters.line === null ? [] : [{ key: 'line' as const, label: t('bank.lineNumber', { number: filters.line }) }]),
    ...(filters.blockType === null ? [] : [{ key: 'blockType' as const, label: t(`bank.types.${filters.blockType}`) }]),
    ...(query === '' ? [] : [{ key: 'query' as const, label: t('bank.query', { query }) }]),
  ];
}

interface PendingChipFocus {
  readonly index: number;
  readonly from: string;
}

interface PendingRemoval {
  readonly bank: BankKind;
  readonly filters: SearchFilters;
  readonly syncedDraft: SearchFilters | null;
}

interface SearchProblem {
  readonly refusal: BankRefusal;
  readonly keepFocus: boolean;
}

function withoutFilter(filters: SearchFilters, key: FilterKey): SearchFilters {
  switch (key) {
    case 'collection':
      return { ...filters, collection: null };
    case 'first':
      return { ...filters, first: null };
    case 'blockType':
      return { ...filters, blockType: null };
    case 'query':
      return { ...filters, query: '' };
    default:
      return { ...filters, ...choose(filters, key, null) };
  }
}

function AppliedFilters({
  nodes,
  filters,
  pendingFocus,
  searchField,
  onRemove,
  onReset,
}: {
  readonly nodes: readonly BankNode[];
  readonly filters: SearchFilters;
  readonly pendingFocus: RefObject<PendingChipFocus | null>;
  readonly searchField: RefObject<HTMLInputElement | null>;
  readonly onRemove: (key: FilterKey) => void;
  readonly onReset: () => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const list = useRef<HTMLUListElement>(null);
  const chips = appliedChips(t, nodes, filters);
  const shownChips = chips.map((chip) => chip.key).join(' ');

  useLayoutEffect(() => {
    const pending = pendingFocus.current;
    if (pending === null || pending.from === shownChips) {
      return;
    }
    pendingFocus.current = null;
    const removers = Array.from(list.current?.querySelectorAll<HTMLButtonElement>('[data-chip-remove]') ?? []);
    (removers[pending.index] ?? removers.at(-1) ?? searchField.current)?.focus();
  });

  if (chips.length === 0) {
    return null;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ul ref={list} aria-label={t('bank.applied')} className="flex flex-wrap items-center gap-2">
        {chips.map((chip, index) => (
          <li key={chip.key} className="max-w-full">
            <FilterChip
              label={chip.label}
              removeLabel={t('bank.removeFilter', { name: chip.label })}
              onRemove={() => {
                pendingFocus.current = { index, from: shownChips };
                onRemove(chip.key);
              }}
            />
          </li>
        ))}
      </ul>
      <IconButton
        label={t('bank.reset')}
        icon={<FilterOffIcon size={20} />}
        onClick={() => {
          onReset();
          searchField.current?.focus();
        }}
      />
    </div>
  );
}

function TaskList({
  results,
  loadingMore,
  onMore,
  pictures,
}: {
  readonly results: SearchResults;
  readonly loadingMore: boolean;
  readonly onMore: () => void;
  readonly pictures: PictureRecovery;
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
                  pictures.onRemoved(view.id);
                  setGone((previous) => new Set(previous).add(view.id));
                }}
                pictures={pictures}
              />
            )}
          </li>
        ))}
      </ol>
      {results.nextCursor === null ? null : (
        <ShowMoreButton
          busy={loadingMore}
          progress={{ shown: Math.min(results.tasks.length, results.total), total: results.total }}
          onMore={() => {
            markLoadingMore();
            onMore();
          }}
        />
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
  const [problem, setProblem] = useState<SearchProblem | null>(null);
  const [refreshProblem, setRefreshProblem] = useState<BankRefusal | null>(null);
  const pendingFocus = useRef<PendingChipFocus | null>(null);
  const pendingRemoval = useRef<PendingRemoval | null>(null);
  const [settledBank, setSettledBank] = useState<BankKind | null>(null);
  const showButton = useRef<HTMLButtonElement>(null);
  const searchField = useRef<HTMLInputElement>(null);
  const switching = results !== null && results.bank !== bank && settledBank !== bank;
  const { pictures, imageFailed, retry } = useAddressRefresh(switching ? null : results, refresh, setRefreshProblem);

  function discardRemoval(): void {
    pendingRemoval.current = null;
    pendingFocus.current = null;
  }

  useEffect(() => {
    let active = true;
    if (pendingRemoval.current !== null && pendingRemoval.current.bank !== bank) {
      discardRemoval();
    }
    void search(bank, applied).then((outcome) => {
      if (!active) {
        return;
      }
      const removing = pendingRemoval.current?.filters === applied;
      if (removing) {
        if (outcome.kind === 'shown') pendingRemoval.current = null;
        else discardRemoval();
      }
      if (outcome.kind === 'superseded') {
        return;
      }
      setSettledBank(bank);
      if (outcome.kind === 'shown') {
        setProblem(null);
        setRefreshProblem(null);
        return;
      }
      if (outcome.refusal.error.status === 422 && outcome.refusal.error.fieldCode('q') !== undefined) {
        setQueryProblem(t('bank.enterWord'));
        return;
      }
      setProblem({ refusal: outcome.refusal, keepFocus: removing });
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
    discardRemoval();
    setApplied(applyVisibleFilters(bank, draft, applied));
  }

  function reset(): void {
    discardRemoval();
    setDraft(applyVisibleFilters(bank, noFilters, draft));
    setQueryProblem(null);
    setApplied(applyVisibleFilters(bank, noFilters, applied));
  }

  const shown = results?.bank === bank ? results : null;
  const previous = switching ? results : null;
  const listed = shown ?? previous;
  const stale = shown === null || !sameFilters(visibleFilters(bank, draft), shown.filters);
  const emptyOwn =
    listed !== null && listed.bank === 'own' && listed.total === 0 && sameFilters(listed.filters, noFilters);
  const busy = loading === 'search' || loading === 'refresh';

  function remove(key: FilterKey): void {
    const pending = pendingRemoval.current?.bank === bank ? pendingRemoval.current : null;
    const base = pending === null ? (listed?.filters ?? noFilters) : visibleFilters(bank, pending.filters);
    const remaining = withoutFilter(base, key);
    const next = applyVisibleFilters(bank, remaining, applied);
    const follows = pending === null ? sameFilters(visibleFilters(bank, draft), base) : draft === pending.syncedDraft;
    const syncedDraft = follows ? applyVisibleFilters(bank, next, draft) : null;
    pendingRemoval.current = { bank, filters: next, syncedDraft };
    if (syncedDraft !== null) {
      setDraft(syncedDraft);
      setQueryProblem(null);
    }
    setApplied(next);
  }

  return (
    <>
      <SegmentedControl
        name={{ label: t('bank.switch') }}
        segments={banks.map((value) => ({ value, label: t(`bank.${value}`) }))}
        chosen={bank}
        onChoose={(value) => {
          setSettledBank(null);
          setSearchParams(value === 'own' ? { bank: 'own' } : {});
        }}
      />
      <BankFilters
        bank={bank}
        nodes={nodes}
        draft={draft}
        stale={stale}
        queryProblem={queryProblem}
        showButton={showButton}
        searchField={searchField}
        onChange={(next) => {
          setDraft(next);
          if (next.query !== draft.query) {
            setQueryProblem(null);
          }
        }}
        onShow={show}
      />
      <AppliedFilters
        nodes={nodes}
        filters={listed?.filters ?? noFilters}
        pendingFocus={pendingFocus}
        searchField={searchField}
        onRemove={remove}
        onReset={reset}
      />
      {problem === null ? null : problem.keepFocus ? (
        <p role="alert" className="text-danger">
          {bankRefusalText(t, problem.refusal)}
        </p>
      ) : (
        <FormAlert>{bankRefusalText(t, problem.refusal)}</FormAlert>
      )}
      {refreshProblem === null && !imageFailed ? null : (
        <RefetchFailed error={refreshProblem?.error ?? asApiError(undefined)} onRetry={retry} />
      )}
      <p aria-live="polite" className={listed?.total === 0 ? 'sr-only' : 'text-small text-text-muted'}>
        {listed === null || emptyOwn ? null : t('bank.found', { count: listed.total })}
      </p>
      {listed === null ? (
        loading === null ? null : (
          <DelayedLoading />
        )
      ) : emptyOwn ? (
        <HeldEmptyState held={previous !== null} busy={busy}>
          <EmptyState title={t('bank.emptyOwn')} sentence={t('bank.emptyOwnBody')}>
            <Link to={bankAddress('shared')} aria-label={t('bank.openShared')} className={actionClass}>
              <BankIcon />
              {t('bank.openSharedShort')}
            </Link>
          </EmptyState>
        </HeldEmptyState>
      ) : listed.tasks.length === 0 ? (
        <HeldEmptyState held={previous !== null} busy={busy}>
          <EmptyState title={t('bank.nothingFound')} muted sentence={t('bank.nothingFoundBody')}>
            {sameFilters(listed.filters, noFilters) ? undefined : (
              <button
                type="button"
                onClick={() => {
                  reset();
                  searchField.current?.focus();
                }}
                className={actionClass}
              >
                <FilterOffIcon />
                {t('bank.resetShort')}
              </button>
            )}
          </EmptyState>
        </HeldEmptyState>
      ) : (
        <div aria-busy={busy} inert={previous !== null} className={previous === null ? 'w-full' : 'w-full opacity-60'}>
          <TaskList
            key={listed.searchId}
            results={listed}
            loadingMore={loading === 'more'}
            onMore={() => {
              void more().then((outcome) => {
                if (outcome.kind !== 'superseded') {
                  setProblem(outcome.kind === 'refused' ? { refusal: outcome.refusal, keepFocus: false } : null);
                }
              });
            }}
            pictures={pictures}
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

function BasketLink({ bank }: { readonly bank: BankKind }): ReactElement {
  const { t } = useTranslation();
  const basket = useBasket();
  const count = basket.data?.entries.length ?? null;
  return (
    <>
      <Link
        to={basketAddress(bank)}
        aria-label={count === null ? t('bank.basket.link') : t('bank.basket.linkCount', { count })}
        className={actionClass}
      >
        <BasketIcon />
        {t('bank.basket.link')}
        <CountBadge count={count} />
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
            <BasketLink bank={bank} />
            {bank === 'own' ? (
              <Link to={newOwnTaskAddress} className={`${primaryButtonClass} gap-2`}>
                <PlusIcon />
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
