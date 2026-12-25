import { registrationVersions } from '../../legal/registration.ts';
import type { TFunction } from 'i18next';
import { type ReactElement, type ReactNode, type SyntheticEvent, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import {
  FormAlert,
  SelectChevron,
  SubmitButton,
  TextField,
  errorMessage,
  fieldMessage,
  linkClass,
  retryAfterSeconds,
  selectClass,
  stringField,
} from '../../components/ui/Form.tsx';
import { ChevronRightIcon } from '../../components/ui/icons.tsx';
import { TextsLoadingPage } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { signInAddress } from '../../routes/access.ts';
import { type ApiError, apiErrorFrom, asApiError, useApiClient } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { type Language, isLanguage, languages } from '../../lib/i18n/resources.ts';
import { accountPageTextLoaders } from './accountPageTexts.ts';
import { CheckEmail } from './CheckEmail.tsx';

const choiceClass =
  'flex min-h-24 flex-1 flex-col justify-center gap-1 relative rounded-action border border-border-strong bg-surface py-4 ps-5 pe-12 hover:border-accent hover:bg-accent-soft';

export function SignUpChoicePage(): ReactElement {
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <SignUpChoice />;
}

function SignUpChoice(): ReactElement {
  const [params] = useSearchParams();
  const suffix = params.get('external') === '1' ? '?external=1' : '';
  const { t } = useTranslation();
  return (
    <Page width="reading">
      <nav aria-label={t('accountPages.signUp.choiceLabel')} className="flex flex-col gap-4 tablet:flex-row">
        <Link to={'/signup/tutor' + suffix} className={choiceClass}>
          <span className="absolute end-4 top-1/2 -translate-y-1/2 text-icon">
            <ChevronRightIcon />
          </span>
          <span className="text-heading">{t('accountPages.signUp.teach')}</span>
          <span className="text-small text-text-muted">{t('accountPages.signUp.teachHint')}</span>
        </Link>
        <Link to={'/signup/student' + suffix} className={choiceClass}>
          <span className="absolute end-4 top-1/2 -translate-y-1/2 text-icon">
            <ChevronRightIcon />
          </span>
          <span className="text-heading">{t('accountPages.signUp.study')}</span>
          <span className="text-small text-text-muted">{t('accountPages.signUp.studyHint')}</span>
        </Link>
      </nav>
      <p>
        <Link to={signInAddress} className={linkClass}>
          {t('accountPages.signUp.haveAccount')}
        </Link>
      </p>
    </Page>
  );
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

type SignUpState =
  | { readonly kind: 'editing'; readonly error: ApiError | null; readonly retryAfter: number | null }
  | { readonly kind: 'sending' }
  | { readonly kind: 'sent'; readonly email: string };

export function LanguageChoice({ interfaceLanguage }: { readonly interfaceLanguage: Language }): ReactElement {
  const { t } = useTranslation();
  const selectId = useId();
  const [chosen, setChosen] = useState<Language | null>(null);
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={selectId} className="text-label">
        {t('signUp.language')}
      </label>
      <div className="relative">
        <select
          id={selectId}
          name="language"
          value={chosen ?? interfaceLanguage}
          onChange={(event) => {
            const value = event.currentTarget.value;
            if (isLanguage(value)) {
              setChosen(value);
            }
          }}
          className={selectClass}
        >
          {languages.map((language) => (
            <option key={language} value={language} lang={language}>
              {t(`language.${language}`)}
            </option>
          ))}
        </select>
        <SelectChevron />
      </div>
    </div>
  );
}

export function LegalLink({
  to,
  placement,
  children,
}: {
  readonly to: '/privacy' | '/consent' | '/terms';
  readonly placement: 'sentence' | 'standalone';
  readonly children: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <Link
      to={to}
      target="_blank"
      rel="noopener noreferrer"
      className={placement === 'sentence' ? 'text-accent-text underline' : linkClass}
    >
      {children}
      <span className="sr-only"> {t('signUp.opensInNewTab')}</span>
    </Link>
  );
}

export function ConsentField({ error: serverError }: { readonly error: string | undefined }): ReactElement {
  const { t } = useTranslation();
  const [missing, setMissing] = useState(false);
  const error = missing ? t('signUp.consentRequired') : serverError;
  const checkboxId = useId();
  const errorId = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={checkboxId} className="flex min-h-11 items-start gap-2 text-small">
        <input
          id={checkboxId}
          name="consent"
          type="checkbox"
          onInvalid={(event) => {
            event.preventDefault();
            setMissing(true);
            const checkbox = event.currentTarget;
            if (checkbox.form?.querySelector(':invalid') === checkbox) checkbox.focus();
          }}
          onChange={() => {
            setMissing(false);
          }}
          required
          aria-invalid={error === undefined ? undefined : true}
          aria-describedby={error === undefined ? undefined : errorId}
          className="mt-0.5 size-4"
        />
        <span>
          {t('signUp.consentLead')}{' '}
          <LegalLink to="/consent" placement="sentence">
            {t('signUp.consentLink')}
          </LegalLink>
        </span>
      </label>
      {error === undefined ? null : (
        <p id={errorId} role="alert" className="text-small text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

export function AcceptanceLine(): ReactElement {
  const { t } = useTranslation();
  return (
    <p data-acceptance-line="" className="text-small text-text-muted">
      {t('signUp.acceptanceLead')}{' '}
      <LegalLink to="/terms" placement="sentence">
        {t('signUp.acceptanceLink')}
      </LegalLink>
    </p>
  );
}

type SignUpRole = 'tutor' | 'student';

const shownFields = ['name', 'email', 'password', 'consent', 'tutor_code'];

function formError(t: TFunction, error: ApiError | null, retryAfter: number | null): string | null {
  if (error === null) {
    return null;
  }
  if (error.fieldCode('terms_version') || error.fieldCode('consent_version')) return t('legal.changed');
  if (error.code === 'tutor_code_invalid' || shownFields.some((field) => error.fieldCode(field) !== undefined)) {
    return t('errors.validation_failed');
  }
  if (error.code === 'validation_failed') {
    return t('form.failed', { requestId: error.requestId ?? '—' });
  }
  return errorMessage(t, error, retryAfter);
}

function codeError(t: TFunction, error: ApiError | null): string | undefined {
  return error?.code === 'tutor_code_invalid' ? t('signUp.codeInvalid') : fieldMessage(t, error, 'tutor_code');
}

function SignUpPage({ accountRole }: { readonly accountRole: SignUpRole }): ReactElement {
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  if (!texts.ready) {
    return <TextsLoadingPage texts={texts} width="reading" />;
  }
  return <SignUpForm accountRole={accountRole} />;
}

function SignUpForm({ accountRole }: { readonly accountRole: SignUpRole }): ReactElement {
  const { t, i18n } = useTranslation();
  const client = useApiClient();
  const [params] = useSearchParams();
  const external = params.get('external') === '1';
  const [state, setState] = useState<SignUpState>({ kind: 'editing', error: null, retryAfter: null });

  async function submit(form: HTMLFormElement): Promise<void> {
    const data = new FormData(form);
    const email = stringField(data, 'email');
    const language = stringField(data, 'language');
    setState({ kind: 'sending' });
    const body = {
      role: accountRole,
      name: stringField(data, 'name'),
      email,
      language: isLanguage(language) ? language : ('ru' as const),
      timezone: browserTimezone(),
      ...registrationVersions,
      consent: data.get('consent') === 'on',
      ...(accountRole === 'student' ? { tutor_code: stringField(data, 'tutor_code').trim() } : {}),
    };
    const { error, response } = external
      ? await client.POST('/api/v1/auth/external/register', { body })
      : await client.POST('/api/v1/auth/register', { body: { ...body, password: stringField(data, 'password') } });
    if (response.ok) {
      setState({ kind: 'sent', email });
      return;
    }
    setState({ kind: 'editing', error: apiErrorFrom(response.status, error), retryAfter: retryAfterSeconds(response) });
  }

  function onSubmit(event: SyntheticEvent<HTMLFormElement, SubmitEvent>): void {
    event.preventDefault();
    if (state.kind === 'sending') {
      return;
    }
    submit(event.currentTarget).catch((thrown: unknown) => {
      setState({ kind: 'editing', error: asApiError(thrown), retryAfter: null });
    });
  }

  if (state.kind === 'sent') {
    return (
      <Page width="reading" title="page.checkEmail" focusTitle>
        <CheckEmail external={external} email={state.email} audience={{ kind: 'email', email: state.email }} />
      </Page>
    );
  }

  const error = state.kind === 'editing' ? state.error : null;
  const fieldError = (field: string): string | undefined => fieldMessage(t, error, field);
  const alert = formError(t, error, state.kind === 'editing' ? state.retryAfter : null);
  return (
    <Page width="reading">
      <form onSubmit={onSubmit} className="flex max-w-sm flex-col gap-4">
        {alert === null ? null : <FormAlert>{alert}</FormAlert>}
        {accountRole === 'student' ? (
          <>
            <p className="text-small text-text-muted">{t('accountPages.signUp.tutorCodeHint')}</p>
            <TextField
              label={t('accountPages.signUp.tutorCode')}
              name="tutor_code"
              autoComplete="off"
              maxLength={64}
              hint={t('accountPages.signUp.requestCode')}
              error={codeError(t, error)}
            />
          </>
        ) : null}
        <TextField
          label={t('signUp.name')}
          name="name"
          autoComplete="name"
          maxLength={100}
          error={fieldError('name')}
        />
        <TextField
          label={t('signUp.email')}
          name="email"
          type="email"
          autoComplete="email"
          error={fieldError('email')}
        />
        {!external && (
          <TextField
            label={t('signUp.password')}
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={10}
            maxLength={128}
            hint={t('signUp.passwordHint')}
            error={fieldError('password')}
          />
        )}
        <LanguageChoice interfaceLanguage={isLanguage(i18n.language) ? i18n.language : 'ru'} />
        <ConsentField error={fieldError('consent')} />
        <SubmitButton busy={state.kind === 'sending'}>{t('accountPages.signUp.submit')}</SubmitButton>
        <AcceptanceLine />
        <p>
          <Link to={signInAddress} className={linkClass}>
            {t('accountPages.signUp.haveAccount')}
          </Link>
        </p>
      </form>
    </Page>
  );
}

export function TutorSignUpPage(): ReactElement {
  return <SignUpPage accountRole="tutor" />;
}

export function StudentSignUpPage(): ReactElement {
  return <SignUpPage accountRole="student" />;
}
