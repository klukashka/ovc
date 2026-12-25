import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';

import { useLocalToday } from '../../app/clock.ts';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { PlusIcon } from '../../components/ui/icons.tsx';
import { Tooltip } from '../../components/ui/Tooltip.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { type FeatureTexts, type TextLoaders, useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { joinRequestTextLoaders } from '../students/joinRequestTexts.ts';
import { formatLongDay } from '../schedule/calendarFormat.ts';
import { type TutorHome, tutorHomeKey, useTutorHome } from './api.ts';
import { FirstRunChecklist, checklistShown } from './FirstRunChecklist.tsx';
import { HomeFirstLoad, HomeRefetchNotice } from './HomeLoadState.tsx';
import { InviteCard } from './InviteCard.tsx';
import { LeadLesson, useLeadLesson, useTodayClock } from './LeadLesson.tsx';
import { NeedsAttention } from './NeedsAttention.tsx';
import { homeworkPanelTextLoaders } from './panelTexts.ts';
import { RecentUpdates } from './RecentUpdates.tsx';
import { recentUpdateTextLoaders } from './recentUpdateTexts.ts';
import { TutorConfirmation } from './TutorConfirmation.tsx';
import { TodayLessons } from './TodayLessons.tsx';

const firstRunLoaders: TextLoaders<'firstRun'> = {
  ru: async () => (await import('./firstRunTexts.ru.ts')).firstRunTexts,
  en: async () => (await import('./firstRunTexts.en.ts')).firstRunTexts,
};

function TextBlock({
  texts,
  children,
}: {
  readonly texts: readonly FeatureTexts[];
  readonly children: ReactNode;
}): ReactElement {
  const waiting = texts.find((part) => !part.ready);
  if (waiting === undefined) {
    return <>{children}</>;
  }
  return waiting.failed ? <LoadFailed error={asApiError(undefined)} onRetry={waiting.retry} /> : <DelayedLoading />;
}

function TodayContent({
  home,
  query,
  texts,
}: {
  readonly texts: FeatureTexts;
  readonly home: TutorHome;
  readonly query: ReturnType<typeof useTutorHome>;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const queryClient = useQueryClient();
  const requests = useFeatureTexts('joinRequests', joinRequestTextLoaders);
  const sideTexts = (home.join_requests?.items.length ?? 0) > 0 ? [texts, requests] : [texts];
  const attentionHeading = useRef<HTMLHeadingElement>(null);
  const [dismissals, setDismissals] = useState(0);
  const now = useTodayClock(home.today_lessons);
  const lead = useLeadLesson(home.today_lessons, now);
  const [hadUpdates, setHadUpdates] = useState(false);
  if (!hadUpdates && home.recent_updates.length > 0) setHadUpdates(true);
  const first = checklistShown(home.checklist) && home.today_lessons.length === 0;
  const agenda = (
    <TextBlock texts={[texts]}>
      <TodayLessons me={me} lessons={home.today_lessons} leadId={lead?.id} />
    </TextBlock>
  );
  useEffect(() => {
    if (dismissals > 0) {
      const target = attentionHeading.current ?? document.querySelector<HTMLElement>('main h1');
      target?.focus();
    }
  }, [dismissals]);
  return (
    <div className="flex flex-col gap-5 desktop:grid desktop:grid-cols-[minmax(0,1fr)_var(--container-aside)] desktop:items-start">
      <div data-column="main" className="flex min-w-0 flex-col gap-5">
        <HomeRefetchNotice query={query} />
        {lead === undefined ? null : (
          <TextBlock texts={[texts]}>
            <LeadLesson key={lead.id} lesson={lead} me={me} now={now} />
          </TextBlock>
        )}
        <FirstRunChecklist
          me={me}
          code={home.tutor_code}
          checklist={home.checklist}
          onDismissed={() => {
            setDismissals((count) => count + 1);
          }}
        />
        {first ? null : agenda}
        {hadUpdates ? <RecentUpdates items={home.recent_updates} me={me} now={now} /> : null}
      </div>
      <aside
        data-column="aside"
        aria-label={texts.ready ? t('homeworkPanels.todayAside') : undefined}
        className="flex min-w-0 flex-col gap-5"
      >
        <TextBlock texts={sideTexts}>
          {first && !home.tutor_code.active ? agenda : null}
          <NeedsAttention
            home={home}
            loadedAt={queryClient.getQueryState(tutorHomeKey)?.dataUpdateCount ?? 0}
            homeRefetch={{ refetch: query.refetch, loadedAt: query.dataUpdatedAt, failedAt: query.errorUpdatedAt }}

            heading={attentionHeading}
            now={now}
          />
          <InviteCard code={home.tutor_code} />
          {first && home.tutor_code.active ? agenda : null}
        </TextBlock>
      </aside>
    </div>
  );
}

export function TodayPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const today = useLocalToday(me.timezone);
  const query = useTutorHome();
  const firstRun = useFeatureTexts('firstRun', firstRunLoaders);
  const texts = useFeatureTexts('homeworkPanels', homeworkPanelTextLoaders);
  useFeatureTexts('recentUpdates', recentUpdateTextLoaders);
  const home = query.data;
  return (
    <Page
      titleSize="display"
      action={
        home !== undefined && me.state === 'active' && !checklistShown(home.checklist) ? (
          <Tooltip text={t('page.newLesson')}>
            <Link
              to="/schedule/new"
              aria-label={t('page.newLesson')}
              className="inline-flex size-11 items-center justify-center rounded-full bg-accent-soft text-accent-text hover:bg-accent hover:text-on-accent"
            >
              <PlusIcon size={22} />
            </Link>
          </Tooltip>
        ) : undefined
      }
    >
      <p className="-mt-4 text-text-muted">
        {formatLongDay(today, me.language)}
        {texts.ready && home !== undefined && home.today_lessons_count > 0 ? (
          <> · {t('homeworkPanels.lessonsToday', { count: home.today_lessons_count })}</>
        ) : null}
      </p>
      <TextBlock texts={[firstRun]}>
        {me.state === 'unverified' ? <TutorConfirmation email={me.email} /> : null}
        {home === undefined ? (
          <HomeFirstLoad query={query} />
        ) : (
          <TodayContent key={me.id} home={home} query={query} texts={texts} />
        )}
      </TextBlock>
    </Page>
  );
}
