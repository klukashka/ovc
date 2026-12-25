import { DateField } from '../shared/Calendar.tsx';
import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import {
  fieldClass,
  fieldMessage,
  dangerFilledButtonClass,
  primaryButtonClass,
  quietButtonClass,
  selectClass,
  SelectChevron,
} from '../../../components/ui/Form.tsx';
import { refusalText } from '../../../components/ui/Refusal.tsx';
import { asApiError, type ApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { localDateOf } from '../../../lib/time/localDates.ts';
import { formatDateTime } from '../../../lib/format/dates.ts';
import { formatMoney, moneyInput } from '../shared/money.ts';
import { MoneyField } from '../shared/MoneyField.tsx';
import { ReceiptField, useReceipt } from '../shared/ReceiptField.tsx';
import { bindReceipt, submit } from './api.ts';
import { type Draft, type Snapshot, type Hold, initial, options, fineKey, prepare } from './draft.ts';
import { ledgerLabel, Recipient } from './Presentation.tsx';

export interface Outcome {
  readonly message: string;
  readonly focus: boolean;
}
export function Operation({
  snapshot,
  held,
  remember,
  returnFocus,
  finish,
  fixed = false,
  vanished = false,
  liveLessons,
}: {
  readonly snapshot: Snapshot;
  readonly held: Hold | undefined;
  readonly remember: (h: Hold | undefined) => void;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly finish: (result: Outcome | null) => void;
  readonly liveLessons: Snapshot['lessons'] | undefined;
  readonly fixed?: boolean;
  readonly vanished?: boolean;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const client = useApiClient();
  const cache = useQueryClient();
  const { card, kind, entry, lessons } = held?.snapshot ?? snapshot;
  const [d, set] = useState(() => held?.draft ?? initial(snapshot, localDateOf(Date.now(), me.timezone)));
  const [failure, setFailure] = useState('');
  const [error, setError] = useState<ApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return (): void => {
      mounted.current = false;
    };
  }, []);
  function isMounted(): boolean {
    return mounted.current;
  }
  const retry = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const first = useRef<HTMLInputElement>(null);
  const selection = useRef<HTMLSelectElement>(null);
  const title = useId();
  const ledgerHint = useId();
  const receipt = useReceipt(
    card?.relationship_id ?? '',
    {
      file: t('finance.receipt'),
      remove: t('finance.receiptRemove'),
      size: t('finance.receiptSize'),
      type: t('finance.receiptType'),
      limit: t('finance.receiptLimit'),
    },
    held?.receipt?.filename,
    held?.receipt?.uploadId,
  );
  const locked = held !== undefined && !busy;
  const destructive = kind === 'reverse' || kind === 'undo';
  const targets = card === null ? [] : options(card, kind === 'carry');
  const target = targets.find((l) => l.id === d.target);
  const linked =
    kind === 'carry' ||
    kind === 'undo' ||
    (kind === 'reverse'
      ? entry?.ledger_kind === 'shared'
      : (kind === 'pay' || kind === 'correction') && target?.kind === 'shared');
  const fine = lessons.find((l) => fineKey(l) === d.target);
  const allowed = kind !== 'penalty' || fine !== undefined;
  const focus = locked
    ? retry
    : destructive || (kind === 'carry' && targets.length <= 1)
      ? cancel
      : kind === 'carry' || (kind === 'penalty' && !fixed)
        ? selection
        : first;
  function patch(values: Partial<Draft>): void {
    set({ ...d, ...values });
    setError(null);
    setFailure('');
  }
  const problem = locked
    ? t('finance.uncertain')
    : error !== null
      ? refusalText(t, error, null, undefined)
      : failure === 'amount' || failure === 'threshold'
        ? t('finance.invalid')
        : failure !== ''
          ? t('finance.required')
          : null;
  useEffect(() => {
    if (locked) retry.current?.focus();
    else if (problem !== null) alert.current?.focus();
  }, [problem, error, locked]);
  const gone =
    vanished ||
    (fine !== undefined &&
      liveLessons !== undefined &&
      !liveLessons.some((l) => fineKey(l) === d.target && l.fine_amount === null));
  useEffect(() => {
    if (gone && !busy && !locked) finish({ message: t('finance.changed'), focus: true });
  }, [gone, busy, locked, finish, t]);
  async function save(): Promise<void> {
    if (running.current || !allowed) return;
    const request = held?.request ?? prepare(snapshot, d);
    if (typeof request === 'string') {
      setFailure(request);
      alert.current?.focus();
      return;
    }
    running.current = true;
    setBusy(true);
    const refresh = (): void => {
      void cache.invalidateQueries({ queryKey: tutorFinanceKey });
    };
    try {
      let selected = held?.receipt;
      if (kind === 'pay' && held === undefined) {
        const uploadId = await receipt.wait();
        if (uploadId === null || !isMounted()) return;
        if (uploadId !== undefined && receipt.name !== undefined) selected = { uploadId, filename: receipt.name };
      }
      const pending: Hold = {
        snapshot: held?.snapshot ?? snapshot,
        draft: d,
        request,
        ...(selected === undefined ? {} : { receipt: selected }),
      };
      if (kind === 'pay') remember(pending);
      let entryId: string | undefined;
      try {
        entryId = await submit(client, request.id, request.key, request.write);
      } catch (thrown) {
        if (!isMounted()) return;
        const err = asApiError(thrown);
        if (err.status === 0 || err.status >= 500) {
          remember(pending);
          setError(err);
          return;
        }
        remember(undefined);
        if (err.status === 404 || (err.status === 409 && !(kind === 'carry' && err.code === 'not_editable'))) {
          refresh();
          const message =
            err.code === 'idempotency_key_reused'
              ? t('finance.reused')
              : err.code === 'balance_changed'
                ? t('finance.changedBalance')
                : err.code === 'ledger_changed'
                  ? t('finance.changedLedger')
                  : t('finance.changed');
          finish({ message, focus: true });
          return;
        }
        setError(err);
        return;
      }
      if (!isMounted()) return;
      remember(undefined);
      let warning: string | undefined;
      if (selected !== undefined) {
        if (entryId === undefined) warning = t('finance.bindFailed');
        else {
          try {
            await bindReceipt(client, entryId, selected.uploadId, crypto.randomUUID());
          } catch (thrown) {
            const { status } = asApiError(thrown);
            warning = t(status === 0 || status >= 500 ? 'finance.bindUncertain' : 'finance.bindFailed');
          }
        }
      }
      if (!isMounted()) return;
      refresh();
      finish({ message: warning ?? t(`finance.saved_${kind}`), focus: warning !== undefined });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const amountError =
    failure === 'amount'
      ? t('finance.invalid')
      : fieldMessage(t, error, kind === 'settings' ? 'default_price' : 'amount');
  const amount = (
    <MoneyField
      {...(kind === 'correction' ? {} : { inputRef: first })}
      label={kind === 'settings' ? t('finance.price') + ', ₽' : t('finance.amount')}
      name="amount"
      value={d.amount}
      onChange={(amount) => {
        patch({ amount });
      }}
      error={amountError}
      required={kind !== 'settings'}
    />
  );
  return (
    <ModalDialog
      open
      busy={busy}
      returnFocus={returnFocus}
      initialFocus={focus}
      labelledBy={title}
      onClose={() => {
        finish(null);
      }}
    >
      <form
        noValidate
        className="grid min-w-0 gap-4 wrap-anywhere"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 className="text-heading" id={title}>
          {t(`finance.${kind}`)}
        </h2>
        {linked && card !== null ? (
          <>
            <Recipient name={card.recipient_name} email={card.recipient_email} />
            {!card.student_access ? <p>{t('finance.suspended')}</p> : null}
          </>
        ) : null}
        {problem === null ? null : (
          <p tabIndex={-1} role="alert" ref={alert} className="text-danger">
            {problem}
          </p>
        )}
        <fieldset disabled={busy || locked} className="grid min-w-0 gap-3">
          {kind === 'correction' ? (
            <div className="grid gap-2">
              {(['down', 'up'] as const).map((direction) => (
                <label key={direction} className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    ref={direction === 'down' ? first : undefined}
                    name="direction"
                    checked={direction === d.direction}
                    onChange={() => {
                      patch({ direction });
                    }}
                  />
                  {t(`finance.${direction}`)}
                </label>
              ))}
            </div>
          ) : null}
          {kind === 'penalty' ? (
            <>
              {lessons.length === 0 ? <p>{t('finance.noCancelled')}</p> : null}
              {fixed && lessons.length === 1 ? (
                <p>
                  <bdi dir="auto">{lessons[0]?.title}</bdi>
                  {lessons[0]?.group === true ? (
                    <>
                      {' '}
                      · <bdi dir="auto">{lessons[0].display_name ?? t('finance.removedStudent')}</bdi>
                    </>
                  ) : null}
                </p>
              ) : (
                <label className="grid min-w-0 gap-1">
                  {fixed ? t('finance.participant') : t('finance.charge')}
                  <span className="relative min-w-0">
                    <select
                      className={selectClass}
                      value={d.target}
                      ref={selection}
                      onChange={(e) => {
                        const id = e.target.value;
                        patch({
                          target: id,
                          amount: moneyInput(lessons.find((l) => fineKey(l) === id)?.price ?? null),
                        });
                      }}
                    >
                      {lessons.map((l) => (
                        <option key={fineKey(l)} value={fineKey(l)} disabled={l.fine_amount !== null}>
                          {'\u2068' +
                            (fixed ? (l.display_name ?? t('finance.removedStudent')) : l.title).replace(
                              /[\u202A-\u202E\u2066-\u2069]/gu,
                              '',
                            ) +
                            '\u2069'}{' '}
                          · {formatDateTime(l.starts_at, me.language, me.timezone)}
                        </option>
                      ))}
                    </select>
                    <SelectChevron />
                  </span>
                </label>
              )}
              {lessons.map((l) =>
                l.fine_amount === null ? null : (
                  <p key={fineKey(l)}>
                    <bdi dir="auto">{fixed ? (l.display_name ?? t('finance.removedStudent')) : l.title}</bdi> ·{' '}
                    {t('finance.already')}: {formatMoney(l.fine_amount, me.language)}
                  </p>
                ),
              )}
              {fine?.group === false ? <p>{t('finance.seen')}</p> : null}
            </>
          ) : null}
          {allowed && kind !== 'carry' && !destructive ? amount : null}
          {kind === 'settings' ? (
            <>
              <MoneyField
                label={t('finance.threshold') + ', ₽'}
                name="threshold"
                value={d.threshold}
                onChange={(threshold) => {
                  patch({ threshold });
                }}
                required={false}
                error={failure === 'threshold' ? t('finance.invalid') : fieldMessage(t, error, 'low_balance_threshold')}
              />
              <p className="text-small text-text-muted">{t('finance.thresholdHint')}</p>
            </>
          ) : null}
          {kind === 'pay' ? (
            <DateField
              label={t('finance.date')}
              value={d.date}
              onChange={(next) => {
                patch({ date: next });
              }}
              invalid={failure === 'date'}
            />
          ) : null}
          {kind === 'penalty' && allowed ? (
            <label className="grid gap-1">
              {t('finance.reason')}
              <span className="relative">
                <select
                  className={selectClass}
                  value={d.reason}
                  onChange={(e) => {
                    const reason = e.target.value;
                    if (reason === 'tutor' || reason === 'illness' || reason === 'student_skip' || reason === 'holiday')
                      patch({ reason });
                  }}
                >
                  {(['tutor', 'illness', 'student_skip', 'holiday'] as const).map((r) => (
                    <option key={r} value={r}>
                      {t(`finance.${r}`)}
                    </option>
                  ))}
                </select>
                <SelectChevron />
              </span>
            </label>
          ) : null}
          {card !== null && (kind === 'pay' || kind === 'correction' || kind === 'carry') ? (
            <label className="grid min-w-0 gap-1">
              {kind === 'carry' ? t('finance.source') : t('finance.destination')}
              <span className="relative min-w-0">
                <select
                  className={selectClass}
                  ref={selection}
                  aria-describedby={ledgerHint}
                  value={d.target}
                  onChange={(e) => {
                    patch({ target: e.target.value, visible: false });
                  }}
                >
                  {targets.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.kind === 'shared' ? t('finance.commonLedger') : ledgerLabel(t, l, card.student_access)} ·{' '}
                      {formatMoney(l.balance, me.language)}
                    </option>
                  ))}
                  {card.own_private && kind !== 'carry' ? <option value="">{t('finance.private')}</option> : null}
                </select>
                <SelectChevron />
              </span>
            </label>
          ) : null}
          {card !== null && (kind === 'pay' || kind === 'correction' || kind === 'carry') ? (
            <p id={ledgerHint} className="text-small text-text-muted">
              {target === undefined ? t('finance.private') : ledgerLabel(t, target, card.student_access)}
            </p>
          ) : null}
          {kind === 'carry' && target !== undefined ? (
            <p>
              {formatMoney(target.balance, me.language)} ·{' '}
              {target.balance > 0 ? t('finance.moveCredit') : t('finance.moveDebt')}
            </p>
          ) : null}
          {entry === null ? null : (
            <p>
              {t(`finance.${entry.kind}`)} · {formatMoney(entry.signed_amount, me.language)}
            </p>
          )}
          {kind === 'undo' ? (
            <p>
              {t('finance.commonLedger')}:{' '}
              {formatMoney(card?.ledgers.find((l) => l.kind === 'shared')?.balance ?? 0, me.language)}
            </p>
          ) : null}
          {allowed && (kind === 'pay' || kind === 'correction' || kind === 'penalty') ? (
            <>
              <label className="grid gap-1">
                {t('finance.note')}
                <textarea
                  className={fieldClass}
                  maxLength={500}
                  required={kind === 'correction'}
                  value={d.note}
                  aria-invalid={failure === 'note'}
                  onChange={(e) => {
                    patch({ note: e.target.value });
                  }}
                />
              </label>
              {kind === 'correction' && linked ? (
                <label className="flex min-h-11 items-center gap-2">
                  <input
                    type="checkbox"
                    checked={d.visible}
                    onChange={(e) => {
                      patch({ visible: e.target.checked });
                    }}
                  />
                  {t('finance.visible')}
                </label>
              ) : (
                <p className="text-small text-text-muted">{t('finance.notePrivate')}</p>
              )}
            </>
          ) : null}
          {kind === 'pay' && card !== null ? <ReceiptField receipt={receipt} /> : null}
        </fieldset>
        <div className="flex flex-wrap gap-2">
          {allowed ? (
            <button
              type="submit"
              ref={retry}
              aria-busy={busy}
              aria-disabled={busy}
              className={destructive ? dangerFilledButtonClass : primaryButtonClass}
            >
              {locked ? t('finance.retry') : destructive || kind === 'carry' ? t(`finance.${kind}`) : t('finance.save')}
            </button>
          ) : null}
          <button
            type="button"
            ref={cancel}
            className={quietButtonClass}
            disabled={busy}
            onClick={() => {
              finish(null);
            }}
          >
            {t('finance.cancel')}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
