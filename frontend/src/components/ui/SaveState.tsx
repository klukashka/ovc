import type { ReactElement, ReactNode } from 'react';

import { CloudCheckIcon, CloudUpIcon } from './cloudIcons.tsx';
import { WarningIcon } from './icons.tsx';
import { LiveNotice } from './LiveNotice.tsx';
import { StatusPill } from './StatusPill.tsx';

export type SaveStateKind = 'saving' | 'saved' | 'failed';

export function SaveStateMark({
  kind,
  text,
}: {
  readonly kind: SaveStateKind | null;
  readonly text: string | null;
}): ReactElement | null {
  if (kind === null || text === null) {
    return null;
  }
  if (kind === 'failed') {
    return (
      <span aria-hidden="true">
        <StatusPill tone="danger" icon={<WarningIcon />} label={text} />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      data-save-state={kind}
      title={text}
      className={`inline-flex size-6 shrink-0 items-center justify-center ${kind === 'saved' ? 'text-success' : 'text-text-muted'}`}
    >
      {kind === 'saved' ? <CloudCheckIcon size={20} /> : <CloudUpIcon size={20} />}
    </span>
  );
}

export function SaveState({
  kind,
  text,
  retry,
}: {
  readonly kind: SaveStateKind | null;
  readonly text: string | null;
  readonly retry?: ReactNode;
}): ReactElement {
  return (
    <>
      <LiveNotice message={text} visuallyHidden />
      <SaveStateMark kind={kind} text={text} />
      {kind === 'failed' ? retry : null}
    </>
  );
}
