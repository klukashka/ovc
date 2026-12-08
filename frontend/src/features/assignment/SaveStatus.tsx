import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { actionClass } from '../../components/ui/Actions.tsx';
import { SaveStateMark } from '../../components/ui/SaveState.tsx';
import { RefreshIcon } from '../../components/ui/icons.tsx';
import type { AutosaveStatus } from './autosave.ts';

export function SaveStatus({
  status,
  onRetry,
}: {
  readonly status: AutosaveStatus;
  readonly onRetry: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const [retrying, setRetrying] = useState(false);
  const sending = status.kind === 'pending' || status.kind === 'saving';
  if (retrying && !sending && status.kind !== 'failed') {
    setRetrying(false);
  }
  const text = sending
    ? t('assignment.save.saving')
    : status.kind === 'saved'
      ? t('assignment.save.saved')
      : status.kind === 'failed'
        ? t('assignment.save.failed')
        : '';
  const kind = sending ? 'saving' : status.kind === 'saved' || status.kind === 'failed' ? status.kind : null;
  return (
    <div className="flex flex-wrap items-center gap-3">
      <SaveStateMark kind={kind} text={text === '' ? null : text} />
      <p role="status" className="sr-only">
        {text}
      </p>
      {status.kind === 'failed' || (retrying && sending) ? (
        <button
          type="button"
          aria-disabled={sending}
          aria-busy={sending}
          onClick={() => {
            if (!sending) {
              setRetrying(true);
              onRetry();
            }
          }}
          aria-label={t('assignment.save.tryNow')}
          className={actionClass}
        >
          <RefreshIcon />
          {t('assignment.save.tryNowShort')}
        </button>
      ) : null}
    </div>
  );
}
