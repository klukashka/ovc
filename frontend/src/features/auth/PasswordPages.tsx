import { type ReactElement, type SyntheticEvent, useState } from 'react';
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
  retryAfterSeconds,
  stringField,
} from '../../components/ui/Form.tsx';
import { actionClass } from '../../components/ui/Actions.tsx';
import { ArrowLeftIcon, DoorIcon, SendIcon } from '../../components/ui/icons.tsx';
import { TextsLoadingPage } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { signInAddress } from '../../routes/access.ts';
import { type ApiError, apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useSession } from '../../lib/api/session.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { useAddressToken } from './AddressToken.tsx';
import { accountPageTextLoaders } from './accountPageTexts.ts';

type Request =
  | { readonly kind: 'editing'; readonly error: ApiError | null; readonly retryAfter: number | null }
  | { readonly kind: 'sending' }
  | { readonly kind: 'done'; readonly email: string };

function SignInBack(): ReactElement {
  const { t } = useTranslation();
  return (
    <Link data-back-button="" to={signInAddress} className={actionClass}>
      <ArrowLeftIcon />
      {t('accountPages.forgotPassword.backToSignIn')}
    </Link>
  );
}

function RequestAgainLink(): ReactElement {
  const { t } = useTranslation();
  return (
    <Link to="/forgot-password" aria-label={t('accountPages.resetPassword.requestAgain')} className={actionClass}>
      <SendIcon />
      {t('accountPages.resetPassword.requestAgainShort')}
    </Link>
  );
}

export function ForgotPasswordPage(): ReactElement {
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <ForgotPasswordForm />;
}

function ForgotPasswordForm(): ReactElement {
  const { t } = useTranslation();
  const client = useApiClient();
  const [request, setRequest] = useState<Request>({ kind: 'editing', error: null, retryAfter: null });

  async function submit(email: string): Promise<void> {
    setRequest({ kind: 'sending' });
    const { error, response } = await client.POST('/api/v1/auth/password/forgot', { body: { email } });
    if (response.ok) {
      setRequest({ kind: 'done', email });
      return;
    }
    setRequest({
      kind: 'editing',
      error: apiErrorFrom(response.status, error),
      retryAfter: retryAfterSeconds(response),
    });
  }

  if (request.kind === 'done') {
    return (
      <Page width="reading" back={<SignInBack />}>
        <FormNotice takeFocus>{t('accountPages.forgotPassword.sent', { email: request.email })}</FormNotice>
      </Page>
    );
  }

  const error = request.kind === 'editing' ? request.error : null;
  return (
    <Page width="reading" back={<SignInBack />}>
      <form
        onSubmit={(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
          event.preventDefault();
          submit(stringField(new FormData(event.currentTarget), 'email')).catch((thrown: unknown) => {
            setRequest({ kind: 'editing', error: asApiError(thrown), retryAfter: null });
          });
        }}
        className="flex max-w-sm flex-col gap-4"
      >
        <p>{t('accountPages.forgotPassword.body')}</p>
        {error === null ? null : (
          <FormAlert>{errorMessage(t, error, request.kind === 'editing' ? request.retryAfter : null)}</FormAlert>
        )}
        <TextField
          label={t('signIn.email')}
          name="email"
          type="email"
          autoComplete="email"
          error={fieldMessage(t, error, 'email')}
        />
        <SubmitButton busy={request.kind === 'sending'}>{t('accountPages.forgotPassword.submit')}</SubmitButton>
      </form>
    </Page>
  );
}

type Reset =
  | { readonly kind: 'editing'; readonly error: ApiError | null }
  | { readonly kind: 'sending' }
  | { readonly kind: 'done'; readonly choiceRequired: boolean }
  | { readonly kind: 'invalid' };

export function ResetPasswordPage(): ReactElement {
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <ResetPasswordForm />;
}

function ResetPasswordForm(): ReactElement {
  const { t } = useTranslation();
  const token = useAddressToken();
  const client = useApiClient();
  const session = useSession();
  const [reset, setReset] = useState<Reset>({ kind: 'editing', error: null });

  async function submit(value: string, form: FormData): Promise<void> {
    setReset({ kind: 'sending' });
    const { data, error, response } = await client.POST('/api/v1/auth/password/reset', {
      body: {
        token: value,
        new_password: stringField(form, 'new_password'),
        ...(form.has('disconnect_external') && { disconnect_external: true }),
      },
    });
    if (data !== undefined) {
      if (session.snapshot().kind === 'signedIn') {
        await session.reloadAccount();
      }
      setReset({ kind: 'done', choiceRequired: data.outcome === 'choice_required' });
      return;
    }
    const refusal = apiErrorFrom(response.status, error);
    setReset(
      refusal.code === 'token_invalid' || refusal.fieldCode('token') !== undefined
        ? { kind: 'invalid' }
        : { kind: 'editing', error: refusal },
    );
  }

  if (token === null) {
    return (
      <Page width="reading">
        <p>{t('accountPages.resetPassword.openLinkAgain')}</p>
        <p className={phoneFullWidthClass}>
          <RequestAgainLink />
        </p>
      </Page>
    );
  }
  if (reset.kind === 'done' || reset.kind === 'invalid') {
    return (
      <Page width="reading">
        {reset.kind === 'done' ? (
          <FormNotice takeFocus>{t('accountPages.resetPassword.done')}</FormNotice>
        ) : (
          <FormAlert>{t('errors.token_invalid')}</FormAlert>
        )}
        {reset.kind === 'done' && reset.choiceRequired ? (
          <p>{t('accountPages.resetPassword.choiceAfterSignIn')}</p>
        ) : null}
        <p className={phoneFullWidthClass}>
          {reset.kind === 'done' ? (
            <Link to={signInAddress} className={actionClass}>
              <DoorIcon />
              {t('accountPages.resetPassword.signIn')}
            </Link>
          ) : (
            <RequestAgainLink />
          )}
        </p>
      </Page>
    );
  }

  const error = reset.kind === 'editing' ? reset.error : null;
  const passwordError = fieldMessage(t, error, 'new_password');
  return (
    <Page width="reading">
      <form
        onSubmit={(event: SyntheticEvent<HTMLFormElement, SubmitEvent>) => {
          event.preventDefault();
          submit(token, new FormData(event.currentTarget)).catch((thrown: unknown) => {
            setReset({ kind: 'editing', error: asApiError(thrown) });
          });
        }}
        className="flex max-w-sm flex-col gap-4"
      >
        {error !== null && passwordError === undefined ? <FormAlert>{errorMessage(t, error, null)}</FormAlert> : null}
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
        <label className="flex min-h-11 items-center gap-2 text-small">
          <input type="checkbox" name="disconnect_external" />
          {t('accountPages.resetPassword.disconnectExternal')}
        </label>
        <SubmitButton busy={reset.kind === 'sending'}>{t('accountPages.resetPassword.submit')}</SubmitButton>
      </form>
    </Page>
  );
}
