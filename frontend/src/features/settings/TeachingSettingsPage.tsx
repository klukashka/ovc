import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type ActionState, done, refusedBy, showsStaleData, useAction } from '../../components/ui/action.ts';
import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { Avatar } from '../../components/ui/Avatar.tsx';
import {
  DataTable,
  type TableColumn,
  narrowOnlyClass,
  primaryCellClass,
  secondaryCellClass,
  tableRowClass,
} from '../../components/ui/DataTable.tsx';
import { ConfirmationPrompt } from '../../components/ui/ConfirmationPrompt.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  FormNotice,
  dangerFilledButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { ChevronDownIcon, MoreIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { loadNextPage, useFocusOnFirstNewRow } from '../../components/ui/moreRows.ts';
import { Page } from '../../components/ui/Page.tsx';
import { Refusal } from '../../components/ui/Refusal.tsx';
import { type ApiClient, apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { type CopyResult, copyText } from '../../lib/clipboard.ts';
import { formatDate } from '../../lib/format/dates.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { StorageUsage } from './StorageUsage.tsx';
import { SettingsDialog as ModalDialog, SettingsLayout } from './SettingsLayout.tsx';
import { SettingsSection } from './SettingsRow.tsx';
import { settingsTextLoaders } from './settingsTexts.ts';
import { teachingSettingsTextLoaders } from './teachingTexts.ts';
import { fetchTutorCode, tutorCodeKey } from './tutorCode.ts';

type BlockedRequesterPage = components['schemas']['BlockedRequesterPage'];
type BlockedRequester = components['schemas']['BlockedRequester'];

const blockedKey = ['tutor', 'blocked-requesters'] as const;

const unblockCellClass = 'px-2 py-3 text-right';

async function fetchBlockedPage(client: ApiClient, cursor: string | null): Promise<BlockedRequesterPage> {
  const { data, error, response } = await client.GET('/api/v1/tutor/blocked-requesters', {
    params: { query: cursor === null ? {} : { cursor } },
  });
  if (data === undefined) {
    throw apiErrorFrom(response.status, error);
  }
  return data;
}

type CodeNotice = 'none' | 'copied' | 'copyFailed' | 'regenerated';

function CodeNoticeMessage({ notice }: { readonly notice: CodeNotice }): ReactElement | null {
  const { t } = useTranslation();
  switch (notice) {
    case 'none':
      return null;
    case 'copyFailed':
      return <FormAlert>{t('teaching.copyFailed')}</FormAlert>;
    case 'copied':
      return <FormNotice takeFocus>{t('teaching.copied')}</FormNotice>;
    case 'regenerated':
      return <FormNotice takeFocus>{t('teachingSettings.regenerated')}</FormNotice>;
  }
}

function TutorCodeSection(): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const action = useAction();
  const [notice, setNotice] = useState<CodeNotice>('none');
  const [confirmingCode, setConfirmingCode] = useState<string | null>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const keepCode = useRef<HTMLButtonElement>(null);
  const dialogHeadingId = useId();
  const consequenceId = useId();
  const query = useQuery({
    queryKey: tutorCodeKey,
    queryFn: () => fetchTutorCode(client),
    retry: false,
  });
  const shownCode = query.data?.active === true ? query.data.code : null;
  if (confirmingCode !== null && confirmingCode !== shownCode && !action.busy) {
    setConfirmingCode(null);
  }

  function closeConfirmation(): void {
    action.reset();
    setConfirmingCode(null);
  }

  function regenerate(): void {
    setNotice('none');
    action.run(async (): Promise<ActionState> => {
      const { data, error, response } = await client.POST('/api/v1/tutor/code/regenerate');
      if (data === undefined) {
        return refusedBy(response, error);
      }
      setConfirmingCode(null);
      queryClient.setQueryData(tutorCodeKey, data);
      setNotice('regenerated');
      return done;
    });
  }

  function copy(code: string): void {
    action.reset();
    copyText(navigator.clipboard, code).then(
      (result: CopyResult) => {
        setNotice(result === 'copied' ? 'copied' : 'copyFailed');
      },
      () => {
        setNotice('copyFailed');
      },
    );
  }

  function body(): ReactElement {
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
    const code = query.data;
    return (
      <>
        <p className="font-mono text-title tracking-wider">{code.code}</p>
        <p className="text-small text-text-muted">{t('teachingSettings.codeHint')}</p>
        {confirmingCode === null ? (
          <Refusal state={action.state} dailyLimit="code" confirmation="regenerateCode" />
        ) : null}
        <ModalDialog
          open={confirmingCode !== null}
          busy={action.busy}
          labelledBy={dialogHeadingId}
          describedBy={consequenceId}
          returnFocus={menuButton}
          initialFocus={keepCode}
          onClose={closeConfirmation}
        >
          <div className="flex flex-col gap-4">
            <h2 id={dialogHeadingId} className="text-heading">
              {t('teachingSettings.regenerateTitle')}
            </h2>
            <p id={consequenceId}>{t('teachingSettings.regenerateConsequence')}</p>
            <Refusal state={action.state} dailyLimit="code" confirmation="regenerateCode" />
            <FormActions>
              <ActionButton busy={action.busy} onClick={regenerate} className={dangerFilledButtonClass}>
                {t('teachingSettings.regenerate')}
              </ActionButton>
              <ActionButton
                ref={keepCode}
                busy={false}
                unavailable={action.busy}
                onClick={closeConfirmation}
                className={quietButtonClass}
              >
                {t('teachingSettings.cancel')}
              </ActionButton>
            </FormActions>
          </div>
        </ModalDialog>
        <CodeNoticeMessage notice={notice} />
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => {
              copy(code.code);
            }}
            className={quietButtonClass}
          >
            {t('teaching.copy')}
          </button>
          {code.active ? (
            <ActionMenu
              label={t('teachingSettings.codeActions')}
              busy={action.busy && confirmingCode === null}
              unavailable={action.busy}
              buttonRef={menuButton}
              items={[
                {
                  label: t('teachingSettings.regenerate'),
                  danger: true,
                  onChoose: (): void => {
                    setNotice('none');
                    action.reset();
                    setConfirmingCode(code.code);
                  },
                },
              ]}
            >
              <MoreIcon />
            </ActionMenu>
          ) : null}
        </div>
        {code.active ? (
          <p className="text-small text-text-muted">{t('teachingSettings.regenerateHint')}</p>
        ) : (
          <>
            <p className="text-small text-text-muted">{t('teaching.inactive')}</p>
            <ConfirmationPrompt reason="regenerateCode" />
          </>
        )}
      </>
    );
  }

  return <SettingsSection heading={t('teachingSettings.code')}>{body()}</SettingsSection>;
}

