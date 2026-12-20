import { type ReactElement, type RefObject, useEffect, useId, useRef } from 'react';
import { useTranslation } from 'react-i18next';

import { type ActionState, done, refusedBy, useAction } from '../../components/ui/action.ts';
import { ModalDialog } from '../../components/ui/Dialog.tsx';
import { ActionButton, FormActions, dangerFilledButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { Refusal } from '../../components/ui/Refusal.tsx';
import { useApiClient } from '../../lib/api/client.ts';

export function RemoveMark({
  id,
  vanished,
  returnFocus,
  onClose,
}: {
  readonly id: string;
  readonly vanished: boolean;
  readonly returnFocus: RefObject<HTMLElement | null>;
  readonly onClose: (outcome: 'deleted' | 'changed' | 'cancel') => void;
}): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const title = useId();
  const description = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  const action = useAction((state) => {
    if (state.kind === 'done') onClose('deleted');
    if (state.kind === 'refused' && (state.error.status === 404 || state.error.status === 409)) onClose('changed');
  });
  useEffect(() => {
    if (vanished && !action.busy) onClose('changed');
  }, [vanished, action.busy, onClose]);
  function remove(): void {
    action.run(async (): Promise<ActionState> => {
      const { response, error } = await client.DELETE('/api/v1/me/finance/marks/{id}', { params: { path: { id } } });
      return response.ok ? done : refusedBy(response, error);
    });
  }
  return (
    <ModalDialog
      open
      busy={action.busy}
      labelledBy={title}
      describedBy={description}
      initialFocus={cancel}
      returnFocus={returnFocus}
      onClose={() => {
        onClose('cancel');
      }}
    >
      <div className="grid gap-4">
        <h2 id={title} className="text-heading">
          {t('payments.confirm')}
        </h2>
        <p id={description}>{t('payments.consequence')}</p>
        <Refusal state={action.state} />
        <FormActions>
          <ActionButton busy={action.busy} unavailable={vanished} onClick={remove} className={dangerFilledButtonClass}>
            {t('payments.delete')}
          </ActionButton>
          <ActionButton
            ref={cancel}
            busy={false}
            unavailable={action.busy}
            className={quietButtonClass}
            onClick={() => {
              onClose('cancel');
            }}
          >
            {t('payments.cancel')}
          </ActionButton>
        </FormActions>
      </div>
    </ModalDialog>
  );
}
