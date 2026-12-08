import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { useApiClient } from '../../lib/api/client.ts';
import { done, refusedBy, useAction } from '../ui/action.ts';
import { actionClass } from '../ui/Actions.tsx';
import { ActionButton, FormNotice } from '../ui/Form.tsx';
import { SendIcon } from '../ui/icons.tsx';
import { Refusal } from '../ui/Refusal.tsx';

export function StudentConfirmation({ email }: { readonly email: string }): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const action = useAction();

  function resend(): void {
    action.run(async () => {
      const { error, response } = await client.POST('/api/v1/auth/verify-email/resend', { body: {} });
      return response.ok ? done : refusedBy(response, error);
    });
  }

  return (
    <>
      <p>{t('frame.studentConfirmationBody', { email })}</p>
      <ActionButton busy={action.busy} onClick={resend} label={t('frame.resendConfirmation')} className={actionClass}>
        <SendIcon />
        {t('frame.resendConfirmationShort')}
      </ActionButton>
      {action.state.kind === 'done' ? <FormNotice takeFocus>{t('checkEmail.sent')}</FormNotice> : null}
      <Refusal state={action.state} />
    </>
  );
}
