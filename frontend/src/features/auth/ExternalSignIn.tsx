import { type ReactElement, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Link, useSearchParams } from 'react-router';

import { actionClass, FormAlert } from '../../components/ui/Form.tsx';
import { safeNext } from '../../lib/navigation/safeNext.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { accountPageTextLoaders } from './accountPageTexts.ts';

export function ExternalSignIn(): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const [params] = useSearchParams();
  const [selectVK, setSelectVK] = useState(false);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const texts = useFeatureTexts('accountPages', accountPageTextLoaders);
  const options = useQuery({
    queryKey: ['external-sign-in-options'],
    queryFn: async ({ signal }) => {
      const result = await client.GET('/api/v1/auth/external', { signal });
      if (!result.data) throw new Error('external sign-in options unavailable');
      return result.data;
    },
  });
  async function start(provider: 'yandex' | 'vk', choice?: 'ok_ru' | 'mail_ru'): Promise<void> {
    setBusy(true);
    setFailed(false);
    try {
      const next = safeNext(params.get('next'), window.location.origin);
      const result = await client.POST('/api/v1/auth/external/{provider}/start', {
        params: { path: { provider } },
        body: { ...(choice ? { choice } : {}), ...(next && next.length <= 1024 ? { next } : {}) },
      });
      if (!result.data) throw new Error('external sign-in unavailable');
      window.location.assign(result.data.url);
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }
  if (!texts.ready) return null;
  const button = (label: string, icon: string, onClick: () => void): ReactElement => (
    <button type="button" disabled={busy} className={actionClass} onClick={onClick}>
      <img src={icon} width="28" height="28" alt="" />
      {label}
    </button>
  );
  if (params.get('external') === 'choose') {
    return (
      <div className="flex max-w-sm flex-col gap-2">
        <Link className={actionClass} to="/signup?external=1">
          {t('accountPages.external.create')}
        </Link>
        <Link className={actionClass} to="/login?next=%2Fsettings%2Faccount%2Fexternal">
          {t('accountPages.external.existing')}
        </Link>
      </div>
    );
  }
  const error = failed || params.get('external') === 'failed';
  if (!options.data?.vk && !options.data?.yandex && !error) return null;
  return (
    <div className="mt-4 flex max-w-sm flex-col gap-2">
      {error ? <FormAlert>{t('accountPages.external.failed')}</FormAlert> : null}
      <p className="text-small text-text-muted">
        {t(selectVK ? 'accountPages.external.choice' : 'accountPages.external.or')}
      </p>
      {selectVK ? (
        <>
          {button('VK ID', '/identity-vk.svg', () => void start('vk'))}
          {button('Mail', '/identity-mail.svg', () => void start('vk', 'mail_ru'))}
          {button(t('accountPages.external.ok'), '/identity-ok.svg', () => void start('vk', 'ok_ru'))}
          <button
            type="button"
            className={actionClass}
            onClick={() => {
              setSelectVK(false);
            }}
          >
            {t('accountPages.external.back')}
          </button>
        </>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {options.data?.yandex ? (
            <button type="button" className={actionClass} disabled={busy} onClick={() => void start('yandex')}>
              {t('accountPages.external.yandex')}
            </button>
          ) : null}
          {options.data?.vk
            ? button('VK ID', '/identity-vk.svg', () => {
                setSelectVK(true);
              })
            : null}
        </div>
      )}
    </div>
  );
}
