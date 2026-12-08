import { type ReactElement, type ReactNode, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ActionButton, linkClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { type BankRefusal, asBankRefusal, basketLimit, copySharedTask, ownTaskAddress } from './api.ts';
import { entryOf, useBasket, useBasketActions } from './basket.ts';
import { bankRefusalText, isGone } from './refusals.ts';
import type { TaskView } from './taskView.ts';

const pressedClass =
  'inline-flex min-h-11 items-center justify-center rounded-md border border-accent bg-accent-soft px-4 text-button text-accent-text hover:bg-hover aria-disabled:opacity-60';

interface Copied {
  readonly id: string;
}

export function CollectActions({
  view,
  number,
  leading,
  onGone,
}: {
  readonly view: TaskView;
  readonly number: number;
  readonly leading?: ReactNode;
  readonly onGone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const basket = useBasket();
  const actions = useBasketActions();
  const limitId = useId();
  const [busy, setBusy] = useState<'copy' | 'basket' | null>(null);
  const [copied, setCopied] = useState<Copied | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const entry = entryOf(basket.data, view.bank, view.id);
  const pressed = entry !== undefined;
  const full = !pressed && (basket.data?.entries.length ?? 0) >= basketLimit;
  const unavailable = busy !== null || full;

  function refused(thrown: unknown): void {
    const refusal: BankRefusal = asBankRefusal(thrown);
    if (isGone(refusal)) {
      onGone();
      return;
    }
    setProblem(bankRefusalText(t, refusal));
  }

  async function copy(): Promise<void> {
    setProblem(null);
    setCopied(null);
    setBusy('copy');
    try {
      const task = await copySharedTask(client, view.id);
      setCopied({ id: task.id });
    } catch (thrown: unknown) {
      refused(thrown);
    } finally {
      setBusy(null);
    }
  }

  async function toggle(): Promise<void> {
    setProblem(null);
    setBusy('basket');
    try {
      if (entry === undefined) {
        await actions.add(view.bank, view.id);
      } else {
        await actions.remove(entry.id);
      }
    } catch (thrown: unknown) {
      refused(thrown);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col items-end gap-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {leading}
        {view.bank === 'shared' ? (
          <ActionButton
            busy={busy === 'copy'}
            label={t('bank.collect.toOwnLabel', { task: number })}
            onClick={() => {
              void copy();
            }}
            className={quietButtonClass}
          >
            {t('bank.collect.toOwn')}
          </ActionButton>
        ) : null}
        <button
          type="button"
          aria-pressed={pressed}
          aria-disabled={unavailable}
          aria-busy={busy === 'basket'}
          aria-label={t('bank.collect.toBasketLabel', { task: number })}
          aria-describedby={full ? limitId : undefined}
          onClick={() => {
            if (!unavailable) {
              void toggle();
            }
          }}
          className={pressed ? pressedClass : quietButtonClass}
        >
          {pressed ? t('bank.collect.inBasket') : t('bank.collect.toBasket')}
        </button>
        {full ? (
          <span id={limitId} className="sr-only">
            {t('bank.collect.basketFull')}
          </span>
        ) : null}
      </div>
      <p role="status" className="text-small empty:hidden">
        {copied === null ? null : (
          <>
            {t('bank.collect.copied', { task: number })}{' '}
            <Link to={ownTaskAddress(copied.id)} className={linkClass}>
              {t('bank.collect.open')}
            </Link>
          </>
        )}
      </p>
      {problem === null ? null : (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
