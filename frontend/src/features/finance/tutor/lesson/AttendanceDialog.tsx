import { useQueryClient } from '@tanstack/react-query';
import {
  type Dispatch,
  type SetStateAction,
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';

import { type Action, type ActionState, done, refusedBy, useAction } from '../../../../components/ui/action.ts';
import { ModalDialog } from '../../../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  SelectChevron,
  primaryButtonClass,
  quietButtonClass,
  selectClass,
} from '../../../../components/ui/Form.tsx';
import { FocusedNotice, LiveNotice } from '../../../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed } from '../../../../components/ui/LoadState.tsx';
import { Refusal, refusalText } from '../../../../components/ui/Refusal.tsx';
import { hasUnknownOutcome, settledRequest } from '../../../../components/ui/settled.ts';
import { asApiError, useApiClient } from '../../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../../lib/api/financeKeys.ts';
import { useFeatureTexts } from '../../../../lib/i18n/featureTexts.ts';
import { type Participant, type Mark, useLessonFinance } from './api.ts';
import { type AttendanceWrite, changes, draftFor, retryWrites } from './attendance.ts';
import { lessonFinanceLoaders } from './texts.ts';

type Reason = NonNullable<Mark['reason']>;
const attendanceChangeReasonValues: readonly Reason[] = ['tutor', 'illness', 'student_skip', 'holiday'];
type Outcome = 'recorded' | 'changed' | 'reused';

function ReasonChoice({
  value,
  onChange,
}: {
  readonly value: Reason;
  readonly onChange: (value: Reason) => void;
}): ReactElement {
  const { t } = useTranslation();
  const id = useId();
  return (
    <label htmlFor={id} className="flex flex-col gap-1">
      <span className="text-label">{t('lessonFinance.reason')}</span>
      <span className="relative">
        <select
          id={id}
          className={selectClass}
          value={value}
          onChange={(event) => {
            const reason = attendanceChangeReasonValues.find((candidate) => candidate === event.target.value);
            if (reason !== undefined) onChange(reason);
          }}
        >
          {attendanceChangeReasonValues.map((reason) => (
            <option key={reason} value={reason}>
              {t(`lessonFinance.reasons.${reason}`)}
            </option>
          ))}
        </select>
        <SelectChevron />
      </span>
    </label>
  );
}

interface FailedWrite {
  readonly request: AttendanceWrite;
  readonly message: string;
  readonly held: boolean;
}

