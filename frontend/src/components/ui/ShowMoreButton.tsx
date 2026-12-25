import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { ChevronDownIcon } from './icons.tsx';

const showMoreClass =
  'inline-flex min-h-11 items-center justify-center gap-2 rounded-action bg-accent-soft px-5 text-strong text-accent-text hover:bg-accent-soft/70 active:bg-accent-soft/50 aria-disabled:opacity-60 [&>svg]:shrink-0';

export interface ShowMoreProgress {
  readonly shown: number;
  readonly total: number;
}

export function ShowMoreButton({
  busy,
  blocked = false,
  progress,
  onMore,
}: {
  readonly busy: boolean;
  readonly blocked?: boolean;
  readonly progress?: ShowMoreProgress;
  readonly onMore: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const refused = busy || blocked;
  return (
    <div className="flex flex-col items-center gap-1.5 self-stretch pt-2">
      {progress === undefined ? null : (
        <p className="tabular text-small text-text-muted">{t('load.shown', { ...progress })}</p>
      )}
      <button
        type="button"
        aria-disabled={refused}
        aria-busy={busy}
        onClick={() => {
          if (!refused) {
            onMore();
          }
        }}
        className={showMoreClass}
      >
        {busy ? (
          <span
            aria-hidden="true"
            className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          />
        ) : (
          <ChevronDownIcon />
        )}
        {t('load.more')}
      </button>
    </div>
  );
}
