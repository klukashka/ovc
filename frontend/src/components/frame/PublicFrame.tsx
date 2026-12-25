import { lazy, type ReactElement, type ReactNode, Suspense, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { Link, Outlet, useLocation, useNavigate } from 'react-router';

import { useMediaQuery, wideLayoutQuery } from '../../app/context.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { useSession, useSessionState, useSignOut } from '../../lib/api/session.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { ActionButton, primaryButtonClass, quietButtonClass } from '../ui/Form.tsx';
import { EmblemSlot } from './EmblemSlot.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { SkipLink, mainContentId } from './SkipLink.tsx';
import { switchGroupClass } from './switchPlacement.ts';

const ThemeSwitch = lazy(async () => ({ default: (await import('./ThemeSwitch.tsx')).ThemeSwitch }));

const headerButtonSize = 'max-tablet:px-2 max-tablet:text-small desktop:pointer-fine:min-h-10';
const headerClass = 'mx-auto flex w-full max-w-page flex-wrap items-center gap-4 px-4 py-4 tablet:px-8 desktop:px-14';

function HomeLink(): ReactElement {
  return (
    <Link to="/" className="mr-auto inline-flex min-h-11 min-w-11 items-center font-serif text-heading">
      <EmblemSlot unread={null} />
    </Link>
  );
}

function SignedOutHeader({ setLinks }: { readonly setLinks: (target: HTMLDivElement | null) => void }): ReactElement {
  const { pathname } = useLocation();
  const welcome = pathname === '/';
  const wide = useMediaQuery(wideLayoutQuery);
  const strip = !wide && !welcome;
  const placement = strip ? 'strip' : 'alone';
  const focusedLink = useRef(-1);
  const remember = useCallback((nav: HTMLElement | null): (() => void) | undefined => {
    if (nav === null) return undefined;
    const links = [...nav.querySelectorAll('a')];
    if (document.activeElement === document.body) links[focusedLink.current]?.focus();
    focusedLink.current = -1;
    return () => {
      focusedLink.current = links.findIndex((link) => link === document.activeElement);
    };
  }, []);

  const { t } = useTranslation();
  const signIn =
    pathname === signInAddress ? null : (
      <nav ref={remember} aria-label={t('frame.navigation')} className="flex items-center gap-1.5 tablet:gap-2">
        <Link to={signInAddress} className={`${quietButtonClass} ${headerButtonSize}`}>
          {t('public.signIn')}
        </Link>
        {pathname === '/signup' || pathname.startsWith('/signup/') ? null : (
          <Link to="/signup" className={`${primaryButtonClass} ${headerButtonSize}`}>
            {t(welcome ? 'public.createAccount' : 'public.signUp')}
          </Link>
        )}
      </nav>
    );
  const narrowClass = 'mx-auto flex w-full max-w-page flex-wrap items-center px-4 py-4 tablet:px-8';
  return (
    <header id={welcome ? 'top' : undefined} className={welcome ? 'welcome-header' : wide ? headerClass : narrowClass}>
      <HomeLink />
      {welcome ? <div ref={setLinks} className="contents" /> : null}
      {wide ? null : signIn}
      <div className={strip ? 'flex w-full' : 'contents'}>
        <div
          className={strip ? 'flex items-center rounded-sm bg-hover p-0.5' : welcome ? 'welcome-switches' : 'contents'}
        >
          <LanguageSwitch placement={placement} />
          {strip ? <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" /> : null}
          <Suspense
            fallback={
              <span aria-hidden="true" className={switchGroupClass[placement]}>
                <span
                  className={welcome ? 'size-11' : 'h-11 w-33 desktop:pointer-fine:h-10 desktop:pointer-fine:w-30'}
                />
              </span>
            }
          >
            <ThemeSwitch compact={welcome} placement={placement} />
          </Suspense>
        </div>
      </div>
      {wide ? signIn : null}
    </header>
  );
}

export function PublicFrame({ children }: { readonly children?: ReactNode }): ReactElement {
  const { t } = useTranslation();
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
          <LanguageSwitch
            onChosen={(language): void => {
              setLanguageNotSaved(false);
              saveLanguageAfterPrevious(language).catch(() => {
                setLanguageNotSaved(true);
              });
            }}
          />
          <ActionButton
            busy={signing.state === 'busy'}
            onClick={signing.signOut}
            className="inline-flex min-h-11 items-center px-2 text-small text-accent-text hover:underline"
          >
            {signing.state === 'busy' ? t('frame.signingOut') : t('frame.signOut')}
          </ActionButton>
        </header>
      ) : (
        <SignedOutHeader setLinks={setLinks} />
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
