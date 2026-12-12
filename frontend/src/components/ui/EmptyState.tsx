import type { ReactElement, ReactNode } from 'react';

export function EmptyState({
  title,
  level = 2,
  sentence,
  muted = false,
  children,
}: {
  readonly title: string;
  readonly level?: 2 | 3;
  readonly sentence: string;
  readonly muted?: boolean;
  readonly children?: ReactNode;
}): ReactElement {
  const Heading = level === 2 ? 'h2' : 'h3';
  return (
    <div data-empty-state="" className="flex flex-col items-start gap-2">
      <Heading className="text-heading">{title}</Heading>
      <p className={muted ? 'text-text-muted' : undefined}>{sentence}</p>
      {children === undefined ? null : <div className="flex flex-wrap items-center gap-3">{children}</div>}
    </div>
  );
}
