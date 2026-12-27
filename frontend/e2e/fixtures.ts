import { writeFile } from 'node:fs/promises';

import {
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
  type TestInfo,
  expect,
  test as base,
} from '@playwright/test';

import {
  type TestAccount,
  confirmFromAnotherBrowser,
  confirmationToken,
  newTestAccount,
  registerTutor,
  seedAccount,
  signInThroughTheApi,
} from './accounts.ts';
import {
  type BankRequestExpectation,
  type DiagnosticDetails,
  type ObservedBrowser,
  installPolicyObserver,
  observeBrowserContext,
  observedBrowser,
} from './browser-diagnostics.ts';
import type { BankRequestPhaseKind } from './diagnostic-expectations.ts';
import { type Deployment, readE2ESettings, startDeployment } from './deployment.ts';
import { redactAddress, redactPath } from './diagnostic-redaction.ts';
import { type SocketSlotHolder, socketSlotHolder } from './realtime.ts';
import {
  type FailedRequest,
  PageActivityRecorder,
  isCancellationText,
  isUnexpectedFailure,
} from './request-failures.ts';
import { createGroup, seedActiveStudent, seedActiveStudentsThroughCode, seedJoinRequests } from './tutoring.ts';

export interface SentMail {
  readonly subject: string;
  readonly text: string;
  readonly links: readonly string[];
}

export interface TestControl {
  readonly mail: (to: string) => Promise<SentMail[]>;
  readonly tick: () => Promise<void>;
  readonly advance: (seconds: number) => Promise<void>;
  readonly now: () => Promise<number>;
}

