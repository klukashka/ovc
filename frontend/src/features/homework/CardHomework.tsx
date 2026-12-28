import {
  type InfiniteData,
  type UseInfiniteQueryResult,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { type ReactElement, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { ObjectCard } from '../../components/ui/ObjectCard.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { ShowMoreButton } from '../../components/ui/ShowMoreButton.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { formatDate } from '../../lib/format/dates.ts';
import { type StudentCardDetail, studentCardKey } from '../students/api.ts';
import { type IssueFilter, type IssueItem, type IssuePage, fetchIssuePage, issueAddress, issueListKey } from './api.ts';
import { IssueAssignmentButton } from './IssueAssignment.tsx';
import { useIssueReturnFocus } from './useIssueReturnFocus.ts';
import { DeadlineText, ReclaimCue, SubmissionState, pointsText } from './IssueParts.tsx';

const overviewLimit = 5;
const cardEmptyIssueOpener = 'card-homework-empty';

function issuable(card: StudentCardDetail | undefined): card is StudentCardDetail {
  return card !== undefined && (card.state === 'active' || card.state === 'provisional');
}

function useCardIssues(relationshipId: string): UseInfiniteQueryResult<InfiniteData<IssuePage>> {
  const client = useApiClient();
  const filter: IssueFilter = { status: 'active', student: relationshipId };
  return useInfiniteQuery({
    queryKey: issueListKey(filter),
    queryFn: ({ pageParam }) => fetchIssuePage(client, filter, pageParam, null),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
  });
}

function isOpen(item: IssueItem): boolean {
  const status = item.submission?.status;
  return status === 'not_started' || status === 'draft' || status === 'returned' || status === 'submitted';
}

function CardIssue({
  item,
  relationshipId,
  issuedDate,
}: {
  readonly item: IssueItem;
  readonly relationshipId: string;
  readonly issuedDate?: string;
}): ReactElement {
  const { t } = useTranslation();
  const location = useLocation();
  const submission = item.submission;
  const review =
    submission?.status === 'submitted' && item.has_manual_questions ? (
      <Link
        className={actionClass}
        state={{ assignmentOrigin: location.pathname + location.search, focusAssignment: item.id }}
        to={`/homework/review/${encodeURIComponent(submission.id)}?student=${encodeURIComponent(relationshipId)}`}
      >
        {t('homework.list.reviewAction')}
      </Link>
    ) : undefined;
  return (
    <ObjectCard
      id={item.id}
      title={item.title}
      to={issueAddress(item.id)}
      state={{ assignmentOrigin: location.pathname + location.search }}
      action={review}
    >
      {submission?.issued_before_reclaim === true ? <ReclaimCue /> : null}
      <span className="text-small text-text-muted">
        {issuedDate === undefined ? null : <>{issuedDate} · </>}
        <DeadlineText deadline={item.deadline_at} />
      </span>
      <CardIssueState item={item} />
    </ObjectCard>
  );
}

function CardIssueState({ item }: { readonly item: IssueItem }): ReactElement | null {
  const { t } = useTranslation();
  const submission = item.submission;
  if (submission === undefined) {
    return null;
  }
  return (
    <span className="flex flex-wrap items-center gap-x-3">
      <SubmissionState status={submission.status} late={submission.late} manual={item.has_manual_questions} />
      {submission.status === 'checked' && submission.final_points !== null ? (
        <span className="text-small">{pointsText(t, submission.final_points, item.max_points)}</span>
      ) : null}
    </span>
  );
}

export function CardHomeworkTab({ relationshipId }: { readonly relationshipId: string }): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const query = useCardIssues(relationshipId);
  const card = useQueryClient().getQueryData<StudentCardDetail>(studentCardKey(relationshipId));
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLUListElement>(
    items.length,
    ':scope > li [data-row-link]',
    query.isFetching,
  );
  useIssueReturnFocus(listRef, items);
  useFocusAfterRemovedRow(
    listRef,
    items.map((item) => item.id),
    '[data-row-link]',
  );
  if (query.data === undefined) {
    return query.isError ? (
      <LoadFailed
        error={asApiError(query.error)}
        onRetry={() => {
          void query.refetch();
        }}
      />
    ) : (
      <DelayedLoading />
    );
  }
  const failure = query.isError ? (
    <RefetchFailed
      error={asApiError(query.error)}
      onRetry={() => {
        void (query.isFetchNextPageError ? loadNextPage(query) : query.refetch());
      }}
    />
  ) : null;
  return (
    <div className="flex flex-col items-start gap-4">
      {failure}
      {items.length === 0 ? (
        <>
          <p>{t('homework.empty.card')}</p>
          {issuable(card) ? (
            <IssueAssignmentButton
              opener={cardEmptyIssueOpener}
              preset={{ audience: { kind: 'one_to_one', id: card.id, name: card.display_name } }}
            >
              {t('homework.empty.issueToStudent')}
            </IssueAssignmentButton>
          ) : null}
        </>
      ) : null}
      <ul
        ref={listRef}
        aria-label={t('homework.sections.homework')}
        className={items.length === 0 ? 'hidden' : 'flex w-full flex-col gap-2'}
      >
        {items.map((item) => (
          <CardIssue
            key={item.id}
            item={item}
            relationshipId={relationshipId}
            issuedDate={formatDate(item.issued_at, me.language, me.timezone)}
          />
        ))}
      </ul>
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

export function CardOpenAssignments({ relationshipId }: { readonly relationshipId: string }): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const query = useCardIssues(relationshipId);
  const open = (query.data?.pages[0]?.items ?? []).filter(isOpen).slice(0, overviewLimit);
  const listRef = useRef<HTMLUListElement>(null);
  useIssueReturnFocus(listRef, open);
  useFocusAfterRemovedRow(
    listRef,
    open.map((item) => item.id),
    '[data-row-link]',
  );
  return (
    <section aria-labelledby={headingId} className="flex flex-col items-start gap-3">
      <h2 id={headingId} className="text-heading">
        {t('homework.sections.open')}
      </h2>
      {query.data === undefined ? (
        query.isError ? (
          <LoadFailed
            error={asApiError(query.error)}
            onRetry={() => {
              void query.refetch();
            }}
          />
        ) : (
          <DelayedLoading />
        )
      ) : open.length === 0 ? (
        <p>{t('homework.empty.cardOpen')}</p>
      ) : (
        <ul ref={listRef} aria-label={t('homework.sections.open')} className="flex w-full flex-col gap-2">
          {open.map((item) => (
            <CardIssue key={item.id} item={item} relationshipId={relationshipId} />
          ))}
        </ul>
      )}
    </section>
  );
}
