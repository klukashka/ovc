import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { type ActionState, done, refusedBy, useAction } from '../../../../components/ui/action.ts';
import { ModalDialog } from '../../../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  SubmitButton,
  quietButtonClass,
  fieldMessage,
  linkClass,
} from '../../../../components/ui/Form.tsx';
import { FocusedNotice, LiveNotice } from '../../../../components/ui/LiveNotice.tsx';
import { DelayedLoading, LoadFailed, RefetchFailed } from '../../../../components/ui/LoadState.tsx';
import { Refusal } from '../../../../components/ui/Refusal.tsx';
import { hasUnknownOutcome, settledRequest } from '../../../../components/ui/settled.ts';
import { asApiError, useApiClient } from '../../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../../lib/api/financeKeys.ts';
import type { components } from '../../../../lib/api/schema.ts';
import { useFeatureTexts } from '../../../../lib/i18n/featureTexts.ts';
import { MoneyField } from '../../shared/MoneyField.tsx';
import { formatMoney, moneyInput, parseMoney } from '../../shared/money.ts';
import { LessonFine } from '../LessonFine.tsx';
import { AttendanceDialog } from './AttendanceDialog.tsx';
import { type FinanceLesson, type Participant, useLessonFinance } from './api.ts';
import { lessonFinanceLoaders } from './texts.ts';

type PriceChange = components['schemas']['LessonPriceChange'];
type PriceMode = 'standard' | 'specific' | 'free';

