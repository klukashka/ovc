import { type ReactElement, type ReactNode, useCallback, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { Link, Outlet, matchPath, useLocation, useNavigate } from 'react-router';

import { useMediaQuery, wideLayoutQuery } from '../../app/context.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { useSession, useSessionState, useSignOut } from '../../lib/api/session.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { ActionButton, primaryButtonClass, quietButtonClass } from '../ui/Form.tsx';
import { EmblemSlot } from './EmblemSlot.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { SkipLink, mainContentId } from './SkipLink.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';

function HomeLink(): ReactElement {
  return (
    <Link to="/" className="public-home-link">
      <EmblemSlot unread={null} />
    </Link>
  );
}

export interface WelcomeHeaderSlots {
  readonly links: HTMLDivElement | null;
  readonly theme: HTMLDivElement | null;
}

function SignedOutHeader({
  setLinks,
  setTheme,
}: {
  readonly setLinks: (target: HTMLDivElement | null) => void;
  readonly setTheme: (target: HTMLDivElement | null) => void;
}): ReactElement {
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
  const signIn = matchPath(signInAddress, pathname) ? null : (
    <nav ref={remember} aria-label={t('frame.navigation')} className="public-links">
      <Link to={signInAddress} className={`${quietButtonClass} public-link`}>
        {t('public.signIn')}
      </Link>
      {matchPath('/signup/*', pathname) ? null : (
        <Link to="/signup" className={`${primaryButtonClass} public-link`}>
          {t(welcome ? 'public.createAccount' : 'public.signUp')}
        </Link>
      )}
    </nav>
  );
  return (
    <header id={welcome ? 'top' : undefined} className={welcome ? 'welcome-header' : 'public-header'}>
      <HomeLink />
      {welcome ? <div ref={setLinks} className="welcome-links-slot" /> : null}
      {wide ? null : signIn}
      <div className={strip ? 'flex w-full' : 'contents'}>
        <div className={strip ? 'public-switch-strip' : welcome ? 'welcome-switches' : 'contents'}>
          <LanguageSwitch placement={placement} />
          {strip ? <span aria-hidden="true" className="public-switch-divider" /> : null}
          {welcome ? <div ref={setTheme} className="welcome-theme-slot" /> : <ThemeSwitch placement={placement} />}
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
  const [theme, setTheme] = useState<HTMLDivElement | null>(null);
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
        <header className="public-header public-header-signed-in">
          <HomeLink />
          <LanguageSwitch
            onChosen={(language): void => {
              setLanguageNotSaved(false);
              saveLanguageAfterPrevious(language).catch(() => {
                setLanguageNotSaved(true);
              });
            }}
          />
          <ActionButton busy={signing.state === 'busy'} onClick={signing.signOut} className="public-sign-out">
            {signing.state === 'busy' ? t('frame.signingOut') : t('frame.signOut')}
          </ActionButton>
        </header>
      ) : (
        <SignedOutHeader setLinks={setLinks} setTheme={setTheme} />
      )}
      {signedIn && languageNotSaved ? (
        <p role="alert" className="public-alert">
          {t('frame.languageNotSaved')}
        </p>
      ) : null}
      {signedIn && signing.state === 'failed' ? (
        <p role="alert" className="public-alert">
          {t('frame.signOutFailed')}
        </p>
      ) : null}
      <main id={mainContentId} tabIndex={-1} className="public-main">
        {children ?? <Outlet context={{ links, theme } satisfies WelcomeHeaderSlots} />}
      </main>
    </div>
  );
}
