import { type ReactElement, type RefObject, useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { ActionMenu, menuButtonClass } from '../../components/ui/ActionMenu.tsx';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  dangerFilledButtonClass,
  linkClass,
  primaryButtonClass,
  quietButtonClass,
} from '../../components/ui/Form.tsx';
import { ArrowDownIcon, ArrowUpIcon, MoreIcon } from '../../components/ui/icons.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useSignedInAccount } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import { type BasketEntry, asBankRefusal, bankAddress } from './api.ts';
import { useBasket, useBasketActions, useForgetDropped } from './basket.ts';
import { ConfirmBankPrompt } from './ConfirmBankPrompt.tsx';
import { bankRefusalText } from './refusals.ts';
import { bankTextLoaders } from './texts.ts';
import { taskView } from './taskView.ts';
import { VariantDialog } from './VariantDialog.tsx';

const draggedEntryType = 'application/x-ovc-basket-entry';

function entryHeadingId(entryId: string): string {
  return `basket-entry-${entryId}`;
}

function entryButtonId(entryId: string, button: 'up' | 'down'): string {
  return `basket-entry-${entryId}-${button}`;
}

function promptOf(entry: BasketEntry): string {
  const view = taskView(entry.task);
  for (const block of view.blocks) {
    if (block.type === 'instruction') {
      return block.text;
    }
    if (block.type !== 'material') {
      return block.prompt;
    }
  }
  return '';
}

function metadataOf(entry: BasketEntry, line: string | null): string {
  const task = entry.task;
  return [line, task.topic.name, task.bank === 'shared' ? task.source_name : task.title]
    .filter((part) => part !== null && part !== '')
    .join(' · ');
}

