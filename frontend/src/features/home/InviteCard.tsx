import { type ReactElement, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FormAlert, FormNotice, quietButtonClass } from '../../components/ui/Form.tsx';
import { type CopyResult, copyText } from '../../lib/clipboard.ts';
import type { TutorCode as TutorCodeValue } from '../settings/tutorCode.ts';

type CopyNotice = { readonly result: CopyResult; readonly count: number } | null;

export function InviteCard({ code }: { readonly code: TutorCodeValue }): ReactElement {
  const { t } = useTranslation();
  const headingId = useId();
  function body(): ReactElement {
    return (
      <>
        <p className="font-mono text-heading tracking-wider">
          <bdi>{code.code}</bdi>
        </p>
        <p className="text-small text-text-muted">{t(code.active ? 'teaching.codeHint' : 'teaching.inactive')}</p>
        <CopyTutorCode code={code} />
      </>
    );
  }

  if (!code.active)
    return (
      <details className="rounded-lg border border-border bg-surface p-4">
        <summary className="min-h-11 cursor-pointer py-3 text-strong">{t('homeworkPanels.inviteStudent')}</summary>
        <div className="mt-3 flex flex-col gap-2">{body()}</div>
      </details>
    );
  return (
    <section
      data-invite-card=""
      aria-labelledby={headingId}
      className="flex flex-col gap-2 rounded-lg border border-border bg-surface p-4"
    >
      <h2 id={headingId} className="text-strong">
        {t('homeworkPanels.inviteStudent')}
      </h2>
      {body()}
    </section>
  );
}

export function CopyTutorCode({ code }: { readonly code: TutorCodeValue }): ReactElement {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<CopyNotice>(null);

  function copy(value: string): void {
    function show(result: CopyResult): void {
      setNotice((previous) => ({ result, count: (previous?.count ?? 0) + 1 }));
    }
    copyText(navigator.clipboard, value).then(show, () => {
      show('failed');
    });
  }

  return (
    <>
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
