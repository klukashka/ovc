import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  type Dispatch,
  type SetStateAction,
  type ReactElement,
  type RefObject,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import {
  dangerFilledButtonClass,
  fieldClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../../components/ui/Form.tsx';
import { RefetchFailed } from '../../../components/ui/LoadState.tsx';
import { refusalText } from '../../../components/ui/Refusal.tsx';
import { asApiError, useApiClient } from '../../../lib/api/client.ts';
import { tutorFinanceKey } from '../../../lib/api/financeKeys.ts';
import { useSignedInAccount } from '../../../lib/api/session.ts';
import { formatDate } from '../../../lib/format/dates.ts';
import { localDateOf } from '../../../lib/time/localDates.ts';
import { moneyInput, parseMoney, signedMoney } from '../shared/money.ts';
import { MoneyField } from '../shared/MoneyField.tsx';
import { ReceiptField, useReceipt } from '../shared/ReceiptField.tsx';
import { readCategories, writeRecord, type FinanceRecord, type RecordHold, type RecordWrite } from './recordsApi.ts';

export interface RecordChoice {
  readonly row: FinanceRecord | null;
  readonly remove: boolean;
  readonly opener: RefObject<HTMLButtonElement | null>;
}
export function RecordDialog({
  choice,
  held,
  remember,
  vanished,
  finish,
}: {
  readonly choice: RecordChoice;
  readonly held: RecordHold | undefined;
  readonly remember: Dispatch<SetStateAction<RecordHold | undefined>>;
  readonly vanished: boolean;
  readonly finish: (
    result: { message: string; focus: boolean; saved?: Pick<FinanceRecord, 'kind' | 'occurred_on'> } | null,
  ) => void;
}): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const client = useApiClient();
  const cache = useQueryClient();
  const { row, remove, opener } = choice;
  const categories = useQuery({
    queryKey: [...tutorFinanceKey, 'record-categories'],
    queryFn: ({ signal }) => readCategories(client, signal),
    enabled: !remove,
    retry: false,
  });
  const [draft, setDraft] = useState(() => {
    const original = held?.body ?? row;
    return {
      kind: original?.kind ?? 'income',
      amount: moneyInput(original?.amount ?? null),
      date: original?.occurred_on ?? localDateOf(Date.now(), me.timezone),
      category: original?.category ?? '',
      note: original?.note ?? '',
    };
  });
  const [keepExisting, setKeepExisting] = useState(row?.receipt != null);
  const receipt = useReceipt(
    null,
    {
      file: t('finance.receipt'),
      remove: t('finance.receiptRemove'),
      size: t('finance.receiptSize'),
      type: t('finance.receiptType'),
      limit: t('finance.receiptLimit'),
    },
    held?.filename,
    held?.body.receipt_upload_id,
  );
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<RecordWrite | undefined>(held);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return (): void => {
      mounted.current = false;
    };
  }, []);
  function active(): boolean {
    return mounted.current;
  }
  const locked = pending !== undefined && !busy;
  const amountField = useRef<HTMLInputElement>(null);
  const invalidAmount = problem !== null && parseMoney(draft.amount) === null;
  const first = useRef<HTMLInputElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const alert = useRef<HTMLParagraphElement>(null);
  const title = useId();
  const suggestions = useId();
  useEffect(() => {
    if (busy) return;
    if (locked) retry.current?.focus();
    else if (invalidAmount) amountField.current?.focus();
    else if (problem !== null) alert.current?.focus();
  }, [problem, locked, invalidAmount, busy]);
  useEffect(() => {
    if (vanished && !busy) finish({ message: t('finance.changed'), focus: true });
  }, [vanished, busy, finish, t]);
  function patch(fields: Partial<typeof draft>): void {
    setDraft({ ...draft, ...fields });
    setProblem(null);
  }
  async function prepare(): Promise<RecordWrite | null> {
    if (row !== null && remove) return { id: row.id, version: row.version };
    const amount = parseMoney(draft.amount);
    if (amount === null || !draft.date || !draft.category.trim()) {
      setProblem(t(amount === null ? 'finance.invalid' : 'finance.required'));
      return null;
    }
    const upload = await receipt.wait();
    if (upload === null || !active()) return null;
    const body = {
      kind: draft.kind,
      amount,
      occurred_on: draft.date,
      category: draft.category.trim(),
      note: draft.note.trim() || null,
      ...(upload === undefined ? {} : { receipt_upload_id: upload }),
    };
    if (row === null) return { key: crypto.randomUUID(), body, filename: receipt.name };
    return {
      id: row.id,
      body: {
        ...body,
        version: row.version,
        ...(row.receipt !== null && !keepExisting && upload === undefined ? { remove_receipt: true } : {}),
      },
    };
  }
  async function submit(): Promise<void> {
    if (running.current || vanished) return;
    running.current = true;
    setBusy(true);
    try {
      const request = pending ?? (await prepare());
      if (request === null || !active()) return;
      if ('key' in request) remember(request);
      try {
        await writeRecord(client, request);
      } catch (thrown) {
        const error = asApiError(thrown);
        if (error.status === 0 || error.status >= 500) {
          setPending(request);
          return;
        }
        if ('key' in request) remember((current) => (current?.key === request.key ? undefined : current));
        setPending(undefined);
        if (error.status === 404 || error.status === 409) {
          void cache.invalidateQueries({ queryKey: tutorFinanceKey });
          if (active())
            finish({
              message: t(error.code === 'idempotency_key_reused' ? 'finance.reused' : 'finance.changed'),
              focus: true,
            });
          return;
        }
        setProblem(refusalText(t, error, null, undefined));
        return;
      }
      if ('key' in request) remember((current) => (current?.key === request.key ? undefined : current));
      await cache.invalidateQueries({ queryKey: tutorFinanceKey });
      if (active())
        finish({
          message: t(
            remove ? 'finance.recordDeleted' : row === null ? 'finance.recordAdded' : 'finance.saved_settings',
          ),
          focus: false,
          ...('body' in request && !('key' in request) ? { saved: request.body } : {}),
        });
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  return (
    <ModalDialog
      open
      busy={busy}
      labelledBy={title}
      initialFocus={locked ? retry : remove ? cancel : first}
      returnFocus={opener}
      onClose={() => {
        finish(null);
      }}
    >
      <form
        noValidate
        className="grid min-w-0 gap-4 wrap-anywhere"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2 className="text-heading" id={title}>
          {t(remove ? 'finance.recordDeleteTitle' : row === null ? 'finance.recordAdd' : 'finance.recordEditTitle')}
        </h2>
        {locked || (problem !== null && !invalidAmount) ? (
          <p role="alert" tabIndex={-1} ref={alert} className="text-danger">
            {locked ? t(remove ? 'finance.recordDeleteUnknown' : 'finance.uncertain') : problem}
          </p>
        ) : null}
        {remove && row !== null ? (
          <p>
            <bdi dir="auto">{row.category}</bdi> · {formatDate(row.occurred_on, me.language, 'UTC')} ·{' '}
            {signedMoney(row.kind === 'income' ? row.amount : -row.amount, me.language)}
          </p>
        ) : (
          <fieldset disabled={busy || locked} className="grid min-w-0 gap-3">
            <div className="flex flex-wrap gap-4">
              {(['income', 'expense'] as const).map((kind) => (
                <label key={kind} className="flex min-h-11 items-center gap-2">
                  <input
                    type="radio"
                    name="kind"
                    ref={kind === draft.kind ? first : undefined}
                    checked={kind === draft.kind}
                    onChange={() => {
                      patch({ kind });
                    }}
                  />
                  {t(kind === 'income' ? 'finance.recordIncome' : 'finance.recordExpense')}
                </label>
              ))}
            </div>
            <MoneyField
              name="amount"
              inputRef={amountField}
              label={t('finance.amount')}
              value={draft.amount}
              onChange={(amount) => {
                patch({ amount });
              }}
              error={invalidAmount ? t('finance.invalid') : undefined}
            />
            <label className="grid min-w-0 gap-1">
              {t('finance.date')}
              <input
                className={fieldClass}
                type="date"
                required
                value={draft.date}
                aria-invalid={problem !== null && !draft.date}
                onChange={(event) => {
                  patch({ date: event.currentTarget.value });
                }}
              />
            </label>
            <label className="grid min-w-0 gap-1">
              {t('finance.recordCategory')}
              <input
                className={fieldClass}
                type="text"
                dir="auto"
                list={suggestions}
                required
                maxLength={500}
                autoComplete="off"
                value={draft.category}
                aria-invalid={problem !== null && !draft.category.trim()}
                onChange={(event) => {
                  patch({ category: event.currentTarget.value });
                }}
              />
            </label>
            <datalist id={suggestions}>
              {categories.data?.map((category) => (
                <option key={category} value={category} />
              ))}
            </datalist>
            {categories.isError ? (
              <RefetchFailed
                error={asApiError(categories.error)}
                onRetry={() => {
                  void categories.refetch();
                }}
              />
            ) : null}
            <label className="grid min-w-0 gap-1">
              {t('finance.note')}
              <textarea
                className={fieldClass}
                dir="auto"
                maxLength={500}
                value={draft.note}
                onChange={(event) => {
                  patch({ note: event.currentTarget.value });
                }}
              />
            </label>
            <ReceiptField
              receipt={
                keepExisting && receipt.name === undefined
                  ? {
                      ...receipt,
                      name: t('finance.recordExisting'),
                      choose: (file) => {
                        if (file === undefined) setKeepExisting(false);
                        else receipt.choose(file);
                      },
                    }
                  : receipt
              }
            />
          </fieldset>
        )}
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className={remove ? dangerFilledButtonClass : primaryButtonClass}
            ref={retry}
            aria-busy={busy}
            aria-disabled={busy}
          >
            {t(locked ? 'finance.retry' : remove ? 'finance.recordDelete' : 'finance.save')}
          </button>
          <button
            type="button"
            className={quietButtonClass}
            ref={cancel}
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