function Entry({
  entry,
  position,
  count,
  busy,
  onMove,
  onRemove,
  onDragStart,
  onDrop,
}: {
  readonly entry: BasketEntry;
  readonly position: number;
  readonly count: number;
  readonly busy: boolean;
  readonly onMove: (offset: -1 | 1) => void;
  readonly onRemove: () => void;
  readonly onDragStart: () => void;
  readonly onDrop: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const headingId = entryHeadingId(entry.id);
  const line = entry.task.line === null ? null : t('bank.lineNumber', { number: entry.task.line });
  const container = useRef<HTMLElement>(null);
  const latestDrop = useRef(onDrop);
  useEffect(() => {
    latestDrop.current = onDrop;
  });
  useEffect(() => {
    const element = container.current;
    if (element === null) {
      return undefined;
    }
    function carriesEntry(event: DragEvent): boolean {
      return event.dataTransfer?.types.includes(draggedEntryType) === true;
    }
    function dragOver(event: DragEvent): void {
      if (!carriesEntry(event)) {
        return;
      }
      event.preventDefault();
      if (event.dataTransfer !== null) {
        event.dataTransfer.dropEffect = 'move';
      }
    }
    function drop(event: DragEvent): void {
      if (!carriesEntry(event)) {
        return;
      }
      event.preventDefault();
      latestDrop.current();
    }
    element.addEventListener('dragover', dragOver);
    element.addEventListener('drop', drop);
    return (): void => {
      element.removeEventListener('dragover', dragOver);
      element.removeEventListener('drop', drop);
    };
  }, []);
  return (
    <section ref={container} aria-labelledby={headingId} className="flex flex-col gap-2 border-t border-border py-4">
      <div className="flex flex-wrap items-center gap-2">
        <span
          draggable
          aria-hidden="true"
          title={t('bank.basket.drag')}
          data-drag-handle=""
          onDragStart={(event) => {
            event.dataTransfer.effectAllowed = 'move';
            event.dataTransfer.setData(draggedEntryType, entry.id);
            onDragStart();
          }}
          className="inline-flex min-h-11 min-w-11 cursor-grab items-center justify-center text-icon select-none"
        >
          ⠿
        </span>
        <h2 id={headingId} tabIndex={-1} className="grow font-serif text-strong outline-none">
          {t('bank.basket.entry', { position })}
        </h2>
        <div className="flex flex-wrap gap-1">
          <ActionButton
            id={entryButtonId(entry.id, 'up')}
            busy={busy}
            unavailable={position === 1}
            label={t('bank.basket.moveUpLabel', { position })}
            title={t('bank.basket.moveUpLabel', { position })}
            onClick={() => {
              onMove(-1);
            }}
            className={menuButtonClass}
          >
            <ArrowUpIcon />
          </ActionButton>
          <ActionButton
            id={entryButtonId(entry.id, 'down')}
            busy={busy}
            unavailable={position === count}
            label={t('bank.basket.moveDownLabel', { position })}
            title={t('bank.basket.moveDownLabel', { position })}
            onClick={() => {
              onMove(1);
            }}
            className={menuButtonClass}
          >
            <ArrowDownIcon />
          </ActionButton>
          <ActionMenu
            label={t('bank.basket.entryActions', { position })}
            unavailable={busy}
            align="fit"
            items={[{ label: t('bank.basket.remove'), danger: true, onChoose: onRemove }]}
          >
            <MoreIcon />
          </ActionMenu>
        </div>
      </div>
      <p dir="auto" className="text-small break-words text-text-muted">
        {metadataOf(entry, line)}
      </p>
      <div className="line-clamp-2 min-w-0 break-words">
        <Markdown source={promptOf(entry)} />
      </div>
    </section>
  );
}

type FocusPlace =
  { readonly kind: 'element'; readonly id: string } | { readonly kind: 'heading' } | { readonly kind: 'empty' };

interface FocusTarget {
  readonly place: FocusPlace;
  readonly expected: readonly string[];
}

function sameOrder(entries: readonly BasketEntry[], expected: readonly string[]): boolean {
  return entries.length === expected.length && entries.every((entry, index) => entry.id === expected[index]);
}

interface HeaderControls {
  readonly variantOpen: boolean;
  readonly clearing: boolean;
  readonly variantButton: RefObject<HTMLButtonElement | null>;
  readonly menuButton: RefObject<HTMLButtonElement | null>;
  readonly closeVariant: () => void;
  readonly closeClear: () => void;
}

function BasketContent({
  controls,
  busy,
  onBusy,
  onFocusHeading,
}: {
  readonly controls: HeaderControls;
  readonly busy: boolean;
  readonly onBusy: (busy: boolean) => void;
  readonly onFocusHeading: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const basket = useBasket();
  const actions = useBasketActions();
  const forgetDropped = useForgetDropped();
  const [problem, setProblem] = useState<string | null>(null);
  const pendingFocus = useRef<FocusTarget | null>(null);
  const dragged = useRef<string | null>(null);
  const clearCancel = useRef<HTMLButtonElement>(null);
  const clearReturn = useRef<HTMLElement | null>(null);
  const emptyHeading = useRef<HTMLHeadingElement>(null);
  const clearHeadingId = useId();
  const clearTextId = useId();
  const entries = basket.data?.entries;

  const dropped = basket.data?.dropped ?? 0;

  useEffect(() => forgetDropped, [forgetDropped]);

  useEffect(() => {
    if (controls.clearing) {
      clearReturn.current = controls.menuButton.current;
    }
  }, [controls.clearing, controls.menuButton]);

  useEffect(() => {
    const target = pendingFocus.current;
    if (target === null || entries === undefined || !sameOrder(entries, target.expected)) {
      return;
    }
    if (document.querySelector('dialog[open]') !== null) {
      return;
    }
    pendingFocus.current = null;
    const place = target.place;
    if (place.kind === 'element') {
      document.getElementById(place.id)?.focus();
    } else if (place.kind === 'empty') {
      emptyHeading.current?.focus();
    } else {
      onFocusHeading();
    }
  });

  async function run(change: () => Promise<void>, focus: FocusTarget): Promise<void> {
    setProblem(null);
    onBusy(true);
    try {
      await change();
      pendingFocus.current = focus;
    } catch (thrown: unknown) {
      const refusal = asBankRefusal(thrown);
      if (refusal.error.status === 409) {
        setProblem(t('bank.basket.changed'));
        await actions.reload();
      } else {
        setProblem(bankRefusalText(t, refusal));
      }
    } finally {
      onBusy(false);
    }
  }

  function reordered(current: readonly BasketEntry[], from: number, to: number): readonly string[] {
    const ids = current.map((entry) => entry.id);
    const [moved] = ids.splice(from, 1);
    if (moved !== undefined) {
      ids.splice(to, 0, moved);
    }
    return ids;
  }

  const droppedNotice = (
    <p role="status" className="empty:hidden">
      {dropped > 0 ? t('bank.basket.dropped', { count: dropped }) : null}
    </p>
  );

  if (basket.isError) {
    return (
      <LoadFailed
        error={asApiError(basket.error)}
        onRetry={() => {
          void basket.refetch();
        }}
      />
    );
  }
  if (entries === undefined) {
    return (
      <>
        {droppedNotice}
        <DelayedLoading />
      </>
    );
  }

  return (
    <>
      {droppedNotice}
      {problem === null ? null : (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
      {entries.length === 0 ? (
        <div data-empty-state="" className="flex flex-col items-start gap-2">
          <h2 ref={emptyHeading} tabIndex={-1} className="text-heading outline-none">
            {t('bank.basket.empty')}
          </h2>
          <p className="text-text-muted">{t('bank.basket.emptyBody')}</p>
          <Link to={bankAddress('shared')} className={linkClass}>
            {t('bank.basket.openBank')}
          </Link>
        </div>
      ) : (
        <div className="flex flex-col border-b border-border">
          {entries.map((entry, index) => (
            <Entry
              key={entry.id}
              entry={entry}
              position={index + 1}
              count={entries.length}
              busy={busy}
              onMove={(offset) => {
                const order = reordered(entries, index, index + offset);
                void run(() => actions.reorder(order), {
                  place: { kind: 'element', id: entryButtonId(entry.id, offset < 0 ? 'up' : 'down') },
                  expected: order,
                });
              }}
              onRemove={() => {
                const neighbour = entries[index + 1] ?? entries[index - 1];
                void run(() => actions.remove(entry.id), {
                  place:
                    neighbour === undefined
                      ? { kind: 'heading' }
                      : { kind: 'element', id: entryHeadingId(neighbour.id) },
                  expected: entries.filter((candidate) => candidate.id !== entry.id).map((candidate) => candidate.id),
                });
              }}
              onDragStart={() => {
                dragged.current = entry.id;
              }}
              onDrop={() => {
                const from = entries.findIndex((candidate) => candidate.id === dragged.current);
                dragged.current = null;
                if (busy || from === -1 || from === index) {
                  return;
                }
                const moved = entries[from];
                if (moved === undefined) {
                  return;
                }
                const order = reordered(entries, from, index);
                void run(() => actions.reorder(order), {
                  place: { kind: 'element', id: entryHeadingId(moved.id) },
                  expected: order,
                });
              }}
            />
          ))}
        </div>
      )}
      <ModalDialog
        open={controls.clearing}
        busy={busy}
        labelledBy={clearHeadingId}
        describedBy={clearTextId}
        returnFocus={clearReturn}
        initialFocus={clearCancel}
        onClose={controls.closeClear}
      >
        <div className="flex flex-col gap-4">
          <h2 id={clearHeadingId} className="font-serif text-title">
            {t('bank.basket.clearTitle')}
          </h2>
          <p id={clearTextId}>{t('bank.basket.clearBody', { count: entries.length })}</p>
          <FormActions>
            <ActionButton
              busy={busy}
              onClick={() => {
                void run(
                  async () => {
                    await actions.clear();
                    clearReturn.current = null;
                    controls.closeClear();
                  },
                  { place: { kind: 'empty' }, expected: [] },
                );
              }}
              className={dangerFilledButtonClass}
            >
              {t('bank.basket.clearConfirm')}
            </ActionButton>
            <ActionButton ref={clearCancel} busy={false} onClick={controls.closeClear} className={quietButtonClass}>
              {t('bank.basket.cancel')}
            </ActionButton>
          </FormActions>
        </div>
      </ModalDialog>
      <VariantDialog
        open={controls.variantOpen}
        entries={entries}
        returnFocus={controls.variantButton}
        onClose={controls.closeVariant}
      />
    </>
  );
}

function HeaderActions({
  busy,
  variantButton,
  menuButton,
  onVariant,
  onClear,
}: {
  readonly busy: boolean;
  readonly variantButton: RefObject<HTMLButtonElement | null>;
  readonly menuButton: RefObject<HTMLButtonElement | null>;
  readonly onVariant: () => void;
  readonly onClear: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const basket = useBasket();
  const count = basket.data?.entries.length ?? 0;
  return (
    <>
      <ActionButton ref={variantButton} busy={false} onClick={onVariant} className={primaryButtonClass}>
        {t('bank.basket.createVariant')}
      </ActionButton>
      <ActionMenu
        label={t('bank.basket.more')}
        buttonRef={menuButton}
        unavailable={busy || count === 0}
        items={[{ label: t('bank.basket.clear'), danger: true, onChoose: onClear }]}
      >
        <MoreIcon />
      </ActionMenu>
    </>
  );
}

export function BasketPage(): ReactElement {
  const { t } = useTranslation();
  const me = useSignedInAccount();
  const bankTexts = useFeatureTexts('bank', bankTextLoaders);
  const basket = useBasket();
  const [headingRequest, setHeadingRequest] = useState(0);
  const [variantOpen, setVariantOpen] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [busy, setBusy] = useState(false);
  const variantButton = useRef<HTMLButtonElement>(null);
  const menuButton = useRef<HTMLButtonElement>(null);
  const count = basket.data?.entries.length;
  const shown = bankTexts.ready && me.email_verified;
  return (
    <Page
      width="wide"
      focusTitle={headingRequest > 0}
      focusRequest={headingRequest}
      action={
        shown && count !== undefined ? (
          <HeaderActions
            busy={busy}
            variantButton={variantButton}
            menuButton={menuButton}
            onVariant={() => {
              setVariantOpen(true);
            }}
            onClear={() => {
              setClearing(true);
            }}
          />
        ) : undefined
      }
    >
      {bankTexts.ready ? (
        <>
          <Link to={bankAddress('shared')} className={`${linkClass} self-start`}>
            {t('bank.basket.back')}
          </Link>
          {me.email_verified ? (
            <>
              {count === undefined ? null : (
                <p className="text-small text-text-muted">{t('bank.basket.count', { count })}</p>
              )}
              <BasketContent
                controls={{
                  variantOpen,
                  clearing,
                  variantButton,
                  menuButton,
                  closeVariant: () => {
                    setVariantOpen(false);
                  },
                  closeClear: () => {
                    setClearing(false);
                  },
                }}
                busy={busy}
                onBusy={setBusy}
                onFocusHeading={() => {
                  setHeadingRequest((current) => current + 1);
                }}
              />
            </>
          ) : (
            <ConfirmBankPrompt />
          )}
        </>
      ) : bankTexts.failed ? (
        <LoadFailed
          error={asApiError(undefined)}
          onRetry={() => {
            bankTexts.retry();
          }}
        />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
