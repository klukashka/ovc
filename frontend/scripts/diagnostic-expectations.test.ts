import { ownFailurePosition } from '../e2e/diagnostic-expectations.ts';
import { expect, test } from 'vitest';

import { BankRequestPhase, HttpNegativePhase, LanguageFailurePhase } from '../e2e/diagnostic-expectations.ts';

const origin = 'https://fixture.example';
const address = `${origin}/api/v1/auth/login`;
const native401 = 'Failed to load resource: the server responded with a status of 401 (Unauthorized)';
const asset = `${origin}/assets/language-en-example.js`;
const caller = `${origin}/assets/index-example.js`;
const warning = `[JavaScript Warning: "Loading failed for the module with source “${asset}”." {file: "${caller}" line: 0}]`;

function negative(): HttpNegativePhase {
  const phase = new HttpNegativePhase();
  phase.add({ method: 'POST', address, status: 401 });
  return phase;
}

test.each(['console_first', 'response_first', 'no_console'] as const)(
  'finite HTTP ownership resolves %s with complete real-response facts',
  (ordering) => {
    const phase = negative();
    phase.start(1, 'POST', address);

    if (ordering === 'console_first') phase.capture(native401, address);
    phase.response(1, 401, 'Unauthorized');
    phase.complete(1, true);
    if (ordering === 'response_first') phase.capture(native401, address);
    const result = phase.finish();

    expect(result).toEqual({ httpFailures: 0, consoleFailures: 0 });
  },
);

test.each([
  'method',
  'query',
  'origin',
  'status',
  'missing',
  'incomplete',
  'duplicate',
  'location',
  'ambiguous',
] as const)('finite HTTP ownership rejects %s without broad status matching', (failure) => {
  const phase = negative();
  if (failure === 'ambiguous') phase.add({ method: 'POST', address: `${origin}/api/v1/auth/refresh`, status: 401 });

  if (failure !== 'missing') {
    phase.start(
      1,
      failure === 'method' ? 'GET' : 'POST',
      failure === 'query'
        ? `${address}?unexpected=1`
        : failure === 'origin'
          ? address.replace(origin, 'https://other.example')
          : address,
    );
    phase.response(1, failure === 'status' ? 403 : 401, 'Unauthorized');
    if (failure !== 'incomplete') phase.complete(1, true);
    phase.capture(
      native401,
      failure === 'ambiguous' ? '' : failure === 'location' ? `${origin}/api/v1/other` : address,
    );
    if (failure === 'duplicate') phase.capture(native401, address);
    if (failure === 'ambiguous') {
      phase.start(2, 'POST', `${origin}/api/v1/auth/refresh`);
      phase.response(2, 401, 'Unauthorized');
      phase.complete(2, true);
    }
  }
  const result = phase.finish();

  expect(result.httpFailures + result.consoleFailures).toBeGreaterThan(0);
});

test('two identical completed refusals own exactly two matching console errors', () => {
  const phase = negative();
  phase.add({ method: 'POST', address, status: 401 });
  for (const id of [1, 2]) {
    phase.start(id, 'POST', address);
    phase.response(id, 401, 'Unauthorized');
    phase.complete(id, true);
  }

  phase.capture(native401, address);
  phase.capture(native401, address);
  phase.capture(native401, address);
  const result = phase.finish();

  expect(result).toEqual({ httpFailures: 0, consoleFailures: 1 });
});

test('a declared refusal of a declared request is declared', () => {
  const phase = negative();
  phase.start(1, 'POST', address);

  const answer = phase.response(1, 401, 'Unauthorized');

  expect(answer).toBe('declared');
});

test('a further refusal of a declared address is undeclared and counts no fault', () => {
  const phase = negative();
  phase.start(1, 'POST', address);
  phase.response(1, 401, 'Unauthorized');
  phase.complete(1, true);
  phase.start(2, 'POST', address);

  const answer = phase.response(2, 401, 'Unauthorized');

  expect([answer, phase.evidence().faults]).toEqual(['undeclared', 0]);
});

test('a refusal of a request to an undeclared address is undeclared and counts no fault', () => {
  const phase = negative();
  phase.start(1, 'GET', `${origin}/api/v1/students`);

  const answer = phase.response(1, 404, 'Not Found');

  expect([answer, phase.evidence().faults]).toEqual(['undeclared', 0]);
});

test('a second answer to the same request is a fault', () => {
  const phase = negative();
  phase.start(1, 'POST', address);
  phase.response(1, 401, 'Unauthorized');

  const answer = phase.response(1, 401, 'Unauthorized');

  expect([answer, phase.evidence().faults]).toEqual(['fault', 1]);
});

