import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { linkClass } from '../../components/ui/Form.tsx';

export function ConfirmBankPrompt(): ReactElement {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col items-start gap-1">
      <p>{t('bank.confirmEmail')}</p>
      <Link to="/verify-email" className={linkClass}>
        {t('confirmationPrompt.action')}
      </Link>
    </div>
  );
}
