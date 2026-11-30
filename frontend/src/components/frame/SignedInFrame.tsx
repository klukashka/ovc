import type { ParseKeys } from 'i18next';
import {
  type ReactElement,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { useTranslation } from 'react-i18next';
import { useScheduler } from '../../app/clock.ts';
import { Link, Outlet, useLocation, useMatch, useNavigate } from 'react-router';

import { useUnreadChannels } from '../../features/messages/unread.ts';
import { provisionallyLinked, useProvisionalLink } from '../../routes/provisionalLink.ts';

import {
  phoneLayoutQuery,
  savedSidebarLayoutQuery,
  useMediaQuery,
  usePreferences,
  wideLayoutQuery,
} from '../../app/context.ts';
import { preferenceKeys } from '../../lib/preferences/store.ts';
import { useRouteTitle } from '../../app/handles.ts';
import { type SectionCounts, hasNews } from '../../app/sections.ts';
import { useJoinRequestCount } from '../../app/joinRequestCount.ts';
import { useHomeworkCount } from '../../app/homeworkCount.ts';
import { type Me, type SignOut, useSignOut } from '../../lib/api/session.ts';
import { reachable, signInAddress } from '../../routes/access.ts';
import { signInPageReadyOrLimit } from '../../routes/signInPageModule.ts';
import { linkClass } from '../ui/Form.tsx';
import { SidebarIcon } from '../ui/icons.tsx';
import { FrameDialog } from './FrameDialog.tsx';
import { OfflineBanner } from './OfflineBanner.tsx';
import { BottomBar, MoreSheet, PhoneTopBar } from './PhoneFrame.tsx';
import { Sidebar, type RailTipProps } from './Sidebar.tsx';
import { PanelSeparator } from './PanelSeparator.tsx';
import { type PanelWidth, parsedWidth, serializedWidth, sidebarBounds } from './panelWidths.ts';
import { StudentConfirmation } from './StudentConfirmation.tsx';
import { SkipLink, mainContentId } from './SkipLink.tsx';

const widthMotion = 'duration-(--duration-menu) ease-quiet';

const iconButton =
  'relative inline-flex target items-center justify-center rounded-sm text-icon transition-colors duration-(--duration-press) ease-quiet hover:bg-hover hover:text-text';

function NewsDot(): ReactElement {
  return <span aria-hidden="true" className="absolute top-1 right-1 size-news-dot rounded-full bg-accent-text" />;
}

function ShowSidebarButton({
  buttonRef,
  news,
  expanded,
  onClick,
}: {
  readonly buttonRef: RefObject<HTMLButtonElement | null>;
  readonly news: boolean;
  readonly expanded: boolean;
  readonly onClick: () => void;
}): ReactElement {
  const { t } = useTranslation();
  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={news ? t('frame.showSidebarWithNews') : t('frame.showSidebar')}
      aria-expanded={expanded}
      data-frame-only=""
      data-frame-control="sidebarToggle"
      onClick={onClick}
      className={iconButton}
    >
      <SidebarIcon />
      {news ? <NewsDot /> : null}
    </button>
  );
}

function NarrowTopBar({
  title,
  showButton,
  news,
  overlayOpen,
  onShow,
}: {
  readonly title: ParseKeys | undefined;
  readonly showButton: RefObject<HTMLButtonElement | null>;
  readonly news: boolean;
  readonly overlayOpen: boolean;
  readonly onShow: () => void;
}): ReactElement {
  const { t } = useTranslation();
  const routeTitle = useRouteTitle();
  return (
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-border bg-bg px-2 py-1">
      <ShowSidebarButton buttonRef={showButton} news={news} expanded={overlayOpen} onClick={onShow} />
      <p className="flex-1 truncate text-strong">{t(title ?? routeTitle)}</p>
    </header>
  );
}

