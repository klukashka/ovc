import { type ReactElement, useCallback, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';

import { useMediaQuery, wideLayoutQuery } from '../../app/context.ts';
import { signInAddress } from '../../routes/access.ts';
import { primaryButtonClass, quietButtonClass } from '../ui/Form.tsx';
import { LanguageSwitch } from './LanguageSwitch.tsx';
import { ThemeSwitch } from './ThemeSwitch.tsx';

const headerButtonSize = 'max-tablet:px-2 max-tablet:text-small desktop:pointer-fine:min-h-10';

export default function SignedOutHeader({
  setLinks,
  children,
  headerClass,
}: {
  readonly children: ReactElement;
  readonly headerClass: string;
  readonly setLinks: (target: HTMLDivElement | null) => void;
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
      {children}
      {welcome ? <div ref={setLinks} className="contents" /> : null}
      {wide ? null : signIn}
      <div className={strip ? 'flex w-full' : 'contents'}>
        <div
          className={strip ? 'flex items-center rounded-sm bg-hover p-0.5' : welcome ? 'welcome-switches' : 'contents'}
        >
          <LanguageSwitch placement={placement} />
          {strip ? <span aria-hidden="true" className="mx-1 h-6 w-px bg-border-strong" /> : null}
          <ThemeSwitch compact={welcome} placement={placement} />
        </div>
      </div>
      {wide ? signIn : null}
    </header>
  );
}
