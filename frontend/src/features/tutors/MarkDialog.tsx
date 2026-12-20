import { type ReactElement, type RefObject, useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocalToday } from '../../app/clock.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { fieldClass, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { refusalText } from '../../components/ui/Refusal.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { isLocalDate } from '../../lib/time/localDates.ts';
import { MoneyField } from '../finance/shared/MoneyField.tsx';
import { parseMoney } from '../finance/shared/money.ts';
import { ReceiptField, useReceipt } from '../finance/shared/ReceiptField.tsx';

export interface HeldMark {
  readonly key: string;
  readonly body: components['schemas']['PaymentMarkCreate'];
  readonly amount: string;
  readonly filename: string | undefined;
}

export function MarkDialog({
  tutorId,
  relationshipId,
  name,
  onClose,
  held,
  remember,
  returnFocus,
}: {
  readonly tutorId: string;
  readonly relationshipId: string;
  readonly name: string;
  readonly onClose: (outcome: 'saved' | 'changed' | 'cancel' | 'reused') => void;
  readonly held: HeldMark | undefined;
  readonly remember: (request: HeldMark | undefined) => void;
  readonly returnFocus: RefObject<HTMLElement | null>;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const me = useSignedInAccount();
  const today = useLocalToday(me.timezone);
  const [amount, setAmount] = useState(held?.amount ?? '');
  const [date, setDate] = useState(held?.body.paid_on ?? today);
  const [note, setNote] = useState(held?.body.note ?? '');
  const receipt = useReceipt(
    relationshipId,
    {
      file: t('payments.mark.file'),
      remove: t('payments.mark.remove'),
      size: t('payments.mark.size'),
      type: t('payments.mark.type'),
      limit: t('payments.mark.limit'),
    },
    held?.filename,
    held?.body.receipt_upload_id,
  );
  const [failure, setFailure] = useState<{ message: string; field?: 'date' | 'amount' }>();
  const [busy, setBusy] = useState(false);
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
  const running = useRef(false);
  const first = useRef<HTMLInputElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const title = useId();
  const locked = held !== undefined && !busy;
  const problem = locked ? t('payments.mark.uncertain') : failure?.message;

  useEffect(() => {
    if (locked) submit.current?.focus();
    else if (failure !== undefined) alert.current?.focus();
  }, [failure, locked, held]);

  async function prepare(): Promise<HeldMark | undefined> {
    const value = parseMoney(amount);
    if (value === null || value < 100 || value > 10_000_000) {
      setFailure({ message: t('payments.mark.invalidAmount'), field: 'amount' });
      return undefined;
    }
    if (!isLocalDate(date) || date > today) {
      setFailure({ message: t('payments.mark.invalidDate'), field: 'date' });
      return undefined;
    }
    const id = await receipt.wait();
    if (id === null) return undefined;
    return {
      key: crypto.randomUUID(),
      amount,
      filename: receipt.name,
      body: { amount: value, paid_on: date, note: note.trim() || null, receipt_upload_id: id ?? null },
    };
  }

  async function save(): Promise<void> {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const request = held ?? (await prepare());
      if (request === undefined || !isMounted()) return;
      remember(request);
      try {
        const { data, error, response } = await client.POST('/api/v1/me/finance/tutors/{tutor_id}/marks', {
          params: { path: { tutor_id: tutorId }, header: { 'Idempotency-Key': request.key } },
          body: request.body,
        });
        if (!isMounted()) return;
        if (data === undefined) throw apiErrorFrom(response.status, error);
      } catch (thrown) {
        if (!isMounted()) return;
        const err = asApiError(thrown);
        if (err.status === 0 || err.status >= 500) {
          remember({ ...request });
          return;
        }
        remember(undefined);
        if (err.code === 'too_many_pending') setFailure({ message: t('payments.mark.pending') });
        else if (err.status === 429) setFailure({ message: t('payments.mark.daily') });
        else if (err.code === 'idempotency_key_reused') onClose('reused');
        else if (err.status === 404 || err.status === 409) onClose('changed');
        else setFailure({ message: refusalText(t, err, null, undefined) });
        return;
      }
      remember(undefined);
      onClose('saved');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function cancel(): void {
    onClose('cancel');
  }

  return (
    <ModalDialog
      open
      busy={busy}
      labelledBy={title}
      initialFocus={locked ? submit : first}
      returnFocus={returnFocus}
      onClose={cancel}
    >
      <form
        noValidate
        className="grid min-w-0 gap-4 wrap-anywhere"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <div>
          <h2 className="text-heading" id={title}>
            {t('payments.mark.title')}
          </h2>
          <bdi dir="auto">{name}</bdi>
        </div>
        {problem === undefined ? null : (
          <p tabIndex={-1} role="alert" ref={alert} className="text-danger">
            {problem}
          </p>
        )}
        <fieldset
          disabled={busy || locked}
          className="grid min-w-0 gap-3"
          onChange={() => {
            setFailure(undefined);
          }}
        >
          <MoneyField
            name="amount"
            inputRef={first}
            label={t('payments.mark.amount')}
            value={amount}
            onChange={setAmount}
            error={failure?.field === 'amount' ? failure.message : undefined}
          />
          <label className="grid min-w-0 gap-1">
            {t('payments.mark.date')}
            <input
              className={fieldClass}
              type="date"
              required
              max={today}
              value={date}
              aria-invalid={failure?.field === 'date'}
              onChange={(event) => {
                setDate(event.currentTarget.value);
              }}
            />
          </label>
          <label className="grid min-w-0 gap-1">
            {t('payments.mark.note')}
            <textarea
              className={fieldClass}
              value={note}
              maxLength={500}
              onChange={(event) => {
                setNote(event.currentTarget.value);
              }}
            />
          </label>
          <ReceiptField receipt={receipt} />
        </fieldset>
        <div className="flex flex-wrap gap-2">
          <button type="submit" ref={submit} className={primaryButtonClass} aria-busy={busy} aria-disabled={busy}>
            {locked ? t('payments.mark.retry') : t('payments.mark.send')}
          </button>
          <button type="button" className={quietButtonClass} disabled={busy} onClick={cancel}>
            {t('payments.mark.cancel')}
          </button>
        </div>
      </form>
    </ModalDialog>
  );
}
