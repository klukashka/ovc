import type { ReactElement, ReactNode } from 'react';

import { backButtonClass } from './BackButton.tsx';
import { CrossIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

export const actionClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-md border border-border-strong px-3 text-strong text-text hover:bg-hover active:bg-border aria-disabled:opacity-60 [&>svg]:shrink-0 [&>svg]:text-icon';

export const folderStepClass =
  'inline-flex min-h-11 min-w-0 items-center gap-1.5 rounded-md px-2 text-start text-small text-accent-text hover:bg-hover [&>svg]:shrink-0 [&>svg]:text-icon';

export function IconButton({
  id,
  label,
  icon,
  marker,
  onClick,
}: {
  readonly id?: string;
  readonly label: string;
  readonly icon: ReactNode;
  readonly marker?: string;
  readonly onClick: () => void;
}): ReactElement {
  return (
    <Tooltip text={label}>
      <button
        id={id}
        type="button"
        aria-label={label}
        data-action={marker}
        onClick={onClick}
        className={backButtonClass}
      >
        {icon}
      </button>
    </Tooltip>
  );
}

export function CountBadge({ count }: { readonly count: number | null }): ReactElement | null {
  if (count === null || count === 0) {
    return null;
  }
  return (
    <span
      aria-hidden="true"
      data-count-badge=""
      className="inline-flex h-5.5 min-w-5.5 items-center justify-center rounded-full bg-accent px-1.5 text-small font-semibold text-on-accent"
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function FilterChip({
  label,
  removeLabel,
  onRemove,
}: {
  readonly label: string;
  readonly removeLabel: string;
  readonly onRemove: () => void;
}): ReactElement {
  return (
    <span className="inline-flex min-h-11 max-w-full items-center rounded-full bg-accent-soft ps-3.5 text-small font-medium text-text">
      <bdi dir="auto" className="min-w-0 [overflow-wrap:anywhere]">
        {label}
      </bdi>
      <button
        type="button"
        aria-label={removeLabel}
        data-chip-remove=""
        onClick={onRemove}
        className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-icon hover:bg-hover hover:text-text"
      >
        <CrossIcon size={16} />
      </button>
    </span>
  );
}