function BlockedRow({
  student,
  onUnblock,
  busy,
  unavailable,
}: {
  readonly student: BlockedRequester;
  readonly onUnblock: () => void;
  readonly busy: boolean;
  readonly unavailable: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const name = student.name ?? t('teachingSettings.deletedAccount');
  const blockedDate = formatDate(student.blocked_at, me.language, me.timezone);
  const blockedAt = t('teachingSettings.blockedAt', { date: blockedDate });
  const unblockLabel =
    student.name === null
      ? t('teachingSettings.unblockDeleted', { date: blockedDate })
      : t('teachingSettings.unblockNamed', { name: student.name });
  return (
    <tr data-row={student.student_id} className={tableRowClass}>
      <th scope="row" className={primaryCellClass}>
        <span className="flex min-w-0 items-center gap-3">
          <Avatar name={name} avatarId={student.avatar_id} />
          <span className="flex min-w-0 flex-col">
            <span dir="auto" className={student.name === null ? 'text-text-muted' : 'text-strong'}>
              {name}
            </span>
            <span className={`tabular text-small text-text-muted ${narrowOnlyClass}`}>{blockedAt}</span>
          </span>
        </span>
      </th>
      <td className={secondaryCellClass}>
        <span className="tabular text-small text-text-muted">{blockedAt}</span>
      </td>
      <td className={unblockCellClass}>
        <ActionButton
          busy={busy}
          unavailable={unavailable}
          label={unblockLabel}
          onClick={onUnblock}
          className={`${quietButtonClass} shrink-0 whitespace-nowrap`}
        >
          {t('teachingSettings.unblock')}
        </ActionButton>
      </td>
    </tr>
  );
}

function BlockedStudentsSection(): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const action = useAction();
  const [unblocking, setUnblocking] = useState<string | null>(null);
  const [refusals, setRefusals] = useState(0);
  const query = useInfiniteQuery({
    queryKey: blockedKey,
    queryFn: ({ pageParam }) => fetchBlockedPage(client, pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.next_cursor,
    retry: false,
  });
  const students = query.data?.pages.flatMap((page) => page.items) ?? [];
  const blockedColumns: readonly TableColumn[] = [
    { key: 'student', label: t('teachingSettings.columns.student'), width: 'w-2/5 tablet:w-1/2' },
    { key: 'blocked', label: t('teachingSettings.columns.blocked'), secondary: true, width: 'w-1/4' },
    { key: 'actions', label: t('teachingSettings.columns.actions'), visuallyHidden: true, width: 'w-3/5 tablet:w-1/4' },
  ];
  const { listRef, loadingMore } = useFocusOnFirstNewRow<HTMLTableSectionElement>(
    students.length,
    ':scope > tr button',
    query.isFetching,
  );

  function unblock(studentId: string): void {
    if (action.busy) {
      return;
    }
    setUnblocking(studentId);
    action.run(async (): Promise<ActionState> => {
      const { error, response } = await client.DELETE('/api/v1/tutor/blocked-requesters/{studentId}', {
        params: { path: { studentId } },
      });
      const settled = response.ok ? done : refusedBy(response, error);
      if (settled.kind === 'refused') {
        setRefusals((count) => count + 1);
      }
      if (settled.kind === 'done' || showsStaleData(settled)) {
        await queryClient.invalidateQueries({ queryKey: blockedKey });
      }
      return settled;
    });
  }

  function body(): ReactElement {
    if (query.isPending) {
      return <DelayedLoading />;
    }
    if (query.isError) {
      const error = asApiError(query.error);
      return error.code === 'email_not_verified' ? (
        <ConfirmationPrompt reason="blockedStudents" />
      ) : (
        <LoadFailed
          error={error}
          onRetry={() => {
            void query.refetch();
          }}
        />
      );
    }
    return (
      <>
        {showsStaleData(action.state) ? (
          <FormAlert key={refusals}>{t('teachingSettings.unblockChanged')}</FormAlert>
        ) : (
          <Refusal state={action.state} />
        )}
        {action.state.kind === 'done' ? <FormNotice takeFocus>{t('teachingSettings.unblocked')}</FormNotice> : null}
        {students.length === 0 ? (
          <p className="text-text-muted">{t('teachingSettings.blockedEmpty')}</p>
        ) : (
          <div className="self-stretch">
            <DataTable label={t('teachingSettings.blocked')} columns={blockedColumns} bodyRef={listRef}>
              {students.map((student) => (
                <BlockedRow
                  key={student.student_id}
                  student={student}
                  busy={action.busy && unblocking === student.student_id}
                  unavailable={action.busy}
                  onUnblock={() => {
                    unblock(student.student_id);
                  }}
                />
              ))}
            </DataTable>
          </div>
        )}
        {query.hasNextPage ? (
          <p>
            <button
              type="button"
              aria-disabled={query.isFetchingNextPage}
              aria-busy={query.isFetchingNextPage}
              onClick={() => {
                if (!query.isFetchingNextPage) {
                  loadingMore();
                  void loadNextPage(query);
                }
              }}
              aria-label={t('teachingSettings.showMore')}
              className={actionClass}
            >
              <ChevronDownIcon />
              {t('load.more')}
            </button>
          </p>
        ) : null}
      </>
    );
  }

  return (
    <SettingsSection heading={t('teachingSettings.blocked')} description={t('teachingSettings.blockedHint')} fullWidth>
      {body()}
    </SettingsSection>
  );
}

export function TeachingSettingsPage(): ReactElement {
  const settingsTexts = useFeatureTexts('settings', settingsTextLoaders);
  const teachingTexts = useFeatureTexts('teachingSettings', teachingSettingsTextLoaders);

  if (!settingsTexts.ready || !teachingTexts.ready) {
    return (
      <Page>
        <SettingsLayout navigation={settingsTexts.ready}>
          {settingsTexts.failed || teachingTexts.failed ? (
            <LoadFailed
              error={asApiError(undefined)}
              onRetry={() => {
                settingsTexts.retry();
                teachingTexts.retry();
              }}
            />
          ) : (
            <DelayedLoading />
          )}
        </SettingsLayout>
      </Page>
    );
  }

  return (
    <Page>
      <SettingsLayout>
        <div className="flex flex-col border-b border-border">
          <TutorCodeSection />
          <StorageUsage />
          <BlockedStudentsSection />
        </div>
      </SettingsLayout>
    </Page>
  );
}