function ConfirmationBanner({ me }: { readonly me: Me }): ReactElement {
  const { t } = useTranslation();
  return (
    <section aria-label={t('frame.confirmationLabel')} className="border-b border-border bg-surface">
      <div className="mx-auto flex w-full max-w-page flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-small tablet:px-8 desktop:px-14">
        {me.role === 'student' ? (
          <StudentConfirmation email={me.email} />
        ) : (
          <>
            <p>{t('frame.confirmationBody', { email: me.email })}</p>
            <Link to="/verify-email" className={linkClass}>
              {t('frame.confirmationAction')}
            </Link>
          </>
        )}
      </div>
    </section>
  );
}

const pagePart = 'page';
const otherFramePart = 'frameOnly';

function focusedPart(target: EventTarget | null): string {
  if (!(target instanceof Element)) {
    return pagePart;
  }
  const control = target.closest('[data-frame-control]')?.getAttribute('data-frame-control');
  if (control !== undefined && control !== null) {
    return control;
  }
  if (target.closest('[data-frame-only]') !== null) {
    return otherFramePart;
  }
  return pagePart;
}

function shownElement(selector: string): HTMLElement | null {
  return (
    Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
      (element) => element.getClientRects().length > 0,
    ) ?? null
  );
}

function survivingControl(part: string): HTMLElement | null {
  if (part === otherFramePart) {
    return null;
  }
  return shownElement(`[data-frame-control="${part}"]`);
}

function useFrameSwitchFocus(frame: string): void {
  const lastFocused = useRef<string>(pagePart);
  const shownFrame = useRef(frame);

  useEffect(() => {
    function note(event: FocusEvent): void {
      lastFocused.current = focusedPart(event.target);
    }
    document.addEventListener('focusin', note);
    return (): void => {
      document.removeEventListener('focusin', note);
    };
  }, []);

  useEffect(() => {
    if (shownFrame.current === frame) {
      return;
    }
    shownFrame.current = frame;
    const active = document.activeElement;
    if (active !== null && active !== document.body && active.isConnected) {
      return;
    }
    if (lastFocused.current === pagePart) {
      return;
    }
    (survivingControl(lastFocused.current) ?? document.querySelector<HTMLElement>('main h1'))?.focus();
  }, [frame]);
}

function mainPadding(phone: boolean, phoneBars: boolean): string {
  if (!phone) {
    return 'py-8 desktop:py-12';
  }
  return phoneBars ? 'pt-8 pb-[calc(--spacing(8)+var(--bottom-bar-height,56px))]' : 'py-2';
}

