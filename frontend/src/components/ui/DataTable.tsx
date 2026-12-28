import type { ReactElement, ReactNode, RefObject } from 'react';

import './object-table.css';

export interface TableColumn {
  readonly key: string;
  readonly label: string;
  readonly secondary?: boolean;
  readonly visuallyHidden?: boolean;
  readonly width?: string;
  readonly wideWidth?: string;
}

export const rowLinkAttribute = 'data-row-link';

export const rowLinkSelector = `[${rowLinkAttribute}]`;

export const tableRowClass = 'border-t border-border align-middle hover:bg-surface';

export const primaryCellClass = 'px-2 py-3 text-left font-normal [overflow-wrap:anywhere]';

export const cellClass = 'px-2 py-3 [overflow-wrap:anywhere]';

export const secondaryCellClass = 'hidden px-2 py-3 tablet:table-cell [overflow-wrap:anywhere]';

export const narrowOnlyClass = 'tablet:hidden';

export const endCellClass = 'px-2 py-3 text-right [overflow-wrap:anywhere]';

export const rowLinkClass =
  'rounded-sm font-medium text-text underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent max-desktop:inline-block max-desktop:min-h-11 max-desktop:py-2.5';

function headerClass(column: TableColumn): string {
  const base = `px-2 pb-2 text-left text-label break-words text-text-muted ${column.width ?? ''} ${column.wideWidth ?? ''}`;
  return column.secondary === true ? `${base} hidden tablet:table-cell` : base;
}

export function DataTable({
  label,
  columns,
  bodyRef,
  busy = false,
  cards = false,
  children,
}: {
  readonly label: string;
  readonly columns: readonly TableColumn[];
  readonly bodyRef?: RefObject<HTMLTableSectionElement | null>;
  readonly busy?: boolean;
  readonly cards?: boolean;
  readonly children: ReactNode;
}): ReactElement {
  const table = (
    <table
      aria-label={label}
      aria-busy={busy}
      data-card-table={cards ? '' : undefined}
      className={cards ? 'w-full table-fixed' : 'w-full table-fixed border-collapse border-b border-border'}
    >
      <thead>
        <tr>
          {columns.map((column) => (
            <th key={column.key} scope="col" className={headerClass(column)}>
              {column.visuallyHidden === true ? <span className="sr-only">{column.label}</span> : column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody ref={bodyRef}>{children}</tbody>
    </table>
  );
  return columns.some((column) => column.wideWidth !== undefined) ? (
    <div data-wide-table="" className="@container w-full min-w-0">
      {table}
    </div>
  ) : (
    table
  );
}