export function AttendanceForm({
  lessonId,
  rows,
  initialFocus: initialFocusRef,
  action,
  held,
  onHold,
  onFinish,
  onClose,
}: {
  readonly lessonId: string;
  readonly rows: readonly Participant[];
  readonly initialFocus: RefObject<HTMLElement | null>;
  readonly action: Action;
  readonly held: readonly AttendanceWrite[];
  readonly onHold: (requests: readonly AttendanceWrite[]) => void;
  readonly onFinish: (result: Outcome) => void;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [original] = useState(rows);
  const [draft, setDraft] = useState(() => draftFor(original, held));
  const [failures, setFailures] = useState<readonly FailedWrite[]>([]);
  const [saved, setSaved] = useState<ReadonlySet<string>>(new Set());
  const [reopening] = useState(held);
  const retrying = failures.length > 0 || reopening.length > 0;

  const firstFailed = useRef<HTMLLegendElement>(null);

  const outdated =
    reopening.some((request) => !rows.some((row) => row.relationship_id === request.id)) ||
    original.length !== rows.length ||
    original.some((person) => !rows.some((row) => row.relationship_id === person.relationship_id));
  useEffect(() => {
    if (outdated && !action.busy) onFinish('changed');
  }, [outdated, action.busy, onFinish]);
  useEffect(() => {
    initialFocusRef.current?.focus();
  }, [initialFocusRef]);
  function focusTarget(element: HTMLElement | null): void {
    initialFocusRef.current = element;
  }
  useEffect(() => {
    if (failures.length > 0) firstFailed.current?.focus();
  }, [failures]);

  function save(): void {
    action.run(async (): Promise<ActionState> => {
      const pending =
        failures.length > 0
          ? retryWrites(failures, () => crypto.randomUUID())
          : reopening.length > 0
            ? reopening
            : changes(original, draft, () => crypto.randomUUID());
      const failed: FailedWrite[] = [];
      const completed = new Set(saved);
      for (const [index, request] of pending.entries()) {
        const state = await settledRequest<ActionState>(async () => {
          const { data, error, response } = await client.PUT(
            '/api/v1/finance/lessons/{id}/attendance/{relationship_id}',
            {
              params: {
                path: { id: lessonId, relationship_id: request.id },
                header: { 'Idempotency-Key': request.key },
              },
              body: request.body,
            },
          );
          return data === undefined ? refusedBy(response, error) : done;
        });
        if (state.kind === 'refused') {
          if (state.error.code === 'idempotency_key_reused') {
            const remaining = pending
              .slice(index + 1)
              .filter((item) => held.some((previous) => previous.key === item.key));
            onHold([...failed.filter((item) => item.held).map((item) => item.request), ...remaining]);
            onFinish('reused');
            return done;
          }
          const lost = hasUnknownOutcome(state);
          failed.push({
            request,
            held: lost,
            message: lost ? t('lessonFinance.lost') : refusalText(t, state.error, state.retryAfter, undefined),
          });
        } else {
          completed.add(request.id);
        }
      }
      onHold(failed.filter((item) => item.held).map((item) => item.request));
      if (failed.length === 0) {
        onFinish('recorded');
      } else {
        setFailures(failed);
        setSaved(completed);
        void queryClient.invalidateQueries({ queryKey: tutorFinanceKey });
      }
      return done;
    });
  }
  const locked = action.busy || retrying;
  return (
    <div className="flex flex-col gap-4">
      <Refusal state={action.state} />
      {reopening.length > 0 && failures.length === 0 ? <p>{t('lessonFinance.held')}</p> : null}
      <fieldset disabled={locked} className="flex flex-col gap-2">
        <label className="flex min-h-11 items-center gap-2 text-strong">
          <input
            ref={reopening.length === 0 && rows[0]?.mark === 'not_held' ? focusTarget : undefined}
            type="checkbox"
            checked={draft.whole}
            onChange={(event) => {
              const whole = event.target.checked;
              const marks = new Map(draft.marks);
              if (!whole) {
                for (const [id, mark] of marks) {
                  if (mark.mark === 'not_held') marks.set(id, { mark: 'present', reason: null });
                }
              }
              setDraft({ ...draft, whole, marks });
            }}
          />
          {t('lessonFinance.not_held')}
        </label>
        {draft.whole ? (
          <ReasonChoice
            value={draft.reason}
            onChange={(reason) => {
              setDraft({ ...draft, reason });
            }}
          />
        ) : null}
      </fieldset>
      {rows.map((row, index) => {
        const id = row.relationship_id;
        const failed = failures.find((item) => item.request.id === id);
        const mark = draft.marks.get(id);
        if (mark === undefined) return null;
        function update(value: Mark): void {
          setDraft({ ...draft, marks: new Map(draft.marks).set(id, value) });
        }
        return (
          <fieldset key={id} className="min-w-0 rounded-md border border-border p-3" disabled={locked || draft.whole}>
            <legend
              ref={failed !== undefined && failed === failures[0] ? firstFailed : undefined}
              tabIndex={-1}
              className="max-w-full break-words px-1 text-strong"
            >
              <bdi>{row.display_name ?? t('lessonFinance.former')}</bdi>
            </legend>
            {row.joined_video ? <p className="text-small text-text-muted">{t('lessonFinance.video')}</p> : null}
            {saved.has(id) ? <p role="status">{t('lessonFinance.complete')}</p> : null}
            {failed === undefined ? null : (
              <p role="alert" className="text-danger">
                {failed.message}
              </p>
            )}
            {(['present', 'absent_free', 'absent_charged'] as const).map((value) => (
              <label key={value} className="flex min-h-11 items-center gap-2">
                <input
                  ref={reopening.length === 0 && index === 0 && value === row.mark ? focusTarget : undefined}
                  type="radio"
                  name={id}
                  value={value}
                  checked={mark.mark === value}
                  onChange={() => {
                    update({ mark: value, reason: value === 'present' ? null : (mark.reason ?? 'illness') });
                  }}
                />
                {t(`lessonFinance.${value}`)}
              </label>
            ))}
            {mark.mark === 'not_held' && !draft.whole ? <p>{t('lessonFinance.not_held')}</p> : null}
            {mark.mark !== 'present' && !draft.whole ? (
              <ReasonChoice
                value={mark.reason ?? 'illness'}
                onChange={(reason) => {
                  update({ ...mark, reason });
                }}
              />
            ) : null}
          </fieldset>
        );
      })}
      <FormActions>
        <ActionButton
          ref={reopening.length > 0 ? focusTarget : null}
          busy={action.busy}
          className={primaryButtonClass}
          onClick={save}
        >
          {t(reopening.length > 0 || failures.some((item) => item.held) ? 'lessonFinance.retry' : 'lessonFinance.save')}
        </ActionButton>
        <ActionButton busy={false} unavailable={action.busy} className={quietButtonClass} onClick={onClose}>
          {t('lessonFinance.cancel')}
        </ActionButton>
      </FormActions>
    </div>
  );
}

function Vanished({ onFinish }: { readonly onFinish: (result: Outcome) => void }): null {
  useEffect(() => {
    onFinish('changed');
  }, [onFinish]);
  return null;
}

type AttendanceMemory = ReadonlyMap<string, readonly AttendanceWrite[]>;
export function useAttendanceHolds(): readonly [AttendanceMemory, Dispatch<SetStateAction<AttendanceMemory>>] {
  return useState<AttendanceMemory>(new Map());
}
export function AttendanceDialog({
  memory,
  lessonId,
  returnFocus,
  onClose,
}: {
  readonly memory?: ReturnType<typeof useAttendanceHolds>;
  readonly lessonId: string | null;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('lessonFinance', lessonFinanceLoaders);
  const query = useLessonFinance(lessonId ?? '');
  const queryClient = useQueryClient();
  const action = useAction();
  const heading = useId();
  const initialFocus = useRef<HTMLElement>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const local = useAttendanceHolds();
  const [holds, setHolds] = memory ?? local;
  if (lessonId !== null && outcome !== null) setOutcome(null);
  const missing = asApiError(query.error).status === 404 || query.data?.attendance.length === 0;
  function finish(result: Outcome): void {
    setOutcome(result);
    onClose();
    void queryClient.invalidateQueries({ queryKey: tutorFinanceKey });
  }

  return (
    <>
      {lessonId !== null && missing && !action.busy ? <Vanished onFinish={finish} /> : null}
      <ModalDialog
        open={lessonId !== null}
        busy={action.busy}
        labelledBy={heading}
        initialFocus={initialFocus}
        returnFocus={returnFocus}
        onClose={onClose}
      >
        <div className="flex flex-col gap-4">
          <h2 id={heading} className="text-heading" tabIndex={-1}>
            {texts.ready ? t('lessonFinance.mark') : t('session.loading')}
          </h2>
          {texts.failed || (query.isError && query.data === undefined) ? (
            <>
              <LoadFailed
                error={asApiError(query.error)}
                onRetry={() => {
                  if (texts.failed) texts.retry();
                  else void query.refetch();
                }}
              />
              {texts.ready ? (
                <ActionButton busy={false} className={quietButtonClass} onClick={onClose}>
                  {t('lessonFinance.cancel')}
                </ActionButton>
              ) : null}
            </>
          ) : lessonId === null || !texts.ready || query.data === undefined || missing ? (
            <DelayedLoading />
          ) : (
            <AttendanceForm
              key={lessonId}
              lessonId={lessonId}
              initialFocus={initialFocus}
              rows={query.data.attendance}
              action={action}
              held={holds.get(lessonId) ?? []}
              onHold={(requests) => {
                setHolds((previous) => new Map(previous).set(lessonId, requests));
              }}
              onFinish={finish}
              onClose={onClose}
            />
          )}
        </div>
      </ModalDialog>
      {lessonId === null && texts.ready && outcome !== null ? (
        outcome === 'recorded' ? (
          <LiveNotice message={t('lessonFinance.recorded')} />
        ) : (
          <FocusedNotice message={t(`lessonFinance.${outcome}`)} />
        )
      ) : null}
    </>
  );
}
