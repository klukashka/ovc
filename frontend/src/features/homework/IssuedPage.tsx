import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { Fragment, type ReactElement, type RefObject, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';

import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { FolderIcon, TaskIcon } from '../../components/ui/icons.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, RefetchFailed, focusIsLost } from '../../components/ui/LoadState.tsx';
import { loadNextPage } from '../../components/ui/moreRows.ts';
import { ObjectCard } from '../../components/ui/ObjectCard.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { formatDate } from '../../lib/format/dates.ts';
import { fetchGroups, groupsKey } from '../groups/api.ts';
import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { AudiencePicker, type Audience } from '../schedule/AudiencePicker.tsx';
import { newLessonFormTextLoaders } from '../schedule/newLessonTexts.ts';
import { fetchStudentCard, studentCardKey } from '../students/api.ts';
import { type IssueFilter, type IssueItem, audienceName, fetchIssuePage, issueAddress, issueListKey } from './api.ts';
import { ConfirmEmailPrompt, CreateTaskMenu, homeworkTextLoaders } from './IssueAssignment.tsx';
import { useIssueReturnFocus } from './useIssueReturnFocus.ts';
import { AudienceLabel, DeadlineText, ProgressText, ToCheckBadge } from './IssueParts.tsx';

const statusTabClass = 'inline-flex min-h-11 items-center rounded-md px-3 text-small';
const currentStatusClass = `${statusTabClass} bg-hover font-medium text-text`;
const otherStatusClass = `${statusTabClass} text-text-muted hover:text-text`;

function IssueProgress({
  progress,
  active,
}: {
  readonly active: boolean;
  readonly progress: IssueItem['progress'];
}): ReactElement {
  const { t } = useTranslation();
  return (
    <span className="flex flex-col items-start gap-1">
      <ToCheckBadge count={progress.needs_checking} />
      {active && progress.needs_checking === 0 ? (
        <span className="text-small font-medium text-text">{t('homework.awaiting')}</span>
      ) : null}
      {active ? null : <span className="text-small font-medium text-text-muted">{t('homework.states.withdrawn')}</span>}
      <span className="text-small text-text-muted">
        <ProgressText progress={progress} full />
      </span>
    </span>
  );
}

const views = ['all', 'active', 'withdrawn', 'checking'] as const;
type View = (typeof views)[number];
type Grouping = 'none' | 'audience' | 'date';

function viewOf(value: string | null): View {
  return value === 'active' || value === 'checking' || value === 'withdrawn' ? value : 'all';
}

function addressForView(params: URLSearchParams, view: View): string {
  const next = new URLSearchParams(params);
  next.delete('status');
  if (view !== 'all') next.set('status', view);
  return next.size === 0 ? '/homework/issued' : `/homework/issued?${next.toString()}`;
}

function StatusFilter({
  current,
  params,
  activeLink,
}: {
  readonly current: View;
  readonly params: URLSearchParams;
  readonly activeLink: RefObject<HTMLAnchorElement | null>;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('homework.list.filter')}>
      <ul className="flex flex-wrap gap-2">
        {views.map((view) => (
          <li key={view}>
            <Link
              ref={view === 'active' ? activeLink : undefined}
              to={addressForView(params, view)}
              aria-current={view === current ? 'page' : undefined}
              className={view === current ? currentStatusClass : otherStatusClass}
            >
              {view === 'checking' ? t('homework.tabs.review') : t(`homework.list.${view}`)}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

function AudienceFilter({
  student,
  group,
  onChange,
}: {
  readonly student: string | null;
  readonly group: string | null;
  readonly onChange: (audience: Audience | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const searchField = useRef<HTMLInputElement>(null);
  const focusCleared = useRef(false);
  const changeButton = useRef<HTMLButtonElement>(null);
  const texts = useFeatureTexts('newLessonForm', newLessonFormTextLoaders);
  const card = useQuery({
    queryKey: studentCardKey(student ?? ''),
    queryFn: () => fetchStudentCard(client, student ?? ''),
    enabled: student !== null,
    retry: false,
  });
  const groups = useQuery({ queryKey: groupsKey, queryFn: () => fetchGroups(client), retry: false });
  const groupChoice = groups.data?.find((item) => item.id === group);
  const chosen: Audience | null =
    groupChoice !== undefined
      ? { kind: 'group', id: groupChoice.id, name: groupChoice.name }
      : student !== null && card.data !== undefined
        ? { kind: 'one_to_one', id: student, name: card.data.display_name }
        : null;

  const unfiltered = student === null && group === null;
  useEffect(() => {
    if (unfiltered && focusCleared.current) {
      focusCleared.current = false;
      searchField.current?.focus();
    }
  }, [unfiltered]);

  if (!texts.ready) {
    return texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />;
  }
  return (
    <details className="rounded-lg border border-border bg-surface px-3 py-1">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 text-label">
        {t('homework.list.audience')}
        {chosen === null ? null : (
          <span className="min-w-0 truncate text-small text-text-muted" dir="auto">
            {chosen.name}
          </span>
        )}
      </summary>
      <div className="flex flex-col gap-2 pb-2">
        <AudiencePicker
          purpose="assignment-filter"
          chosen={chosen}
          preselected={null}
          searchField={searchField}
          changeButton={changeButton}
          error={undefined}
          onChoose={onChange}
          onClear={() => {
            onChange(null);
          }}
        />
        {student === null && group === null ? null : (
          <button
            type="button"
            className={actionClass}
            onClick={() => {
              focusCleared.current = true;
              onChange(null);
            }}
          >
            {t('homework.list.clearAudience')}
          </button>
        )}
      </div>
    </details>
  );
}

function issuedSections(
  items: readonly IssueItem[],
  grouping: Grouping,
  dateOf: (item: IssueItem) => string,
  unnamed: string,
): readonly { readonly id: string; readonly label: string | null; readonly items: readonly IssueItem[] }[] {
  if (grouping === 'none') return [{ id: 'all', label: null, items }];
  const sections = new Map<string, { id: string; label: string; items: IssueItem[] }>();
  for (const item of items) {
    const label = grouping === 'date' ? dateOf(item) : audienceName(item.audience) || unnamed;
    const id =
      grouping === 'date'
        ? label
        : (item.audience.group_id ?? item.audience.relationship_id ?? item.audience.label_kind ?? label);
    const section = sections.get(id) ?? { id, label, items: [] };
    section.items.push(item);
    sections.set(id, section);
  }
  return [...sections.values()];
}

function IssuedList({
  filter,
  grouping,
  activeAddress,
  activeLink,
}: {
  readonly filter: IssueFilter;
  readonly grouping: Grouping;
  readonly activeAddress: string;
  readonly activeLink: RefObject<HTMLAnchorElement | null>;
}): ReactElement {
  const { t } = useTranslation();
  const location = useLocation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const { status } = filter;
  const list = useInfiniteQuery({
    queryKey: issueListKey(filter),
    queryFn: ({ pageParam, signal }) => fetchIssuePage(client, filter, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
  });
  const groups = useQuery({ queryKey: groupsKey, queryFn: () => fetchGroups(client), retry: false });
  const items = list.data?.pages.flatMap((page) => page.items) ?? [];
  const listRef = useRef<HTMLUListElement>(null);
  const previousPage = useRef<ReadonlySet<string> | null>(null);
  useEffect(() => {
    const previous = previousPage.current;
    if (previous === null) return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('li[data-row]') ?? []);
    const added = rows.find((row) => !previous.has(row.dataset.row ?? ''));
    if (added !== undefined) {
      previousPage.current = null;
      added.querySelector<HTMLElement>('[data-row-link]')?.focus();
    } else if (!list.isFetching) {
      previousPage.current = null;
      if (focusIsLost()) rows.at(-1)?.querySelector<HTMLElement>('[data-row-link]')?.focus();
    }
  }, [items.length, list.isFetching]);
  useIssueReturnFocus(listRef, items);
  useFocusAfterRemovedRow(
    listRef,
    items.map((item) => item.id),
    '[data-row-link]',
  );
  if (list.data === undefined) {
    return list.isError ? (
      <LoadFailed
        error={asApiError(list.error)}
        onRetry={() => {
          void list.refetch();
        }}
      />
    ) : (
      <DelayedLoading />
    );
  }
  const failure = list.isError ? (
    <RefetchFailed
      error={asApiError(list.error)}
      onRetry={() => {
        void (list.isFetchNextPageError ? loadNextPage(list) : list.refetch());
      }}
    />
  ) : null;
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        {failure}
        {filter.needsChecking === true ? (
          <p>{t('homework.list.noChecking')}</p>
        ) : filter.student !== undefined || filter.group !== undefined ? (
          <p>{t('homework.list.noMatches')}</p>
        ) : status !== 'withdrawn' ? (
          <EmptyState title={t('homework.empty.issued')} sentence={t('homework.empty.issuedBody')}>
            <Link to="/homework/library" aria-label={t('homework.empty.openLibrary')} className={actionClass}>
              <FolderIcon />
              {t('homework.tabs.library')}
            </Link>
          </EmptyState>
        ) : (
          <>
            <p>{t('homework.empty.withdrawn')}</p>
            <Link
              to={activeAddress}
              onClick={() => {
                activeLink.current?.focus();
              }}
              aria-label={t('homework.empty.showActive')}
              className={actionClass}
            >
              <TaskIcon />
              {t('homework.empty.showActiveShort')}
            </Link>
          </>
        )}
      </div>
    );
  }
  const dateOf = (item: IssueItem): string => formatDate(item.issued_at, me.language, me.timezone);
  const sections = issuedSections(items, grouping, dateOf, t('homework.list.audience'));
  return (
    <div className="flex w-full flex-col items-start gap-4">
      {failure}
      <ul aria-label={t('homework.list.label')} ref={listRef} className="flex w-full flex-col gap-2">
        {sections.map((section) => (
          <Fragment key={section.id}>
            {section.label === null ? null : (
              <li className="pt-2">
                <h2 className="text-heading" dir="auto">
                  {section.label}
                </h2>
              </li>
            )}
            {section.items.map((item) => (
              <ObjectCard
                key={item.id}
                id={item.id}
                title={item.title}
                to={issueAddress(item.id)}
                state={{ assignmentOrigin: location.pathname + location.search }}
              >
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-small text-text-muted">
                  <AudienceLabel audience={item.audience} groups={groups.data ?? []} />
                  <time dateTime={item.issued_at}>{dateOf(item)}</time>
                  <DeadlineText deadline={item.deadline_at} />
                </div>
                <IssueProgress active={item.status === 'active'} progress={item.progress} />
              </ObjectCard>
            ))}
          </Fragment>
        ))}
      </ul>
      {list.hasNextPage ? (
        <ShowMoreButton
          busy={list.isFetchingNextPage}
          onMore={() => {
            previousPage.current = new Set(items.map(({ id }) => id));
            void loadNextPage(list);
          }}
        />
      ) : null}
    </div>
  );
}

export function IssuedPage(): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('homework', homeworkTextLoaders);
  const me = useSignedInAccount();
  const [params, setParams] = useSearchParams();
  const current = viewOf(params.get('status'));
  const requestedGrouping = params.get('by');
  const groupingId = useId();
  const grouping: Grouping =
    requestedGrouping === 'audience' || requestedGrouping === 'date' ? requestedGrouping : 'none';
  const student = params.get('student');
  const group = student === null ? params.get('group') : null;
  const activeLink = useRef<HTMLAnchorElement>(null);
  const filter: IssueFilter = {
    status: current === 'checking' ? 'active' : current,
    ...(current === 'checking' ? { needsChecking: true } : {}),
    ...(student === null ? {} : { student }),
    ...(group === null ? {} : { group }),
  };

  return (
    <Page
      width="fluid"
      title="section.homework"
      action={texts.ready && me.email_verified ? <CreateTaskMenu opener="assignments-create" iconOnly /> : null}
    >
      {texts.ready ? (
        me.email_verified ? (
          <div className="flex flex-col gap-4">
            <StatusFilter current={current} params={params} activeLink={activeLink} />
            <div className="grid items-start gap-3 tablet:grid-cols-2">
              <AudienceFilter
                student={student}
                group={group}
                onChange={(audience) => {
                  const next = new URLSearchParams(params);
                  next.delete('student');
                  next.delete('group');
                  if (audience !== null) next.set(audience.kind === 'group' ? 'group' : 'student', audience.id);
                  setParams(next);
                }}
              />
              <div className="flex items-center justify-between gap-2 text-label">
                <label htmlFor={groupingId} className="shrink-0">
                  {t('homework.list.groupBy')}
                </label>
                <span className="relative min-w-0 grow">
                  <select
                    id={groupingId}
                    className={selectClass}
                    value={grouping}
                    onChange={(event) => {
                      const next = new URLSearchParams(params);
                      if (event.target.value === 'none') next.delete('by');
                      else next.set('by', event.target.value);
                      setParams(next);
                    }}
                  >
                    <option value="none">{t('homework.list.groupNone')}</option>
                    <option value="audience">{t('homework.list.groupAudience')}</option>
                    <option value="date">{t('homework.list.groupDate')}</option>
                  </select>
                  <SelectChevron />
                </span>
              </div>
            </div>
            <IssuedList
              key={JSON.stringify(issueListKey(filter))}
              filter={filter}
              grouping={grouping}
              activeAddress={addressForView(params, 'active')}
              activeLink={activeLink}
            />
          </div>
        ) : (
          <ConfirmEmailPrompt />
        )
      ) : texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
