import type { ReadinessFailure, ReadinessPhase } from './navigation-readiness.ts';
import {
  BankRequestPhase,
  type BankRequestPhaseKind,
  HttpNegativePhase,
  LanguageFailurePhase,
  type HttpNegative,
} from './diagnostic-expectations.ts';
import {
  type FailedRequestAt,
  type NoticeAt,
  PageActivityRecorder,
  frameLookupFailureCounts,
  navigationCancellationNoticeAddress,
  unforgivenNotices,
} from './request-failures.ts';
import {
  type RedactedFailedRequest,
  redactAddress,
  redactFailedRequest,
  redactMethod,
  redactText,
} from './diagnostic-redaction.ts';
import { test } from '@playwright/test';
import type { Browser, BrowserContext, BrowserContextOptions, Page, Request } from '@playwright/test';

export interface BoundedDiagnosticEvidence {
  readonly kind: 'readiness' | 'warning' | 'http_phase';
  readonly phase?: ReadinessPhase;
  readonly reason?: ReadinessFailure;
  readonly generation?: number;
  readonly pending?: number;
  readonly missing?: number;
  readonly opens?: number;
  readonly ready?: number;
  readonly closes?: number;
  readonly declared?: number;
  readonly matched?: number;
  readonly completed?: number;
  readonly faults?: number;
  readonly classification?: 'forced_layout' | 'other';
  readonly provenance?: 'injected_evaluator' | 'own_asset' | 'other';
}
const diagnosticCounts = new Map<string, number>();
export function emitBoundedDiagnostic(evidence: BoundedDiagnosticEvidence): void {
  if (process.env.E2E_READINESS_DIAGNOSTICS !== '1') return;
  const id = test.info().testId;
  const count = (diagnosticCounts.get(id) ?? 0) + 1;
  diagnosticCounts.set(id, count);
  if (count > 128) throw new Error('diagnostic_evidence_overflow');
  process.stdout.write(`OVC_SAFE_DIAGNOSTIC ${JSON.stringify(evidence)}\n`);
}

export type DiagnosticCategory =
  'console_warning' | 'console_error' | 'page_error' | 'http_error' | 'request_failure' | 'expectation_failure';
export type DiagnosticRoute = 'messages' | 'settings' | 'authentication' | 'unknown';
export interface DiagnosticRecord {
  readonly category: DiagnosticCategory;
  readonly classification: 'unknown';
  readonly engine: string;
  readonly stage: string;
  readonly route: DiagnosticRoute;
  readonly count: number;
}
export interface FailedRequestEvidence {
  readonly method: string;
  readonly address: string;
  readonly reason: string;
}
export type DiagnosticEvidence =
  | { readonly text: string; readonly source: string }
  | { readonly method: string; readonly path: string; readonly status: number }
  | FailedRequestEvidence;
type RedactedEvidence =
  | { readonly text: string; readonly source: string }
  | { readonly method: string; readonly path: string; readonly status: number }
  | RedactedFailedRequest;
export type DiagnosticDetail = {
  readonly category: DiagnosticCategory;
  readonly engine: string;
  readonly stage: string;
  readonly route: DiagnosticRoute;
  readonly page: string;
} & (RedactedEvidence | { readonly evidence: 'counted_only' });
export interface DiagnosticDetails {
  readonly details: readonly DiagnosticDetail[];
  readonly omitted: number;
}
const detailLimit = 50;
const failureDetailLimit = 10;

function redactedEvidence(evidence: DiagnosticEvidence | undefined): RedactedEvidence | { evidence: 'counted_only' } {
  if (evidence === undefined) return { evidence: 'counted_only' };
  if ('text' in evidence) return { text: redactText(evidence.text), source: redactAddress(evidence.source) };
  if ('reason' in evidence) return redactFailedRequest(evidence.method, evidence.address, evidence.reason);
  return { method: redactMethod(evidence.method), path: redactAddress(evidence.path), status: evidence.status };
}

export interface BankRequestExpectation {
  readonly expect: (request: Request) => void;
  readonly close: () => Promise<void>;
}

export interface ConsoleExpectation {
  readonly expected: string[];
  readonly abortedPaths: RegExp[];
  readonly expectedWarnings: Map<string, number>;
}
interface PageNavigations {
  readonly recorder: PageActivityRecorder;
  readonly failures: FailedRequestAt[];
  readonly notices: NoticeAt[];
  readonly settled: Set<NoticeAt>;
}

export interface ObservedBrowser {
  readonly newContext: (options?: BrowserContextOptions) => Promise<BrowserContext>;
}

