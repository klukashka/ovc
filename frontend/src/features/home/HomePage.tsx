import { type QueryClient, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useSearchParams } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { FilterOffIcon, PlusIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed, focusHeadingIfLost } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { PageColumns } from '../../components/ui/PageColumns.tsx';
import { SectionHead } from '../../components/ui/SectionHead.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import type { MyTutor } from '../tutors/api.ts';
import { CodeEntry } from '../tutors/CodeEntry.tsx';
import { hasPendingRequest, useSentRequests } from '../tutors/SentRequests.tsx';
import { TutorList } from '../tutors/TutorList.tsx';
import { type StudentHome, type StudentHomeTutor, studentHomesKey, useStudentHomeRead } from './api.ts';
import { CheckedPanel } from './CheckedPanel.tsx';
import { NextLesson, NextSevenDays } from './HomeLessons.tsx';
import { HomeFirstLoad, HomeRefetchNotice } from './HomeLoadState.tsx';
import { TodoPanel } from './TodoPanel.tsx';
import { TutorFilter } from './TutorFilter.tsx';
import { recentUpdateTextLoaders } from './recentUpdateTexts.ts';
import { RecentUpdates } from './RecentUpdates.tsx';
import { UnconfirmedSections } from './UnconfirmedSections.tsx';

function asMyTutor(tutor: StudentHomeTutor): MyTutor {
  return {
    relationship_id: tutor.relationship_id,
    state: tutor.state,
    colour: tutor.colour,
    channel_id: tutor.channel_id,
    account_closed_until: null,
    ended_at: null,
    ended_by: null,
    tutor: { name: tutor.name, avatar_id: tutor.avatar_id, subjects: tutor.subjects, bio: '' },
  };
}

function latestStudentHome(queryClient: QueryClient): StudentHome | undefined {
  let latest: { readonly home: StudentHome; readonly at: number } | undefined;
  for (const query of queryClient.getQueryCache().findAll({ queryKey: studentHomesKey })) {
    const home = queryClient.getQueryData<StudentHome>(query.queryKey);
    if (home !== undefined && (latest === undefined || query.state.dataUpdatedAt > latest.at)) {
      latest = { home, at: query.state.dataUpdatedAt };
    }
  }
  return latest?.home;
}

function FirstTutor(): ReactElement {
  const { t } = useTranslation();
  const query = useSentRequests();
  if (query.isPending) {
    return <DelayedLoading />;
  }
  if (query.isError) {
    return (
      <LoadFailed
        error={asApiError(query.error)}
        onRetry={() => {
          void query.refetch();
        }}
      />
    );
  }
  return (
    <>
      <p>{t('tutors.empty')}</p>
      <CodeEntry label={t('tutors.firstCode')} waiting={hasPendingRequest(query)} replaceWhenSent />
    </>
  );
}

function StudentTutors({ tutors }: { readonly tutors: readonly MyTutor[] }): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <SectionHead
        headingId={headingId}
        title={t('section.tutors')}
        action={
          tutors.length === 0 ? null : (
            <Link to="/tutors" aria-label={t('tutors.add')} className={actionClass}>
              <PlusIcon />
              {t('tutors.addShort')}
            </Link>
          )
        }
      />
      {tutors.length === 0 ? <FirstTutor /> : <TutorList tutors={tutors} label={t('tutors.list')} withBio={false} />}
    </section>
  );
}

interface Refusal {
  readonly entry: string;
  readonly value: string;
}

