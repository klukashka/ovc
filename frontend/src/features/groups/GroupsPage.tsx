import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { useDebouncedValue } from '../../app/clock.ts';
import { Avatar } from '../../components/ui/Avatar.tsx';
import { ConfirmationPrompt } from '../../components/ui/ConfirmationPrompt.tsx';
import {
  DataTable,
  type TableColumn,
  narrowOnlyClass,
  primaryCellClass,
  rowLinkClass,
  rowLinkSelector,
  secondaryCellClass,
  tableRowClass,
} from '../../components/ui/DataTable.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { EmptyState } from '../../components/ui/EmptyState.tsx';
import { primaryButtonClass } from '../../components/ui/Form.tsx';
import { FilterOffIcon } from '../../components/ui/icons.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { SearchField } from '../../components/ui/SearchField.tsx';
import { StatusWord } from '../../components/ui/StatusWord.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { type GroupSummary, fetchGroups, firstUnusedColour, groupsKey } from './api.ts';
import { GroupDot } from './ColourField.tsx';
import { NewGroupDialog } from './NewGroupDialog.tsx';
import { groupNameMatches, searchDelayMilliseconds } from './search.ts';
import { groupsTextLoaders } from './texts.ts';
import { NextLessonLine } from '../schedule/LessonList.tsx';

function GroupRow({ group }: { readonly group: GroupSummary }): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const hidden = group.member_count - group.members.length;
  const memberCount = t('groups.memberCount', { count: group.member_count });
  const lesson = group.archived_at === null ? <NextLessonLine item={group.next_lesson} me={me} /> : null;
  const archived = group.archived_at === null ? null : <StatusWord tone="muted">{t('groups.archived')}</StatusWord>;
  return (
    <tr data-row={group.id} className={tableRowClass}>
      <th scope="row" className={primaryCellClass}>
        <span className="flex min-w-0 items-center gap-2">
          <GroupDot colour={group.colour} />
          <span className="flex min-w-0 flex-col">
            <Link
              data-row-link=""
              to={`/groups/${encodeURIComponent(group.id)}`}
              dir="auto"
              className={`truncate ${rowLinkClass}`}
            >
              {group.name}
            </Link>
            <span className={`text-small text-text-muted ${narrowOnlyClass}`}>{memberCount}</span>
            {lesson === null ? null : <span className={narrowOnlyClass}>{lesson}</span>}
            {archived === null ? null : <span className={narrowOnlyClass}>{archived}</span>}
          </span>
        </span>
      </th>
      <td className={secondaryCellClass}>
        <span className="flex flex-wrap items-center gap-2">
          <span className="flex items-center gap-1" aria-hidden="true">
            {group.members.map((member) => (
              <Avatar key={member.relationship_id} name={member.display_name} avatarId={member.avatar_id} />
            ))}
            {hidden > 0 ? <span className="text-small text-text-muted">+{hidden}</span> : null}
          </span>
          <span className="text-small text-text-muted">{memberCount}</span>
        </span>
      </td>
      <td className={secondaryCellClass}>{lesson}</td>
      <td className={secondaryCellClass}>
        {archived ?? <span className="text-small text-text-muted">{t('groups.activeGroup')}</span>}
      </td>
    </tr>
  );
}

