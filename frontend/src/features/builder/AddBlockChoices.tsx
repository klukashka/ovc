import { Fragment, type ReactElement, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type IconProps,
  AttachIcon,
  CheckIcon,
  DocumentIcon,
  FileKindIcon,
  TaskIcon,
} from '../../components/ui/icons.tsx';
import type { Block } from './blocks.ts';

const groups = [
  { name: 'materials', types: ['instruction', 'material'] },
  { name: 'automatic', types: ['single_choice', 'multiple_choice', 'short_text', 'short_number'] },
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
  long_text: DocumentIcon,
  file: FileKindIcon,
};

export function AddBlockChoices({
  barRef,
  controlId,
  unavailable,
  capacity,
  bank,
  bankButton,
  onChoose,
}: {
  readonly barRef?: RefObject<HTMLElement | null>;
  readonly controlId: string;
  readonly unavailable: boolean;
  readonly capacity?: AddBlockCapacity;
  readonly bank?: AddBlockBank | undefined;
  readonly bankButton?: RefObject<HTMLButtonElement | null>;
  readonly onChoose: (type: Block['type'], opener: HTMLElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const prefix = useId();
  const fullHintId = `${prefix}-full`;
  const fullHint = capacity?.fullHint ?? null;
  return (
    <section
      ref={barRef}
      aria-labelledby={controlId}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-border-strong bg-surface p-3 desktop:sticky desktop:bottom-3 desktop:z-10"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id={controlId} tabIndex={-1} className="text-small text-strong outline-none">
          {t('builder.addBlock')}
        </h2>
        {capacity === undefined ? null : <span className="text-small text-text-muted">{capacity.label}</span>}
      </div>
      {fullHint === null ? null : (
        <p id={fullHintId} className="text-small text-text-muted">
          {fullHint}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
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
                    aria-labelledby={`${prefix}-${type}-label`}
                    aria-describedby={
                      fullHint === null ? `${prefix}-${type}-hint` : `${prefix}-${type}-hint ${fullHintId}`
                    }
                    aria-disabled={unavailable}
                    onClick={(event) => {
                      if (!unavailable) {
                        onChoose(type, event.currentTarget);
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
            unavailable={unavailable}
            prefix={prefix}
            fullHintId={fullHint === null ? null : fullHintId}
          />
        )}
      </div>
    </section>
  );
}

function BankEntry({
  bank,
  buttonRef,
  unavailable,
  prefix,
  fullHintId,
}: {
  readonly bank: AddBlockBank;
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
