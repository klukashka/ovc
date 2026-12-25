import { type ReactElement, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { SectionHead } from '../../components/ui/SectionHead.tsx';
import { useFocusAfterRemovedRow } from '../../components/ui/liveRows.ts';
import { paletteDotClass } from '../../components/ui/palette.ts';
import { asApiError } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import type { Me } from '../../lib/api/session.ts';
import { formatDateTime } from '../../lib/format/dates.ts';
import { relativeHint } from '../../lib/format/relative.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { recentUpdateTextLoaders } from './recentUpdateTexts.ts';

export type RecentUpdate = components['schemas']['TutorRecentUpdate'] | components['schemas']['StudentRecentUpdate'];

const eventTexts = {
  'invitation.accepted': 'recentUpdates.invitationAccepted',
  'join_request.accepted': 'recentUpdates.joinRequestAccepted',
  'join_request.declined': 'recentUpdates.joinRequestDeclined',
  'relationship.ended': 'recentUpdates.relationshipEnded',
  'group.archived': 'recentUpdates.groupArchived',
  'issue.withdrawn': 'recentUpdates.issueWithdrawn',
  'export.ready': 'recentUpdates.exportReady',
  low_balance: 'recentUpdates.lowBalance',
  payment_marked: 'recentUpdates.paymentMarked',
  'export.failed': 'recentUpdates.exportFailed',
} as const satisfies Readonly<Record<RecentUpdate['event'], string>>;

function isFinance(event: RecentUpdate['event']): boolean {
  return event === 'low_balance' || event === 'payment_marked';
}

function linkAddress(link: NonNullable<RecentUpdate['link']>, event: RecentUpdate['event']): string {
  switch (link.kind) {
    case 'student_card':
      return `/students/${encodeURIComponent(link.id)}${isFinance(event) ? '?tab=finance' : ''}`;
    case 'join_requests':
      return '/students';
    case 'my_tutors':
      return '/tutors';
    case 'lesson':
      return `/lessons/${encodeURIComponent(link.id)}`;
    case 'assignment':
      return `/homework/${encodeURIComponent(link.id)}`;
    case 'review':
      return `/homework/review/${encodeURIComponent(link.id)}`;
    case 'my_data':
      return '/settings/data';
  }
}

function RowContent({
  item,
  me,
  now,
}: {
  readonly item: RecentUpdate;
  readonly me: Me;
  readonly now?: number | undefined;
}): ReactElement {
  const { t } = useTranslation();
  const label = item.label_deleted
    ? t('recentUpdates.deletedAccount')
    : (item.label ??
      (item.label_kind === null
        ? null
        : item.label_kind === 'group'
          ? t('recentUpdates.groupLesson')
          : t(`lesson.${item.label_kind}`)));
  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {isFinance(item.event) ? (
          <bdi className="min-w-0 break-words text-strong">
            {t(eventTexts[item.event], { name: label ?? t('lesson.former_student') })}
          </bdi>
        ) : (
          <span className="text-small text-text-muted">{t(eventTexts[item.event])}</span>
        )}
        {isFinance(item.event) || label === null ? null : (
          <span className="flex min-w-0 items-center gap-1.5 text-strong">
            {item.colour === null || item.label_deleted ? null : (
              <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${paletteDotClass[item.colour]}`} />
            )}
            <bdi className="min-w-0 break-words">{label}</bdi>
          </span>
        )}
      </div>
      <time dateTime={item.created_at} className="max-w-full tabular text-small text-text-muted">
        {now === undefined
          ? formatDateTime(item.created_at, me.language, me.timezone)
          : relativeHint(item.created_at, me.language, now)}
      </time>
    </>
  );
}

export function RecentUpdates({
  items,
  me,
  now,
}: {
  readonly now?: number | undefined;
  readonly items: readonly RecentUpdate[];
  readonly me: Me;
}): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('recentUpdates', recentUpdateTextLoaders);
  const headingId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  useFocusAfterRemovedRow(
    list,
    items.map((item) => item.id),
    ':scope > a',
    heading,
    false,
    true,
  );
  const rowClass =
    '-mx-3 flex min-h-11 flex-col gap-1 rounded-action px-3 py-3 tablet:flex-row tablet:items-center tablet:gap-4 focus-visible:-outline-offset-2';
  return (
    <section
      aria-busy={texts.pending}
      aria-labelledby={headingId}
      className={
        me.role === 'tutor'
          ? 'flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-5'
          : 'flex flex-col gap-3'
      }
    >
      <SectionHead headingId={headingId} heading={heading} title={texts.ready ? t('recentUpdates.heading') : ''} />
      {!texts.ready ? (
        texts.failed ? (
          <LoadFailed
            error={asApiError(undefined)}
            onRetry={texts.retry}
            focusIfLost={() => heading.current?.focus()}
          />
        ) : (
          <DelayedLoading />
        )
      ) : items.length === 0 ? (
        <p>{t('recentUpdates.empty')}</p>
      ) : (
        <ul ref={list} aria-labelledby={headingId} className="border-b border-border">
          {items.map((item) => (
            <li
              key={item.id}
              data-row={item.id}
              tabIndex={-1}
              className="border-t border-border outline-none focus-visible:*:bg-hover"
            >
              {item.link === null ? (
                <div className={rowClass}>
                  <RowContent item={item} me={me} now={now} />
                </div>
              ) : (
                <Link
                  to={linkAddress(item.link, item.event)}
                  className={`${rowClass} hover:bg-hover focus-visible:bg-hover`}
                >
                  <RowContent item={item} me={me} now={now} />
                </Link>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
