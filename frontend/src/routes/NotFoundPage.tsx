import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../components/ui/Actions.tsx';
import { HomeIcon } from '../components/ui/icons.tsx';
import { Page } from '../components/ui/Page.tsx';

export function NotFoundContent(): ReactElement {
  const { t } = useTranslation();
  return (
    <>
      <p className="text-text-muted">{t('notFound.body')}</p>
      <p>
        <Link to="/" aria-label={t('notFound.back')} className={actionClass}>
          <HomeIcon />
          {t('section.home')}
        </Link>
      </p>
    </>
  );
}

export function NotFoundPage(): ReactElement {
  return (
    <Page width="reading" title="page.notFound">
      <NotFoundContent />
    </Page>
  );
}
