import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { done, refusedBy, useAction } from '../../components/ui/action.ts';
import { ActionButton, retryMinutes } from '../../components/ui/Form.tsx';
import { CheckIcon, SendIcon } from '../../components/ui/icons.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { Refusal } from '../../components/ui/Refusal.tsx';
import { useCooldown } from '../../components/ui/useCooldown.ts';
import { useApiClient } from '../../lib/api/client.ts';

export function TutorConfirmation({ email }: { readonly email: string }): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const [remaining, restart] = useCooldown(0);
  const action = useAction((result) => {
    if (result.kind === 'done') restart(60);
    if (result.kind === 'refused' && result.retryAfter !== null) restart(result.retryAfter);
  });
  function resend(): void {
    if (remaining > 0) return;
    action.run(async () => {
      const { response, error } = await client.POST('/api/v1/auth/verify-email/resend', { body: {} });
      return response.ok ? done : refusedBy(response, error);
    });
  }
  const sent = action.state.kind === 'done' && remaining > 0;
  return (
    <section
      aria-label={t('frame.confirmationLabel')}
      className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-accent-soft p-5"
    >
      <span aria-hidden="true" className="hidden text-accent-text tablet:block">
        <SendIcon />
      </span>
      <div className="min-w-0 flex-auto space-y-1 tablet:flex-1">
        <h2 className="text-heading">{t('firstRun.verifyHeading')}</h2>
        <p className="text-small [overflow-wrap:anywhere]">{t('firstRun.verifyBody', { email })}</p>
        <p className="text-small text-text-muted">{t('firstRun.verifyHint')}</p>
      </div>
      <div className="flex w-full min-w-0 flex-col items-center gap-1 tablet:w-auto">
        <ActionButton
          busy={action.busy}
          unavailable={remaining > 0}
          onClick={resend}
          className={`inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border px-4 text-small font-medium transition-colors ${sent ? 'cursor-default border-transparent text-accent-text' : action.busy || remaining > 0 ? 'cursor-default border-border text-text-muted' : 'border-border-strong hover:border-accent hover:bg-hover hover:text-accent-text active:bg-accent-soft'}`}
        >
          {sent ? (
            <>
              <CheckIcon />
              {t('checkEmail.sent')}
            </>
          ) : (
            t('checkEmail.resend')
          )}
        </ActionButton>
        <LiveNotice visuallyHidden message={sent ? t('checkEmail.sent') : null} />
        {remaining > 0 ? (
          <p className="text-small text-text-muted">
            {remaining > 60
              ? t('checkEmail.availableInMinutes', { minutes: retryMinutes(remaining) })
              : t('checkEmail.availableInSeconds', { seconds: remaining })}
          </p>
        ) : null}
      </div>
      <Refusal state={action.state} />
    </section>
  );
}
