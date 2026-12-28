import type { MouseEvent, ReactElement } from 'react';
import { Link } from 'react-router';

import { ArrowLeftIcon } from './icons.tsx';
import { Tooltip } from './Tooltip.tsx';

export const backButtonClass =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-icon hover:bg-hover hover:text-text active:bg-border';

function leaveInstead(onLeave: () => void): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    event.preventDefault();
    onLeave();
  };
}

export function BackButton({
  to,
  label,
  state,
  onLeave,
}: {
  readonly to: string;
  readonly label: string;
  readonly state?: unknown;
  readonly onLeave?: () => void;
}): ReactElement {
  return (
    <Tooltip text={label}>
      <Link
        to={to}
        state={state}
        aria-label={label}
        data-back-button=""
        className={backButtonClass}
        onClick={onLeave === undefined ? undefined : leaveInstead(onLeave)}
      >
        <ArrowLeftIcon size={20} />
      </Link>
    </Tooltip>
  );
}