function PriceEditor({
  lessonId,
  lesson,
}: {
  readonly lessonId: string;
  readonly lesson: FinanceLesson;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const heading = useId();
  const opener = useRef<HTMLButtonElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const [initial, setInitial] = useState<FinanceLesson | null>(null);
  const [mode, setMode] = useState<PriceMode>('standard');
  const [amount, setAmount] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [unknown, setUnknown] = useState<PriceChange | null>(null);
  const [outcome, setOutcome] = useState<'changed' | 'saved' | null>(null);
  const action = useAction();
  useEffect(() => {
    if (unknown !== null && !action.busy) retry.current?.focus();
  }, [unknown, action.busy]);
  const error = action.state.kind === 'refused' ? action.state.error : null;
  const locked = action.busy || unknown !== null;
  if (
    !action.busy &&
    (((initial !== null || unknown !== null) && !lesson.price_editable) ||
      (initial !== null &&
        unknown === null &&
        (lesson.free !== initial.free || lesson.price_override !== initial.price_override)))
  ) {
    setUnknown(null);
    setInitial(null);
    setOutcome('changed');
  }
  function open(): void {
    action.reset();
    setOutcome(null);
    setInitial(lesson);
    setInvalid(false);
    const current = unknown ?? lesson;
    setMode(current.free ? 'free' : current.price_override === null ? 'standard' : 'specific');
    setAmount(moneyInput(current.price_override));
  }
  function save(): void {
    if (initial === null || action.busy) return;
    const price = mode === 'specific' ? parseMoney(amount) : null;
    if (mode === 'specific' && price === null) {
      setInvalid(true);
      return;
    }
    const body = unknown ?? {
      free: mode === 'free',
      price_override: price,
      expected_free: initial.free,
      expected_price_override: initial.price_override,
    };
    action.run(async (): Promise<ActionState> => {
      const state = await settledRequest<ActionState>(async () => {
        const { data, error, response } = await client.PATCH('/api/v1/finance/lessons/{id}/price', {
          params: { path: { id: lessonId } },
          body,
        });
        return data === undefined ? refusedBy(response, error) : done;
      });
      setUnknown(hasUnknownOutcome(state) ? body : null);
      if (state.kind === 'refused' && state.error.status !== 404 && state.error.status !== 409) return state;
      setOutcome(state.kind === 'done' ? 'saved' : 'changed');
      setInitial(null);
      void queryClient.invalidateQueries({ queryKey: tutorFinanceKey });
      return done;
    });
  }
  return (
    <>
      <span>
        {lesson.free
          ? t('lessonFinance.free')
          : lesson.price_override === null
            ? t('lessonFinance.standard')
            : formatMoney(lesson.price_override, i18n.language)}
      </span>
      {lesson.price_editable ? (
        <button ref={opener} type="button" className={linkClass} onClick={open}>
          {t('lessonFinance.change')}
        </button>
      ) : null}
      <ModalDialog
        open={initial !== null}
        busy={action.busy}
        labelledBy={heading}
        initialFocus={retry}
        returnFocus={opener}
        onClose={() => {
          setInitial(null);
        }}
      >
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
          noValidate
          onChange={() => {
            action.reset();
            setInvalid(false);
          }}
        >
          <h2 id={heading} className="text-heading">
            {t('lessonFinance.price')}
          </h2>
          {unknown !== null ? (
            <p role="alert">{t('lessonFinance.held')}</p>
          ) : invalid ? (
            <FormAlert>{t('lessonFinance.invalid')}</FormAlert>
          ) : (
            <Refusal state={action.state} />
          )}
          <fieldset disabled={locked} className="flex flex-col gap-1">
            {(['standard', 'specific', 'free'] as const).map((value) => (
              <label key={value} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name="price"
                  value={value}
                  checked={mode === value}
                  onChange={() => {
                    setMode(value);
                  }}
                />
                {t(`lessonFinance.${value}`)}
              </label>
            ))}
            {mode === 'specific' ? (
              <MoneyField
                name="price_override"
                label={t('lessonFinance.amount')}
                value={amount}
                onChange={setAmount}
                error={invalid ? t('lessonFinance.invalid') : fieldMessage(t, error, 'price_override')}
              />
            ) : null}
          </fieldset>
          <FormActions>
            {unknown === null ? (
              <SubmitButton busy={action.busy}>{t('lessonFinance.save')}</SubmitButton>
            ) : (
              <ActionButton busy={action.busy} type="submit" ref={retry} className={quietButtonClass}>
                {t('lessonFinance.retry')}
              </ActionButton>
            )}
            <ActionButton
              busy={false}
              unavailable={action.busy}
              className={quietButtonClass}
              onClick={() => {
                setInitial(null);
              }}
            >
              {t('lessonFinance.cancel')}
            </ActionButton>
          </FormActions>
        </form>
      </ModalDialog>
      {outcome === 'changed' ? (
        <FocusedNotice message={t('lessonFinance.changed')} />
      ) : (
        <LiveNotice message={outcome === 'saved' ? t('lessonFinance.saved') : null} />
      )}
    </>
  );
}

export function AttendanceRow({ row }: { readonly row: Participant }): ReactElement {
  const { t, i18n } = useTranslation();
  const handled = row.handled_free
    ? t('lessonFinance.free')
    : row.handled_price === null
      ? t('lessonFinance.noPrice')
      : row.charge_entry_id === null
        ? t('lessonFinance.noCharge')
        : t('lessonFinance.charged', { amount: formatMoney(row.handled_price, i18n.language) });
  return (
    <li>
      <bdi className="text-strong">{row.display_name ?? t('lessonFinance.former')}</bdi>
      <span className="block text-small text-text-muted">
        {t(`lessonFinance.${row.mark}`)}
        {row.handled ? ` · ${handled}` : null}
      </span>
    </li>
  );
}

export default function LessonFinance({
  lessonId,
  fineOpen,
  onCloseFine,
  menuButton,
  cancelled,
}: {
  readonly lessonId: string;
  readonly fineOpen: boolean;
  readonly onCloseFine: () => void;
  readonly menuButton: RefObject<HTMLButtonElement | null>;
  readonly cancelled: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const texts = useFeatureTexts('lessonFinance', lessonFinanceLoaders);
  const query = useLessonFinance(lessonId);
  const [attendance, setAttendance] = useState(false);
  const opener = useRef<HTMLButtonElement>(null);
  const error = asApiError(query.error);
  const lesson = texts.ready && error.status !== 404 ? query.data : undefined;
  function retry(): void {
    if (texts.failed) texts.retry();
    if (query.isError) void query.refetch();
  }
  return (
    <>
      <div className="flex flex-col gap-0.5 border-t border-border py-3">
        <dt className="text-small text-text-muted">{texts.ready ? t('lessonFinance.price') : t('session.loading')}</dt>
        <dd className="flex flex-wrap items-center justify-between gap-2 break-words">
          {texts.failed || (query.isError && lesson === undefined) ? (
            <LoadFailed error={error} onRetry={retry} />
          ) : lesson === undefined ? (
            <DelayedLoading />
          ) : (
            <>
              {query.isError ? <RefetchFailed error={error} onRetry={retry} /> : null}
              <PriceEditor lessonId={lessonId} lesson={lesson} />
            </>
          )}
          {cancelled ? (
            <LessonFine lessonId={lessonId} open={fineOpen} onClose={onCloseFine} returnFocus={menuButton} />
          ) : null}
          {texts.ready ? (
            <AttendanceDialog
              lessonId={attendance ? lessonId : null}
              returnFocus={opener}
              onClose={() => {
                setAttendance(false);
              }}
            />
          ) : null}
        </dd>
      </div>
      {lesson !== undefined && lesson.attendance.length > 0 ? (
        <div className="flex flex-col gap-1 border-t border-border py-3">
          <dt className="text-small text-text-muted">{t('lessonFinance.attendance')}</dt>
          <dd className="break-words">
            <ul className="flex flex-col gap-2">
              {lesson.attendance.map((row) => (
                <AttendanceRow key={row.relationship_id} row={row} />
              ))}
            </ul>
            <button
              ref={opener}
              type="button"
              className={linkClass}
              onClick={() => {
                setAttendance(true);
              }}
            >
              {t('lessonFinance.edit')}
            </button>
          </dd>
        </div>
      ) : null}
    </>
  );
}