test('ending an HTTP phase revokes all remaining grants and candidates', () => {
  const phase = negative();

  const result = phase.finish();
  const late = phase.capture(native401, address);

  expect(result.httpFailures).toBe(1);
  expect(late).toBe(false);
  expect((): void => {
    phase.add({ method: 'POST', address, status: 401 });
  }).toThrow('http_negative_declaration_invalid');
});

test('missing console location is accepted only for a unique completed phase response', () => {
  const phase = negative();
  phase.start(1, 'POST', address);

  phase.capture(native401, '');
  phase.response(1, 401, 'Unauthorized');
  phase.complete(1, true);

  expect(phase.finish()).toEqual({ httpFailures: 0, consoleFailures: 0 });
});

test.each(['warning_first', 'failure_first'] as const)('the named language negative phase resolves %s', (ordering) => {
  const phase = new LanguageFailurePhase('firefox', origin, 'en');
  phase.request(asset);

  if (ordering === 'warning_first') phase.warning(warning, caller);
  phase.failure(asset, true);
  if (ordering === 'failure_first') phase.warning(warning, caller);

  expect(phase.finish()).toBe(true);
});

test.each(['engine', 'language', 'request', 'failure', 'duplicate', 'other_warning', 'caller', 'phase'] as const)(
  'the named language warning rejects %s',
  (failure) => {
    const phase = new LanguageFailurePhase(
      failure === 'engine' ? 'chromium' : 'firefox',
      origin,
      failure === 'language' ? 'ru' : 'en',
    );
    phase.request(failure === 'request' ? `${asset}?wrong=1` : asset);

    phase.failure(asset, failure !== 'failure');
    phase.warning(warning, failure === 'caller' ? `${origin}/wrong.js` : caller);
    if (failure === 'duplicate') phase.warning(warning, caller);
    if (failure === 'other_warning') phase.warning('synthetic-private-unrelated-warning', caller);
    const result = phase.finish();

    expect(result).toBe(failure === 'phase' || failure === 'engine');
    if (failure === 'duplicate' || failure === 'other_warning') expect(phase.unexpectedWarnings()).toBe(1);
    if (failure === 'phase' || failure === 'engine') expect(phase.warning(warning, caller)).toBe(false);
  },
);

test('HTTP diagnostic counts preserve unmatched declarations and do not infer unobserved traffic', () => {
  const phase = new HttpNegativePhase();
  phase.add({ method: 'GET', address: 'https://example.test/api/private-identity', status: 401 });
  phase.add({ method: 'POST', address: 'https://example.test/api/refresh', status: 401 });

  phase.start(1, 'GET', 'https://example.test/api/private-identity');
  phase.response(1, 401, 'Unauthorized');
  phase.complete(1, true);
  const evidence = phase.evidence();
  const verdict = phase.finish();

  expect(evidence).toEqual({ declared: 2, matched: 1, completed: 1, faults: 0 });
  expect(JSON.stringify(evidence)).not.toContain('private-identity');
  expect(verdict.httpFailures).toBe(1);
});

test('failure position exports only local source coordinates from real stack frames', () => {
  const error = new Error('private diagnostic content');
  const source = new URL(import.meta.url).pathname;

  const position = ownFailurePosition(error, source);
  const unrelated = ownFailurePosition(error, '/different/source.ts');

  expect(position.line).toBeGreaterThan(0);
  expect(position.column).toBeGreaterThan(0);
  expect(JSON.stringify(position)).not.toContain('private diagnostic content');
  expect(unrelated).toEqual({ line: -1, column: -1 });
});

const bankPicture = `${origin}/api/v1/files/11111111-1111-4111-8111-111111111111?t=synthetic-capability`;
const bankSearch = `${origin}/api/v1/bank/own/search`;
const outageConsole = 'Failed to load resource: the server responded with a status of 502 ()';

function outagePhase(): BankRequestPhase {
  const phase = new BankRequestPhase('chromium', origin, 'api_outage', 1);
  phase.expect(1, 'GET', bankPicture);
  return phase;
}

function completeOutage(phase: BankRequestPhase, id: number, method: string, address: string): boolean {
  phase.response(id, method, address, 502);
  return phase.terminal(id, method, address, 'finished');
}