function GroupSearch({
  input,
  search,
  found,
  onSearch,
}: {
  readonly input: RefObject<HTMLInputElement | null>;
  readonly search: string;
  readonly found: number;
  readonly onSearch: (search: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const inputId = useId();
  const settled = useDebouncedValue(search, searchDelayMilliseconds);
  const announcement = settled === search && search.trim() !== '' ? t('groups.found', { count: found }) : null;
  return (
    <div role="search" aria-label={t('groups.searchGroups')} className="flex w-full flex-col gap-1 tablet:max-w-105">
      <label htmlFor={inputId} className="text-label">
        {t('groups.searchLabel')}
      </label>
      <SearchField
        inputRef={input}
        id={inputId}
        maxLength={60}
        autoComplete="off"
        value={search}
        clearLabel={t('groups.clearSearch')}
        onValueChange={onSearch}
      />
      <div className="sr-only">
        <LiveNotice message={announcement} />
      </div>
    </div>
  );
}

function NothingFound({ onClearSearch }: { readonly onClearSearch: () => void }): ReactElement {
  const { t } = useTranslation();
  return (
    <EmptyState title={t('groups.nothingFound')} sentence={t('groups.nothingFoundBody')}>
      <button type="button" onClick={onClearSearch} className={actionClass}>
        <FilterOffIcon />
        {t('groups.reset')}
      </button>
    </EmptyState>
  );
}

function GroupList({
  query,
  addButton,
  searchInput,
  search,
  onSearch,
}: {
  readonly query: UseQueryResult<readonly GroupSummary[]>;
  readonly addButton: ReactElement | null;
  readonly searchInput: RefObject<HTMLInputElement | null>;
  readonly search: string;
  readonly onSearch: (search: string) => void;
}): ReactElement {
  const { t } = useTranslation();
  const listRef = useRef<HTMLTableSectionElement>(null);
  const shown = (query.data ?? []).filter((group) => groupNameMatches(group.name, search));
  useFocusAfterRemovedRow(
    listRef,
    shown.map((group) => group.id),
    rowLinkSelector,
  );
  if (query.isPending) {
    return <DelayedLoading />;
  }
  if (query.isError) {
    const error = asApiError(query.error);
    if (error.code === 'email_not_verified') {
      return <ConfirmationPrompt reason="groups" />;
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
  if (query.data.length === 0) {
    return (
      <section className="flex flex-col items-start gap-3">
        <h2 className="text-heading">{t('groups.emptyTitle')}</h2>
        <p>{t('groups.emptyBody')}</p>
        {addButton}
      </section>
    );
  }
  const columns: readonly TableColumn[] = [
    { key: 'name', label: t('groups.columns.name'), width: 'w-full tablet:w-4/12' },
    { key: 'members', label: t('groups.columns.members'), secondary: true, width: 'w-3/12' },
    { key: 'lesson', label: t('groups.columns.nextLesson'), secondary: true, width: 'w-3/12' },
    { key: 'state', label: t('groups.columns.state'), secondary: true, width: 'w-2/12' },
  ];
  return (
    <>
      <GroupSearch input={searchInput} search={search} found={shown.length} onSearch={onSearch} />
      {shown.length === 0 ? (
        <NothingFound
          onClearSearch={() => {
            onSearch('');
            searchInput.current?.focus();
          }}
        />
      ) : (
        <DataTable label={t('groups.list')} columns={columns} bodyRef={listRef}>
          {shown.map((group) => (
            <GroupRow key={group.id} group={group} />
          ))}
        </DataTable>
      )}
    </>
  );
}

export function GroupsPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const client = useApiClient();
  const texts = useFeatureTexts('groups', groupsTextLoaders);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [search, setSearch] = useState('');
  const opener = useRef<HTMLButtonElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const query = useQuery({
    queryKey: groupsKey,
    queryFn: () => fetchGroups(client),
    retry: false,
  });

  const addButton =
    me.state === 'unverified' ? null : (
      <button
        ref={opener}
        type="button"
        onClick={() => {
          setDialogOpen(true);
        }}
        className={primaryButtonClass}
      >
        {t('groups.new')}
      </button>
    );

  if (!texts.ready) {
    return (
      <Page width="fluid">
        {texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />}
      </Page>
    );
  }

  return (
    <Page width="fluid" action={query.isSuccess && query.data.length > 0 ? addButton : null}>
      <GroupList query={query} addButton={addButton} searchInput={searchInput} search={search} onSearch={setSearch} />
      <NewGroupDialog
        open={dialogOpen}
        defaultColour={firstUnusedColour(query.data ?? [])}
        returnFocus={opener}
        onClose={() => {
          setDialogOpen(false);
        }}
      />
    </Page>
  );
}
