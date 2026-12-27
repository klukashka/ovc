export type DiagnosticHttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
export interface HttpNegative {
  readonly method: DiagnosticHttpMethod;
  readonly address: string;
  readonly status: number;
}
interface HttpObserved {
  readonly id: number;
  readonly method: string;
  readonly address: string;
  status: number | null;
  text: string;
  complete: boolean;
  declared: boolean;
  consumed: boolean;
}
export type HttpNegativeAnswer = 'declared' | 'undeclared' | 'fault';
export class HttpNegativePhase {
  private readonly grants: { readonly expected: HttpNegative; used: boolean }[] = [];
  private readonly requests = new Map<number, HttpObserved>();
  private readonly console = [] as { readonly text: string; readonly address: string }[];
  private closed = false;
  private faults = 0;

  add(expected: HttpNegative): void {
    if (
      this.closed ||
      this.grants.length >= 32 ||
      !Number.isInteger(expected.status) ||
      expected.status < 400 ||
      expected.status > 599
    )
      throw new Error('http_negative_declaration_invalid');
    this.grants.push({ expected, used: false });
  }
  start(id: number, method: string, address: string): void {
    if (!this.grants.some((grant) => grant.expected.method === method && grant.expected.address === address)) return;
    if (this.closed || this.requests.size >= 128 || this.requests.has(id)) {
      this.faults += 1;
      return;
    }
    this.requests.set(id, {
      id,
      method,
      address,
      status: null,
      text: '',
      complete: false,
      declared: false,
      consumed: false,
    });
  }
  response(id: number, status: number, statusText: string): HttpNegativeAnswer {
    const request = this.requests.get(id);
    if (this.closed || (request !== undefined && request.status !== null)) {
      this.faults += 1;
      return 'fault';
    }
    if (request === undefined) {
      return 'undeclared';
    }
    request.status = status;
    const grant = this.grants.find(
      (entry) =>
        !entry.used &&
        entry.expected.method === request.method &&
        entry.expected.address === request.address &&
        entry.expected.status === status,
    );
    if (grant === undefined) {
      return 'undeclared';
    }
    grant.used = true;
    request.declared = true;
    request.text = `Failed to load resource: the server responded with a status of ${String(status)} (${statusText})`;
    return 'declared';
  }
  complete(id: number, succeeded: boolean): void {
    const request = this.requests.get(id);
    if (this.closed || request === undefined || request.complete || !succeeded) {
      this.faults += 1;
      return;
    }
    request.complete = true;
  }
  capture(text: string, address: string): boolean {
    if (
      this.closed ||
      !/^Failed to load resource: the server responded with a status of \d{3} \([^\r\n]*\)$/.test(text)
    )
      return false;
    if (this.console.length >= 32) this.faults += 1;
    else this.console.push({ text, address });
    return true;
  }
  evidence(): {
    readonly declared: number;
    readonly matched: number;
    readonly completed: number;
    readonly faults: number;
  } {
    return {
      declared: this.grants.length,
      matched: this.grants.filter((grant) => grant.used).length,
      completed: [...this.requests.values()].filter((request) => request.declared && request.complete).length,
      faults: this.faults,
    };
  }
  finish(): { readonly httpFailures: number; readonly consoleFailures: number } {
    if (this.closed) throw new Error('http_negative_phase_already_closed');
    this.closed = true;
    let consoleFailures = 0;
    for (const event of this.console) {
      const possible = [...this.requests.values()].filter(
        (request) =>
          request.declared &&
          request.complete &&
          !request.consumed &&
          request.text === event.text &&
          (event.address === '' || event.address === request.address),
      );
      const matched = possible[0];
      if (
        matched === undefined ||
        possible.some((request) => request.method !== matched.method || request.address !== matched.address)
      ) {
        consoleFailures += 1;
      } else matched.consumed = true;
    }
    const httpFailures =
      this.faults +
      this.grants.filter((grant) => !grant.used).length +
      [...this.requests.values()].filter((request) => request.declared && !request.complete).length;
    this.console.length = 0;
    this.requests.clear();
    this.grants.length = 0;
    return { httpFailures, consoleFailures };
  }
}

