import type { ReactElement, Ref } from 'react';

import { ActionButton } from './Form.tsx';
import { CrossIcon } from './icons.tsx';

const closeButtonClass =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-icon hover:bg-hover hover:text-text active:bg-border aria-disabled:opacity-60';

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
