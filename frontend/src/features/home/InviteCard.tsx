import { type ReactElement, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FormAlert, FormNotice, quietButtonClass } from '../../components/ui/Form.tsx';
import { type CopyResult, copyText } from '../../lib/clipboard.ts';
import type { TutorCode as TutorCodeValue } from '../settings/tutorCode.ts';

type CopyNotice = { readonly result: CopyResult; readonly count: number } | null;

export function InviteCard({ code }: { readonly code: TutorCodeValue }): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  const [notice, setNotice] = useState<CopyNotice>(null);

  function copy(value: string): void {
    function show(result: CopyResult): void {
      setNotice((previous) => ({ result, count: (previous?.count ?? 0) + 1 }));
    }
    copyText(navigator.clipboard, value).then(show, () => {
      show('failed');
    });
  }

  function body(): ReactElement {
    return (
      <>
        <p className="font-mono text-heading tracking-wider">
          <bdi>{code.code}</bdi>
        </p>
        <p className="text-small text-text-muted">{t(code.active ? 'joinRequests.codeHint' : 'teaching.inactive')}</p>
        {notice === null ? null : notice.result === 'copied' ? (
          <FormNotice key={notice.count} takeFocus>
            {t('teaching.copied')}
          </FormNotice>
        ) : (
          <FormAlert key={notice.count}>{t('teaching.copyFailed')}</FormAlert>
        )}
        <p>
          <button
            type="button"
            onClick={() => {
              copy(code.code);
            }}
            className={quietButtonClass}
          >
            {t('teaching.copy')}
          </button>
        </p>
      </>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 rounded-xl border border-border bg-surface p-4">
      <h2 id={headingId} className="text-strong">
        {t('homeworkPanels.inviteStudent')}
      </h2>
      {body()}
    </section>
  );
}