export class LanguageFailurePhase {
  private address = '';
  private failed = false;
  private readonly warnings: { readonly text: string; readonly location: string }[] = [];
  private faults = 0;
  private closed = false;
  private unconsumedWarnings = 0;
  private missingWarning = false;
  private readonly engine: string;
  private readonly origin: string;
  private readonly language: 'en' | 'ru';
  constructor(engine: string, origin: string, language: 'en' | 'ru') {
    this.engine = engine;
    this.origin = origin;
    this.language = language;
  }
  request(address: string): void {
    const url = new URL(address);
    if (
      url.origin !== this.origin ||
      url.search !== '' ||
      !new RegExp(`^/assets/language-${this.language}-[^/]+\\.js$`).test(url.pathname)
    )
      return;
    if (this.closed || this.address !== '') this.faults += 1;
    else this.address = address;
  }
  failure(address: string, cancelled: boolean): void {
    if (address !== this.address) return;
    if (this.closed || this.failed || !cancelled) this.faults += 1;
    else this.failed = true;
  }
  warning(text: string, location: string): boolean {
    if (this.closed || this.engine !== 'firefox') return false;
    if (this.warnings.length >= 2) this.faults += 1;
    else this.warnings.push({ text, location });
    return true;
  }
  finish(): boolean {
    if (this.closed) throw new Error('language_failure_phase_already_closed');
    this.closed = true;
    const plain = `Loading failed for the module with source “${this.address}”.`;
    const validWarning = ({ text, location }: { readonly text: string; readonly location: string }): boolean => {
      if (text === plain) return location === this.address;
      const wrapper = /^\[JavaScript Warning: "([^"\r\n]+)" \{file: "([^"\r\n]*)" line: 0\}\]$/.exec(text);
      if (wrapper?.[1] !== plain || wrapper[2] !== location || !URL.canParse(location)) return false;
      const caller = new URL(location);
      return (
        caller.origin === this.origin &&
        caller.search === '' &&
        caller.pathname.startsWith('/assets/') &&
        caller.pathname.endsWith('.js')
      );
    };
    const facts = this.faults === 0 && this.failed && this.address !== '';
    const expected = this.engine === 'firefox' && facts ? this.warnings.findIndex(validWarning) : -1;
    this.unconsumedWarnings = this.warnings.length - (expected < 0 ? 0 : 1);
    this.missingWarning = this.engine === 'firefox' && expected < 0;
    const valid = facts && this.unconsumedWarnings === 0 && !this.missingWarning;
    this.warnings.length = 0;
    this.address = '';
    return valid;
  }
  unexpectedWarnings(): number {
    return this.unconsumedWarnings;
  }
  expectedWarningMissing(): boolean {
    return this.missingWarning;
  }
}

export function ownFailurePosition(
  error: unknown,
  sourcePath: string,
): { readonly line: number; readonly column: number } {
  if (!(error instanceof Error)) return { line: -1, column: -1 };
  for (const frame of (error.stack ?? '').split('\n').slice(1)) {
    if (!/^\s+at /.test(frame)) continue;
    const start = frame.indexOf(`${sourcePath}:`);
    if (start < 0) continue;
    const coordinates = /^(\d+):(\d+)\)?$/.exec(frame.slice(start + sourcePath.length + 1));
    if (coordinates === null) continue;
    const line = Number(coordinates[1]);
    const column = Number(coordinates[2]);
    if (
      Number.isSafeInteger(line) &&
      line > 0 &&
      line <= 100000 &&
      Number.isSafeInteger(column) &&
      column > 0 &&
      column <= 100000
    )
      return { line, column };
  }
  return { line: -1, column: -1 };
}

export type BankRequestPhaseKind = 'api_outage' | 'removed_picture' | 'unpublished_picture';
type BankNativeFailure = 'net::ERR_ABORTED' | 'NS_BINDING_ABORTED' | 'cancelled';

interface BankRequestGrant {
  readonly method: string;
  readonly address: string;
  terminal: 'pending' | 'finished' | 'failed';
  nativeConsoles: number;
  httpConsoles: number;
  response: boolean;
}

export class BankRequestPhase {
  private readonly grants = new Map<number, BankRequestGrant>();
  private readonly kind: BankRequestPhaseKind;
  private readonly count: number;
  private readonly origin: string;
  private readonly reason: BankNativeFailure;
  private readonly httpConsole: string | undefined;
  private readonly expectedStatus: number | undefined;
  private sealed = false;
  private closed = false;
  private faults = 0;