export function SignedInFrame({
  me,
  title,
  children,
}: {
  readonly me: Me;
  readonly title?: ParseKeys;
  readonly children?: ReactNode;
}): ReactElement {
  const { t } = useTranslation();
  const preferences = usePreferences();
  const navigate = useNavigate();
  const wide = useMediaQuery(wideLayoutQuery);
  const savedFormApplies = useMediaQuery(savedSidebarLayoutQuery);
  const phone = useMediaQuery(phoneLayoutQuery);
  const automaticRail = wide && !savedFormApplies;
  const frameRoot = useRef<HTMLDivElement>(null);
  const [sidebarWidth, setSidebarWidth] = useState((): PanelWidth =>
    parsedWidth(preferences.read(preferenceKeys.sidebarWidth), sidebarBounds),
  );
  const conversationScreen = useMatch('/messages/:channelId') !== null;
  const phoneBars = phone && !conversationScreen;
  const [sidebarShown, setSidebarShown] = useState(() => preferences.read(preferenceKeys.sidebar) !== 'hidden');
  const rail = wide && (automaticRail || !sidebarShown);
  const [motion, setMotion] = useState(wide);
  if (!wide && motion) {
    setMotion(false);
  }
  useEffect(() => {
    if (!wide || motion) {
      return undefined;
    }
    const frame = requestAnimationFrame(() => {
      setMotion(true);
    });
    return (): void => {
      cancelAnimationFrame(frame);
    };
  }, [wide, motion]);
  const [overlayOpen, setOverlayOpen] = useState(false);
  if ((wide || phone) && overlayOpen) {
    setOverlayOpen(false);
  }
  const [railOverlayOpen, setRailOverlayOpen] = useState(false);
  if (!automaticRail && railOverlayOpen) {
    setRailOverlayOpen(false);
  }
  const { pathname } = useLocation();
  const [overlayPath, setOverlayPath] = useState(pathname);
  if (overlayPath !== pathname) {
    setOverlayPath(pathname);
    setOverlayOpen(false);
    setRailOverlayOpen(false);
  }
  const [sheetOpen, setSheetOpen] = useState(false);
  if (!phoneBars && sheetOpen) {
    setSheetOpen(false);
  }
  const sheetShown = useRef(sheetOpen);
  const moreButton = useRef<HTMLButtonElement>(null);
  const [signOutFailedAbovePage, setSignOutFailedAbovePage] = useState(false);
  const scheduler = useScheduler();
  const signing = useSignOut(
    () => {
      void navigate(signInAddress, { replace: true });
    },
    () => {
      if (!sheetShown.current) {
        setSignOutFailedAbovePage(true);
        moreButton.current?.focus();
      }
    },
    () => signInPageReadyOrLimit(scheduler),
  );
  const sheetSigning: SignOut = {
    state: signing.state,
    signOut: () => {
      setSignOutFailedAbovePage(false);
      signing.signOut();
    },
  };
  useEffect(() => {
    sheetShown.current = sheetOpen;
  }, [sheetOpen]);
  useFrameSwitchFocus(`${String(phone)}:${String(wide)}:${String(savedFormApplies)}`);
  const showButton = useRef<HTMLButtonElement>(null);
  const collapseButton = useRef<HTMLButtonElement>(null);
  const expandButton = useRef<HTMLButtonElement>(null);
  const toggleAfterSwitch = useRef<RefObject<HTMLButtonElement | null> | null>(null);
  useLayoutEffect(() => {
    const target = toggleAfterSwitch.current;
    toggleAfterSwitch.current = null;
    target?.current?.focus();
  }, [sidebarShown]);
  const students = useJoinRequestCount(me);
  const linked = provisionallyLinked(useProvisionalLink(me));
  const chatUnread = useUnreadChannels(reachable(me, '/messages', linked));
  const homework = useHomeworkCount(
    me.role,
    me.role === 'tutor' ? me.email_verified : reachable(me, '/homework', linked),
  );
  const counts: SectionCounts = {
    students,
    messages: chatUnread,
    homework,
  };
  const news = hasNews(counts);

  const rememberSidebar = useCallback(
    (shown: boolean) => {
      setSidebarShown(shown);
      preferences.write(preferenceKeys.sidebar, shown ? 'shown' : 'hidden');
    },
    [preferences],
  );

  const closeOverlay = useCallback(() => {
    setOverlayOpen(false);
  }, []);

  const closeRailOverlay = useCallback(() => {
    setRailOverlayOpen(false);
  }, []);

  const closeSheet = useCallback(() => {
    setSheetOpen(false);
  }, []);

  const collapseControl = (
    <button
      ref={collapseButton}
      type="button"
      aria-label={t('frame.collapseSidebar')}
      data-frame-control="sidebarToggle"
      onClick={() => {
        toggleAfterSwitch.current = expandButton;
        rememberSidebar(false);
      }}
      className={iconButton}
    >
      <SidebarIcon />
    </button>
  );

  const expandControl = (tipProps: RailTipProps): ReactNode => (
    <button
      {...tipProps}
      ref={expandButton}
      type="button"
      aria-label={t('frame.expandSidebar')}
      aria-expanded={automaticRail ? railOverlayOpen : undefined}
      data-frame-control="sidebarToggle"
      onClick={() => {
        if (automaticRail) {
          setRailOverlayOpen(true);
          return;
        }
        toggleAfterSwitch.current = collapseButton;
        rememberSidebar(true);
      }}
      className={`${iconButton} size-11`}
    >
      <SidebarIcon />
    </button>
  );

  const closeOverlays = (): void => {
    setOverlayOpen(false);
    setRailOverlayOpen(false);
  };

  const overlaySidebar = <Sidebar me={me} counts={counts} headerAction={null} onNavigate={closeOverlays} />;

  return (
    <div
      ref={frameRoot}
      data-panel-frame=""
      style={{ '--sidebar-width': `${String(sidebarWidth)}px` } as CSSProperties}
      className="min-h-dvh bg-bg text-text"
    >
      <SkipLink />
      {wide ? (
        <aside
          id="frame-sidebar"
          data-frame-only=""
          data-frame-rail={rail ? '' : undefined}
          className={`fixed inset-y-0 left-0 z-20 border-r border-border ${motion ? `transition-[width] ${widthMotion}` : ''} ${rail ? 'w-rail' : 'w-(--sidebar-width)'}`}
        >
          <Sidebar
            me={me}
            counts={counts}
            headerAction={collapseControl}
            footerAction={expandControl}
            rail={rail}
            fixed
            onNavigate={closeOverlays}
          />
          {rail ? null : (
            <PanelSeparator
              label={t('frame.sidebarWidth')}
              panelId="frame-sidebar"
              value={sidebarWidth}
              saved={sidebarWidth}
              bounds={sidebarBounds}
              root={frameRoot}
              variable="--sidebar-width"
              sidebar
              onChange={(width): void => {
                setSidebarWidth(width);
                preferences.write(preferenceKeys.sidebarWidth, serializedWidth(width, sidebarBounds));
              }}
            />
          )}
        </aside>
      ) : null}
      {automaticRail ? (
        <FrameDialog
          open={railOverlayOpen}
          onClose={closeRailOverlay}
          returnFocus={expandButton}
          label={t('frame.sidebar')}
          className="m-0 h-dvh max-h-none w-sidebar max-w-overlay-cap bg-transparent p-0 text-text"
        >
          {overlaySidebar}
        </FrameDialog>
      ) : null}
      {wide || phone ? null : (
        <>
          <NarrowTopBar
            title={title}
            showButton={showButton}
            news={news}
            overlayOpen={overlayOpen}
            onShow={() => {
              setOverlayOpen(true);
            }}
          />
          <FrameDialog
            open={overlayOpen}
            onClose={closeOverlay}
            returnFocus={showButton}
            label={t('frame.sidebar')}
            className="m-0 h-dvh max-h-none w-sidebar max-w-overlay-cap bg-transparent p-0 text-text"
          >
            {overlaySidebar}
          </FrameDialog>
        </>
      )}
      {phoneBars ? <PhoneTopBar me={me} /> : null}
      <div
        data-frame-content=""
        className={
          wide
            ? `${motion ? `transition-[padding-inline-start] ${widthMotion}` : ''} ${rail ? 'ps-(--container-rail)' : 'ps-(--sidebar-width)'}`
            : ''
        }
      >
        <OfflineBanner />
        {me.state === 'unverified' ? <ConfirmationBanner me={me} /> : null}
        {signOutFailedAbovePage && signing.state === 'failed' ? (
          <p role="alert" className="border-b border-border px-4 py-3 text-small text-danger">
            {t('frame.signOutFailed')}
          </p>
        ) : null}
        <main
          id={mainContentId}
          tabIndex={-1}
          className={`mx-auto w-full px-4 outline-none tablet:px-8 desktop:px-14 ${wide ? `${motion ? `transition-[max-width] ${widthMotion}` : ''} ${rail ? 'max-w-[calc(var(--container-page)-var(--container-rail)+var(--sidebar-width))]' : 'max-w-page'}` : 'max-w-page'} ${mainPadding(phone, phoneBars)}`}
        >
          {children ?? <Outlet />}
        </main>
      </div>
      {phoneBars ? (
        <>
          <BottomBar
            me={me}
            linked={linked}
            counts={counts}
            sheetOpen={sheetOpen}
            moreButton={moreButton}
            onMore={() => {
              setSignOutFailedAbovePage(false);
              setSheetOpen(true);
            }}
          />
          <MoreSheet
            me={me}
            linked={linked}
            counts={counts}
            open={sheetOpen}
            onClose={closeSheet}
            moreButton={moreButton}
            signing={sheetSigning}
          />
        </>
      ) : null}
    </div>
  );
}
