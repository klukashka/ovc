import { type ReactElement, type ReactNode, lazy, Suspense, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import { useApiClient } from '../../lib/api/client.ts';
import { useSession, useSessionState, useSignOut } from '../../lib/api/session.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { ActionButton } from '../ui/Form.tsx';
import { EmblemSlot } from './EmblemSlot.tsx';
import { SkipLink, mainContentId } from './SkipLink.tsx';

const LanguageSwitch = lazy(async () => ({ default: (await import('./LanguageSwitch.tsx')).LanguageSwitch }));
const SignedOutHeader = lazy(() => import('./SignedOutHeader.tsx'));
const headerClass = 'mx-auto flex w-full max-w-page flex-wrap items-center gap-4 px-4 py-4 tablet:px-8 desktop:px-14';

function HomeLink(): ReactElement {
  return (
    <Link to="/" className="mr-auto inline-flex min-h-11 min-w-11 items-center font-serif text-heading">
      <EmblemSlot unread={null} />
    </Link>
  );
}

export function PublicFrame({ children }: { readonly children?: ReactNode }): ReactElement {
  const { t } = useTranslation();
  const welcome = useLocation().pathname === '/';
  const session = useSession();
  const client = useApiClient();
  const navigate = useNavigate();
  const signedIn = useSessionState().kind === 'signedIn';
  const scheduler = useScheduler();
  const signing = useSignOut(
    () => {
      void navigate(signInAddress, { replace: true });
    },
    undefined,
    () => signInPageReadyOrLimit(scheduler),
  );
  const [links, setLinks] = useState<HTMLDivElement | null>(null);
  const [languageNotSaved, setLanguageNotSaved] = useState(false);
  const latestLanguageSave = useRef(0);
  const previousLanguageSave = useRef<Promise<void>>(Promise.resolve());

  function saveLanguageAfterPrevious(language: Language): Promise<void> {
    latestLanguageSave.current += 1;
    const attempt = latestLanguageSave.current;
    const sessionEpoch = session.currentEpoch();
    const save = previousLanguageSave.current.then(async () => saveLanguage(language, attempt, sessionEpoch));
    previousLanguageSave.current = save.catch(() => undefined);
    return save;
  }

  function isLatestChoiceOfSession(attempt: number, sessionEpoch: number): boolean {
    return attempt === latestLanguageSave.current && sessionEpoch === session.currentEpoch();
  }

  async function saveLanguage(language: Language, attempt: number, sessionEpoch: number): Promise<void> {
    if (!isLatestChoiceOfSession(attempt, sessionEpoch)) {
      return;
    }
    const saved = await client.PATCH('/api/v1/users/me', { body: { language } }).then(
      ({ data }) => data,
      () => undefined,
    );
    if (!isLatestChoiceOfSession(attempt, sessionEpoch)) {
      return;
    }
    if (saved === undefined) {
      setLanguageNotSaved(true);
      return;
    }
    session.updateAccount(saved);
  }

  return (
    <div className="min-h-dvh bg-bg text-text">
      <SkipLink />
      {signedIn ? (
        <header className={headerClass}>
          <HomeLink />
          <Suspense fallback={<span aria-hidden="true" className="h-11 w-32" />}>
            <LanguageSwitch
              onChosen={(language): void => {
                setLanguageNotSaved(false);
                saveLanguageAfterPrevious(language).catch(() => {
                  setLanguageNotSaved(true);
                });
              }}
            />
          </Suspense>
          <ActionButton
            busy={signing.state === 'busy'}
            onClick={signing.signOut}
            className="inline-flex min-h-11 items-center px-2 text-small text-accent-text hover:underline"
          >
            {signing.state === 'busy' ? t('frame.signingOut') : t('frame.signOut')}
          </ActionButton>
        </header>
      ) : (
        <Suspense
          fallback={
            <div
              aria-hidden="true"
              className={welcome ? 'h-31 desktop:h-[82px]' : 'h-31 desktop:h-20 desktop:pointer-fine:h-19'}
            />
          }
        >
          <SignedOutHeader setLinks={setLinks} headerClass={headerClass}>
            <HomeLink />
          </SignedOutHeader>
        </Suspense>
      )}
      {signedIn && languageNotSaved ? (
        <p role="alert" className="mx-auto w-full max-w-page px-4 text-small text-danger tablet:px-8 desktop:px-14">
          {t('frame.languageNotSaved')}
        </p>
      ) : null}
      {signedIn && signing.state === 'failed' ? (
        <p role="alert" className="mx-auto w-full max-w-page px-4 text-small text-danger tablet:px-8 desktop:px-14">
          {t('frame.signOutFailed')}
        </p>
      ) : null}
      <main
        id={mainContentId}
        tabIndex={-1}
        className="mx-auto w-full max-w-page px-4 py-10 outline-none tablet:px-8 desktop:px-14"
      >
        {children ?? <Outlet context={links} />}
      </main>
    </div>
  );
}