  constructor(engine: string, origin: string, kind: BankRequestPhaseKind, count: number) {
    if (!Number.isInteger(count) || count < 1 || count > (kind === 'api_outage' ? 3 : 1))
      throw new Error('bank_request_phase_count_invalid');
    this.kind = kind;
    this.count = count;
    this.origin = origin;
    const emptyReason = engine === 'chromium' || (engine === 'webkit' && process.platform === 'darwin');
    if (kind === 'api_outage') {
      this.expectedStatus = 502;
      this.httpConsole = `Failed to load resource: the server responded with a status of 502 (${emptyReason ? '' : 'Bad Gateway'})`;
    } else if (kind === 'unpublished_picture') {
      this.expectedStatus = 404;
      if (engine === 'chromium' || engine === 'webkit')
        this.httpConsole = `Failed to load resource: the server responded with a status of 404 (${emptyReason ? '' : 'Not Found'})`;
    }
    switch (engine) {
      case 'chromium':
        this.reason = 'net::ERR_ABORTED';
        break;
      case 'firefox':
        this.reason = 'NS_BINDING_ABORTED';
        break;
      case 'webkit':
        this.reason = 'cancelled';
        break;
      default:
        throw new Error('bank_request_phase_engine_invalid');
    }
  }

  expect(id: number, method: string, address: string): void {
    const url = URL.canParse(address) ? new URL(address) : null;
    const picture =
      url !== null &&
      method === 'GET' &&
      /^\/api\/v1\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(url.pathname) &&
      url.searchParams.getAll('t').length === 1 &&
      [...url.searchParams.keys()].every((key) => key === 't');
    const search =
      this.kind === 'api_outage' &&
      url !== null &&
      method === 'POST' &&
      ['/api/v1/bank/own/search', '/api/v1/bank/shared/search'].includes(url.pathname) &&
      url.search === '';
    if (
      this.sealed ||
      this.closed ||
      this.grants.size >= this.count ||
      this.grants.has(id) ||
      [...this.grants.values()].some((grant) => grant.address === address) ||
      url?.origin !== this.origin ||
      url.username !== '' ||
      url.password !== '' ||
      url.hash !== '' ||
      (!picture && !search)
    ) {
      this.faults += 1;
      throw new Error('bank_request_declaration_invalid');
    }
    this.grants.set(id, { method, address, terminal: 'pending', nativeConsoles: 0, httpConsoles: 0, response: false });
  }

  terminal(id: number, method: string, address: string, outcome: 'finished' | 'failed', reason = ''): boolean {
    const grant = this.grants.get(id);
    if (
      this.closed ||
      grant?.terminal !== 'pending' ||
      grant.method !== method ||
      grant.address !== address ||
      (outcome === 'finished'
        ? reason !== '' || (this.expectedStatus !== undefined && !grant.response)
        : this.kind === 'api_outage' || grant.response || reason !== this.reason)
    ) {
      this.faults += 1;
      return false;
    }
    grant.terminal = outcome;
    return true;
  }

  response(id: number, method: string, address: string, status: number): boolean {
    const grant = this.grants.get(id);
    if (this.expectedStatus === undefined) return false;
    if (
      this.closed ||
      grant?.terminal !== 'pending' ||
      grant.response ||
      grant.method !== method ||
      grant.address !== address ||
      status !== this.expectedStatus
    ) {
      this.faults += 1;
      return false;
    }
    grant.response = true;
    return true;
  }

  capture(text: string, address: string): boolean {
    if (this.closed) return false;
    const grant = [...this.grants.values()].find((entry) => entry.address === address);
    if (grant === undefined) return false;
    if (text === this.httpConsole) grant.httpConsoles = Math.min(1_000_000, grant.httpConsoles + 1);
    else if (this.kind !== 'api_outage' && text === `Failed to load resource: ${this.reason}`)
      grant.nativeConsoles = Math.min(1_000_000, grant.nativeConsoles + 1);
    else return false;
    return true;
  }

  seal(): void {
    if (this.sealed || this.closed) throw new Error('bank_request_phase_already_closed');
    this.sealed = true;
  }

  finish(): { readonly requestFailures: number; readonly consoleFailures: number } {
    if (this.closed) throw new Error('bank_request_phase_already_closed');
    this.closed = true;
    const result = {
      requestFailures:
        this.faults +
        (this.sealed ? 0 : 1) +
        (this.count - this.grants.size) +
        [...this.grants.values()].filter((grant) => grant.terminal === 'pending').length,
      consoleFailures: [...this.grants.values()].reduce(
        (sum, grant) =>
          sum +
          Math.max(0, grant.nativeConsoles - (grant.terminal === 'failed' ? 1 : 0)) +
          Math.max(0, grant.httpConsoles - (grant.response && grant.terminal === 'finished' ? 1 : 0)),
        0,
      ),
    };
    this.grants.clear();
    return result;
  }
}
