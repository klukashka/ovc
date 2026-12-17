import { type ReactElement, type ReactNode, useCallback, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { linkClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { CheckIcon, Outline } from '../../components/ui/icons.tsx';
import { type BankRefusal, asBankRefusal, basketLimit, ownTaskAddress } from './api.ts';
import { entryOf, useBasket, useBasketActions } from './basket.ts';
import { bankRefusalText, isGone } from './refusals.ts';
import type { BankBookmarks } from './search.ts';
import type { TaskView } from './taskView.ts';

export function CollectActions({
  bookmarks,
  view,
  number,
  leading,
  onGone,
}: {
  readonly bookmarks: BankBookmarks;
  readonly view: TaskView;
  readonly number: number;
  readonly leading?: ReactNode;
  readonly onGone: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const button = useRef<HTMLButtonElement>(null);
  const previousLink = useRef<HTMLAnchorElement>(null);
  const openLink = useCallback((link: HTMLAnchorElement | null): void => {
    if (link === null && previousLink.current === document.activeElement) button.current?.focus();
    previousLink.current = link;
  }, []);
  const basket = useBasket();
  const actions = useBasketActions();
  const limitId = useId();
  const [busy, setBusy] = useState(false);
  const bookmark = view.bank === 'shared' ? bookmarks.states.get(view.id) : undefined;
  const copied = bookmark?.copy ?? null;
  const notice = bookmark?.notice;
  const [problem, setProblem] = useState<string | null>(null);
  const entry = entryOf(basket.data, view.bank, view.id);
  const pressed = entry !== undefined;
  const full = !pressed && (basket.data?.entries.length ?? 0) >= basketLimit;
  const unavailable = busy || bookmark?.busy === true || full;
  const locked = busy || !bookmark || bookmark.busy || bookmark.retry !== null || bookmark.gone;

  useEffect(() => {
    if (bookmark?.gone) onGone();
  }, [bookmark, onGone]);

  function refused(thrown: unknown): void {
    const refusal: BankRefusal = asBankRefusal(thrown);
    if (isGone(refusal)) {
      onGone();
      return;
    }
    setProblem(bankRefusalText(t, refusal));
  }

  async function toggle(): Promise<void> {
    setProblem(null);
    setBusy(true);
    try {
      if (entry === undefined) {
        await actions.add(view.bank, view.id);
      } else {
        await actions.remove(entry.id);
      }
    } catch (thrown: unknown) {
      refused(thrown);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {leading}
      <div className={view.bank === 'shared' ? 'bank-capsule' : 'flex'}>
        {view.bank === 'shared' ? (
          <button
            type="button"
            ref={button}
            aria-busy={bookmark?.busy ?? false}
            aria-disabled={locked}
            aria-pressed={copied !== null}
            aria-label={t('bank.collect.toOwnLabel', { task: number })}
            onClick={(event) => {
              event.currentTarget.focus({ preventScroll: true });
              if (locked) return;
              setProblem(null);
              void bookmarks.toggle(view.id, copied, () =>
                window.confirm(t('bank.collect.confirmRemoval', { task: number })),
              );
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
          aria-busy={busy}
          aria-label={t('bank.collect.toBasketLabel', { task: number })}
          aria-describedby={full ? limitId : undefined}
          onClick={(event) => {
            if (!unavailable) {
              event.currentTarget.focus({ preventScroll: true });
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
        {notice === 'conflict' ? t('bank.sheet.conflict') : null}
        {notice === 'removed' ? t('bank.collect.removed') : null}
        {copied === null || notice !== 'added' ? null : (
          <>
            {t('bank.collect.copied', { task: number })}{' '}
            <Link ref={openLink} to={ownTaskAddress(copied.id)} className={linkClass}>
              {t('bank.collect.open')}
            </Link>
          </>
        )}
      </p>
      {bookmark?.failure && !bookmark.gone ? (
        <p role="alert" className="text-small text-danger">
          {bankRefusalText(t, bookmark.failure)}
          {bookmark.retry ? (
            <button
              type="button"
              className={quietButtonClass}
              onClick={() => {
                button.current?.focus();
                void bookmarks.retry(view.id);
              }}
            >
              {t('load.retry')}
            </button>
          ) : null}
        </p>
      ) : null}
      {problem === null ? null : (
        <p role="alert" className="text-small text-danger">
          {problem}
        </p>
      )}
    </>
  );
}
