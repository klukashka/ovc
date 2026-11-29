import { type ReactElement, type RefObject, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { ActionMenu } from '../../components/ui/ActionMenu.tsx';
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
  panel,
  controlId,
  buttonRef,
  unavailable,
  onChoose,
}: {
  readonly panel: boolean;
  readonly controlId: string;
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  readonly unavailable: boolean;
  readonly onChoose: (type: Block['type'], opener: HTMLElement | null) => void;
}): ReactElement {
  const { t } = useTranslation();
  const prefix = useId();
  if (!panel) {
    return (
      <ActionMenu
        label={t('builder.addBlock')}
        unavailable={unavailable}
        buttonRef={buttonRef}
        buttonId={controlId}
        align="start"
        items={groups.flatMap((group) =>
          group.types.map((type) => ({
            label: t(`builder.types.${type}`),
            hint: t(`builder.hints.${type}`),
            group: t(`builder.groups.${group.name}`),
            onChoose: (): void => {
              onChoose(type, null);
            },
          })),
        )}
      >
        {t('builder.addBlock')}
      </ActionMenu>
    );
  }
  return (
    <section
      aria-labelledby={controlId}
      className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-3"
    >
      <h2 id={controlId} tabIndex={-1} className="font-serif text-strong outline-none">
        {t('builder.addBlock')}
      </h2>
      {groups.map((group) => (
        <div key={group.name} className="flex flex-col gap-1">
          <h3 className="text-small text-text-muted">{t(`builder.groups.${group.name}`)}</h3>
          {group.types.map((type) => {
            const Icon = icons[type];
            return (
              <button
                key={type}
                type="button"
                aria-labelledby={`${prefix}-${type}-label`}
                aria-describedby={`${prefix}-${type}-hint`}
                aria-disabled={unavailable}
                onClick={(event) => {
                  if (!unavailable) {
                    onChoose(type, event.currentTarget);
                  }
                }}
                className="flex min-h-11 items-start gap-2 rounded-md p-2 text-left hover:bg-hover aria-disabled:opacity-60"
              >
                <span aria-hidden="true" className="flex size-5 shrink-0 items-center justify-center text-icon">
                  <Icon />
                </span>
                <span className="flex min-w-0 flex-col gap-1">
                  <span id={`${prefix}-${type}-label`} className="text-small text-strong">
                    {t(`builder.types.${type}`)}
                  </span>
                  <span id={`${prefix}-${type}-hint`} className="text-small text-text-muted">
                    {t(`builder.hints.${type}`)}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      ))}
    </section>
  );
}
