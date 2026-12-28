import {
  type UseInfiniteQueryResult,
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useQuery,
} from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';

import { useDebouncedValue, useScheduler } from '../../app/clock.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { ConfirmationPrompt } from '../../components/ui/ConfirmationPrompt.tsx';
import {
  DataTable,
  type TableColumn,
  cellClass,
  narrowOnlyClass,
  primaryCellClass,
  rowLinkClass,
  rowLinkSelector,
  secondaryCellClass,
  tableRowClass,
} from '../../components/ui/DataTable.tsx';
import { IconButton, actionClass } from '../../components/ui/Actions.tsx';
import { SelectChevron, selectClass } from '../../components/ui/Form.tsx';
import { FilterOffIcon, LessonIcon, PlusIcon } from '../../components/ui/icons.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { nameLinkOfRow, useFocusAfterRemovedControl, useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { loadNextPage, useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import { useSettledOnce } from '../../components/ui/settledOnce.ts';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { RouteTabs } from '../../components/ui/Tabs.tsx';
import { type ApiError, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { useNavigateAfterEffects } from '../../routes/effectNavigation.ts';
import { fetchGroups, groupsKey } from '../groups/api.ts';
import { compactTime } from '../messages/compactTime.ts';
import { NextLessonLine, lessonWhen } from '../schedule/LessonList.tsx';
import { fetchTutorCode, tutorCodeKey } from '../settings/tutorCode.ts';
import { AddStudentDialog } from './AddStudentDialog.tsx';
import {
  type StudentCardPage,
  type StudentCardSummary,
  type StudentListFilter,
  fetchStudentsPage,
  hasNotice,
  isStudentListState,
  studentListKey,
  studentListStates,
  withdrawnNotice,
} from './api.ts';
import { GroupDots } from './GroupDots.tsx';
import { JoinRequests, useJoinRequestsSettled } from './JoinRequests.tsx';
import { studentInvitationTextLoaders } from './invitationTexts.ts';
import { joinRequestTextLoaders } from './joinRequestTexts.ts';
import { studentListTextLoaders } from './listTexts.ts';
import { StateBadge } from './StateBadge.tsx';

const searchDelayMilliseconds = 300;
const flagOn = '1';

type ListView = StudentListFilter;

type StudentListQuery = UseInfiniteQueryResult<InfiniteData<StudentCardPage>>;

function searchTerm(text: string): string {
  return text.trim();
}

function listQuery(view: ListView): Record<string, string> {
  return {
    state: view.state,
    ...(view.group === '' ? {} : { group: view.group }),
    ...(view.search === '' ? {} : { q: view.search }),
    ...(view.openWork === null ? {} : { open_work: view.openWork }),
    ...(view.noLesson === null ? {} : { no_lesson: view.noLesson }),
  };
}

function listAddress(view: ListView): string {
  return `/students?${new URLSearchParams(listQuery(view)).toString()}`;
}

function unfiltered(view: ListView): ListView {
  return { ...view, search: '', group: '', openWork: null, noLesson: null };
}

function isFiltered(view: ListView): boolean {
  return view.search !== '' || view.group !== '' || view.openWork !== null || view.noLesson !== null;
}

function useStudentList(view: ListView): StudentListQuery {
  const client = useApiClient();
  return useInfiniteQuery({
    queryKey: studentListKey(view),
    queryFn: ({ pageParam, signal }) => fetchStudentsPage(client, view, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

function Tabs({ view, query }: { readonly view: ListView; readonly query: StudentListQuery }): ReactElement {
  const { t } = useTranslation();
  const counts = query.data?.pages[0]?.counts;
  return (
    <RouteTabs
      label={t('studentList.lists')}
      onPhones="spread"
      current={view.state}
      tabs={studentListStates.map((state) => ({
        key: state,
        to: listAddress({ ...view, state }),
        label:
          counts === undefined
            ? t(`studentList.tabs.${state}`)
            : t('studentList.tabCount', { label: t(`studentList.tabs.${state}`), count: counts[state] }),
      }))}
    />
  );
}

function GroupFilter({
  view,
  onChoose,
}: {
  readonly view: ListView;
  readonly onChoose: (group: string) => void;
}): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const selectId = useId();
  const groups = useQuery({
    queryKey: groupsKey,
    queryFn: () => fetchGroups(client),
    enabled: me.state === 'active',
    retry: false,
  });
  if (!groups.isSuccess || (groups.data.length === 0 && view.group === '')) {
    return null;
  }
  return (
    <div className="flex w-full flex-col gap-1 tablet:w-56">
      <label htmlFor={selectId} className="text-label">
        {t('studentList.group')}
      </label>
      <div data-part="group-select" className="relative w-full">
        <select
          id={selectId}
          name="group"
          value={view.group}
          onChange={(event) => {
            onChoose(event.target.value);
          }}
          className={selectClass}
        >
          <option value="">{t('studentList.allGroups')}</option>
          {groups.data.map((option) => (
            <option key={option.id} value={option.id}>
              {option.archived_at === null ? option.name : t('studentList.archivedGroup', { name: option.name })}
            </option>
          ))}
        </select>
        <SelectChevron />
      </div>
    </div>
  );
}

function StudentSearch({
  view,
  input,
  onSearch,
}: {
  readonly view: ListView;
  readonly input: RefObject<HTMLInputElement | null>;
  readonly onSearch: (term: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const inputId = useId();
  const [typed, setTyped] = useState(view.search);
  const [synced, setSynced] = useState(view.search);
  const settled = useDebouncedValue(typed, searchDelayMilliseconds);
  const latestSearch = useRef(view.search);
  const latestOnSearch = useRef(onSearch);
  if (synced !== view.search) {
    setSynced(view.search);
    if (searchTerm(typed) !== view.search) {
      setTyped(view.search);
    }
  }

  useEffect(() => {
    latestSearch.current = view.search;
    latestOnSearch.current = onSearch;
  });

  useEffect(() => {
    const term = searchTerm(settled);
    if (term !== latestSearch.current) {
      latestOnSearch.current(term);
    }
  }, [settled]);

  return (
    <div className="flex w-full flex-col gap-1 tablet:w-auto tablet:min-w-60 tablet:flex-1">
      <label htmlFor={inputId} className="text-label">
        {t('studentList.searchLabel')}
      </label>
      <SearchField
        inputRef={input}
        id={inputId}
        name="q"
        maxLength={254}
        autoComplete="off"
        value={typed}
        clearLabel={t('studentList.clearSearch')}
        onValueChange={setTyped}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            const term = searchTerm(typed);
            if (term !== view.search) {
              onSearch(term);
            }
          }
        }}
      />
    </div>
  );
}

function FilterChips({
  view,
  onToggle,
}: {
  readonly view: ListView;
  readonly onToggle: (filter: 'openWork' | 'noLesson') => void;
}): ReactElement {
  const { t } = useTranslation();
  const chips = [
    { key: 'openWork' as const, label: t('studentList.filterOpenWork'), pressed: view.openWork !== null },
    { key: 'noLesson' as const, label: t('studentList.filterNoLesson'), pressed: view.noLesson !== null },
  ];
  return (
    <div role="group" aria-label={t('studentList.filters')} className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          aria-pressed={chip.pressed}
          onClick={() => {
            onToggle(chip.key);
          }}
          className="inline-flex min-h-11 items-center rounded-full border border-border-strong px-3 text-small whitespace-nowrap hover:bg-hover aria-pressed:border-accent aria-pressed:bg-mine aria-pressed:font-semibold"
        >
          {chip.label}
        </button>
      ))}
    </div>
  );
}

