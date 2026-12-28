import { type UseQueryResult, useQuery } from '@tanstack/react-query';
import { type ReactElement, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { quietButtonClass } from '../../components/ui/Form.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import {
  DataTable,
  type TableColumn,
  endCellClass,
  narrowOnlyClass,
  primaryCellClass,
  secondaryCellClass,
  tableRowClass,
} from '../../components/ui/DataTable.tsx';
import { ChatIcon, ChevronDownIcon, MoreIcon } from '../../components/ui/icons.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { LoadFailed } from '../../components/ui/LoadState.tsx';
import { paletteDotClass } from '../../components/ui/palette.ts';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { studentFinanceKey } from '../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { formatDate } from '../../lib/format/dates.ts';
import { signedMoney } from '../finance/shared/money.ts';
import { type MyTutor, type StudentFinanceTutor, fetchMyTutors, fetchTutorBalances, myTutorsKey } from './api.ts';

export function useMyTutors(): UseQueryResult<readonly MyTutor[]> {
  const client = useApiClient();
  return useQuery({
    queryKey: myTutorsKey,
    queryFn: () => fetchMyTutors(client),
    retry: false,
  });
}

export function TutorsLoadFailed({ query }: { readonly query: UseQueryResult }): ReactElement {
  return (
    <LoadFailed
      error={asApiError(query.error)}
      onRetry={() => {
        void query.refetch();
      }}
    />
  );
}

function useEndedText(tutor: MyTutor): string | null {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  if (tutor.account_closed_until !== null) {
    return t('tutors.accountClosed', { date: formatDate(tutor.account_closed_until, me.language, me.timezone) });
  }
  if (tutor.ended_at !== null) {
    return t('tutors.endedOn', { date: formatDate(tutor.ended_at, me.language, me.timezone) });
  }
  return null;
}

function EndedLine({ tutor }: { readonly tutor: MyTutor }): ReactElement | null {
  const text = useEndedText(tutor);
  return text === null ? null : <p className="text-small text-text-muted">{text}</p>;
}

