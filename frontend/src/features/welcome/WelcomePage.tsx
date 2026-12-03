import { type ReactElement, useId } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { linkClass, primaryButtonClass, quietButtonClass } from '../../components/ui/Form.tsx';
import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { Page } from '../../components/ui/Page.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { signInAddress } from '../../routes/access.ts';
import { welcomeTextLoaders } from './welcomeTexts.ts';

function WelcomeContent(): ReactElement {
  const { t } = useTranslation();
  const exampleLabelId = useId();
  return (
    <>
      <div className="grid min-w-0 gap-6 desktop:grid-cols-2">
        <div className="flex min-w-0 flex-col items-start gap-6">
          <p className="text-body-phone text-text-muted tablet:text-body">{t('welcome.intro')}</p>
          <div className="flex flex-wrap gap-3">
            <Link to="/signup" className={primaryButtonClass}>
              {t('welcome.primary')}
            </Link>
            <Link to={signInAddress} className={quietButtonClass}>
              {t('public.signIn')}
            </Link>
          </div>
        </div>
        <section
          aria-labelledby={exampleLabelId}
          className="flex min-w-0 flex-col gap-3 rounded-lg border border-border bg-surface p-6"
        >
          <p id={exampleLabelId} className="text-small text-text-muted">
            {t('welcome.example')}
          </p>
          <p className="font-serif text-heading">{t('welcome.exampleTitle')}</p>
          <p>{t('welcome.exampleTime')}</p>
          <p>{t('welcome.exampleDuration')}</p>
          <p>{t('welcome.exampleParticipant')}</p>
        </section>
      </div>
      <section className="flex flex-col gap-4">
        <h2 className="font-serif text-heading">{t('welcome.capabilities')}</h2>
        <ul className="grid gap-4 desktop:grid-cols-2">
          {(['video', 'chats', 'schedule', 'homework', 'students', 'data'] as const).map((key): ReactElement => (
            <li key={key} className="rounded-lg border border-border p-4">
              {t(`welcome.${key}`)}
            </li>
          ))}
        </ul>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="font-serif text-heading">{t('welcome.steps')}</h2>
        <ol className="flex list-decimal flex-col gap-3 pl-6">
          {(['step1', 'step2', 'step3'] as const).map((key): ReactElement => (
            <li key={key}>{t(`welcome.${key}`)}</li>
          ))}
        </ol>
      </section>
      <section className="flex flex-col gap-4">
        <h2 className="font-serif text-heading">{t('welcome.questions')}</h2>
        {(['1', '2', '3'] as const).map((key): ReactElement => (
          <div key={key} className="flex flex-col gap-2">
            <h3 className="text-strong">{t(`welcome.question${key}`)}</h3>
            <p className="text-text-muted">{t(`welcome.answer${key}`)}</p>
          </div>
        ))}
      </section>
      <footer className="border-t border-border pt-4">
        <nav aria-label={t('welcome.documents')} className="flex flex-wrap gap-x-6 gap-y-2">
          {(['privacy', 'consent', 'terms'] as const).map((legalPage): ReactElement => (
            <Link key={legalPage} to={`/${legalPage}`} className={linkClass}>
              {t(`page.${legalPage}`)}
            </Link>
          ))}
        </nav>
      </footer>
    </>
  );
}

export function WelcomePage(): ReactElement {
  const texts = useFeatureTexts('welcome', welcomeTextLoaders);
  return (
    <Page title="page.welcome" titleSize="display">
      {texts.ready ? (
        <WelcomeContent />
      ) : texts.failed ? (
        <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} />
      ) : (
        <DelayedLoading />
      )}
    </Page>
  );
}