export function HomePage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const queryClient = useQueryClient();
  const recentTexts = useFeatureTexts('recentUpdates', recentUpdateTextLoaders);
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const requested = me.state === 'active' ? params.get('tutor') : null;
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const refusedHere = requested !== null && refusal?.entry === location.key && refusal.value === requested;
  const known = latestStudentHome(queryClient);
  const unknownWithoutRead =
    requested !== null &&
    known !== undefined &&
    known.tutors_count <= known.tutors.length &&
    !known.tutors.some((tutor) => tutor.relationship_id === requested);
  const unavailable = refusedHere || unknownWithoutRead;
  const sent = unavailable ? null : requested;
  const query = useStudentHomeRead(sent);
  if (sent !== null && query.isError && asApiError(query.error).code === 'not_found' && !refusedHere) {
    setRefusal({ entry: location.key, value: sent });
  }
  const [lastHome, setLastHome] = useState<StudentHome | undefined>(undefined);
  if (query.data !== undefined && query.data !== lastHome) {
    setLastHome(query.data);
  }
  useEffect(() => {
    if (unavailable) {
      focusHeadingIfLost();
    }
  }, [unavailable]);
  const home = query.data ?? lastHome;
  const choiceFailed = query.data === undefined && query.isError && !unavailable;
  const read = {
    data: choiceFailed ? undefined : home,
    error: query.error,
    isError: query.isError,
    refetch: query.refetch,
  };
  const tutors = home === undefined ? [] : home.tutors.map(asMyTutor);
  const matched = unavailable ? null : requested;
  const scheduleAddress =
    me.state !== 'active'
      ? null
      : matched === null
        ? '/schedule'
        : `/schedule?${new URLSearchParams({ tutor: matched }).toString()}`;
  if (me.state !== 'active') {
    return (
      <Page titleSize="display">
        {home === undefined ? (
          <HomeFirstLoad query={read} />
        ) : (
          <>
            <UnconfirmedSections linked={home.tutors.some((tutor) => tutor.state === 'provisional')} />
            <PageColumns
              asideLabel={recentTexts.ready ? t('recentUpdates.heading') : ''}
              main={
                <>
                  <HomeRefetchNotice query={read} />
                  <StudentTutors tutors={tutors} />
                </>
              }
              aside={<RecentUpdates items={home.recent_updates} me={me} />}
            />
          </>
        )}
      </Page>
    );
  }
  return (
    <Page titleSize="display">
      <p className="-mt-4 text-text-muted">
        {home === undefined || unavailable || choiceFailed
          ? ' '
          : t('home.summary', { count: home.today_lessons_count })}
      </p>
      {home === undefined ? (
        <HomeFirstLoad query={read} />
      ) : (
        <PageColumns
          asideLabel={t('home.aside')}
          main={
            <>
              <HomeRefetchNotice query={read} />
              {tutors.length >= 2 ? (
                <TutorFilter
                  tutors={tutors}
                  chosen={requested}
                  onChoose={(tutor): void => {
                    if (tutor !== requested) {
                      setParams(tutor === null ? {} : { tutor });
                    }
                  }}
                />
              ) : null}
              {unavailable ? (
                <div className="flex flex-col items-start gap-2">
                  <p>{t('home.tutorUnavailable')}</p>
                  <Link to="/home" aria-label={t('home.allTutors')} className={actionClass}>
                    <FilterOffIcon />
                    {t('home.allTutorsShort')}
                  </Link>
                </div>
              ) : choiceFailed ? (
                <HomeFirstLoad query={query} />
              ) : (
                <>
                  <NextLesson
                    me={me}
                    item={home.next_lesson}
                    scheduleAddress={scheduleAddress}
                    homeRefetch={{
                      refetch: query.refetch,
                      loadedAt: query.dataUpdatedAt,
                      failedAt: query.errorUpdatedAt,
                    }}
                  />
                  <TodoPanel part={home.todo} tutor={matched} />
                  <CheckedPanel items={home.recently_checked} tutor={matched} />
                </>
              )}
            </>
          }
          aside={
            <>
              {tutors.length === 0 ? <StudentTutors tutors={tutors} /> : null}
              <RecentUpdates items={home.recent_updates} me={me} />
              {unavailable || choiceFailed ? null : (
                <NextSevenDays me={me} items={home.next_seven_days} scheduleAddress={scheduleAddress} />
              )}
              {tutors.length === 0 ? null : <StudentTutors tutors={tutors} />}
            </>
          }
        />
      )}
    </Page>
  );
}
