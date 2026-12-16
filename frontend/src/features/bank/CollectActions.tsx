import { type ReactElement, type ReactNode, useCallback, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { linkClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { CheckIcon, Outline } from '../../components/ui/icons.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import {
  type BankRefusal,
  removeBookmark,
  asBankRefusal,
  basketLimit,
  copySharedTask,
  ownTaskAddress,
} from './api.ts';
import { entryOf, useBasket, useBasketActions } from './basket.ts';
import { bankRefusalText, isGone } from './refusals.ts';
import type { BookmarkActions } from './search.ts';
import type { TaskView } from './taskView.ts';

export function CollectActions({
  view,
  bookmarks,
  number,
  leading,
  onGone,
}: {
  readonly view: TaskView;
  readonly bookmarks: BookmarkActions;
  readonly number: number;
  readonly leading?: ReactNode;
  readonly onGone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const basket = useBasket();
  const actions = useBasketActions();
  const limitId = useId();
  const bookmarkButton = useRef<HTMLButtonElement>(null);
  const openLink = useCallback((link: HTMLAnchorElement | null): (() => void) | undefined => {
    if (link === null) return undefined;
    return (): void => {
      if (document.activeElement === link) bookmarkButton.current?.focus();
    };
  }, []);
  const [busy, setBusy] = useState<'copy' | 'basket' | null>(null);
  const copied = view.bookmark ?? null;
  const [needsRead, setNeedsRead] = useState(false);
  const [notice, setNotice] = useState<{ readonly added: string } | 'removed' | null>(null);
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

  async function rereadBookmark(): Promise<void> {
    try {
      await bookmarks.reload(view.id);
      setNeedsRead(false);
      setProblem(t('bank.sheet.conflict'));
    } catch (thrown: unknown) {
      setNeedsRead(true);
      refused(thrown);
    }
  }

  async function toggleBookmark(): Promise<void> {
    if (busy !== null) return;
    if (!needsRead && copied !== null && copied.version > 1) {
      if (!window.confirm(t('bank.collect.confirmRemoval', { task: number }))) return;
    }
    setProblem(null);
    setNotice(null);
    setBusy('copy');
    try {
      if (needsRead) {
        await rereadBookmark();
      } else if (copied === null) {
        const task = await copySharedTask(client, view.id);
        bookmarks.update(view.id, { id: task.id, version: task.version });
        setNotice({ added: task.id });
      } else {
        await removeBookmark(client, view.id, copied);
        bookmarks.update(view.id, undefined, copied.id);
        setNotice('removed');
        if (entryOf(basket.data, 'own', copied.id) !== undefined) await actions.reload();
      }
    } catch (thrown: unknown) {
      const status = asBankRefusal(thrown).error.status;
      if (copied !== null && status === 409) {
        await rereadBookmark();
      } else if (copied !== null && status === 404) {
        setProblem(t('bank.collect.stale'));
      } else {
        refused(thrown);
      }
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
    <>
      {leading}
      <div className={view.bank === 'shared' ? 'bank-capsule' : 'flex'}>
        {view.bank === 'shared' ? (
          <button
            ref={bookmarkButton}
            type="button"
            aria-busy={busy === 'copy'}
            aria-disabled={busy !== null}
            aria-pressed={copied !== null}
            aria-label={t('bank.collect.toOwnLabel', { task: number })}
            onClick={() => {
              void toggleBookmark();
            }}
            data-hint={t(copied ? 'bank.collect.removeOwn' : 'bank.collect.toOwn')}
          >
            <Outline size={20}>
              <path d="M4 2h8v12l-4-2.8L4 14Z" fill={copied ? 'currentColor' : 'none'} />
            </Outline>
            <span className="sr-only">{t('bank.collect.toOwn')}</span>
          </button>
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
          data-hint={pressed ? t('bank.collect.removeFromBasket') : t('bank.collect.toBasket')}
          className={
            view.bank === 'own' ? `${quietButtonClass} aria-pressed:bg-accent-soft aria-pressed:text-accent-text` : ''
          }
        >
          {view.bank === 'shared' &&
            (pressed ? (
              <CheckIcon size={20} />
            ) : (
              <Outline size={20}>
                <path d="M2 3h9M2 7h7M2 11h4M12 9v5m-2.5-2.5h5" />
              </Outline>
            ))}
          <span className={view.bank === 'shared' ? 'sr-only' : undefined}>
            {pressed ? t('bank.collect.inBasket') : t('bank.collect.toBasket')}
          </span>
        </button>
        {full ? (
          <span id={limitId} className="sr-only">
            {t('bank.collect.basketFull')}
          </span>
        ) : null}
      </div>
      <p role="status" className="text-small empty:hidden">
        {notice === 'removed' && copied === null ? t('bank.collect.removed') : null}
        {copied === null || notice === null || notice === 'removed' || notice.added !== copied.id ? null : (
          <>
            {t('bank.collect.copied', { task: number })}{' '}
            <Link ref={openLink} to={ownTaskAddress(copied.id)} className={linkClass}>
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
    </>
  );
}
