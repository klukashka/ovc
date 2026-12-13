import { Fragment, type KeyboardEvent, type ReactElement, type RefObject, useId, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type IconProps,
  AttachIcon,
  CheckIcon,
  DocumentIcon,
  FileKindIcon,
  TaskIcon,
} from '../../components/ui/icons.tsx';
import { Tooltip } from '../../components/ui/Tooltip.tsx';
import type { Block } from './blocks.ts';

const groups = [
  { name: 'materials', types: ['instruction', 'material'] },
  {
    name: 'automatic',
    types: ['single_choice', 'multiple_choice', 'short_text', 'short_number', 'matching', 'ordering', 'cloze', 'table'],
  },
  { name: 'tutor', types: ['long_text', 'file'] },
] as const;

export interface AddBlockBank {
  readonly waitReason: string | null;
  readonly busy: boolean;
  readonly onOpen: () => void;
}

export interface AddBlockCapacity {
  readonly label: string;
  readonly fullHint: string | null;
}

const icons: Readonly<Record<Block['type'], (props: IconProps) => ReactElement>> = {
  instruction: DocumentIcon,
  material: AttachIcon,
  single_choice: CheckIcon,
  multiple_choice: CheckIcon,
  short_text: TaskIcon,
  short_number: TaskIcon,
  matching: TaskIcon,
  ordering: TaskIcon,
  cloze: TaskIcon,
  table: TaskIcon,
  long_text: DocumentIcon,
  file: FileKindIcon,
};

export function AddBlockChoices({
  expanded,
  onExpand,
  after,
  controlId,
  unavailable,
  capacity,
  limitDescriptionId,
  bank,
  bankButton,
  onChoose,
}: {
  readonly expanded: boolean;
  readonly onExpand: (open: boolean) => void;
  readonly after?: number;
  readonly controlId: string;
  readonly unavailable: boolean;
  readonly capacity?: AddBlockCapacity;
  readonly limitDescriptionId?: string | undefined;
  readonly bank?: AddBlockBank | undefined;
  readonly bankButton?: RefObject<HTMLButtonElement | null>;
  readonly onChoose: (type: Block['type'], opener: HTMLElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const prefix = useId();
  const fullHintId = `${controlId}-full`;
  const fullHint = capacity?.fullHint ?? null;
  const description = fullHint === null ? limitDescriptionId : fullHintId;
  const trigger = useRef<HTMLButtonElement>(null);
  const wasExpanded = useRef(expanded);
  useLayoutEffect(() => {
    if (expanded && !wasExpanded.current) {
      trigger.current?.closest('section')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    wasExpanded.current = expanded;
  }, [expanded]);
  const compact = after !== undefined;
  const label = compact ? t('builder.addAfter', { position: after }) : t('builder.addBlock');
  function handleEscape(event: KeyboardEvent<HTMLButtonElement>): void {
    if (expanded && event.key === 'Escape') {
      event.preventDefault();
      onExpand(false);
      trigger.current?.focus();
    }
  }
  return (
    <section aria-labelledby={controlId} className="block-insert">
      <div className="block-insert-line">
        <Tooltip text={label}>
          <button
            ref={trigger}
            onKeyDown={handleEscape}
            id={controlId}
            type="button"
            aria-label={label}
            aria-disabled={unavailable}
            aria-expanded={expanded}
            aria-describedby={description}
            className="block-insert-plus"
            data-between={compact || undefined}
            onClick={() => {
              if (!unavailable) {
                onExpand(!expanded);
              }
            }}
          >
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 20 20" fill="none">
              <path d="M3 10h14M10 3v14" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
            </svg>
          </button>
        </Tooltip>
      </div>
      {capacity === undefined ? null : <span className="text-small text-text-muted">{capacity.label}</span>}
      {fullHint === null ? null : (
        <p id={fullHintId} className="text-small text-text-muted">
          {fullHint}
        </p>
      )}
      {expanded ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-surface p-3">
          {groups.map((group) => (
            <div
              key={group.name}
              role="group"
              aria-labelledby={`${prefix}-${group.name}`}
              className="flex flex-wrap items-center gap-1"
            >
              <span id={`${prefix}-${group.name}`} className="mr-1 w-full text-small text-text-muted tablet:w-auto">
                {t(`builder.groups.${group.name}`)}
              </span>
              {group.types.map((type) => {
                const Icon = icons[type];
                const hint = t(`builder.hints.${type}`);
                return (
                  <Fragment key={type}>
                    <button
                      type="button"
                      title={hint}
                      onKeyDown={handleEscape}
                      aria-labelledby={`${prefix}-${type}-label`}
                      aria-describedby={
                        description === undefined ? `${prefix}-${type}-hint` : `${prefix}-${type}-hint ${description}`
                      }
                      aria-disabled={unavailable}
                      onClick={() => {
                        if (!unavailable) {
                          onExpand(false);
                          onChoose(type, trigger.current);
                        }
                      }}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border px-2.5 text-small text-text hover:bg-hover aria-disabled:opacity-60 desktop:pointer-fine:min-h-9"
                    >
                      <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center text-icon">
                        <Icon />
                      </span>
                      <span id={`${prefix}-${type}-label`}>{t(`builder.types.${type}`)}</span>
                    </button>
                    <span id={`${prefix}-${type}-hint`} hidden>
                      {hint}
                    </span>
                  </Fragment>
                );
              })}
            </div>
          ))}
          {bank === undefined ? null : (
            <BankEntry
              bank={bank}
              buttonRef={bankButton}
              onKeyDown={handleEscape}
              unavailable={unavailable}
              prefix={prefix}
              fullHintId={fullHint === null ? null : fullHintId}
            />
          )}
        </div>
      ) : null}
    </section>
  );
}

function BankEntry({
  bank,
  buttonRef,
  onKeyDown,
  unavailable,
  prefix,
  fullHintId,
}: {
  readonly bank: AddBlockBank;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => void;
  readonly buttonRef: RefObject<HTMLButtonElement | null> | undefined;
  readonly unavailable: boolean;
  readonly prefix: string;
  readonly fullHintId: string | null;
}): ReactElement {
  const { t } = useTranslation();
  const refused = unavailable || bank.busy || bank.waitReason !== null;
  const hint = t('builder.fromBankHint');
  const described = [`${prefix}-bank-hint`, fullHintId, bank.waitReason === null ? null : `${prefix}-bank-wait`]
    .filter((id) => id !== null)
    .join(' ');
  return (
    <div role="group" aria-labelledby={`${prefix}-bank`} className="flex flex-wrap items-center gap-1">
      <span id={`${prefix}-bank`} className="mr-1 w-full text-small text-text-muted tablet:w-auto">
        {t('builder.groups.bank')}
      </span>
      <button
        ref={buttonRef}
        onKeyDown={onKeyDown}
        type="button"
        title={bank.waitReason ?? hint}
        aria-describedby={described}
        aria-disabled={refused}
        aria-busy={bank.busy}
        onClick={() => {
          if (!refused) {
            bank.onOpen();
          }
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-border px-2.5 text-small text-text hover:bg-hover aria-disabled:opacity-60 desktop:pointer-fine:min-h-9"
      >
        <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center text-icon">
          <TaskIcon />
        </span>
        {t('builder.fromBank')}
      </button>
      <span id={`${prefix}-bank-hint`} hidden>
        {hint}
      </span>
      {bank.waitReason === null ? null : (
        <span id={`${prefix}-bank-wait`} className="text-small text-text-muted">
          {bank.waitReason}
        </span>
      )}
    </div>
  );
}
