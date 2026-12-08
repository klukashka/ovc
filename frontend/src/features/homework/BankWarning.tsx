import { useQuery } from '@tanstack/react-query';
import { type ReactElement, type ReactNode, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { actionClass } from '../../components/ui/Actions.tsx';
import { ActionButton, linkClass } from '../../components/ui/Form.tsx';
import { RefreshIcon, WarningIcon } from '../../components/ui/icons.tsx';
import { focusHeadingIfLost } from '../../components/ui/LoadState.tsx';
import { useApiClient } from '../../lib/api/client.ts';
import { bankWarningKey, fetchBankWarning } from '../bank/api.ts';
import { builderAddress, fetchIssueTemplate, issueTemplateKey } from './api.ts';

function WarningFrame({ children }: { readonly children: ReactNode }): ReactElement {
  return (
    <div className="flex items-start gap-3 rounded-md border border-warning px-4 py-3">
      <span className="mt-1 shrink-0 text-warning">
        <WarningIcon />
      </span>
      <div className="flex min-w-0 flex-col items-start gap-1">{children}</div>
    </div>
  );
}

function FailureFrame({ children }: { readonly children: ReactNode }): ReactElement {
  useLayoutEffect(
    () => (): void => {
      window.requestAnimationFrame(focusHeadingIfLost);
    },
    [],
  );
  return <WarningFrame>{children}</WarningFrame>;
}

export function BankWarning({ templateId }: { readonly templateId: string }): ReactElement | null {
  const { t } = useTranslation();
  const client = useApiClient();
  const warning = useQuery({
    queryKey: bankWarningKey(templateId),
    queryFn: ({ signal }) => fetchBankWarning(client, templateId, signal),
    retry: false,
  });
  const affected = warning.data ?? [];
  const template = useQuery({
    queryKey: issueTemplateKey(templateId),
    queryFn: () => fetchIssueTemplate(client, templateId),
    enabled: affected.length > 0,
    retry: false,
  });
  if (warning.isError || (affected.length > 0 && template.isError)) {
    return (
      <FailureFrame>
        <p>{t('homework.bankWarningFailed')}</p>
        <ActionButton
          busy={warning.isFetching || template.isFetching}
          onClick={() => {
            if (warning.isError) {
              void warning.refetch();
            } else {
              void template.refetch();
            }
          }}
          label={t('homework.bankWarningRetry')}
          className={actionClass}
        >
          <RefreshIcon />
          {t('homework.bankWarningRetryShort')}
        </ActionButton>
      </FailureFrame>
    );
  }
  const blocks = template.data?.blocks;
  if (affected.length === 0 || blocks === undefined) {
    return null;
  }
  const positions = affected.flatMap((blockId) => {
    const index = blocks.findIndex((block) => block.id === blockId);
    return index === -1 ? [] : [{ blockId, position: index + 1 }];
  });
  if (positions.length === 0) {
    return null;
  }
  return (
    <WarningFrame>
      <p>{t('homework.bankWarning', { count: positions.length })}</p>
      <ul className="flex flex-wrap gap-x-4">
        {positions.map(({ blockId, position }) => (
          <li key={blockId}>
            <Link to={builderAddress(templateId)} state={{ focusBlock: blockId }} className={linkClass}>
              {t('homework.bankWarningBlock', { position })}
            </Link>
          </li>
        ))}
      </ul>
    </WarningFrame>
  );
}
