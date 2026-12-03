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
  onChoose,
}: {
  readonly barRef?: RefObject<HTMLElement | null>;
  readonly controlId: string;
  readonly unavailable: boolean;
  readonly onChoose: (type: Block['type'], opener: HTMLElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const prefix = useId();
  return (
    <section
      ref={barRef}
      aria-labelledby={controlId}
      className="flex min-w-0 flex-col gap-2 rounded-lg border border-border-strong bg-surface p-3 desktop:sticky desktop:bottom-3 desktop:z-10"
    >
      <h2 id={controlId} tabIndex={-1} className="text-small text-strong outline-none">
        {t('builder.addBlock')}
      </h2>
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
                    aria-describedby={`${prefix}-${type}-hint`}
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
      </div>
    </section>
  );
}
