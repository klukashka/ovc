import './styles.css';

import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { RouterProvider } from 'react-router';

import { applyAccountPreferences, darkSchemeQuery, followSystemTheme } from './app/accountPreferences.ts';
import { ConnectionContext, ConnectionState } from './app/connectionState.ts';
import { PreferencesContext } from './app/context.ts';
import { DocumentLifecycle } from './app/documentLifecycle.ts';
import { FollowingQueryClient, accountCacheOwnership } from './app/queryClient.ts';
import { ApiClientContext, createApiClient } from './lib/api/client.ts';
import { type Me, Session, SessionContext, browserLocks, browserScheduler } from './lib/api/session.ts';
import { httpAuthTransport } from './lib/api/transport.ts';
import { createI18n } from './lib/i18n/i18n.ts';
import { isLanguage } from './lib/i18n/resources.ts';
import { browserPreferenceStoreOrMemory } from './lib/preferences/store.ts';
import { applyPushAccount } from './lib/push/pushLifecycleEntry.ts';
import { lastInputWasKeyboard } from './components/frame/inputModality.ts';
import { createRouter } from './routes/router.tsx';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('The #root element is missing from index.html');
}

const documentLanguage = document.documentElement.lang;
const i18n = await createI18n(isLanguage(documentLanguage) ? documentLanguage : 'ru');
i18n.on('languageChanged', (language: string) => {
  document.documentElement.lang = language;
});
const preferences = browserPreferenceStoreOrMemory();
const origin = window.location.origin;
const session = new Session({
  origin,
  transport: httpAuthTransport(origin, window.fetch.bind(window)),
  locks: browserLocks(navigator.locks),
  scheduler: browserScheduler,
});
const apiClient = createApiClient(origin, session.authorizedFetch);
const queryClient = new FollowingQueryClient();
const documentLifecycle = new DocumentLifecycle(
  { events: window, loaded: (): boolean => document.readyState === 'complete' },
  browserScheduler,
  queryClient,
);
const connection = new ConnectionState(browserScheduler);
connection.follow(session);

const ownAccountCache = accountCacheOwnership(queryClient);
let appliedAccount: Me | null = null;
let realtimeRequested = false;
session.subscribe(() => {
  const state = session.snapshot();
  const account = state.kind === 'signedIn' ? state.me : null;
  if (account !== null && !realtimeRequested) {
    realtimeRequested = true;
    import('./app/realtime.ts')
      .then(({ startRealtime }) => {
        startRealtime(session, queryClient, origin, connection, documentLifecycle);
      })
      .catch(reportError);
  }
  ownAccountCache(account);
  if (state.kind === 'signedOut' || (state.kind === 'signedIn' && account !== appliedAccount)) {
    const epoch = session.currentEpoch();
    applyPushAccount(
      session,
      account,
      session.currentAccessToken(),
      () => session.currentEpoch() === epoch && session.snapshot() === state,
    );
  }
  if (account === null || account === appliedAccount) {
    appliedAccount = account;
    return;
  }
  appliedAccount = account;
  applyAccountPreferences(
    account,
    preferences,
    i18n,
    document.documentElement,
    window.matchMedia(darkSchemeQuery).matches,
  ).catch(reportError);
});
followSystemTheme(document.documentElement, window.matchMedia(darkSchemeQuery));
const router = createRouter();
if (location.pathname === '/login' && new URLSearchParams(location.search).get('external') === 'finish') {
  const signal = AbortSignal.timeout(10_000);
  const showOutcome = (success: boolean): void => {
    const address = new URL(location.href);
    if (address.pathname === '/login' && address.searchParams.get('external') === 'finish') {
      if (success) address.searchParams.delete('external');
      else address.searchParams.set('external', 'failed');
      void router.navigate(address.pathname + address.search + address.hash, { replace: true });
    }
  };
  let finished = false;
  const recover = (): void => {
    if (finished) return;
    finished = true;
    showOutcome(false);
    void session.start();
  };
  signal.addEventListener('abort', recover, { once: true });
  void import('./features/auth/finishExternalSignIn.ts')
    .then(({ requestExternalSignIn }) => requestExternalSignIn(session, signal))
    .then(async (token) => {
      signal.throwIfAborted();
      finished = true;
      signal.removeEventListener('abort', recover);
      await session.adopt(token).catch(() => undefined);
      if (session.snapshot().kind === 'signedIn') showOutcome(true);
      else {
        showOutcome(false);
        void session.start();
      }
    })
    .catch(() => {
      signal.removeEventListener('abort', recover);
      if (finished) showOutcome(false);
      else recover();
    });
} else {
  void session.start();
}

