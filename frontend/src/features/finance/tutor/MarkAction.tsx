import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, type RefObject, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import { fieldClass, FormActions, primaryButtonClass, quietButtonClass } from '../../../components/ui/Form.tsx';
import { refusalText } from '../../../components/ui/Refusal.tsx';
import { apiErrorFrom, asApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatMoney } from '../shared/money.ts';
import { ReceiptField, useReceipt } from '../shared/ReceiptField.tsx';
import { bindReceipt, type Card } from './api.ts';
import { Recipient } from './Presentation.tsx';

export type Intent = 'approve' | 'reject' | 'attach';
export interface Selection {
  readonly kind: Intent;
  readonly id: string;
  readonly amount: number;
  readonly opener: RefObject<HTMLElement | null>;
}
interface Attempt {
  readonly key: string;
  readonly reason: string;
  readonly upload?: string;
  readonly filename?: string;
}
export function useMarkMemory(): readonly [
  ReadonlyMap<string, Attempt>,
  (subject: string, value: Attempt | undefined) => void,
] {
  const [holds, set] = useState<ReadonlyMap<string, Attempt>>(new Map());
  return [
    holds,
    (subject, value): void => {
      set((previous) => {
        const next = new Map(previous);
        if (value === undefined) next.delete(subject);
        else next.set(subject, value);
        return next;
      });
    },
  ];
}

export type MarkResult = 'saved_pay' | 'rejectedMark' | 'attached' | 'changed' | 'reused' | 'cancel';

