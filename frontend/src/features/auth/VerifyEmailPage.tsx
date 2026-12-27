import { type ReactElement, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import {
  FormAlert,
  FormNotice,
  SubmitButton,
  TextField,
  errorMessage,
  fieldMessage,
  phoneFullWidthClass,
  primaryButtonClass,
  stringField,
} from '../../components/ui/Form.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { ChevronRightIcon, DoorIcon } from '../../components/ui/icons.tsx';
import { LiveNotice } from '../../components/ui/LiveNotice.tsx';
import { TextsLoadingPage } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { type ApiError, apiErrorFrom, asApiError, createApiClient } from '../../lib/api/client.ts';
import type { components } from '../../lib/api/schema.ts';
import { type SessionState, useSession, useSessionState } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { reclaimAddress, signInAddress } from '../../routes/access.ts';
import { Redirect } from '../../routes/effectNavigation.ts';
import { accountPageTextLoaders } from './accountPageTexts.ts';
import { CheckEmail } from './CheckEmail.tsx';
import { useAddressToken } from './AddressToken.tsx';

type EmailConfirmed = components['schemas']['EmailConfirmed'];

type Confirmation =
  | { readonly kind: 'waiting' }
  | { readonly kind: 'confirming' }
  | { readonly kind: 'needsPassword'; readonly error: ApiError | null }
  | { readonly kind: 'confirmed'; readonly outcome: EmailConfirmed['outcome'] }
  | { readonly kind: 'invalid' }
  | { readonly kind: 'signOutFailed' }
  | { readonly kind: 'failed'; readonly error: ApiError };

function settled(state: SessionState): boolean {
  return state.kind === 'signedIn' || state.kind === 'signedOut';
}

function confirmationOf(refusal: ApiError, sentPassword: boolean): Confirmation {
  if (refusal.code === 'token_invalid' || refusal.fieldCode('token') !== undefined) {
    return { kind: 'invalid' };
  }
  if (refusal.code === 'validation_failed' && refusal.fieldCode('new_password') !== undefined) {
    return { kind: 'needsPassword', error: sentPassword ? refusal : null };
  }
  return { kind: 'failed', error: refusal };
}

function NoToken({ state }: { readonly state: SessionState }): ReactElement {
  const { t } = useTranslation();
  if (state.kind === 'signedIn' && state.me.state === 'unverified') {
    return (
      <Page width="reading" title="page.checkEmail">
        <CheckEmail email={state.me.email} audience={{ kind: 'signedIn' }} />
      </Page>
    );
  }
  if (state.kind === 'signedIn') {
    return (
      <Page width="reading">
        <p>{t('accountPages.verifyEmail.alreadyConfirmed')}</p>
        <p className={phoneFullWidthClass}>
          <Link to="/" className={actionClass}>
            <ChevronRightIcon />
            {t('accountPages.verifyEmail.continue')}
          </Link>
        </p>
      </Page>
    );
  }
  return (
    <Page width="reading">
      <p>{t('accountPages.verifyEmail.openLinkAgain')}</p>
      <p className={phoneFullWidthClass}>
        <Link to={signInAddress} className={actionClass}>
          <DoorIcon />
          {t('accountPages.verifyEmail.signIn')}
        </Link>
      </p>
    </Page>
  );
}

export function VerifyEmailPage(): ReactElement {
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <EmailConfirmation />;
}

function EmailConfirmation(): ReactElement {
  const { t } = useTranslation();
  const token = useAddressToken();
  const session = useSession();
  const client = createApiClient(location.origin, session.cookieBoundFetch);
  const sessionState = useSessionState();
  const [confirmation, setConfirmation] = useState<Confirmation>({ kind: 'waiting' });
  const sent = useRef(false);

  async function confirm(value: string, newPassword: string | null): Promise<void> {
    setConfirmation({ kind: 'confirming' });
    if (newPassword !== null && session.snapshot().kind === 'signedIn') {
      const signedOut = await session.signOut().then(
        () => true,
        () => false,
      );
      if (!signedOut) {
        setConfirmation({ kind: 'signOutFailed' });
        return;
      }
    }
    const body = newPassword === null ? { token: value } : { token: value, new_password: newPassword };
    const { data, error, response } = await client.POST('/api/v1/auth/verify-email', { body });
    if (data === undefined) {
      setConfirmation(confirmationOf(apiErrorFrom(response.status, error), newPassword !== null));
      return;
    }
    if (data.access_token !== undefined) {
      await session.adopt(data);
    } else if (session.snapshot().kind === 'signedIn') {
      await session.reloadAccount();
    }
    setConfirmation({ kind: 'confirmed', outcome: data.outcome });
  }

  function attempt(value: string, newPassword: string | null): void {
    confirm(value, newPassword).catch((thrown: unknown) => {
      setConfirmation({ kind: 'failed', error: asApiError(thrown) });
    });
  }

  const ready = settled(sessionState);
  useEffect(() => {
    if (token === null || !ready || sent.current) {
      return;
    }
    sent.current = true;
    attempt(token, null);
  });

  if (token === null) {
    return <NoToken state={sessionState} />;
  }

  switch (confirmation.kind) {
    case 'waiting':
    case 'confirming':
      return (
        <Page width="reading">
          <p role="status" className="text-text-muted">
            {t('accountPages.verifyEmail.confirming')}
          </p>
        </Page>
      );
    case 'confirmed':
      if (confirmation.outcome === null) {
        return <Redirect to={signInAddress} />;
      }
      if (confirmation.outcome === 'choice_required') {
        return <Redirect to={reclaimAddress} />;
      }
      return (
        <Page width="reading">
          <FormNotice takeFocus>{t(`outcome.${confirmation.outcome}`)}</FormNotice>
          <p className={phoneFullWidthClass}>
            <Link to={signInAddress} className={actionClass}>
              <ChevronRightIcon />
              {t('accountPages.verifyEmail.continue')}
            </Link>
          </p>
        </Page>
      );
    case 'invalid':
      return (
        <Page width="reading">
          <FormAlert>{t('errors.token_invalid')}</FormAlert>
          <p className={phoneFullWidthClass}>
            <Link to={signInAddress} className={actionClass}>
              <DoorIcon />
              {t('accountPages.verifyEmail.signIn')}
            </Link>
          </p>
        </Page>
      );
    case 'signOutFailed':
    case 'failed':
      return (
        <Page width="reading">
          <FormAlert>
            {confirmation.kind === 'failed' ? errorMessage(t, confirmation.error, null) : t('frame.signOutFailed')}
          </FormAlert>
          <p className={phoneFullWidthClass}>
            <button
              type="button"
              onClick={() => {
                attempt(token, null);
              }}
              className={primaryButtonClass}
            >
              {t('accountPages.verifyEmail.retry')}
            </button>
          </p>
        </Page>
      );
    case 'needsPassword': {
      const passwordError = fieldMessage(t, confirmation.error, 'new_password');
      return (
        <Page width="reading">
          <form
            onSubmit={(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
              event.preventDefault();
              attempt(token, stringField(new FormData(event.currentTarget), 'new_password'));
            }}
            className="flex max-w-sm flex-col gap-4"
          >
            {passwordError === undefined ? null : <FormAlert>{t('errors.validation_failed')}</FormAlert>}
            <LiveNotice
              message={
                sessionState.kind === 'signedIn'
                  ? t('accountPages.verifyEmail.switchAccount', { email: sessionState.me.email })
                  : null
              }
            />
            <p>{t('accountPages.verifyEmail.choosePassword')}</p>
            <TextField
              label={t('verifyEmail.newPassword')}
              name="new_password"
              type="password"
              autoComplete="new-password"
              minLength={10}
              maxLength={128}
              hint={t('signUp.passwordHint')}
              error={passwordError}
            />
            <SubmitButton busy={false}>{t('accountPages.verifyEmail.submit')}</SubmitButton>
          </form>
        </Page>
      );
    }
  }
}