let firstHint: { target: Element; started: number; focus: boolean } | undefined;
let cancelLoad: (() => void) | undefined;
let loadingHints = false;
let waitForMovement = false;
const pendingHints = new AbortController();
const hintOptions = { capture: true, signal: pendingHints.signal };
function forgetHint(): void {
  cancelLoad?.();
  cancelLoad = undefined;
  firstHint = undefined;
}
function requestHints(event: PointerEvent | FocusEvent): void {
  const focus = event.type === 'focusin';
  if (
    focus
      ? !lastInputWasKeyboard()
      : waitForMovement || !(event instanceof PointerEvent && event.pointerType === 'mouse' && event.buttons === 0)
  )
    return;
  const target = event.target instanceof Element ? event.target.closest('[data-hint]') : null;
  if (!target || (!focus && target === firstHint?.target)) return;
  forgetHint();
  firstHint = { target, started: browserScheduler.wallClock(), focus };
  if (loadingHints) return;
  if (focus) loadHints();
  else cancelLoad = browserScheduler.schedule(150, loadHints);
}
function loadHints(): void {
  if (!firstHint?.target.isConnected) {
    forgetHint();
    return;
  }
  loadingHints = true;
  void import('./components/ui/Tooltip.tsx')
    .then(({ subscribe }) => {
      subscribe(browserScheduler, firstHint);
    })
    .catch(() => {
      console.error('action_hints_load_failed');
    })
    .finally(() => {
      pendingHints.abort();
      forgetHint();
    });
}
document.addEventListener(
  'scroll',
  () => {
    if (firstHint && !firstHint.focus) {
      forgetHint();
      waitForMovement = true;
    }
  },
  hintOptions,
);
document.addEventListener(
  'pointermove',
  (event) => {
    if (waitForMovement) {
      waitForMovement = false;
      requestHints(event);
    }
  },
  hintOptions,
);
window.addEventListener('blur', forgetHint, { signal: pendingHints.signal });
window.addEventListener('resize', forgetHint, hintOptions);
document.addEventListener('pointerover', requestHints, hintOptions);
document.addEventListener('focusin', requestHints, hintOptions);
document.addEventListener(
  'pointerout',
  (event) => {
    if (!firstHint?.focus && !(event.relatedTarget instanceof Node && firstHint?.target.contains(event.relatedTarget)))
      forgetHint();
  },
  hintOptions,
);
document.addEventListener('pointerdown', forgetHint, hintOptions);
document.addEventListener('keydown', forgetHint, hintOptions);
document.addEventListener('click', forgetHint, hintOptions);

createRoot(rootElement).render(
  <StrictMode>
    <ConnectionContext value={connection}>
      <PreferencesContext value={preferences}>
        <SessionContext value={session}>
          <ApiClientContext value={apiClient}>
            <QueryClientProvider client={queryClient}>
              <I18nextProvider i18n={i18n}>
                <RouterProvider router={router} flushSync={flushSync} />
              </I18nextProvider>
            </QueryClientProvider>
          </ApiClientContext>
        </SessionContext>
      </PreferencesContext>
    </ConnectionContext>
  </StrictMode>,
);
