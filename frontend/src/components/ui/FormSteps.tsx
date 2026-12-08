import { type ReactElement, type ReactNode, useId } from 'react';

import { CheckIcon } from './icons.tsx';

export function FormStepsLayout({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="flex flex-col gap-6 wide:grid wide:grid-cols-[minmax(0,1fr)_var(--container-aside)] wide:items-start wide:gap-8">
      {children}
    </div>
  );
}

export function FormStepList({ children }: { readonly children: ReactNode }): ReactElement {
  return <div className="flex min-w-0 flex-col gap-4">{children}</div>;
}

function StepMark({ number, complete }: { readonly number: number; readonly complete: boolean }): ReactElement {
  return (
    <span
      aria-hidden="true"
      data-step-mark={complete ? 'complete' : 'open'}
      className={
        complete
          ? 'inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent'
          : 'inline-flex size-7 shrink-0 items-center justify-center rounded-full border border-border-strong text-small text-text-muted'
      }
    >
      {complete ? <CheckIcon /> : number}
    </span>
  );
}

export function FormStep({
  number,
  title,
  complete,
  doneText,
  children,
}: {
  readonly number: number;
  readonly title: string;
  readonly complete: boolean;
  readonly doneText: string;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <section
      aria-label={complete ? `${title}${doneText}` : title}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-6 max-tablet:p-4"
    >
      <h2 className="flex items-center gap-3 text-heading">
        <StepMark number={number} complete={complete} />
        <span>
          {title}
          {complete ? <span className="sr-only">{doneText}</span> : null}
        </span>
      </h2>
      {children}
    </section>
  );
}

export function FormSummary({
  heading,
  children,
  actions,
}: {
  readonly heading: string;
  readonly children: ReactNode;
  readonly actions: ReactNode;
}): ReactElement {
  const headingId = useId();
  return (
    <aside
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-4 rounded-lg border border-border bg-surface p-6 max-tablet:p-4 wide:sticky wide:top-6"
    >
      <h2 id={headingId} className="text-heading">
        {heading}
      </h2>
      <dl className="flex flex-col gap-3">{children}</dl>
      {actions}
    </aside>
  );
}

export function FormSummaryRow({
  icon,
  label,
  tone = 'plain',
  children,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly tone?: 'plain' | 'warning';
  readonly children: ReactNode;
}): ReactElement {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="flex items-center gap-2 text-small text-text-muted">
        <span aria-hidden="true" className={tone === 'warning' ? 'text-warning' : 'text-icon'}>
          {icon}
        </span>
        {label}
      </dt>
      <dd
        data-summary-tone={tone}
        className={
          tone === 'warning'
            ? 'min-w-0 ps-6 text-warning [overflow-wrap:anywhere]'
            : 'min-w-0 ps-6 [overflow-wrap:anywhere]'
        }
      >
        {children}
      </dd>
    </div>
  );
}
