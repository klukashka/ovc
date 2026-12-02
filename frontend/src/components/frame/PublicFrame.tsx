import {
  type FocusEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { Link, Outlet, useNavigate } from 'react-router';

import { useMediaQuery, wideLayoutQuery } from '../../app/context.ts';
import { useApiClient } from '../../lib/api/client.ts';
import { useSession, useSessionState, useSignOut } from '../../lib/api/session.ts';
import type { Language } from '../../lib/i18n/resources.ts';
import { ActionButton } from '../ui/Form.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { SkipLink, mainContentId } from './SkipLink.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';

const headerClass = 'mx-auto flex w-full max-w-page flex-wrap items-center gap-4 px-4 py-4 tablet:px-8 desktop:px-14';

function HomeLink(): ReactElement {
  const { t } = useTranslation();
  return (
    <Link to="/" className="mr-auto inline-flex min-h-11 min-w-11 items-center font-serif text-heading">
      {t('app.name')}
    </Link>
  );
}

function SignInLinks(): ReactElement {
  const { t } = useTranslation();
  return (
    <nav aria-label={t('frame.navigation')} className="flex items-center gap-1">
      <Link
        to={signInAddress}
        className="inline-flex min-h-11 items-center px-2 text-small text-accent-text hover:underline"
      >
        {t('public.signIn')}
      </Link>
      <Link to="/signup" className="inline-flex min-h-11 items-center px-2 text-small text-accent-text hover:underline">
        {t('public.signUp')}
      </Link>
    </nav>
  );
}

function controlName(element: Element): string {
  return element.getAttribute('aria-label') ?? element.textContent;
}

function useFocusKeptAcrossLayouts(wide: boolean): {
  readonly header: RefObject<HTMLElement | null>;
  readonly onFocus: (event: FocusEvent<HTMLElement>) => void;
  readonly onBlur: (event: FocusEvent<HTMLElement>) => void;
} {
  const header = useRef<HTMLElement>(null);
  const focusedControl = useRef<string | null>(null);

  useLayoutEffect(() => {
    const name = focusedControl.current;
    const active = document.activeElement;
    if (name === null || (active !== null && active !== document.body && active.isConnected)) {
      return;
    }
    const controls = header.current?.querySelectorAll<HTMLElement>('a, button') ?? [];
    [...controls].find((control) => controlName(control) === name)?.focus();
  }, [wide]);

  return {
    header,
    onFocus: (event): void => {
      focusedControl.current = controlName(event.target);
    },
    onBlur: (event): void => {
      const next = event.relatedTarget;
      if (event.target.isConnected && !(next !== null && header.current?.contains(next) === true)) {
        focusedControl.current = null;
      }
    },
  };
}

function SignedOutHeader(): ReactElement {
  const wide = useMediaQuery(wideLayoutQuery);
  const { header, onFocus, onBlur } = useFocusKeptAcrossLayouts(wide);
  if (wide) {
    return (
      <header ref={header} onFocus={onFocus} onBlur={onBlur} className={headerClass}>
        <HomeLink />
        <LanguageSwitch />
        <ThemeSwitch />
        <SignInLinks />
      </header>
    );
  }
  return (
    <header
      ref={header}
      onFocus={onFocus}
      onBlur={onBlur}
      className="mx-auto flex w-full max-w-page flex-wrap items-center px-4 py-4 tablet:px-8"
    >
      <HomeLink />
      <SignInLinks />
      <div className="flex w-full">
        <div className="flex items-center rounded-sm bg-hover p-0.5">
          <LanguageSwitch placement="strip" />
          <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" />
          <ThemeSwitch placement="strip" />
        </div>
      </div>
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
        <SignedOutHeader />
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
        {children ?? <Outlet />}
      </main>
    </div>
  );
}