async function post(apiUrl: string, path: string, body: unknown): Promise<unknown> {
  const response = await fetch(`${apiUrl}${path}`, {
    signal: AbortSignal.timeout(10_000),
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    throw new Error(`${path} answered ${String(response.status)}`);
  }
  return response.json();
}

function isSentMail(value: unknown): value is SentMail {
  return (
    typeof value === 'object' &&
    value !== null &&
    'subject' in value &&
    typeof value.subject === 'string' &&
    'text' in value &&
    typeof value.text === 'string' &&
    'links' in value &&
    Array.isArray(value.links) &&
    value.links.every((link) => typeof link === 'string')
  );
}

export function testControl(deployment: Deployment): TestControl {
  return {
    mail: async (to: string): Promise<SentMail[]> => {
      const messages = await post(deployment.apiUrl, '/__test__/mail', { to });
      if (!Array.isArray(messages) || !messages.every(isSentMail)) {
        throw new Error('the mail sink answered an unexpected shape');
      }
      return messages;
    },
    tick: async (): Promise<void> => {
      await post(deployment.apiUrl, '/__test__/tick', {});
    },
    advance: async (seconds: number): Promise<void> => {
      await post(deployment.apiUrl, '/__test__/clock', { advance_seconds: seconds });
    },
    now: async (): Promise<number> => {
      const answer = await post(deployment.apiUrl, '/__test__/clock', { advance_seconds: 1 });
      if (typeof answer !== 'object' || answer === null || !('now' in answer) || typeof answer.now !== 'string') {
        throw new Error('the clock route answered an unexpected shape');
      }
      return Date.parse(answer.now);
    },
  };
}

export async function seedVerifiedUser(
  deployment: Deployment,
  name: string,
  language: 'ru' | 'en' = 'ru',
): Promise<TestAccount> {
  return seedAccount(deployment, name, 'tutor', language);
}

export async function signUpAndConfirmTutor(
  deployment: Deployment,
  name: string,
  language: 'ru' | 'en' = 'ru',
): Promise<TestAccount> {
  const control = testControl(deployment);
  const account = newTestAccount(name);
  await registerTutor(deployment, account, language);
  await control.tick();
  await confirmFromAnotherBrowser(deployment, account, confirmationToken(await control.mail(account.email)));
  return account;
}

export interface MariaAndAnna {
  readonly maria: TestAccount;
  readonly anna: TestAccount;
  readonly cardId: string;
}

export interface PavelAndAGroup {
  readonly pavel: TestAccount;
  readonly groupId: string;
}

export interface StudentsOfPavel {
  readonly pavel: TestAccount;
  readonly cardIds: readonly string[];
}

export interface MariaWithJoinRequests {
  readonly maria: TestAccount;
}

export interface SharedActors {
  readonly tutor: TestAccount;
  readonly mariaAndAnna: MariaAndAnna;
  readonly pavelAndAGroup: PavelAndAGroup;
  readonly studentsOfPavel: StudentsOfPavel;
  readonly mariaWithJoinRequests: MariaWithJoinRequests;
}

export interface MeasurementWorkerOptions {
  readonly measurementDatabaseMode: 'on' | 'off' | undefined;
}

export interface ClockWorkerOptions {
  readonly clockMovedFarAhead: boolean;
}

export const test = base.extend<
  {
    control: TestControl;
    signedInPage: Page;
    socketSlots: SocketSlotHolder;
    observedBrowser: ObservedBrowser;
    diagnosticRegistry: DiagnosticRegistry;
  },
  { deployment: Deployment; bankPictureRelay: boolean; pushFixture: 'granted' | 'denied' | undefined } & SharedActors &
    MeasurementWorkerOptions &
    ClockWorkerOptions
>({
  diagnosticRegistry: [
    async ({ browserName }, use, testInfo): Promise<void> => {
      const registry = diagnosticRegistry(browserName);
      await use(registry);
      await registry.verify(testInfo);
    },
    { auto: true },
  ],
  context: async ({ context, diagnosticRegistry }, use): Promise<void> => {
    await diagnosticRegistry.watch(context);
    await use(context);
  },
  observedBrowser: async ({ browser, diagnosticRegistry }, use): Promise<void> => {
    await use(observedBrowser(browser, (context) => diagnosticRegistry.watch(context)));
  },
  measurementDatabaseMode: [undefined, { scope: 'worker', option: true }],
  clockMovedFarAhead: [false, { scope: 'worker', option: true }],
  bankPictureRelay: [false, { scope: 'worker', option: true }],
  pushFixture: [undefined, { scope: 'worker', option: true }],
  deployment: [
    async (
      { browserName, measurementDatabaseMode, clockMovedFarAhead, bankPictureRelay, pushFixture },
      use,
      workerInfo,
    ): Promise<void> => {
      const deployment = await startDeployment(
        readE2ESettings(process.env),
        workerInfo.parallelIndex,
        `${browserName}-worker${String(workerInfo.workerIndex)}${clockMovedFarAhead ? '-far-clock' : ''}`,
        measurementDatabaseMode === undefined ? undefined : { synchronousCommit: measurementDatabaseMode },
        'preview',
        undefined,
        bankPictureRelay,
        pushFixture,
      );
      try {
        await use(deployment);
      } finally {
        await deployment.stop();
      }
    },
    { scope: 'worker', timeout: 150_000 },
  ],
  tutor: [
    async ({ deployment }, use): Promise<void> => {
      await use(await seedVerifiedUser(deployment, 'Тестовый репетитор'));
    },
    { scope: 'worker' },
  ],
  mariaAndAnna: [
    async ({ deployment }, use): Promise<void> => {
      const maria = await seedVerifiedUser(deployment, 'Мария');
      const { student: anna, cardId } = await seedActiveStudent(deployment, maria, 'Анна', 'ru');
      await use({ maria, anna, cardId });
    },
    { scope: 'worker' },
  ],
  pavelAndAGroup: [
    async ({ deployment }, use): Promise<void> => {
      const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
      await use({ pavel, groupId: await createGroup(deployment, pavel, 'Evening algebra', []) });
    },
    { scope: 'worker' },
  ],
  studentsOfPavel: [
    async ({ deployment }, use): Promise<void> => {
      const pavel = await seedVerifiedUser(deployment, 'Pavel', 'en');
      const cardIds = await seedActiveStudentsThroughCode(deployment, pavel, 31);
      await use({ pavel, cardIds });
    },
    { scope: 'worker' },
  ],
  mariaWithJoinRequests: [
    async ({ deployment }, use): Promise<void> => {
      const maria = await seedVerifiedUser(deployment, 'Мария');
      await seedJoinRequests(deployment, maria, 31);
      await use({ maria });
    },
    { scope: 'worker' },
  ],
  baseURL: async ({ deployment }, use): Promise<void> => {
    await use(deployment.origin);
  },
  control: async ({ deployment }, use): Promise<void> => {
    await use(testControl(deployment));
  },
  socketSlots: async ({ deployment, page }, use): Promise<void> => {
    const holder = socketSlotHolder(deployment, page);
    try {
      await use(holder);
      await holder.expectPageSocketsRefused();
    } finally {
      holder.release();
    }
  },
  signedInPage: async ({ page, tutor }, use): Promise<void> => {
    await signInThroughTheApi(page, tutor);
    await use(page);
  },
});

export interface ExpectedFailure {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly status: number;
}

export interface PageDiagnostics {
  readonly beginBankRequestPhase: (kind: BankRequestPhaseKind, count: number) => BankRequestExpectation;
  readonly expectFailure: (failure: ExpectedFailure) => void;
  readonly expectAbortedRequest: (path: RegExp) => void;
  readonly allowCancelledRequest: (request: Request) => void;
  readonly finishHttpPhase: () => Promise<void>;
  readonly beginLanguageFailure: (language: 'en' | 'ru') => void;
  readonly finishLanguageFailure: () => Promise<void>;
  readonly expectConsoleError: (text: string) => void;
  readonly expectConsoleWarning: (fragment: string) => void;
}

export interface Diagnostics extends PageDiagnostics {
  readonly watch: (page: Page) => Promise<PageDiagnostics>;
  readonly closeContext: (context: BrowserContext) => Promise<void>;
}

export interface WatchedPage extends PageDiagnostics {
  readonly page: Page;
  readonly markClose: () => void;
  readonly recordUnexpected: () => void;
  readonly verify: () => void;
}

function describeFailure(failure: ExpectedFailure): string {
  return `${failure.method} ${failure.path} ${String(failure.status)}`;
}

export interface DiagnosticRegistry {
  readonly watch: (context: BrowserContext, workerPreviewOrigin?: string) => Promise<void>;
  readonly console: (page: Page) => ReturnType<typeof observeBrowserContext>;
  readonly verify: (testInfo: TestInfo) => Promise<void>;
}

async function attachDiagnosticDetails(testInfo: TestInfo, details: DiagnosticDetails): Promise<void> {
  const path = testInfo.outputPath('browser-diagnostics.json');
  await writeFile(path, `${JSON.stringify(details, null, 2)}\n`, { mode: 0o600 });
  await testInfo.attach('browser-diagnostics', { path, contentType: 'application/json' });
}

export function diagnosticRegistry(engine: string): DiagnosticRegistry {
  const watched = new Map<BrowserContext, ReturnType<typeof observeBrowserContext>>();
  return {
    watch: async (context, workerPreviewOrigin): Promise<void> => {
      if (watched.has(context)) return;
      watched.set(context, observeBrowserContext(context, engine, 'journey', workerPreviewOrigin));
      await installPolicyObserver(context);
    },
    console: (page): ReturnType<typeof observeBrowserContext> => {
      const observer = watched.get(page.context());
      if (observer === undefined) throw new Error('browser context was not observed before page creation');
      return observer;
    },
    verify: async (testInfo): Promise<void> => {
      for (const observer of watched.values()) {
        try {
          await observer.finish();
        } catch (error) {
          try {
            await attachDiagnosticDetails(testInfo, observer.details());
          } catch (attachment) {
            throw new AggregateError(
              [error, attachment],
              error instanceof Error ? error.message : 'browser diagnostics failed',
              { cause: error },
            );
          }
          throw error;
        }
      }
    },
  };
}

function pathOf(address: string): string {
  return URL.canParse(address) ? redactPath(new URL(address).pathname) : redactAddress(address);
}

interface FailedAt {
  readonly request: Request;
  readonly failed: FailedRequest;
  readonly path: string;
  readonly address: string;
  readonly pageAddress: string;
}

function unexpectedAborts(failures: readonly FailedAt[], abortedPaths: readonly RegExp[]): FailedAt[] {
  return failures.filter((failure) => !abortedPaths.some((path) => path.test(failure.path)));
}

function unseenAborts(failures: readonly FailedAt[], abortedPaths: readonly RegExp[]): string[] {
  return abortedPaths
    .filter((path) => !failures.some((failure) => path.test(failure.path)))
    .map(() => 'expected_aborted_request_missing');
}

export function watchPage(page: Page, origin: string, registry: DiagnosticRegistry): WatchedPage {
  const consoleExpectation = registry.console(page).expect(page);
  const failures: string[] = [];
  const expected: string[] = [];
  const abortedPaths = consoleExpectation.abortedPaths;
  const allowedCancellations = new WeakSet<Request>();
  const recorder = new PageActivityRecorder();
  const startOf = new Map<Request, number>();
  const answeredRequests = new Set<Request>();
  page.on('request', (request) => {
    startOf.set(request, recorder.request(request.isNavigationRequest() && request.frame() === page.mainFrame()));
  });
  page.on('framenavigated', (frame) => {
    if (frame === page.mainFrame()) {
      recorder.mainFrameNavigated(frame.url());
    }
  });
  const failedRequests: FailedAt[] = [];
  page.on('requestfailed', (request) => {
    const started = startOf.get(request) ?? Number.POSITIVE_INFINITY;
    failedRequests.push({
      request,
      failed: {
        method: request.method(),
        description: request.method(),
        reason: request.failure()?.errorText ?? '',
        answered: answeredRequests.has(request),
        started,
        failed: recorder.failed(),
      },
      path: pathOf(request.url()),
      address: request.url(),
      pageAddress: page.url(),
    });
  });
  const unexpectedRequests = (): FailedAt[] =>
    unexpectedAborts(failedRequests, abortedPaths).filter(
      (failure) =>
        !(allowedCancellations.has(failure.request) && isCancellationText(failure.failed.reason)) &&
        !registry.console(page).expectedBankFailure(failure.request) &&
        isUnexpectedFailure(failure.failed, recorder.activity()),
    );
  let recorded = false;
  page.on('response', (response) => {
    answeredRequests.add(response.request());
    const url = new URL(response.url());
    if (
      response.status() >= 400 &&
      url.origin === origin &&
      !registry.console(page).expectedBankFailure(response.request())
    ) {
      failures.push(`${response.request().method()} ${url.pathname}${url.search} ${String(response.status())}`);
    }
  });
  return {
    page,
    markClose: (): void => {
      recorder.close();
    },
    beginBankRequestPhase: (kind, count): BankRequestExpectation =>
      registry.console(page).beginBankRequestPhase(page, origin, kind, count),
    expectFailure: (failure): void => {
      registry.console(page).expectHttp(page, {
        method: failure.method,
        address: new URL(failure.path, origin).href,
        status: failure.status,
      });
      expected.push(describeFailure(failure));
    },
    finishHttpPhase: (): Promise<void> => registry.console(page).finishHttp(page),
    beginLanguageFailure: (language): void => {
      registry.console(page).beginLanguageFailure(page, origin, language);
    },
    finishLanguageFailure: (): Promise<void> => registry.console(page).finishLanguageFailure(page),
    expectAbortedRequest: (path): void => {
      abortedPaths.push(path);
    },
    allowCancelledRequest: (request): void => {
      allowedCancellations.add(request);
    },
    expectConsoleError: (text): void => {
      consoleExpectation.expected.push(text);
    },
    expectConsoleWarning: (fragment): void => {
      consoleExpectation.expectedWarnings.set(fragment, 0);
    },
    recordUnexpected: (): void => {
      if (recorded) return;
      recorded = true;
      for (const failure of unexpectedRequests()) {
        registry.console(page).requestFailure(page, failure.pageAddress, {
          method: failure.failed.method,
          address: failure.address,
          reason: failure.failed.reason,
        });
      }
    },
    verify: (): void => {
      expect([
        ...unexpectedRequests().map(() => 'request_failure'),
        ...unseenAborts(failedRequests, abortedPaths),
      ]).toEqual([]);
      expect(
        failures.length === expected.length &&
          [...failures].sort().every((entry, index) => entry === [...expected].sort()[index]),
      ).toBe(true);
    },
  };
}

export const diagnosedTest = test.extend<{ diagnostics: Diagnostics }>({
  diagnostics: [
    async ({ page, deployment, diagnosticRegistry }, use): Promise<void> => {
      const main = watchPage(page, deployment.origin, diagnosticRegistry);
      const others: WatchedPage[] = [];
      const pages = new Map<Page, WatchedPage>([[page, main]]);
      await use({
        beginBankRequestPhase: main.beginBankRequestPhase,
        expectFailure: main.expectFailure,
        finishHttpPhase: main.finishHttpPhase,
        beginLanguageFailure: main.beginLanguageFailure,
        finishLanguageFailure: main.finishLanguageFailure,
        expectAbortedRequest: main.expectAbortedRequest,
        allowCancelledRequest: main.allowCancelledRequest,
        expectConsoleError: main.expectConsoleError,
        expectConsoleWarning: main.expectConsoleWarning,
        watch: (other): Promise<PageDiagnostics> => {
          const existing = pages.get(other);
          if (existing !== undefined) return Promise.resolve(existing);
          const watched = watchPage(other, deployment.origin, diagnosticRegistry);
          others.push(watched);
          pages.set(other, watched);
          return Promise.resolve(watched);
        },
        closeContext: async (context): Promise<void> => {
          for (const watched of [main, ...others]) {
            if (watched.page.context() === context) {
              watched.markClose();
            }
          }
          await context.close();
        },
      });
      for (const watched of [main, ...others]) {
        watched.recordUnexpected();
      }
      main.verify();
      for (const watched of others) {
        watched.verify();
      }
    },
    { auto: true },
  ],
});

export function tableRows(scope: Page | Locator, name: string | RegExp): Locator {
  return scope
    .getByRole('table', typeof name === 'string' ? { name, exact: true } : { name })
    .locator(':scope > tbody > tr');
}

export async function expectRowsNamed(rows: Locator, names: readonly string[]): Promise<void> {
  await expect(rows).toHaveCount(names.length);
  for (const name of names) {
    await expect(rows.filter({ hasText: name })).toHaveCount(1);
  }
}

export function pageMenuButton(page: Page, menu: string): Locator {
  return page.locator('main header').getByRole('button', { name: menu, exact: true });
}

export async function openPageMenu(page: Page, menu: string): Promise<Locator> {
  await pageMenuButton(page, menu).click();
  return page.locator('main header [aria-expanded="true"] + div');
}

export async function chooseFromPageMenu(page: Page, menu: string, item: string): Promise<void> {
  const items = await openPageMenu(page, menu);
  await items.getByRole('button', { name: item, exact: true }).click();
}

export { expect } from '@playwright/test';
export { testNetAddress } from './accounts.ts';
