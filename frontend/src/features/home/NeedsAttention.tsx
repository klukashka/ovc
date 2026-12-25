import { useQuery } from '@tanstack/react-query';
import { Fragment, type ReactElement, type RefObject, useCallback, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { ChatIcon, ChevronRightIcon, ClockIcon, TaskIcon } from '../../components/ui/icons.tsx';
import { pageHeading, useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { DelayedLoading, LoadFailed, focusIsLost } from '../../components/ui/LoadState.tsx';
import { asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { calendarDayHint, relativeHint } from '../../lib/format/relative.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { fetchGroups, groupsKey } from '../groups/api.ts';
import { issueAddress } from '../homework/api.ts';
import { AudienceLabel } from '../homework/IssueParts.tsx';
import { type HomeJoinRequests, HomeJoinRequestList } from '../students/JoinRequests.tsx';
import { joinRequestTextLoaders } from '../students/joinRequestTexts.ts';
import { type TutorHome, shownCount } from './api.ts';
import { type HomeRefetch, useRefetchAt } from './refetchAt.ts';
import { earliestDeadline } from './TutorHomeworkPanels.tsx';
import { unreadChannelLabel } from './UnreadMessages.tsx';

function Names({ names, more }: { readonly names: readonly string[]; readonly more: boolean }): ReactElement {
  const { t } = useTranslation();
  const distinct = [...new Set(names)];
  return (
    <span className="text-small text-text-muted">
      {t('homeworkPanels.from')}{' '}
      {distinct.slice(0, 2).map((name, index) => (
        <Fragment key={name}>
          {index === 0 ? null : ', '}
          <bdi>{name}</bdi>
        </Fragment>
      ))}
      {distinct.length > 2 || more ? ', …' : null}
    </span>
  );
}

function JoinRequestPart({
  part,
  loadedAt,
  heading,
  headingId,
  list,
}: {
  readonly part: HomeJoinRequests | null;
  readonly loadedAt: number;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly headingId: string;
  readonly list: RefObject<HTMLUListElement | null>;
}): ReactElement | null {
  const texts = useFeatureTexts('joinRequests', joinRequestTextLoaders);
  if (!texts.ready) {
    if (part === null || part.items.length === 0) {
      return null;
    }
    return (
      <section aria-busy={texts.pending} className="flex flex-col gap-3">
        {texts.failed ? (
          <LoadFailed
            error={asApiError(undefined)}
            onRetry={texts.retry}
            focusIfLost={() => {
              if (focusIsLost()) {
                heading.current?.focus();
              }
            }}
          />
        ) : (
          <DelayedLoading />
        )}
      </section>
    );
  }
  return (
    <HomeJoinRequestList
      part={part}
      loadedAt={loadedAt}
      embedded={{
        heading,
        headingId,
        afterLastRemoved: () => list.current?.querySelector<HTMLElement>('[data-row-link]') ?? pageHeading(),
      }}
    />
  );
}

export function NeedsAttention({
  home,
  loadedAt,
  homeRefetch,
  heading: headingRef,
  now,
}: {
  readonly home: TutorHome;
  readonly loadedAt: number;
  readonly homeRefetch: HomeRefetch;
  readonly heading: RefObject<HTMLHeadingElement | null>;
  readonly now: number;
}): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const headingId = useId();
  const trackHeading = useCallback(
    (element: HTMLHeadingElement | null) => {
      headingRef.current = element;
      return (): void => {
        if (element !== null && document.activeElement === element) pageHeading()?.focus();
        headingRef.current = null;
      };
    },
    [headingRef],
  );
  const block = useRef<HTMLElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const checking = home.needs_checking;
  const unread = home.unread_channels;
  const deadlines = home.upcoming_deadlines?.items ?? [];
  const hasChecking = checking !== null && checking.count > 0;
  const hasUnread = unread.unread_total > 0;
  const keys = [
    ...(hasChecking ? ['checking'] : []),
    ...(hasUnread ? ['unread'] : []),
    ...deadlines.map((item) => item.id),
  ];
  useRefetchAt(earliestDeadline(deadlines), homeRefetch);
  const groups = useQuery({
    queryKey: groupsKey,
    queryFn: () => fetchGroups(client),
    enabled: deadlines.some((item) => item.audience.group_id !== undefined),
    retry: false,
  });
  useFocusAfterRemovedRow(
    list,
    keys,
    '[data-row-link]',
    headingRef,
    false,
    false,
    () => block.current?.querySelector<HTMLElement>('section li:last-child [data-first-in-row]') ?? pageHeading(),
  );
  const rowClass =
    '-mx-3 flex min-h-11 items-center gap-3 rounded-action px-3 py-3 hover:bg-hover focus-visible:-outline-offset-2 [overflow-wrap:anywhere]';
  const empty = keys.length === 0 && (home.join_requests?.items.length ?? 0) === 0;
  const oldest = checking?.items[0]?.first_submitted_at;
  return (
    <section
      ref={block}
      aria-labelledby={empty ? undefined : headingId}
      className={empty ? 'contents' : 'flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5'}
    >
      {empty ? null : (
        <h2 ref={trackHeading} id={headingId} tabIndex={-1} className="text-heading outline-none">
          {t('homeworkPanels.attention')}
        </h2>
      )}
      <JoinRequestPart
        part={home.join_requests}
        loadedAt={loadedAt}
        heading={headingRef}
        headingId={headingId}
        list={list}
      />
      {empty ? null : (
        <ul ref={list} aria-labelledby={headingId} className="divide-y divide-border">
          {hasChecking ? (
            <li data-row="checking">
              <Link data-row-link="" to="/homework/review" className={rowClass}>
                <span className="shrink-0 text-accent-text">
                  <TaskIcon />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-strong">
                    {t('homeworkPanels.worksAwaiting', { count: checking.count, shown: shownCount(checking.count) })}
                  </span>
                  <Names
                    names={checking.items.map((item) => item.student.display_name)}
                    more={checking.count > checking.items.length}
                  />
                  {oldest === null || oldest === undefined ? null : (
                    <span className="text-small text-text-muted">
                      {t('homeworkPanels.oldest', { time: relativeHint(oldest, me.language, now) })}
                    </span>
                  )}
                </span>
                <ChevronRightIcon />
              </Link>
            </li>
          ) : null}
          {hasUnread ? (
            <li data-row="unread">
              <Link data-row-link="" to="/messages" className={rowClass}>
                <span className="shrink-0 text-accent-text">
                  <ChatIcon />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span className="text-strong">
                    {t('homeworkPanels.unreadChats', {
                      count: unread.unread_total,
                      shown: shownCount(unread.unread_total),
                    })}
                  </span>
                  <Names
                    names={unread.items.map((channel) => unreadChannelLabel(t, channel))}
                    more={unread.unread_total > unread.items.length}
                  />
                </span>
                <ChevronRightIcon />
              </Link>
            </li>
          ) : null}
          {deadlines.map((item) => {
            const day =
              item.deadline_at === null ? '' : calendarDayHint(item.deadline_at, me.language, me.timezone, now);
            return (
              <li key={item.id} data-row={item.id}>
                <Link data-row-link="" to={issueAddress(item.id)} className={rowClass}>
                  <span className="shrink-0 text-accent-text">
                    <ClockIcon />
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-strong">
                      {item.deadline_at === null ? null : <>{t('homeworkPanels.due', { day })} </>}
                      <bdi>{item.title}</bdi>
                    </span>
                    <bdi className="text-small">
                      <AudienceLabel audience={item.audience} groups={groups.data ?? []} />
                    </bdi>
                    {item.deadline_at === null ? null : (
                      <span className="text-small text-text-muted">
                        {formatDateTime(item.deadline_at, me.language, me.timezone)}
                      </span>
                    )}
                    <span className="text-small text-text-muted">
                      {t('homeworkPanels.submittedProgress', {
                        submitted: item.progress.submitted,
                        total: item.progress.students,
                      })}
                    </span>
                  </span>
                  <ChevronRightIcon />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {(home.upcoming_deadlines?.count ?? 0) > deadlines.length ? (
        <Link to="/homework/issued" aria-label={t('homeworkPanels.allIssued')} className={`${actionClass} self-start`}>
          <ChevronRightIcon />
          {t('homeworkPanels.allShort')}
        </Link>
      ) : null}
    </section>
  );
}
