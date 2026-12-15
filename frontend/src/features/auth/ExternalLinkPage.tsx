import { type ReactElement, type SyntheticEvent, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { Page } from '../../components/ui/Page.tsx';
import { FormAlert, SubmitButton, TextField, actionClass, stringField } from '../../components/ui/Form.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { useSessionState } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import russianConsent from '../../legal/ru/consent.md?raw';
import { parseLegalDocument } from '../../legal/document.ts';
import { ConsentField } from './SignUpPages.tsx';
import { accountPageTextLoaders } from './accountPageTexts.ts';

export function ExternalLinkPage(): ReactElement | null {
  const { t } = useTranslation();
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  const client = useApiClient();
  const session = useSessionState();
  const [status, setStatus] = useState<'ready' | 'busy' | 'failed' | 'done'>('ready');
  if (session.kind !== 'signedIn' || !texts.ready) return null;
  function submit(e: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const password = stringField(form, 'password');
    const document = parseLegalDocument(russianConsent);
    const consent =
      form.has('consent') && document.kind === 'parsed' ? { consent_version: document.document.metadata.version } : {};
    setStatus('busy');
    void client.POST('/api/v1/auth/external/link', { body: { password, ...consent } }).then(
      (r) => {
        setStatus(r.response.ok ? 'done' : 'failed');
      },
      () => {
        setStatus('failed');
      },
    );
  }
  return (
    <Page width="reading">
      {status === 'done' ? (
        <p role="status">{t('accountPages.external.done')}</p>
      ) : (
        <form onSubmit={submit} className="flex max-w-sm flex-col gap-3">
          <p>{t('accountPages.external.confirm', { email: session.me.email })}</p>
          {status === 'failed' ? <FormAlert>{t('accountPages.external.linkFailed')}</FormAlert> : null}
          <TextField label={t('signIn.password')} type="password" autoComplete="current-password" name="password" />
          {session.me.external_consent_current ? null : <ConsentField error={undefined} />}
          <SubmitButton busy={status === 'busy'}>{t('accountPages.external.link')}</SubmitButton>
        </form>
      )}
      <Link className={actionClass} to="/settings/account">
        {t('accountPages.external.back')}
      </Link>
    </Page>
  );
}
