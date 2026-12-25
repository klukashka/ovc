import { useEffect, useRef, type ReactElement } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useApiClient } from '../../lib/api/client.ts';
import { useTranslation } from 'react-i18next';

import { Page } from '../../components/ui/Page.tsx';
import { formatDate } from '../../lib/format/dates.ts';
import { isLanguage } from '../../lib/i18n/languages.ts';
import { Markdown } from '../../lib/markdown/Markdown.tsx';
import {
  type LegalDocument,
  type LegalDocumentName,
  type LegalLanguage,
  parseLegalDocument,
} from '../../legal/document.ts';
import englishConsent from '../../legal/en/consent.md?raw';
import englishPrivacy from '../../legal/en/privacy.md?raw';
import englishTerms from '../../legal/en/terms.md?raw';
import russianConsent from '../../legal/ru/consent.md?raw';
import russianPrivacy from '../../legal/ru/privacy.md?raw';
import russianTerms from '../../legal/ru/terms.md?raw';

const sources: Readonly<Record<LegalLanguage, Readonly<Record<LegalDocumentName, string>>>> = {
  ru: { privacy: russianPrivacy, consent: russianConsent, terms: russianTerms },
  en: { privacy: englishPrivacy, consent: englishConsent, terms: englishTerms },
};

export function legalDocument(language: LegalLanguage, name: LegalDocumentName): LegalDocument {
  const parsed = parseLegalDocument(sources[language][name]);
  if (parsed.kind === 'refused') {
    throw new Error(`the legal text ${language}/${name} breaks its rules: ${parsed.problems.join('; ')}`);
  }
  return parsed.document;
}

export function LegalText({
  name,
  contact,
}: {
  readonly name: LegalDocumentName;
  readonly contact?: ReactElement;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const resolved = i18n.resolvedLanguage ?? null;
  const language: LegalLanguage = isLanguage(resolved) ? resolved : 'ru';
  const { metadata, body } = legalDocument(language, name);
  const notice = useRef<HTMLDivElement>(null);
  const offset =
    name === 'terms' ? body.indexOf(language === 'ru' ? '**Памятка репетитору.**' : '**Tutor instructions.**') : -1;
  useEffect(() => {
    if (window.location.hash === '#student-notice') notice.current?.scrollIntoView();
  }, [offset]);
  return (
    <>
      <p className="text-small text-text-muted">
        {t('legal.version', {
          version: metadata.version,
          date: formatDate(`${metadata.date}T00:00:00Z`, language, 'UTC'),
        })}
      </p>
      {contact}
      <div className="text-body-phone tablet:text-body">
        <Markdown source={offset < 0 ? body : body.slice(0, offset)} />
        {offset < 0 ? null : (
          <div ref={notice} className="mt-4 scroll-mt-24" id="student-notice">
            <Markdown source={body.slice(offset)} />
          </div>
        )}
      </div>
    </>
  );
}

function OperatorDetails(): ReactElement {
  const client = useApiClient();
  const { t } = useTranslation();
  const profile = useQuery({
    queryKey: ['public-legal-operator'],
    retry: false,
    gcTime: 0,
    queryFn: async ({ signal }) => {
      const result = await client.GET('/api/v1/legal/operator', { signal });
      if (!result.data) throw new Error('Operator details unavailable');
      return result.data;
    },
  });
  if (profile.isPending) return <p role="status">{t('legal.loading')}</p>;
  const data = profile.data;
  return <OperatorContact data={profile.isError ? undefined : data} />;
}

type Details = Readonly<{ name: string; email: string; address: string; cloud: string; mail: string }>;

export function OperatorContact({ data }: { readonly data: Details | undefined }): ReactElement {
  const { t } = useTranslation();
  if (
    !data ||
    ![data.name, data.email, data.address, data.cloud, data.mail].every(
      (value) => typeof value === 'string' && value.trim(),
    )
  ) {
    return <p role="status">{t('legal.unavailable')}</p>;
  }
  return (
    <div className="[overflow-wrap:anywhere]">
      <p>
        <strong>{t('legal.operator')}</strong> {data.name}
      </p>
      <p>
        <strong>{t('legal.address')}</strong> {data.address}
      </p>
      <p>
        <strong>{t('legal.email')}</strong> {data.email}
      </p>
      <p>
        <strong>{t('legal.cloud')}</strong> {data.cloud}
      </p>
      <p>
        <strong>{t('legal.mail')}</strong> {data.mail}
      </p>
    </div>
  );
}

export function PrivacyPage(): ReactElement {
  return (
    <Page width="reading">
      <LegalText contact={<OperatorDetails />} name="privacy" />
    </Page>
  );
}

export function ConsentPage(): ReactElement {
  return (
    <Page width="reading">
      <LegalText contact={<OperatorDetails />} name="consent" />
    </Page>
  );
}

export function TermsPage(): ReactElement {
  return (
    <Page width="reading">
      <LegalText contact={<OperatorDetails />} name="terms" />
    </Page>
  );
}