export function MarkAction({
  choice,
  card,
  vanished,
  memory,
  finish,
}: {
  readonly choice: Selection;
  readonly card: Card;
  readonly vanished: boolean;
  readonly memory: ReturnType<typeof useMarkMemory>;
  readonly finish: (result: MarkResult) => void;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const client = useApiClient();
  const cache = useQueryClient();
  const { id, kind, opener } = choice;
  const subject = [me.id, card.relationship_id, kind, id].join(':');
  const held = memory[0].get(subject);
  const [reason, setReason] = useState(held?.reason ?? '');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const receipt = useReceipt(
    card.relationship_id,
    {
      file: t('finance.receipt'),
      remove: t('finance.receiptRemove'),
      size: t('finance.receiptSize'),
      type: t('finance.receiptType'),
      limit: t('finance.receiptLimit'),
    },
    held?.filename,
    held?.upload,
  );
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
  const title = useId();
  const hint = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const files = useRef<HTMLFieldSetElement>(null);
  const send = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const locked = held !== undefined && !busy;
  const problem = locked ? t('finance.uncertain') : failure;
  useEffect(() => {
    if (kind === 'attach') files.current?.querySelector('input')?.focus();
  }, [kind]);
  useEffect(() => {
    if (locked) send.current?.focus();
    else if (failure !== undefined) alert.current?.focus();
  }, [locked, failure, attempt]);
  useEffect(() => {
    if (vanished && !busy && !running.current) {
      finish('changed');
    }
  }, [vanished, busy, finish]);
  async function requestBody(): Promise<Attempt | undefined> {
    if (held !== undefined) return held;
    const key = crypto.randomUUID();
    if (kind !== 'attach') return { key, reason };
    if (receipt.name === undefined) {
      setFailure(t('finance.receiptRequired'));
      return undefined;
    }
    const upload = await receipt.wait();
    if (!upload) return undefined;
    return { key, reason, upload, filename: receipt.name };
  }
  async function write(request: Attempt): Promise<void> {
    if (kind === 'attach') {
      if (request.upload === undefined) throw new Error('Missing receipt');
      await bindReceipt(client, id, request.upload, request.key);
      return;
    }
    const params = { path: { id }, header: { 'Idempotency-Key': request.key } };
    const result =
      kind === 'approve'
        ? await client.POST('/api/v1/finance/marks/{id}/confirm', { params, body: {} })
        : await client.POST('/api/v1/finance/marks/{id}/reject', {
            params,
            body: { reason: request.reason.trim() || null },
          });
    if (!result.response.ok) throw apiErrorFrom(result.response.status, result.error);
  }
  async function save(): Promise<void> {
    if (running.current || vanished) return;
    running.current = true;
    setBusy(true);
    setFailure(undefined);
    try {
      const request = await requestBody();
      if (request === undefined || !isMounted()) return;
      memory[1](subject, request);
      try {
        await write(request);
      } catch (thrown) {
        if (!isMounted()) return;
        const error = asApiError(thrown);
        if (error.status === 0 || error.status >= 500) {
          setAttempt((value) => value + 1);
          return;
        }
        memory[1](subject, undefined);
        if (error.status === 404 || error.status === 409) {
          finish(error.code === 'idempotency_key_reused' ? 'reused' : 'changed');
          void cache.invalidateQueries({ queryKey: tutorFinanceKey });
        } else setFailure(refusalText(t, error, null, undefined));
        return;
      }
      memory[1](subject, undefined);
      await cache.invalidateQueries({ queryKey: tutorFinanceKey });
      if (!isMounted()) return;
      finish(kind === 'approve' ? 'saved_pay' : kind === 'reject' ? 'rejectedMark' : 'attached');
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  const label = kind === 'approve' ? 'confirmMark' : kind === 'reject' ? 'rejectMark' : 'attach';
  return (
    <ModalDialog
      open
      busy={busy}
      labelledBy={title}
      returnFocus={opener}
      initialFocus={locked ? send : kind === 'reject' ? input : cancel}
      onClose={() => {
        finish('cancel');
      }}
    >
      <form
        className="grid min-w-0 gap-4 wrap-anywhere"
        onSubmit={(event) => {
          event.preventDefault();
          void save();
        }}
      >
        <h2 id={title} className="text-heading">
          {t(
            kind === 'approve'
              ? 'finance.confirmTitle'
              : kind === 'reject'
                ? 'finance.rejectTitle'
                : 'finance.attachTitle',
          )}
        </h2>
        <p className="text-strong tabular">{formatMoney(choice.amount, me.language)}</p>
        {kind === 'approve' ? (
          <>
            {card.recipient_name === null && card.recipient_email === null ? (
              <p>{t('finance.former_student')}</p>
            ) : (
              <>
                <Recipient name={card.recipient_name} email={card.recipient_email} />
                <p>{t(card.student_access ? 'finance.confirmHint' : 'finance.suspended')}</p>
              </>
            )}
          </>
        ) : null}
        {problem === undefined ? null : (
          <p ref={alert} tabIndex={-1} role="alert" className="text-danger">
            {problem}
          </p>
        )}
        {kind === 'approve' ? null : (
          <fieldset ref={files} disabled={busy || locked} className="grid min-w-0 gap-2">
            {kind === 'reject' ? (
              <>
                <label className="grid gap-1">
                  {t('finance.reason')}
                  <textarea
                    ref={input}
                    maxLength={500}
                    aria-describedby={hint}
                    className={fieldClass}
                    value={reason}
                    onChange={(event) => {
                      setReason(event.currentTarget.value);
                    }}
                  />
                </label>
                <p id={hint} className="text-small text-text-muted">
                  {t('finance.rejectHint')}
                </p>
              </>
            ) : (
              <ReceiptField receipt={receipt} />
            )}
          </fieldset>
        )}
        <FormActions>
          <button type="submit" ref={send} className={primaryButtonClass} aria-busy={busy} aria-disabled={busy}>
            {locked ? t('finance.retry') : t(`finance.${label}`)}
          </button>
          <button
            type="button"
            ref={cancel}
            disabled={busy}
            className={quietButtonClass}
            onClick={() => {
              finish('cancel');
            }}
          >
            {t('finance.cancel')}
          </button>
        </FormActions>
      </form>
    </ModalDialog>
  );
}