test.each(['console_first', 'terminal_first', 'no_console'] as const)(
  'BANK API outage phase pairs a single exact request with %s diagnostics',
  (ordering) => {
    const phase = outagePhase();

    if (ordering === 'console_first') phase.capture(outageConsole, bankPicture);
    const accepted = completeOutage(phase, 1, 'GET', bankPicture);
    if (ordering === 'terminal_first') phase.capture(outageConsole, bankPicture);
    phase.seal();
    const result = phase.finish();

    expect(accepted).toBe(true);
    expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
    expect(JSON.stringify(result)).not.toContain('synthetic-capability');
  },
);

test('BANK API outage phase binds the image and following search independently', () => {
  const phase = new BankRequestPhase('chromium', origin, 'api_outage', 2);
  phase.expect(1, 'GET', bankPicture);

  completeOutage(phase, 1, 'GET', bankPicture);
  phase.expect(2, 'POST', bankSearch);
  completeOutage(phase, 2, 'POST', bankSearch);
  phase.capture(outageConsole, bankPicture);
  phase.capture(outageConsole, bankSearch);
  phase.seal();
  const result = phase.finish();

  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test.each(['identity', 'method', 'query', 'origin', 'reason', 'failed', 'duplicate'] as const)(
  'BANK API outage phase refuses a terminal with wrong %s',
  (failure) => {
    const phase = outagePhase();
    if (failure === 'duplicate') completeOutage(phase, 1, 'GET', bankPicture);

    phase.response(1, 'GET', bankPicture, 502);
    const accepted = phase.terminal(
      failure === 'identity' ? 2 : 1,
      failure === 'method' ? 'POST' : 'GET',
      failure === 'query'
        ? `${bankPicture}-different`
        : failure === 'origin'
          ? bankPicture.replace(origin, 'https://other.example')
          : bankPicture,
      failure === 'failed' ? 'failed' : 'finished',
      failure === 'reason' ? 'net::ERR_CONNECTION_RESET' : '',
    );
    phase.seal();
    const result = phase.finish();

    expect(accepted).toBe(false);
    expect(result.requestFailures).toBeGreaterThan(0);
  },
);

test.each(['missing_declaration', 'missing_terminal', 'unclosed', 'duplicate_console', 'orphan_console'] as const)(
  'BANK API outage phase reports %s rather than silently forgiving diagnostics',
  (failure) => {
    const phase = new BankRequestPhase('chromium', origin, 'api_outage', 1);
    if (failure !== 'missing_declaration') phase.expect(1, 'GET', bankPicture);

    if (!['missing_declaration', 'missing_terminal', 'orphan_console'].includes(failure))
      completeOutage(phase, 1, 'GET', bankPicture);
    if (failure === 'duplicate_console' || failure === 'orphan_console') phase.capture(outageConsole, bankPicture);
    if (failure === 'duplicate_console') phase.capture(outageConsole, bankPicture);
    if (failure !== 'unclosed') phase.seal();
    const result = phase.finish();

    expect(result.requestFailures + result.consoleFailures).toBeGreaterThan(0);
  },
);

test.each(['address', 'query', 'empty_location', 'reason', 'arbitrary_text'] as const)(
  'BANK diagnostics leave an unrelated console %s observable',
  (difference) => {
    const phase = outagePhase();
    completeOutage(phase, 1, 'GET', bankPicture);

    const captured = phase.capture(
      difference === 'reason'
        ? 'Failed to load resource: net::ERR_CONNECTION_RESET'
        : difference === 'arbitrary_text'
          ? 'synthetic-unrelated-error'
          : outageConsole,
      difference === 'address'
        ? bankSearch
        : difference === 'query'
          ? `${bankPicture}-different`
          : difference === 'empty_location'
            ? ''
            : bankPicture,
    );
    phase.seal();
    const result = phase.finish();

    expect(captured).toBe(false);
    expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
  },
);

test('closing a BANK phase revokes its console and request permissions', () => {
  const phase = outagePhase();
  completeOutage(phase, 1, 'GET', bankPicture);
  phase.seal();
  phase.finish();

  const captured = phase.capture(outageConsole, bankPicture);
  const terminal = completeOutage(phase, 1, 'GET', bankPicture);

  expect(captured).toBe(false);
  expect(terminal).toBe(false);
});

test('a closed BANK phase cannot declare a new request', () => {
  const phase = outagePhase();
  completeOutage(phase, 1, 'GET', bankPicture);
  phase.seal();
  phase.finish();

  const declaration = (): void => {
    phase.expect(2, 'GET', bankPicture);
  };

  expect(declaration).toThrow('bank_request_declaration_invalid');
});

test('sealing a BANK phase prevents extending its declaration while native console events drain', () => {
  const phase = new BankRequestPhase('chromium', origin, 'api_outage', 2);
  phase.expect(1, 'GET', bankPicture);
  phase.seal();

  const declaration = (): void => {
    phase.expect(2, 'POST', bankSearch);
  };

  expect(declaration).toThrow('bank_request_declaration_invalid');
});

test.each([
  ['chromium', 'net::ERR_ABORTED'],
  ['firefox', 'NS_BINDING_ABORTED'],
  ['webkit', 'cancelled'],
] as const)('removed BANK image accepts its exact %s native cancellation', (engine, reason) => {
  const phase = new BankRequestPhase(engine, origin, 'removed_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  const accepted = phase.terminal(1, 'GET', bankPicture, 'failed', reason);
  phase.capture(`Failed to load resource: ${reason}`, bankPicture);
  phase.seal();
  const result = phase.finish();

  expect(accepted).toBe(true);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test('removed BANK image accepts a completed real transfer without any failure console', () => {
  const phase = new BankRequestPhase('chromium', origin, 'removed_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  const accepted = phase.terminal(1, 'GET', bankPicture, 'finished');
  phase.seal();
  const result = phase.finish();

  expect(accepted).toBe(true);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test('removed BANK image never lends a failure console permission to a successful transfer', () => {
  const phase = new BankRequestPhase('chromium', origin, 'removed_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  phase.capture('Failed to load resource: net::ERR_ABORTED', bankPicture);
  phase.terminal(1, 'GET', bankPicture, 'finished');
  phase.seal();
  const result = phase.finish();

  expect(result.consoleFailures).toBe(1);
});

test.each(['count', 'scope', 'method', 'origin', 'duplicate_identity', 'duplicate_address'] as const)(
  'BANK declarations reject invalid %s with credential-free errors',
  (failure) => {
    const phase = new BankRequestPhase('chromium', origin, 'api_outage', failure === 'count' ? 1 : 2);
    phase.expect(1, 'GET', bankPicture);

    const declaration = (): void => {
      phase.expect(
        failure === 'duplicate_identity' ? 1 : 2,
        failure === 'method' ? 'DELETE' : 'GET',
        failure === 'scope'
          ? `${origin}/api/v1/students`
          : failure === 'origin'
            ? bankPicture.replace(origin, 'https://other.example')
            : failure === 'duplicate_identity' || failure === 'duplicate_address'
              ? bankPicture
              : bankPicture.replace('11111111-', '22222222-'),
      );
    };

    expect(declaration).toThrow('bank_request_declaration_invalid');
  },
);

test.each([
  ['chromium', ''],
  ['firefox', 'Bad Gateway'],
  ['webkit', process.platform === 'darwin' ? '' : 'Bad Gateway'],
])('BANK API outage accepts an exact completed 502 in %s', (engine, suffix) => {
  const phase = new BankRequestPhase(engine, origin, 'api_outage', 1);
  phase.expect(1, 'GET', bankPicture);

  const accepted = completeOutage(phase, 1, 'GET', bankPicture);
  const captured = phase.capture(
    `Failed to load resource: the server responded with a status of 502 (${suffix})`,
    bankPicture,
  );
  phase.seal();
  const result = phase.finish();

  expect(captured).toBe(true);
  expect(accepted).toBe(true);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test.each([
  ['api_outage', 'net::ERR_ABORTED'],
  ['removed_picture', 'net::ERR_INTERNET_DISCONNECTED'],
] as const)('BANK %s refuses the other phase native failure', (kind, reason) => {
  const phase = new BankRequestPhase('chromium', origin, kind, 1);
  phase.expect(1, 'GET', bankPicture);

  const accepted = phase.terminal(1, 'GET', bankPicture, 'failed', reason);
  const consoleAccepted = phase.capture(`Failed to load resource: ${reason}`, bankPicture);
  phase.seal();
  const result = phase.finish();

  expect(accepted).toBe(false);
  expect(consoleAccepted).toBe(false);
  expect(result.requestFailures).toBeGreaterThan(0);
});

test('BANK API outage phase cannot close after only part of the declared request count', () => {
  const phase = new BankRequestPhase('chromium', origin, 'api_outage', 2);
  phase.expect(1, 'GET', bankPicture);

  completeOutage(phase, 1, 'GET', bankPicture);
  phase.seal();
  const result = phase.finish();

  expect(result).toEqual({ requestFailures: 1, consoleFailures: 0 });
});

test.each(['status', 'identity', 'method', 'address', 'duplicate', 'after_close'] as const)(
  'BANK API outage rejects a response with wrong %s',
  (failure) => {
    const phase = outagePhase();
    if (failure === 'duplicate') phase.response(1, 'GET', bankPicture, 502);
    if (failure === 'after_close') {
      phase.seal();
      phase.finish();
    }

    const accepted = phase.response(
      failure === 'identity' ? 2 : 1,
      failure === 'method' ? 'POST' : 'GET',
      failure === 'address' ? `${bankPicture}-other` : bankPicture,
      failure === 'status' ? 503 : 502,
    );

    expect(accepted).toBe(false);
  },
);

test('BANK API outage requires an actual 502 response before successful completion', () => {
  const phase = outagePhase();

  const accepted = phase.terminal(1, 'GET', bankPicture, 'finished');
  phase.seal();
  const result = phase.finish();

  expect(accepted).toBe(false);
  expect(result.requestFailures).toBeGreaterThan(0);
});

test.each([
  ['chromium', 'Bad Gateway'],
  ['firefox', ''],
  ['webkit', process.platform === 'darwin' ? 'Bad Gateway' : ''],
])('BANK API outage rejects the other engine console form in %s', (engine, suffix) => {
  const phase = new BankRequestPhase(engine, origin, 'api_outage', 1);
  phase.expect(1, 'GET', bankPicture);
  completeOutage(phase, 1, 'GET', bankPicture);

  const captured = phase.capture(
    `Failed to load resource: the server responded with a status of 502 (${suffix})`,
    bankPicture,
  );
  phase.seal();
  const result = phase.finish();

  expect(captured).toBe(false);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test.each([
  ['chromium', ''],
  ['webkit', process.platform === 'darwin' ? '' : 'Not Found'],
] as const)('BANK unpublished picture accepts only its completed 404 in %s', (engine, suffix) => {
  const phase = new BankRequestPhase(engine, origin, 'unpublished_picture', 1);
  phase.expect(1, 'GET', bankPicture);
  const consoleText = `Failed to load resource: the server responded with a status of 404 (${suffix})`;
  const wrongReason = suffix === '' ? 'Not Found' : '';

  const wrong = phase.capture(
    `Failed to load resource: the server responded with a status of 404 (${wrongReason})`,
    bankPicture,
  );
  const other = phase.capture(consoleText, bankPicture + 'other');
  const captured = phase.capture(consoleText, bankPicture);
  const response = phase.response(1, 'GET', bankPicture, 404);
  const terminal = phase.terminal(1, 'GET', bankPicture, 'finished');
  phase.seal();
  const result = phase.finish();

  expect(wrong).toBe(false);
  expect(other).toBe(false);
  expect(captured).toBe(true);
  expect(response).toBe(true);
  expect(terminal).toBe(true);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 0 });
});

test.each([
  [1, 'GET', bankPicture, 200],
  [1, 'GET', bankPicture, 403],
  [1, 'GET', bankPicture, 502],
  [1, 'POST', bankPicture, 404],
  [1, 'GET', bankPicture + 'other', 404],
  [2, 'GET', bankPicture, 404],
] as const)('BANK rejects an unexpected unpublished picture response %#', (id, method, address, status) => {
  const phase = new BankRequestPhase('chromium', origin, 'unpublished_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  const response = phase.response(id, method, address, status);
  const terminal = phase.terminal(1, 'GET', bankPicture, 'finished');
  phase.seal();
  const result = phase.finish();

  expect(response).toBe(false);
  expect(terminal).toBe(false);
  expect(result.requestFailures).toBeGreaterThan(0);
});

test('BANK does not accept cancellation after an unpublished picture response', () => {
  const phase = new BankRequestPhase('chromium', origin, 'unpublished_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  const response = phase.response(1, 'GET', bankPicture, 404);
  const terminal = phase.terminal(1, 'GET', bankPicture, 'failed', 'net::ERR_ABORTED');
  phase.seal();
  const result = phase.finish();

  expect(response).toBe(true);
  expect(terminal).toBe(false);
  expect(result.requestFailures).toBeGreaterThan(0);
});

test('BANK unpublished picture requires the declared HTTP or native terminal to own its console event', () => {
  const phase = new BankRequestPhase('chromium', origin, 'unpublished_picture', 1);
  phase.expect(1, 'GET', bankPicture);

  const captured = phase.capture('Failed to load resource: the server responded with a status of 404 ()', bankPicture);
  const terminal = phase.terminal(1, 'GET', bankPicture, 'failed', 'net::ERR_ABORTED');
  phase.seal();
  const result = phase.finish();

  expect(captured).toBe(true);
  expect(terminal).toBe(true);
  expect(result).toEqual({ requestFailures: 0, consoleFailures: 1 });
});
