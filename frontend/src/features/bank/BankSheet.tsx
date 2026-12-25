import { useQuery } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { actionClass } from '../../components/ui/Actions.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { ActionButton, FormAlert, primaryButtonClass } from '../../components/ui/Form.tsx';
import { CloseButton } from '../../components/ui/CloseButton.tsx';
import { EyeIcon, EyeOffIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed, focusIsLost } from '../../components/ui/LoadState.tsx';
import { useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { SegmentedControl } from '../../components/ui/Tabs.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { limits } from '../builder/blocks.ts';
import {
  type BankKind,
  type BankNode,
  type BankRefusal,
  type PickedTemplate,
  type SearchFilters,
  addBankPicks,
  bankKinds,
  bankNodesKey,
  fetchNodes,
  picksLimit,
  applyVisibleFilters,
  noFilters,
  sameFilters,
  visibleFilters,
} from './api.ts';
import { BankFilters } from './BankFilters.tsx';
import { bankRefusalText } from './refusals.ts';
import { type PictureRecovery, type SearchResults, useAddressRefresh, useBankSearch } from './search.ts';
import { TaskBlocks, firstPrompt, taskMetadata } from './TaskBlocks.tsx';
import { bankTextLoaders } from './texts.ts';
import type { TaskView } from './taskView.ts';

export interface SheetChoice {
  readonly bank: BankKind;
  readonly filters: SearchFilters;
}

export interface BankSheetProps {
  readonly open: boolean;
  readonly templateId: string;
  readonly version: number;
  readonly blockCount: number;
  readonly choice: SheetChoice;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onChoice: (choice: SheetChoice) => void;
  readonly onClose: () => void;
  readonly onAdded: (template: PickedTemplate, count: number) => void;
  readonly onReload: () => Promise<boolean>;
  readonly onReady: (ready: boolean) => void;
}

type SheetAlert =
  | { readonly kind: 'text'; readonly text: string; readonly attempt: number }
  | { readonly kind: 'conflict'; readonly attempt: number };

function pickKey(view: TaskView): string {
  return `${view.bank}:${view.id}`;
}

function blocksOf(views: readonly TaskView[]): number {
  return views.reduce((sum, view) => sum + view.blocks.length, 0);
}

function tooManyBlocks(refusal: BankRefusal): boolean {
  return refusal.error.status === 422 && refusal.error.fieldCode('body') === 'too_many';
}

function SheetRow({
  view,
  number,
  picked,
  full,
  fullHintId,
  onToggle,
  pictures,
}: {
  readonly view: TaskView;
  readonly number: number;
  readonly picked: boolean;
  readonly full: boolean;
  readonly fullHintId: string;
  readonly onToggle: () => void;
  readonly pictures: PictureRecovery;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const bodyId = `${headingId}-body`;
  const [expanded, setExpanded] = useState(false);
  const unavailable = full && !picked;
  const line = view.line === null ? null : t('bank.lineNumber', { number: view.line });
  return (
    <div className={`flex gap-1 border-t border-border py-3 pe-2 tablet:py-1 ${picked ? 'bg-accent-soft' : ''}`}>
      <label aria-labelledby={headingId} className="flex size-11 shrink-0 cursor-pointer justify-center pt-0.5">
        <input
          type="checkbox"
          checked={picked}
          data-task-anchor=""
          aria-labelledby={headingId}
          aria-describedby={unavailable ? fullHintId : undefined}
          aria-disabled={unavailable ? true : undefined}
          onChange={() => {
            if (!unavailable) {
              onToggle();
            }
          }}
          className="mt-1 size-5 shrink-0 accent-accent"
        />
      </label>
      <div className="flex min-w-0 flex-1 flex-col gap-1 tablet:gap-0">
        <h3 id={headingId} className="text-strong">
          {t('bank.task', { number })}
        </h3>
        <p dir="auto" className={`text-small text-text-muted ${expanded ? 'break-words' : 'truncate'}`}>
          {taskMetadata(view, line)}
        </p>
        {expanded ? (
          <div id={bodyId} className="pt-2">
            <TaskBlocks view={view} pictures={pictures} options />
          </div>
        ) : (
          <div className="line-clamp-2 min-w-0 break-words">
            <Markdown promptTables source={firstPrompt(view)} />
          </div>
        )}
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? bodyId : undefined}
          aria-label={
            expanded ? t('bank.sheet.hideLabel', { task: number }) : t('bank.sheet.showLabel', { task: number })
          }
          onClick={() => {
            setExpanded((value) => !value);
          }}
          className={`${actionClass} self-start`}
        >
          {expanded ? <EyeOffIcon /> : <EyeIcon />}
          {expanded ? t('bank.sheet.hide') : t('bank.sheet.show')}
        </button>
      </div>
    </div>
  );
}

function SheetList({
  results,
  loadingMore,
  picks,
  fullHintId,
  onToggle,
  onMore,
  pictures,
}: {
  readonly results: SearchResults;
  readonly loadingMore: boolean;
  readonly picks: ReadonlySet<string>;
  readonly fullHintId: string;
  readonly onToggle: (view: TaskView) => void;
  readonly onMore: () => void;
  readonly pictures: PictureRecovery;
}): ReactElement {
  const { t } = useTranslation();
  const { listRef, loadingMore: markLoadingMore } = useFocusOnFirstNewRow<HTMLOListElement>(
    results.tasks.length,
    ':scope > li [data-task-anchor]',
    loadingMore,
  );
  const full = picks.size >= picksLimit;
  return (
    <div className="flex flex-col items-start gap-4">
      <ol ref={listRef} aria-label={t('bank.tasks')} className="flex w-full flex-col">
        {results.tasks.map((view, index) => (
          <li key={pickKey(view)}>
            <SheetRow
              view={view}
              number={index + 1}
              picked={picks.has(pickKey(view))}
              full={full}
              fullHintId={fullHintId}
              onToggle={() => {
                onToggle(view);
              }}
              pictures={pictures}
            />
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

function SheetContent({
  nodes,
  headingId,
  searchField,
  props,
  busy,
  onBusy,
}: {
  readonly nodes: readonly BankNode[];
  readonly headingId: string;
  readonly searchField: RefObject<HTMLInputElement | null>;
  readonly props: BankSheetProps;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const prefix = useId();
  const fullHintId = `${prefix}-full`;
  const { choice, onChoice } = props;
  const { results, loading, search, more, refresh } = useBankSearch();
  const [draft, setDraft] = useState<SearchFilters>(choice.filters);
  const [queryProblem, setQueryProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<BankRefusal | null>(null);
  const [refreshProblem, setRefreshProblem] = useState<BankRefusal | null>(null);
  const [picks, setPicks] = useState<readonly TaskView[]>([]);
  const [alert, setAlert] = useState<SheetAlert | null>(null);
  const [reloading, setReloading] = useState(false);
  const attempts = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const showButton = useRef<HTMLButtonElement>(null);
  const { pictures, imageFailed, retry } = useAddressRefresh(
    results?.bank === choice.bank ? results : null,
    refresh,
    setRefreshProblem,
  );

  useEffect(() => {
    let active = true;
    void search(choice.bank, choice.filters).then((outcome) => {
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
  }, [choice.bank, choice.filters, search, t]);

  function show(): void {
    if (draft.query !== '' && draft.query.trim() === '') {
      setQueryProblem(t('bank.enterWord'));
      return;
    }
    setQueryProblem(null);
    onChoice({ bank: choice.bank, filters: applyVisibleFilters(choice.bank, draft, choice.filters) });
  }

  function showAlert(next: { readonly kind: 'text'; readonly text: string } | { readonly kind: 'conflict' }): void {
    attempts.current += 1;
    setAlert({ ...next, attempt: attempts.current });
  }

  function toggle(view: TaskView): void {
    const key = pickKey(view);
    setPicks((current) =>
      current.some((entry) => pickKey(entry) === key)
        ? current.filter((entry) => pickKey(entry) !== key)
        : [...current, view],
    );
  }

  async function add(): Promise<void> {
    const adding = blocksOf(picks);
    if (props.blockCount + adding > limits.blocks) {
      showAlert({ kind: 'text', text: t('bank.sheet.tooMany', { count: adding }) });
      return;
    }
    setAlert(null);
    onBusy(true);
    const answer = await addBankPicks(
      client,
      props.templateId,
      props.version,
      picks.map((view) => ({ bank: view.bank, taskId: view.id })),
    );
    onBusy(false);
    switch (answer.kind) {
      case 'added':
        props.onAdded(answer.template, picks.length);
        return;
      case 'conflict':
        showAlert({ kind: 'conflict' });
        return;
      case 'refused':
        showAlert({
          kind: 'text',
          text: tooManyBlocks(answer.refusal)
            ? t('bank.sheet.tooMany', { count: adding })
            : bankRefusalText(t, answer.refusal),
        });
    }
  }

  async function reload(): Promise<void> {
    setReloading(true);
    const reloaded = await props.onReload();
    if (!reloaded) {
      setReloading(false);
      showAlert({ kind: 'text', text: t('errors.internal') });
    }
  }

  const shown = results?.bank === choice.bank ? results : null;
  const stale = shown === null || !sameFilters(visibleFilters(choice.bank, draft), shown.filters);
  const picked = new Set(picks.map(pickKey));
  const room = Math.max(0, limits.blocks - props.blockCount);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-6 py-3 max-tablet:px-4 tablet:py-1">
        <h2 ref={heading} id={headingId} tabIndex={-1} className="grow font-serif text-title">
          {t('bank.sheet.heading')}
        </h2>
        <CloseButton label={t('bank.sheet.close')} onClick={props.onClose} />
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
        <div className="flex shrink-0 flex-col gap-3 border-b border-border px-6 py-4 max-tablet:px-4 tablet:gap-1 tablet:py-1">
          <SegmentedControl
            name={{ label: t('bank.switch') }}
            segments={bankKinds.map((value) => ({ value, label: t(`bank.${value}`) }))}
            chosen={choice.bank}
            onChoose={(value) => {
              onChoice({ bank: value, filters: choice.filters });
            }}
          />
          <BankFilters
            compact
            bank={choice.bank}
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
        </div>
        <div className="px-6 py-3 max-tablet:px-4 shrink-0 tablet:py-1 tablet:[@media(min-height:850px)]:min-h-0 tablet:[@media(min-height:850px)]:flex-1 tablet:[@media(min-height:850px)]:overflow-y-auto">
          {problem === null ? null : <FormAlert>{bankRefusalText(t, problem)}</FormAlert>}
          {refreshProblem === null && !imageFailed ? null : (
            <RefetchFailed
              error={refreshProblem?.error ?? asApiError(undefined)}
              onRetry={retry}
              focusIfLost={() => {
                const element = heading.current;
                if (
                  props.open &&
                  element?.isConnected === true &&
                  element.closest<HTMLDialogElement>('dialog')?.open === true &&
                  focusIsLost()
                ) {
                  element.focus();
                }
              }}
            />
          )}
          <p
            aria-live="polite"
            className={shown?.total === 0 ? 'sr-only' : 'pb-2 text-small text-text-muted tablet:pb-1'}
          >
            {shown === null ? null : t('bank.found', { count: shown.total })}
          </p>
          {shown === null ? (
            loading === null ? null : (
              <DelayedLoading />
            )
          ) : shown.tasks.length === 0 ? (
            <EmptyState
              level={3}
              title={t(sameFilters(shown.filters, noFilters) ? 'bank.noCatalogue' : 'bank.nothingFound')}
              muted
              sentence={t(sameFilters(shown.filters, noFilters) ? 'bank.noCatalogueBody' : 'bank.nothingFoundBody')}
            />
          ) : (
            <div aria-busy={loading === 'search' || loading === 'refresh'} className="w-full">
              <SheetList
                key={shown.searchId}
                results={shown}
                loadingMore={loading === 'more'}
                picks={picked}
                fullHintId={fullHintId}
                onToggle={toggle}
                onMore={() => {
                  void more().then((outcome) => {
                    if (outcome.kind !== 'superseded') {
                      setProblem(outcome.kind === 'refused' ? outcome.refusal : null);
                    }
                  });
                }}
                pictures={pictures}
              />
            </div>
          )}
        </div>
      </div>
      <div className="flex shrink-0 flex-col gap-2 border-t border-border px-6 py-3 max-tablet:px-4 tablet:py-1">
        {alert === null ? null : alert.kind === 'conflict' ? (
          <div className="flex flex-wrap items-center gap-3">
            <FormAlert key={alert.attempt}>{t('bank.sheet.conflict')}</FormAlert>
            <ActionButton
              busy={reloading}
              onClick={() => {
                void reload();
              }}
              className={primaryButtonClass}
            >
              {t('bank.sheet.reload')}
            </ActionButton>
          </div>
        ) : (
          <FormAlert key={alert.attempt}>{alert.text}</FormAlert>
        )}
        {picks.length >= picksLimit ? (
          <p id={fullHintId} className="text-small text-text-muted">
            {t('bank.sheet.picksFull')}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-3">
          <p className="grow text-small text-text-muted">{t('bank.sheet.fits', { count: room })}</p>
          <ActionButton
            busy={busy}
            unavailable={picks.length === 0}
            onClick={() => {
              void add();
            }}
            className={primaryButtonClass}
          >
            {t('bank.sheet.add', { count: picks.length })}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

export function BankSheet(props: BankSheetProps): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const headingId = useId();
  const searchField = useRef<HTMLInputElement>(null);
  const texts = useFeatureTexts('bank', bankTextLoaders);
  const [busy, setBusy] = useState(false);
  const nodes = useQuery({
    queryKey: bankNodesKey,
    queryFn: ({ signal }) => fetchNodes(client, signal),
    retry: false,
    enabled: props.open,
  });
  const ready = texts.ready && (nodes.data !== undefined || nodes.isError);
  const { onReady } = props;

  useEffect(() => {
    onReady(ready);
  }, [ready, onReady]);

  return (
    <ModalDialog
      open={props.open && ready}
      busy={busy}
      side
      labelledBy={headingId}
      returnFocus={props.returnFocus}
      initialFocus={searchField}
      onClose={props.onClose}
    >
      {nodes.data === undefined ? (
        <div className="flex flex-col gap-4 px-6 py-3 max-tablet:px-4">
          <div className="flex items-center gap-2">
            <h2 id={headingId} className="grow font-serif text-title">
              {t('bank.sheet.heading')}
            </h2>
            <CloseButton label={t('bank.sheet.close')} onClick={props.onClose} />
          </div>
          <LoadFailed
            error={asApiError(nodes.error)}
            onRetry={() => {
              void nodes.refetch();
            }}
          />
        </div>
      ) : (
        <SheetContent
          nodes={nodes.data}
          headingId={headingId}
          searchField={searchField}
          props={props}
          busy={busy}
          onBusy={setBusy}
        />
      )}
    </ModalDialog>
  );
}
