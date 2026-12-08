import type { ReactElement, ReactNode } from 'react';

export type PillTone = 'success' | 'warning' | 'muted' | 'danger' | 'info' | 'live';

const pillTone: Readonly<Record<PillTone, string>> = {
  success: 'border-success text-success',
  warning: 'border-warning text-warning',
  muted: 'border-border-strong text-text-muted',
  danger: 'border-danger text-danger',
  info: 'border-info text-info',
  live: 'border-live text-live',
};

export function StatusPill({
  tone,
  icon,
  label,
  description,
}: {
  readonly tone: PillTone;
  readonly icon: ReactNode;
  readonly label: string;
  readonly description?: string;
}): ReactElement {
  return (
    <span
      data-status-pill={tone}
      title={description}
      className={`inline-flex h-6.5 w-fit shrink-0 items-center gap-1.5 rounded-full border px-2.5 text-small whitespace-nowrap ${pillTone[tone]}`}
    >
      <span aria-hidden="true" className="inline-flex [&>svg]:size-3.5">
        {icon}
      </span>
      {description === undefined ? (
        label
      ) : (
        <>
          <span aria-hidden="true">{label}</span>
          <span className="sr-only">{description}</span>
        </>
      )}
    </span>
  );
}
