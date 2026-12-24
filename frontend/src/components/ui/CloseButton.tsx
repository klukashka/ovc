import type { ReactElement, Ref } from 'react';

import { ActionButton } from './Form.tsx';
import { CrossIcon } from './icons.tsx';

const closeButtonClass =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-danger text-danger hover:bg-danger/10 active:bg-danger/20 aria-disabled:opacity-60 dark:border-2 dark:*:stroke-2';

export function CloseButton({
  label,
  busy = false,
  unavailable = false,
  onClick,
  ref,
}: {
  readonly label: string;
  readonly busy?: boolean;
  readonly unavailable?: boolean;
  readonly onClick: () => void;
  readonly ref?: Ref<HTMLButtonElement>;
}): ReactElement {
  return (
    <ActionButton
      hint
      ref={ref ?? null}
      busy={busy}
      unavailable={unavailable}
      label={label}
      onClick={onClick}
      className={closeButtonClass}
    >
      <CrossIcon size={18} />
    </ActionButton>
  );
}
