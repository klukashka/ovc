import { type ReactElement, useId } from 'react';
import { useTranslation } from 'react-i18next';

import { DelayedLoading, LoadFailed } from '../../components/ui/LoadState.tsx';
import { asApiError } from '../../lib/api/client.ts';
import { useFeatureTexts } from '../../lib/i18n/featureTexts.ts';
import { homeworkPanelTextLoaders } from './panelTexts.ts';

export function UnconfirmedSections({ linked }: { readonly linked: boolean }): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const texts = useFeatureTexts('homeworkPanels', homeworkPanelTextLoaders);
  if (!texts.ready) {
    return texts.failed ? <LoadFailed error={asApiError(undefined)} onRetry={texts.retry} /> : <DelayedLoading />;
  }
  return (
    <section aria-labelledby={headingId} className="flex max-w-running-text flex-col gap-2">
      <h2 id={headingId} className="text-heading">
        {t('homeworkPanels.unconfirmed.heading')}
      </h2>
      <p>{linked ? t('homeworkPanels.unconfirmed.withLink') : t('homeworkPanels.unconfirmed.withoutLink')}</p>
    </section>
  );
}