function Filters({
  view,
  input,
  onChange,
}: {
  readonly view: ListView;
  readonly input: RefObject<HTMLInputElement | null>;
  readonly onChange: (next: ListView, replace: boolean) => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <div role="search" aria-label={t('studentList.search')} className="flex flex-1 flex-wrap items-end gap-3">
      <StudentSearch
        view={view}
        input={input}
        onSearch={(term) => {
          onChange({ ...view, search: term }, true);
        }}
      />
      <GroupFilter
        view={view}
        onChoose={(group) => {
          onChange({ ...view, group }, false);
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <FilterChips
          view={view}
          onToggle={(filter) => {
            onChange({ ...view, [filter]: view[filter] === null ? flagOn : null }, false);
          }}
        />
        {isFiltered(view) ? (
          <IconButton
            label={t('studentList.resetFilters')}
            icon={<FilterOffIcon size={20} />}
            onClick={() => {
              onChange(unfiltered(view), false);
              input.current?.focus();
            }}
          />
        ) : null}
      </div>
    </div>
  );
}

function lessonShown(card: StudentCardSummary): boolean {
  return (
    card.next_lesson !== null || card.state === 'invited' || card.state === 'active' || card.state === 'provisional'
  );
}

function rowNameLink(control: HTMLElement): HTMLElement | null {
  return nameLinkOfRow(control, rowLinkSelector);
}

function OpenLessonLink({ lessonId }: { readonly lessonId: string }): ReactElement {
  const { t } = useTranslation();
  const link = useFocusAfterRemovedControl<HTMLAnchorElement>(rowNameLink);
  return (
    <Link
      ref={link}
      to={`/lessons/${encodeURIComponent(lessonId)}`}
      data-part="open-lesson"
      aria-label={t('studentList.openLesson')}
      className={actionClass}
    >
      <LessonIcon />
      {t('studentList.openLessonShort')}
    </Link>
  );
}

function LessonCell({ card }: { readonly card: StudentCardSummary }): ReactElement | null {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const current = card.current_lesson;
  if (current?.status === 'live') {
    return (
      <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-small">
        <span className="flex min-w-0 flex-col">
          <span className="inline-flex items-center gap-1.5 text-live">
            <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-live" />
            {t('studentList.liveNow')}
          </span>
          <span className="tabular">{lessonWhen(t, current, me)}</span>
        </span>
        <OpenLessonLink lessonId={current.id} />
      </span>
    );
  }
  if (current !== undefined) {
    return <span className="tabular text-small">{lessonWhen(t, current, me)}</span>;
  }
  return lessonShown(card) ? <NextLessonLine column item={card.next_lesson} me={me} /> : null;
}

function MessagesCell({ card }: { readonly card: StudentCardSummary }): ReactElement | null {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const scheduler = useScheduler();
  const lastMessageAt = card.chat?.last_message_at ?? null;
  if (card.chat === undefined || lastMessageAt === null) {
    return null;
  }
  const unread = card.chat.unread_count;
  return (
    <span className="flex items-center gap-2 text-small whitespace-nowrap">
      <span className="text-text-muted">{t('studentList.chat')} ·</span>
      <time dateTime={lastMessageAt} className="text-text-muted">
        {compactTime(lastMessageAt, me.language, me.timezone, scheduler.wallClock())}
      </time>
      {unread > 0 ? (
        <span data-part="unread">
          <span aria-hidden="true" className="rounded-full bg-accent px-1.5 text-label text-on-accent">
            {unread >= 99 ? '99+' : unread}
          </span>
          <span className="sr-only">{t('studentList.unread', { count: unread })}</span>
        </span>
      ) : null}
    </span>
  );
}

export function StudentRow({ card }: { readonly card: StudentCardSummary }): ReactElement {
  const { t } = useTranslation();
  const email = card.email ?? card.account?.email ?? null;
  return (
    <tr data-row={card.id} className={tableRowClass}>
      <th scope="row" className={primaryCellClass}>
        <span className="flex min-w-0 items-center gap-3">
          <span className="hidden tablet:contents">
            <Avatar name={card.display_name} avatarId={card.account?.avatar_id ?? null} />
          </span>
          <span className="flex min-w-0 flex-col">
            <Link
              data-row-link=""
              to={`/students/${encodeURIComponent(card.id)}`}
              dir="auto"
              className={`truncate ${rowLinkClass}`}
            >
              {card.display_name}
            </Link>
            <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-small text-text-muted">
              {card.state === 'active' ? null : <StateBadge state={card.state} />}
              {card.groups.length === 0 ? null : <GroupDots groups={card.groups} />}
            </span>
            <span className={`truncate text-small text-text-muted ${narrowOnlyClass}`}>
              {email ?? t('students.noEmail')}
            </span>
            <span className={`text-small text-text-muted ${narrowOnlyClass}`}>
              {t('studentList.openAssignments', { count: card.open_assignments })}
            </span>
            <span className={narrowOnlyClass}>
              <MessagesCell card={card} />
            </span>
          </span>
        </span>
      </th>
      <td className={cellClass}>
        <LessonCell card={card} />
      </td>
      <td className={secondaryCellClass}>
        <span className="tabular">{card.open_assignments}</span>
      </td>
      <td className={secondaryCellClass}>
        <MessagesCell card={card} />
      </td>
    </tr>
  );
}

interface EmptyActions {
  readonly onClearFilter: () => void;
}

function EmptyList({ view, actions }: { readonly view: ListView; readonly actions: EmptyActions }): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const { state } = view;
  const filtered = isFiltered(view);
  const firstStudent = state === 'active' && !filtered;
  const code = useQuery({
    queryKey: tutorCodeKey,
    queryFn: () => fetchTutorCode(client),
    enabled: firstStudent,
    retry: false,
  });
  if (filtered) {
    return (
      <div className="flex flex-col items-start gap-2">
        <p className="text-text-muted">
          {t(
            view.openWork !== null || view.noLesson !== null
              ? 'studentList.noMatchesFiltered'
              : 'studentList.noMatches',
          )}
        </p>
        <button type="button" onClick={actions.onClearFilter} className={actionClass}>
          <FilterOffIcon />
          {t('studentList.reset')}
        </button>
      </div>
    );
  }
  if (!firstStudent) {
    return <p>{t(state === 'invited' ? 'studentList.emptyInvited' : 'studentList.emptyEnded')}</p>;
  }
  return (
    <section className="flex flex-col items-start gap-3">
      <h2 className="text-heading">{t('studentList.emptyTitle')}</h2>
      <p>{t('studentList.emptyBody')}</p>
      {code.isSuccess ? (
        <p className="text-text-muted">
          {t('studentList.emptyCode')} <span className="font-mono text-text">{code.data.code}</span>
        </p>
      ) : null}
      {code.isError ? (
        <LoadFailed
          error={asApiError(code.error)}
          onRetry={() => {
            void code.refetch();
          }}
        />
      ) : null}
    </section>
  );
}

type UnusableFilter = 'group' | 'search' | 'flags';

function unusableFilter(error: ApiError, view: ListView): UnusableFilter | null {
  if (view.group !== '' && (error.code === 'not_found' || error.fieldCode('query.group') !== undefined)) {
    return 'group';
  }
  if (view.search !== '' && error.fieldCode('query.q') !== undefined) {
    return 'search';
  }
  if (error.fieldCode('query.open_work') !== undefined || error.fieldCode('query.no_lesson') !== undefined) {
    return 'flags';
  }
  return null;
}

const unusableTexts = {
  group: { notice: 'studentList.groupNotFound', link: 'studentList.allGroups', word: 'studentList.allGroupsShort' },
  search: { notice: 'studentList.searchInvalid', link: 'studentList.withoutSearch', word: 'studentList.withoutShort' },
  flags: { notice: 'studentList.filterInvalid', link: 'studentList.withoutFilters', word: 'studentList.withoutShort' },
} as const satisfies Readonly<
  Record<UnusableFilter, { readonly notice: string; readonly link: string; readonly word: string }>
>;

function withoutUnusable(view: ListView, unusable: UnusableFilter): ListView {
  switch (unusable) {
    case 'group':
      return { ...view, group: '' };
    case 'search':
      return { ...view, search: '' };
    case 'flags':
      return { ...view, openWork: null, noLesson: null };
  }
}

function StudentList({
  view,
  query,
  emptyActions,
}: {
  readonly view: ListView;
  readonly query: StudentListQuery;
  readonly emptyActions: EmptyActions;
}): ReactElement {
  const { t } = useTranslation();
  const cards = query.data?.pages.flatMap((page) => page.items) ?? [];
  const columns: readonly TableColumn[] = [
    {
      key: 'student',
      label: t('studentList.columns.student'),
      width: 'w-3/5 tablet:w-5/12',
      wideWidth: '@min-[1120px]:w-auto',
    },
    {
      key: 'lesson',
      label: t('studentList.columns.nextLesson'),
      width: 'w-2/5 tablet:w-3/12',
      wideWidth: '@min-[1120px]:w-[280px]',
    },
    {
      key: 'open',
      label: t('studentList.columns.openWork'),
      secondary: true,
      width: 'w-2/12',
      wideWidth: '@min-[1120px]:w-[187px]',
    },
    {
      key: 'messages',
      label: t('studentList.columns.messages'),
      secondary: true,
      width: 'w-2/12',
      wideWidth: '@min-[1120px]:w-[187px]',
    },
  ];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLTableSectionElement>(
    cards.length,
    `:scope > tr ${rowLinkSelector}`,
    query.isFetching,
  );
  useFocusAfterRemovedRow(
    listRef,
    cards.map((card) => card.id),
    rowLinkSelector,
  );
  if (query.isPending) {
    return <DelayedLoading />;
  }
  if (query.isError) {
    const error = asApiError(query.error);
    if (error.code === 'email_not_verified') {
      return <ConfirmationPrompt reason="invite" />;
    }
    const unusable = unusableFilter(error, view);
    if (unusable !== null) {
      return (
        <div className="flex flex-col items-start gap-1">
          <p>{t(unusableTexts[unusable].notice)}</p>
          <Link
            to={listAddress(withoutUnusable(view, unusable))}
            aria-label={t(unusableTexts[unusable].link)}
            className={actionClass}
          >
            <FilterOffIcon />
            {t(unusableTexts[unusable].word)}
          </Link>
        </div>
      );
    }
    return (
      <LoadFailed
        error={error}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  if (cards.length === 0) {
    return <EmptyList view={view} actions={emptyActions} />;
  }
  return (
    <div aria-busy={query.isPlaceholderData} className="flex flex-col items-start gap-4">
      <DataTable cards label={t(`studentList.tabs.${view.state}`)} columns={columns} bodyRef={listRef}>
        {cards.map((card) => (
          <StudentRow key={card.id} card={card} />
        ))}
      </DataTable>
      {query.hasNextPage ? (
        <ShowMoreButton
          busy={query.isFetchingNextPage}
          onMore={() => {
            loadingMore();
            void loadNextPage(query);
          }}
        />
      ) : null}
    </div>
  );
}

function useFilterStatus(query: StudentListQuery, changed: boolean): string | null {
  const { t } = useTranslation();
  if (!changed || query.isPending || query.isPlaceholderData || query.isError) {
    return null;
  }
  const first = query.data.pages[0];
  if (first === undefined || first.items.length === 0) {
    return t('studentList.nothingShown');
  }
  return t(first.next_cursor === null ? 'studentList.shown' : 'studentList.shownMore', { count: first.items.length });
}

function viewOf(searchParams: URLSearchParams): ListView {
  const requestedState = searchParams.get('state');
  return {
    state: isStudentListState(requestedState) ? requestedState : 'active',
    search: searchTerm(searchParams.get('q') ?? ''),
    group: searchParams.get('group') ?? '',
    openWork: searchParams.get('open_work'),
    noLesson: searchParams.get('no_lesson'),
  };
}

export function StudentsPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const location = useLocation();
  const scheduleNavigation = useNavigateAfterEffects();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = viewOf(searchParams);
  const address = listAddress(view);
  const [withdrawnView, setWithdrawnView] = useState(() =>
    hasNotice(location.state, withdrawnNotice) ? address : null,
  );
  if (withdrawnView !== null && withdrawnView !== address) {
    setWithdrawnView(null);
  }
  const [dialogOpen, setDialogOpen] = useState(false);
  const [changedAddress, setChangedAddress] = useState<string | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const searchInput = useRef<HTMLInputElement | null>(null);
  const requestsSettled = useJoinRequestsSettled();
  const listTexts = useFeatureTexts('studentList', studentListTextLoaders);
  const requestTexts = useFeatureTexts('joinRequests', joinRequestTextLoaders);
  const invitationTexts = useFeatureTexts('studentInvitation', studentInvitationTextLoaders);
  const sectionTexts = [listTexts, requestTexts, invitationTexts];
  const waitingTexts = sectionTexts.find((part) => !part.ready);
  const retryTexts = (): void => {
    for (const part of sectionTexts) {
      if (!part.ready) {
        part.retry();
      }
    }
  };
  const query = useStudentList(view);
  const listLoaded = useSettledOnce(query.data !== undefined || query.isError);
  const controlsShown = requestsSettled && listLoaded;
  const status = useFilterStatus(query, changedAddress === address);

  function openAddDialog(element: HTMLElement): void {
    opener.current = element;
    setDialogOpen(true);
  }

  function changeFilters(next: ListView, replace: boolean): void {
    setChangedAddress(listAddress(next));
    setSearchParams(listQuery(next), { replace });
  }

  useEffect(() => {
    if (!hasNotice(location.state, withdrawnNotice)) {
      return undefined;
    }
    return scheduleNavigation(`${location.pathname}${location.search}`, { replace: true, state: null });
  }, [location, scheduleNavigation]);

  const addButton =
    me.state === 'unverified' ? null : (
      <button
        type="button"
        onClick={(event) => {
          openAddDialog(event.currentTarget);
        }}
        aria-label={t('studentList.add')}
        data-hint=""
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent hover:bg-accent-hover [&>svg]:size-6 [&>svg_path]:[vector-effect:none]"
      >
        <PlusIcon size={24} />
      </button>
    );
  const emptyActions: EmptyActions = {
    onClearFilter: () => {
      changeFilters(unfiltered(view), false);
      searchInput.current?.focus();
    },
  };

  if (waitingTexts !== undefined) {
    return (
      <Page width="fluid">
        <LiveNotice message={null} />
        {waitingTexts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={retryTexts} /> : <DelayedLoading />}
      </Page>
    );
  }

  return (
    <Page width="fluid" action={addButton ?? undefined}>
      <LiveNotice message={withdrawnView === null ? status : t('studentList.withdrawn')} />
      <JoinRequests hideWhenEmpty />
      {controlsShown ? null : <DelayedLoading />}
      <div hidden={!controlsShown} className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <Tabs view={view} query={query} />
          <Filters view={view} input={searchInput} onChange={changeFilters} />
        </div>
        <StudentList view={view} query={query} emptyActions={emptyActions} />
      </div>
      <AddStudentDialog
        open={dialogOpen}
        returnFocus={opener}
        onClose={() => {
          setDialogOpen(false);
        }}
      />
    </Page>
  );
}