function TutorRow({
  tutor,
  withBio,
  onStopStudying,
}: {
  readonly tutor: MyTutor;
  readonly withBio: boolean;
  readonly onStopStudying: ((tutor: MyTutor) => void) | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const profile = tutor.tutor;
  return (
    <li data-row={tutor.relationship_id} className="flex items-start gap-3 border-t border-border py-3">
      <Avatar name={profile.name} avatarId={profile.avatar_id} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex min-w-0 items-center gap-2 text-strong">
          <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${paletteDotClass[tutor.colour]}`} />
          <span dir="auto" className="min-w-0 break-words">
            {profile.name}
          </span>
        </p>
        {profile.subjects.length === 0 ? null : (
          <p dir="auto" className="text-small text-text-muted">
            {profile.subjects.join(', ')}
          </p>
        )}
        {withBio && profile.bio !== '' ? <p className="text-small whitespace-pre-line">{profile.bio}</p> : null}
        <EndedLine tutor={tutor} />
        {tutor.channel_id === null ? null : (
          <Link
            to={`/messages/${encodeURIComponent(tutor.channel_id)}`}
            className="self-start text-accent-text hover:underline max-desktop:inline-flex max-desktop:min-h-11 max-desktop:items-center"
          >
            {t('section.messages')}
          </Link>
        )}
      </div>
      {onStopStudying === undefined || tutor.state === 'ended' ? null : (
        <ActionMenu
          label={t('tutors.more', { name: profile.name })}
          unavailable={false}
          items={[
            {
              label: t('tutors.stopStudying'),
              danger: true,
              onChoose: (): void => {
                onStopStudying(tutor);
              },
            },
          ]}
        >
          <MoreIcon />
        </ActionMenu>
      )}
    </li>
  );
}

export function TutorList({
  tutors,
  label,
  withBio,
  onStopStudying,
}: {
  readonly tutors: readonly MyTutor[];
  readonly label: string;
  readonly withBio: boolean;
  readonly onStopStudying?: (tutor: MyTutor) => void;
}): ReactElement {
  const listRef = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    listRef,
    tutors.map((tutor) => tutor.relationship_id),
    'button',
  );
  return (
    <ul ref={listRef} aria-label={label} className="w-full border-b border-border">
      {tutors.map((tutor) => (
        <TutorRow key={tutor.relationship_id} tutor={tutor} withBio={withBio} onStopStudying={onStopStudying} />
      ))}
    </ul>
  );
}

function TutorCell({
  tutor,
  finance,
  endedOnNarrow = false,
}: {
  readonly tutor: MyTutor;
  readonly finance?: StudentFinanceTutor | undefined;
  readonly endedOnNarrow?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const profile = tutor.tutor;
  const ended = useEndedText(tutor);
  return (
    <th scope="row" className={primaryCellClass}>
      <details className="group rounded-lg border border-border bg-surface">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-3 py-2 text-start hover:bg-hover [&::-webkit-details-marker]:hidden">
          <Avatar name={profile.name} avatarId={profile.avatar_id} colour={tutor.colour} />
          <span dir="auto" className="min-w-0 flex-1 text-strong">
            {profile.name}
          </span>
          <span className="shrink-0 text-icon group-open:rotate-180">
            <ChevronDownIcon />
          </span>
        </summary>
        <div className="grid gap-2 border-t border-border px-3 py-3 text-small">
          {profile.subjects.length > 0 && (
            <p>
              <strong>{t('myTutors.listLabels.columns.subjects')}</strong>
              <br />
              <bdi>{profile.subjects.join(', ')}</bdi>
            </p>
          )}
          {profile.bio && (
            <p dir="auto" className="whitespace-pre-line">
              {profile.bio}
            </p>
          )}
          {!profile.bio && !profile.subjects.length && (
            <p className="text-text-muted">{t('myTutors.noProfileDetails')}</p>
          )}
        </div>
      </details>
      {tutor.state === 'active' && finance && (
        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-small">
          <span>{t('myTutors.balance', { amount: signedMoney(finance.balance, me.language) })}</span>
          <Link
            to={`/tutors/${encodeURIComponent(finance.tutor_id)}/payments`}
            className="inline-flex items-center text-accent-text hover:underline max-desktop:min-h-11"
          >
            {t('myTutors.payments')}
          </Link>
        </div>
      )}
      {endedOnNarrow && ended && <p className={narrowOnlyClass}>{ended}</p>}
      {endedOnNarrow && <MessagesLink tutor={tutor} className={narrowOnlyClass + ' mt-1'} />}
    </th>
  );
}

function MessagesLink({
  tutor,
  className,
}: {
  readonly tutor: MyTutor;
  readonly className: string;
}): ReactElement | null {
  const { t } = useTranslation();
  if (tutor.channel_id === null) {
    return null;
  }
  return (
    <Link
      to={`/messages/${encodeURIComponent(tutor.channel_id)}`}
      aria-label={t('myTutors.messageTutor', { name: tutor.tutor.name })}
      title={t('myTutors.messageTutor', { name: tutor.tutor.name })}
      className={`inline-flex size-11 items-center justify-center rounded-md border border-border-strong text-icon hover:bg-hover ${className}`}
    >
      <ChatIcon />
    </Link>
  );
}

export function CurrentTutorTable({
  tutors,
  label,
  onStopStudying,
}: {
  readonly tutors: readonly MyTutor[];
  readonly label: string;
  readonly onStopStudying: (tutor: MyTutor) => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const balances = useQuery({
    queryKey: [...studentFinanceKey, 'balances'],
    queryFn: () => fetchTutorBalances(client),
    enabled: me.role === 'student' && tutors.some((tutor) => tutor.state === 'active'),
    retry: false,
  });
  const byRelationship = new Map(balances.data?.map((row) => [row.relationship_id, row]));
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useFocusAfterRemovedRow(
    bodyRef,
    tutors.map((tutor) => tutor.relationship_id),
    'button',
  );
  const columns: readonly TableColumn[] = [
    { key: 'tutor', label: t('myTutors.listLabels.columns.tutor'), width: 'tablet:w-auto' },
    { key: 'actions', label: t('myTutors.listLabels.columns.actions'), visuallyHidden: true, width: 'tablet:w-80' },
  ];
  return (
    <div className="max-tablet:[&_table]:block max-tablet:[&_thead]:sr-only max-tablet:[&_tbody]:block">
      {balances.isError && <TutorsLoadFailed query={balances} />}
      <DataTable cards label={label} columns={columns} bodyRef={bodyRef}>
        {tutors.map((tutor) => (
          <tr
            key={tutor.relationship_id}
            data-row={tutor.relationship_id}
            className={tableRowClass + ' max-tablet:flex max-tablet:flex-col'}
          >
            <TutorCell tutor={tutor} finance={byRelationship.get(tutor.relationship_id)} />
            <td className={endCellClass}>
              <span className="flex items-center justify-end gap-2 max-tablet:justify-start">
                {tutor.state === 'active' && (
                  <Link
                    className={quietButtonClass + ' whitespace-nowrap'}
                    to={`?program=${encodeURIComponent(tutor.relationship_id)}`}
                  >
                    {t('myTutors.openProgram')}
                  </Link>
                )}
                <MessagesLink tutor={tutor} className="shrink-0" />
                {tutor.state === 'ended' ? null : (
                  <ActionMenu
                    label={t('tutors.more', { name: tutor.tutor.name })}
                    unavailable={false}
                    items={[
                      {
                        label: t('tutors.stopStudying'),
                        danger: true,
                        onChoose: (): void => {
                          onStopStudying(tutor);
                        },
                      },
                    ]}
                  >
                    <MoreIcon />
                  </ActionMenu>
                )}
              </span>
            </td>
          </tr>
        ))}
      </DataTable>
    </div>
  );
}

export function PastTutorTable({
  tutors,
  label,
}: {
  readonly tutors: readonly MyTutor[];
  readonly label: string;
}): ReactElement {
  const { t } = useTranslation();
  const bodyRef = useRef<HTMLTableSectionElement>(null);
  useFocusAfterRemovedRow(
    bodyRef,
    tutors.map((tutor) => tutor.relationship_id),
    'a',
  );
  const columns: readonly TableColumn[] = [
    { key: 'tutor', label: t('myTutors.listLabels.columns.tutor'), width: 'tablet:w-4/12' },
    { key: 'ended', label: t('myTutors.listLabels.columns.ended'), secondary: true, width: 'w-2/12' },
    {
      key: 'actions',
      label: t('myTutors.listLabels.columns.actions'),
      secondary: true,
      visuallyHidden: true,
      width: 'w-40',
    },
  ];
  return (
    <DataTable cards label={label} columns={columns} bodyRef={bodyRef}>
      {tutors.map((tutor) => (
        <tr key={tutor.relationship_id} data-row={tutor.relationship_id} className={tableRowClass}>
          <TutorCell tutor={tutor} endedOnNarrow />
          <td className={secondaryCellClass}>
            <EndedLine tutor={tutor} />
          </td>
          <td className={`${endCellClass} hidden tablet:table-cell`}>
            <MessagesLink tutor={tutor} className="" />
          </td>
        </tr>
      ))}
    </DataTable>
  );
}