export function diagnosticRoute(address: string): DiagnosticRoute {
  if (!URL.canParse(address)) return 'unknown';
  const path = new URL(address).pathname;
  if (path === '/messages' || path.startsWith('/messages/')) return 'messages';
  if (path === '/settings' || path.startsWith('/settings/')) return 'settings';
  if (['/sign-in', '/sign-up', '/verify-email', '/reset-password', '/unsubscribe'].includes(path))
    return 'authentication';
  return 'unknown';
}

export function observeBrowserContext(
  context: BrowserContext,
  engine: string,
  stage = 'journey',
  workerPreviewOrigin?: string,
): {
  readonly finish: () => Promise<void>;
  readonly records: () => readonly DiagnosticRecord[];
  readonly details: () => DiagnosticDetails;
  readonly expect: (page: Page) => ConsoleExpectation;
  readonly expectHttp: (page: Page, negative: HttpNegative) => void;
  readonly beginBankRequestPhase: (
    page: Page,
    origin: string,
    kind: BankRequestPhaseKind,
    count: number,
  ) => BankRequestExpectation;
  readonly expectedBankFailure: (request: Request) => boolean;
  readonly finishHttp: (page: Page) => Promise<void>;
  readonly beginLanguageFailure: (page: Page, origin: string, language: 'en' | 'ru') => void;
  readonly finishLanguageFailure: (page: Page) => Promise<void>;
  readonly requestFailure: (page: Page, pageAddress: string, request: FailedRequestEvidence) => void;
  readonly verify: () => void;
  readonly warnings: () => number;
  readonly errors: () => number;
} {
  const records = new Map<string, DiagnosticRecord>();
  const details: DiagnosticDetail[] = [];
  let omittedDetails = 0;
  const expectations = new Map<Page, ConsoleExpectation>();
  const record = (
    category: DiagnosticCategory,
    page: Page | null,
    evidence?: DiagnosticEvidence,
    pageAddress: string | undefined = page?.url(),
  ): void => {
    const route = diagnosticRoute(pageAddress ?? '');
    if (details.length < detailLimit) {
      details.push({
        category,
        engine,
        stage,
        route,
        page: pageAddress === undefined ? 'unknown' : redactAddress(pageAddress),
        ...redactedEvidence(evidence),
      });
    } else {
      omittedDetails = Math.min(1_000_000, omittedDetails + 1);
    }
    const key = `${category}:${route}`;
    const previous = records.get(key);
    records.set(key, {
      category,
      classification: 'unknown',
      engine,
      stage,
      route,
      count: Math.min(1_000_000, (previous?.count ?? 0) + 1),
    });
  };
  const bankPhases = new Map<Page, BankRequestPhase>();
  const bankPhaseCounts = new Map<Page, number>();
  const bankRequests = new WeakMap<Request, { readonly phase: BankRequestPhase; readonly id: number }>();
  const bankFailures = new WeakSet<Request>();
  const terminalRequests = new WeakSet<Request>();
  const finishBankPhase = (page: Page, phase: BankRequestPhase): boolean => {
    bankPhases.delete(page);
    const result = phase.finish();
    for (let index = 0; index < result.requestFailures; index += 1) record('expectation_failure', page);
    for (let index = 0; index < result.consoleFailures; index += 1) record('console_error', page);
    return result.requestFailures === 0 && result.consoleFailures === 0;
  };
  const phases = new Map<Page, HttpNegativePhase>();
  const languages = new Map<Page, LanguageFailurePhase>();
  const started = new Map<Request, { readonly phase: HttpNegativePhase; readonly id: number }>();
  const pending = new Map<Page, Set<Promise<void>>>();
  let sequence = 0;
  const finishPhase = (page: Page): void => {
    const phase = phases.get(page);
    if (phase === undefined) return;
    phases.delete(page);
    for (const [request, entry] of started) if (entry.phase === phase) started.delete(request);
    emitBoundedDiagnostic({ kind: 'http_phase', ...phase.evidence() });
    const result = phase.finish();
    for (let index = 0; index < result.httpFailures; index += 1) record('http_error', page);
    for (let index = 0; index < result.consoleFailures; index += 1) record('console_error', page);
  };
  const finishLanguage = (page: Page, phase: LanguageFailurePhase): void => {
    const valid = phase.finish();
    for (let index = 0; index < phase.unexpectedWarnings(); index += 1) record('console_warning', page);
    if (!valid && (phase.expectedWarningMissing() || phase.unexpectedWarnings() === 0))
      record('expectation_failure', page);
  };
  const navigations = new Map<Page, PageNavigations>();
  const startedAt = new WeakMap<Request, number>();
  const answered = new WeakSet<Request>();
  const navigationsOf = (page: Page): PageNavigations => {
    const existing = navigations.get(page);
    if (existing !== undefined) return existing;
    const created: PageNavigations = {
      recorder: new PageActivityRecorder(),
      failures: [],
      notices: [],
      settled: new Set(),
    };
    navigations.set(page, created);
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) created.recorder.mainFrameNavigated(frame.url());
    });
    return created;
  };
  const settleNotices = (): void => {
    for (const [page, tracked] of navigations) {
      const unsettled = new Set(tracked.notices.filter((notice) => !tracked.settled.has(notice)));
      if (unsettled.size === 0) continue;
      for (const notice of unforgivenNotices(tracked.notices, tracked.failures, tracked.recorder.activity()))
        if (unsettled.has(notice)) record('page_error', page, { text: notice.text, source: '' }, notice.pageAddress);
      for (const notice of unsettled) tracked.settled.add(notice);
    }
  };
  context.on('page', (page) => {
    navigationsOf(page);
  });
  if (workerPreviewOrigin !== undefined && !/^https:\/\/127\.0\.0\.1:[1-9]\d{0,4}$/.test(workerPreviewOrigin)) {
    throw new Error('the expected push worker is restricted to the loopback preview');
  }
  const workerScriptAddresses = new Set(
    workerPreviewOrigin === undefined
      ? []
      : ['ru', 'en'].map((language) => `${workerPreviewOrigin}/sw.js?lang=${language}`),
  );
  const workerScripts = new WeakSet<Request>();
  const installedWorkerScripts = new Set<string>();
  const issuedBeforeItsFrame = new WeakSet<Request>();
  const pageOf = (request: Request): Page | null => {
    try {
      return request.frame().page();
    } catch (thrown: unknown) {
      if (frameLookupFailureCounts(thrown)) {
        record('page_error', null);
      } else {
        issuedBeforeItsFrame.add(request);
      }
      return null;
    }
  };
  context.on('request', (request) => {
    if (request.serviceWorker() !== null && request.method() === 'GET' && workerScriptAddresses.has(request.url())) {
      workerScripts.add(request);
      return;
    }
    const page = pageOf(request);
    if (page === null) return;
    startedAt.set(
      request,
      navigationsOf(page).recorder.request(request.isNavigationRequest() && request.frame() === page.mainFrame()),
    );
    const phase = phases.get(page);
    languages.get(page)?.request(request.url());
    if (phase !== undefined) {
      if (started.size >= 2000) {
        record('http_error', page, { text: 'tracked_request_limit_reached', source: request.url() });
        return;
      }
      sequence += 1;
      phase.start(sequence, request.method(), request.url());
      started.set(request, { phase, id: sequence });
    }
  });
  context.on('requestfinished', (request) => {
    terminalRequests.add(request);
    const entry = bankRequests.get(request);
    if (entry !== undefined && !entry.phase.terminal(entry.id, request.method(), request.url(), 'finished'))
      record('expectation_failure', pageOf(request));
  });
  context.on('requestfailed', (request) => {
    terminalRequests.add(request);
    if (workerScripts.has(request)) {
      record('request_failure', null, {
        method: request.method(),
        address: request.url(),
        reason: request.failure()?.errorText ?? 'unknown',
      });
      return;
    }
    const page = pageOf(request);
    const bankEntry = bankRequests.get(request);
    if (bankEntry !== undefined) {
      if (
        bankEntry.phase.terminal(
          bankEntry.id,
          request.method(),
          request.url(),
          'failed',
          request.failure()?.errorText ?? '',
        )
      )
        bankFailures.add(request);
      else record('request_failure', page);
    }
    if (page === null) {
      if (issuedBeforeItsFrame.has(request))
        record('request_failure', null, {
          method: request.method(),
          address: request.url(),
          reason: request.failure()?.errorText ?? 'unknown',
        });
      return;
    }
    const tracked = navigationsOf(page);
    tracked.failures.push({
      address: request.url(),
      failed: {
        method: request.method(),
        description: request.method(),
        reason: request.failure()?.errorText ?? '',
        answered: answered.has(request),
        started: startedAt.get(request) ?? Number.POSITIVE_INFINITY,
        failed: tracked.recorder.failed(),
      },
    });
    languages.get(page)?.failure(request.url(), request.failure() !== null);
  });
  context.on('response', (response) => {
    answered.add(response.request());
    if (workerScripts.has(response.request())) {
      if (response.status() === 200 || response.status() === 304) installedWorkerScripts.add(response.url());
      else record('http_error', null, { method: 'GET', path: response.url(), status: response.status() });
      return;
    }
    const bankEntry = bankRequests.get(response.request());
    if (
      bankEntry?.phase.response(bankEntry.id, response.request().method(), response.url(), response.status()) === true
    ) {
      bankFailures.add(response.request());
      return;
    }
    if (response.status() < 400) return;
    const request = response.request();
    const page = pageOf(request);
    if (page === null) {
      if (issuedBeforeItsFrame.has(request))
        record('http_error', null, { method: request.method(), path: response.url(), status: response.status() });
      return;
    }
    const entry = started.get(request);
    if (entry === undefined || phases.get(page) !== entry.phase) {
      record('http_error', page, { method: request.method(), path: response.url(), status: response.status() });
      return;
    }
    const answer = entry.phase.response(entry.id, response.status(), response.statusText());
    if (answer === 'undeclared') {
      record('http_error', page, { method: request.method(), path: response.url(), status: response.status() });
      return;
    }
    if (answer === 'fault') return;
    const outstanding = pending.get(page) ?? new Set<Promise<void>>();
    pending.set(page, outstanding);
    const completion = response
      .finished()
      .then(
        (error) => {
          entry.phase.complete(entry.id, error === null);
        },
        () => {
          entry.phase.complete(entry.id, false);
        },
      )
      .finally(() => {
        outstanding.delete(completion);
      });
    outstanding.add(completion);
  });
  context.on('console', (message) => {
    const severity = message.type();
    if (severity !== 'warning' && severity !== 'error') return;
    const page = message.page();
    if (severity === 'warning') {
      const address = message.location().url;
      const ownAsset =
        page !== null &&
        URL.canParse(address) &&
        URL.canParse(page.url()) &&
        new URL(address).origin === new URL(page.url()).origin &&
        new URL(address).pathname.startsWith('/assets/');
      emitBoundedDiagnostic({
        kind: 'warning',
        classification: message.text().startsWith('Layout was forced') ? 'forced_layout' : 'other',
        provenance: address === 'debugger eval code' ? 'injected_evaluator' : ownAsset ? 'own_asset' : 'other',
      });
    }
    if (
      severity === 'warning' &&
      page !== null &&
      languages.get(page)?.warning(message.text(), message.location().url) === true
    )
      return;
    if (severity === 'warning' && page !== null) {
      const known = expectations.get(page)?.expectedWarnings;
      const text = message.text();
      const matched = [...(known?.keys() ?? [])].find((fragment) => text.includes(fragment));
      if (known !== undefined && matched !== undefined) {
        known.set(matched, (known.get(matched) ?? 0) + 1);
        return;
      }
    }
    if (severity === 'error') {
      const text = message.text();
      const address = message.location().url;
      if (page !== null && bankPhases.get(page)?.capture(text, address) === true) return;
      if (page !== null && phases.get(page)?.capture(text, address) === true) return;
      const expectation = page === null ? undefined : expectations.get(page);
      const index = expectation?.expected.indexOf(text) ?? -1;
      if (expectation !== undefined && index !== -1) {
        expectation.expected.splice(index, 1);
        return;
      }
      const path = URL.canParse(address) ? new URL(address).pathname : '';
      if (
        text.startsWith('Failed to load resource') &&
        expectation?.abortedPaths.some((pattern) => pattern.test(path)) === true
      )
        return;
    }
    record(severity === 'warning' ? 'console_warning' : 'console_error', page, {
      text: message.text(),
      source: message.location().url,
    });
  });
  context.on('weberror', (error) => {
    const thrown = error.error();
    const text = thrown.message === '' ? thrown.name : thrown.message;
    const page = error.page();
    if (page !== null && navigationCancellationNoticeAddress(text) !== undefined) {
      navigationsOf(page).notices.push({ text, pageAddress: page.url() });
      return;
    }
    record('page_error', page, { text, source: '' });
  });
  const result = {
    finish: async (): Promise<void> => {
      await Promise.all([...pending.values()].flatMap((entries) => [...entries]));
      result.verify();
    },
    records: (): readonly DiagnosticRecord[] => {
      settleNotices();
      return [...records.values()];
    },
    details: (): DiagnosticDetails => ({ details: [...details], omitted: omittedDetails }),
    expect: (page: Page): ConsoleExpectation => {
      const existing = expectations.get(page);
      if (existing !== undefined) return existing;
      const created: ConsoleExpectation = { expected: [], abortedPaths: [], expectedWarnings: new Map() };
      expectations.set(page, created);
      return created;
    },
    beginBankRequestPhase: (
      page: Page,
      origin: string,
      kind: BankRequestPhaseKind,
      count: number,
    ): BankRequestExpectation => {
      const previous = bankPhaseCounts.get(page) ?? 0;
      if (bankPhases.has(page) || previous >= 8) {
        record('expectation_failure', page);
        throw new Error('bank_request_phase_limit');
      }
      const phase = new BankRequestPhase(engine, origin, kind, count);
      bankPhases.set(page, phase);
      bankPhaseCounts.set(page, previous + 1);
      return {
        expect: (request): void => {
          if (pageOf(request) !== page || terminalRequests.has(request) || bankRequests.has(request)) {
            record('expectation_failure', page);
            throw new Error('bank_request_identity_invalid');
          }
          sequence += 1;
          try {
            phase.expect(sequence, request.method(), request.url());
          } catch (error) {
            record('expectation_failure', page);
            throw error;
          }
          bankRequests.set(request, { phase, id: sequence });
        },
        close: async (): Promise<void> => {
          phase.seal();
          let valid = false;
          try {
            if (!page.isClosed()) await page.evaluate(() => Promise.resolve());
          } finally {
            valid = finishBankPhase(page, phase);
          }
          if (!valid) throw new Error('bank_request_phase_failed');
        },
      };
    },
    expectedBankFailure: (request: Request): boolean => bankFailures.has(request),
    expectHttp: (page: Page, negative: HttpNegative): void => {
      const phase = phases.get(page) ?? new HttpNegativePhase();
      phase.add(negative);
      phases.set(page, phase);
    },
    finishHttp: async (page: Page): Promise<void> => {
      await Promise.all([...(pending.get(page) ?? [])]);
      if (!page.isClosed()) await page.evaluate(() => Promise.resolve());
      finishPhase(page);
    },
    beginLanguageFailure: (page: Page, origin: string, language: 'en' | 'ru'): void => {
      if (languages.has(page)) throw new Error('language_failure_phase_already_active');
      languages.set(page, new LanguageFailurePhase(engine, origin, language));
    },
    finishLanguageFailure: async (page: Page): Promise<void> => {
      if (!page.isClosed()) await page.evaluate(() => Promise.resolve());
      const phase = languages.get(page);
      if (phase === undefined) throw new Error('language_failure_phase_missing');
      languages.delete(page);
      finishLanguage(page, phase);
    },
    requestFailure: (page: Page, pageAddress: string, request: FailedRequestEvidence): void => {
      record('request_failure', page, request, pageAddress);
    },
    warnings: (): number =>
      [...records.values()]
        .filter((entry) => entry.category === 'console_warning')
        .reduce((sum, entry) => sum + entry.count, 0),
    errors: (): number =>
      result
        .records()
        .filter((entry) => entry.category !== 'console_warning')
        .reduce((sum, entry) => sum + entry.count, 0),
    verify: (): void => {
      settleNotices();
      for (const [page, phase] of bankPhases) finishBankPhase(page, phase);
      for (const page of phases.keys()) finishPhase(page);
      for (const [page, phase] of languages) {
        finishLanguage(page, phase);
      }
      languages.clear();
      const missing = [...expectations.values()].reduce(
        (sum, entry) =>
          sum + entry.expected.length + [...entry.expectedWarnings.values()].filter((seen) => seen === 0).length,
        0,
      );
      if ([...workerScriptAddresses].some((address) => !installedWorkerScripts.has(address))) {
        throw new Error('the preview did not load both expected push worker scripts');
      }
      if (records.size !== 0 || missing !== 0) {
        const shown = details.slice(0, failureDetailLimit);
        throw new Error(
          JSON.stringify({
            event: 'browser.diagnostics_failed',
            records: result.records(),
            missingExpectedErrors: missing,
            details: shown,
            omittedDetails: omittedDetails + details.length - shown.length,
          }),
        );
      }
    },
  };
  return result;
}

export async function installPolicyObserver(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', () => {
      console.error('csp_violation');
    });
  });
}

export function observedBrowser(
  browser: Browser,
  observe: (context: BrowserContext) => Promise<void>,
): ObservedBrowser {
  return {
    newContext: async (options): Promise<BrowserContext> => {
      const context = await browser.newContext(options);
      try {
        await observe(context);
        return context;
      } catch (error) {
        try {
          await context.close();
        } catch (cleanup) {
          throw new AggregateError([error, cleanup], 'browser context setup failed');
        }
        throw error;
      }
    },
  };
}
