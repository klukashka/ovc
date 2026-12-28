import { useQueryClient } from '@tanstack/react-query';
import { type ReactElement, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ModalDialog } from '../../../components/ui/Dialog.tsx';
import {
  ActionButton,
  FormActions,
  FormAlert,
  dangerFilledButtonClass,
  quietButtonClass,
} from '../../../components/ui/Form.tsx';
import { useApiClient } from '../../../lib/api/client.ts';
import { useSession } from '../../../lib/api/session.ts';

export function DeleteBoardCopy({
  id,
  title,
  account,
}: {
  readonly id: string;
  readonly title: string;
  readonly account: string;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const session = useSession();
  const epoch = session.currentEpoch();
  const queries = useQueryClient();
  const headingId = useId();
  const descriptionId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const pending = useRef(false);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  function dismiss(): void {
    if (!pending.current) setOpen(false);
  }

  async function remove(): Promise<void> {
    const ownsRequest = (): boolean => {
      const current = session.snapshot();
      return current.kind === 'signedIn' && current.me.id === account && session.currentEpoch() === epoch;
    };
    if (pending.current || !ownsRequest()) return;
    pending.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const { response } = await client.DELETE('/api/v1/library/whiteboards/{id}', { params: { path: { id } } });
      if (!ownsRequest()) return;
      if (response.status !== 204 && response.status !== 404) {
        setFailed(true);
        return;
      }
      setOpen(false);
      queries.removeQueries({ queryKey: ['library', 'whiteboard', account, id], exact: true });
      void queries.invalidateQueries({ queryKey: ['library', 'whiteboards', account], exact: true });
    } catch {
      if (ownsRequest()) setFailed(true);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={quietButtonClass}
        onClick={() => {
          setFailed(false);
          setOpen(true);
        }}
      >
        {t('library.boardDeleteCopy')}
      </button>
      <ModalDialog
        open={open}
        busy={busy}
        labelledBy={headingId}
        describedBy={descriptionId}
        returnFocus={trigger}
        initialFocus={cancel}
        onClose={dismiss}
      >
        <div className="flex flex-col gap-4">
          <h2 id={headingId} className="font-serif text-title">
            {t('library.boardDeleteCopyTitle')}
          </h2>
          <p className="break-words" dir="auto">
            {title}
          </p>
          <p id={descriptionId}>{t('library.boardDeleteCopyBody')}</p>
          {failed ? <FormAlert>{t('library.boardDeleteCopyFailed')}</FormAlert> : null}
          <FormActions>
            <ActionButton ref={cancel} busy={false} unavailable={busy} onClick={dismiss} className={quietButtonClass}>
              {t('library.cancel')}
            </ActionButton>
            <ActionButton busy={busy} onClick={() => void remove()} className={dangerFilledButtonClass}>
              {t('library.boardDeleteCopy')}
            </ActionButton>
          </FormActions>
        </div>
      </ModalDialog>
    </>
  );
}
