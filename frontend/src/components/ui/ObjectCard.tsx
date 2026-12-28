import type { ReactElement, ReactNode } from 'react';
import { Link, type To } from 'react-router';

import { ChevronRightIcon } from './icons.tsx';

export function ObjectCard({
  id,
  to,
  title,
  state,
  children,
  action,
}: {
  readonly id: string;
  readonly to: To;
  readonly title: string;
  readonly state?: unknown;
  readonly children?: ReactNode;
  readonly action?: ReactNode;
}): ReactElement {
  return (
    <li
      data-row={id}
      className="relative isolate flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border border-border bg-surface px-4 py-3 hover:bg-hover focus-within:border-accent"
    >
      <div className="flex min-w-0 grow basis-48 flex-col gap-1">
        <Link
          to={to}
          state={state}
          data-row-link=""
          dir="auto"
          className="w-fit max-w-full break-words font-medium text-text after:absolute after:inset-0 after:rounded-lg after:content-['']"
        >
          {title}
        </Link>
        {children}
      </div>
      {action === undefined ? (
        <span className="shrink-0 text-icon" aria-hidden="true">
          <ChevronRightIcon size={18} />
        </span>
      ) : (
        <div className="relative z-10 shrink-0">{action}</div>
      )}
    </li>
  );
}
