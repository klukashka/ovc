import type { MouseEvent, ReactElement, ReactNode } from 'react';
import { Link } from 'react-router';

import { ArrowLeftIcon } from './icons.tsx';

const backLinkClass = 'inline-flex min-h-11 items-center gap-2 rounded-sm text-text-muted hover:text-text';

function leaveInstead(onLeave: () => void): (event: MouseEvent<HTMLAnchorElement>) => void {
  return (event) => {
    event.preventDefault();
    onLeave();
  };
}

export function BackLink({
  to,
  onLeave,
  children,
}: {
  readonly to: string;
  readonly onLeave?: () => void;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <Link to={to} className={backLinkClass} onClick={onLeave === undefined ? undefined : leaveInstead(onLeave)}>
      <ArrowLeftIcon />
      <span>{children}</span>
    </Link>
  );
}
