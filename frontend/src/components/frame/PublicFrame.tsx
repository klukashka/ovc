import {
  type ReactElement,
  type ReactNode,
  type RefObject,
  createContext,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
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
import { ThemeSwitch } from './ThemeSwitch.tsx';

const headerButtonSize = 'max-tablet:px-2 max-tablet:text-small desktop:pointer-fine:min-h-10';
const headerClass = 'mx-auto flex w-full max-w-page flex-wrap items-center gap-4 px-4 py-4 tablet:px-8 desktop:px-14';

function HomeLink(): ReactElement {
  return (
    <Link to="/" className="mr-auto inline-flex min-h-11 min-w-11 items-center font-serif text-heading">
      <EmblemSlot unread={null} />
    </Link>
  );
}

function SignInLinks({ welcome = false }: { readonly welcome?: boolean }): ReactElement {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('frame.navigation')} className="flex items-center gap-1.5 tablet:gap-2">
      <Link to={signInAddress} className={`${quietButtonClass} ${headerButtonSize}`}>
        {t('public.signIn')}
      </Link>
      <Link to="/signup" className={`${primaryButtonClass} ${headerButtonSize}`}>
        {t(welcome ? 'public.createAccount' : 'public.signUp')}
      </Link>
    </nav>
  );
}

function controlName(element: Element): string {
  return element.getAttribute('aria-label') ?? element.textContent;
}

function LayoutFocusWitness({ onLayoutLeft }: { readonly onLayoutLeft: () => void }): null {
  useLayoutEffect(() => onLayoutLeft, [onLayoutLeft]);
  return null;
}

interface LayoutFocus {
  readonly headerRef: RefObject<HTMLElement | null>;
  readonly recordLeavingFocus: () => void;
}

function useFocusKeptAcrossLayouts(wide: boolean): LayoutFocus {
  const headerRef = useRef<HTMLElement>(null);
  const leaving = useRef<string | null>(null);
  const recordLeavingFocus = useCallback((): void => {
    const active = document.activeElement;
    leaving.current = active !== null && headerRef.current?.contains(active) === true ? controlName(active) : null;
  }, []);

  useLayoutEffect(() => {
    const control = leaving.current;
    leaving.current = null;
    const active = document.activeElement;
    if (control === null || (active !== null && active !== document.body && active.isConnected)) {
      return;
    }
    const controls = headerRef.current?.querySelectorAll<HTMLElement>('a, button') ?? [];
    [...controls].find((candidate) => controlName(candidate) === control)?.focus();
  }, [wide]);

  return { headerRef, recordLeavingFocus };
}

export const WelcomeLinksContext = createContext<HTMLDivElement | null>(null);

function SignedOutHeader({ setLinks }: { readonly setLinks: (target: HTMLDivElement | null) => void }): ReactElement {
  const welcome = useLocation().pathname === '/';
  const wide = useMediaQuery(wideLayoutQuery);
  const { headerRef, recordLeavingFocus } = useFocusKeptAcrossLayouts(wide);
  const narrowClass = 'mx-auto flex w-full max-w-page flex-wrap items-center px-4 py-4 tablet:px-8';
  return (
    <header
      id={welcome ? 'top' : undefined}
      ref={headerRef}
      className={welcome ? 'welcome-header' : wide ? headerClass : narrowClass}
    >
      <LayoutFocusWitness key={wide ? 'wide' : 'narrow'} onLayoutLeft={recordLeavingFocus} />
      <HomeLink />
      {welcome ? <div ref={setLinks} className="contents" /> : null}
      {wide ? null : <SignInLinks welcome={welcome} />}
      {welcome || wide ? (
        <div className={welcome ? 'welcome-switches' : 'contents'}>
          <LanguageSwitch />
          <ThemeSwitch />
        </div>
      ) : (
        <div className="flex w-full">
          <div className="flex items-center rounded-sm bg-hover p-0.5">
            <LanguageSwitch placement="strip" />
            <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" />
            <ThemeSwitch placement="strip" />
          </div>
        </div>
      )}
      {wide ? <SignInLinks welcome={welcome} /> : null}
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
        <WelcomeLinksContext value={links}>{children ?? <Outlet />}</WelcomeLinksContext>
      </main>
    </div>
  );
}
