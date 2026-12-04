import { describe, expect, test } from 'vitest';

import {
  type FailedRequest,
  type FailedRequestAt,
  type NoticeAt,
  type PageActivity,
  PageActivityRecorder,
  frameLookupFailureCounts,
  unforgivenNotices,
  unexpectedFailures,
} from './request-failures.ts';

function cancelled(started: number, failed: number): FailedRequest {
  return {
    method: 'GET',
    description: 'GET https://ovc.example/api/v1/tutors',
    reason: 'NS_BINDING_ABORTED',
    answered: false,
    started,
    failed,
  };
}

const cancellationMessage = 'request failed: GET https://ovc.example/api/v1/tutors NS_BINDING_ABORTED';

describe('the failed requests of a watched page', () => {
  test('a cancellation by a navigation that started after the request and before its failure is forgiven', () => {
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2], closes: [] };

    const unexpected = unexpectedFailures([cancelled(2, 4)], activity);

    expect(unexpected).toEqual([]);
  });

  test('a cancellation reported just before the navigation that caused it is forgiven', () => {
    const activity: PageActivity = { documents: [1, 5], routeChanges: [], requests: [2], closes: [] };
    const failures = [cancelled(2, 3), { ...cancelled(2, 4), description: 'GET https://ovc.example/api/v1/groups' }];

    const unexpected = unexpectedFailures(failures, activity);

    expect(unexpected).toEqual([]);
  });

  test('a cancellation followed by other requests before a later navigation still fails', () => {
    const activity: PageActivity = { documents: [1, 5], routeChanges: [], requests: [2, 4], closes: [] };

    const unexpected = unexpectedFailures([cancelled(2, 3)], activity);

    expect(unexpected).toEqual([cancellationMessage]);
  });

  test('a cancellation before a navigation that started before the request still fails', () => {
    const activity: PageActivity = { documents: [2], routeChanges: [], requests: [3], closes: [] };

    const unexpected = unexpectedFailures([cancelled(3, 4)], activity);

    expect(unexpected).toEqual([cancellationMessage]);
  });

  test('a cancellation without a later navigation, before or after a close, one whose start was not seen, and any other failure, still fail', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [], requests: [2, 3, 4, 7], closes: [6] };
    const failures: FailedRequest[] = [
      cancelled(2, 5),
      cancelled(Number.POSITIVE_INFINITY, 5),
      {
        method: 'GET',
        description: 'GET https://ovc.example/api/v1/students',
        reason: 'net::ERR_ABORTED',
        answered: true,
        started: 3,
        failed: 5,
      },
      {
        method: 'GET',
        description: 'GET https://ovc.example/api/v1/groups',
        reason: 'net::ERR_CONNECTION_REFUSED',
        answered: false,
        started: 4,
        failed: 5,
      },
      cancelled(7, 8),
    ];

    const unexpected = unexpectedFailures(failures, activity);

    expect(unexpected).toEqual([
      cancellationMessage,
      cancellationMessage,
      'request failed: GET https://ovc.example/api/v1/groups net::ERR_CONNECTION_REFUSED',
      cancellationMessage,
    ]);
  });

  test.each([
    'net::ERR_ABORTED',
    'NS_BINDING_ABORTED',
    'cancelled',
    'Load request cancelled',
    'Provisional navigation canceled.',
  ])('the exact cancellation text %s of a browser engine is forgiven across a navigation', (reason) => {
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2], closes: [] };

    const unexpected = unexpectedFailures([{ ...cancelled(2, 4), reason }], activity);

    expect(unexpected).toEqual([]);
  });

  test.each([
    'net::ERR_CONNECTION_ABORTED',
    'NS_ERROR_NET_RESET',
    'The network connection was lost.',
    'Load request cancelled by the server',
  ])('a transport failure %s that only resembles a cancellation still fails across a navigation', (reason) => {
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2], closes: [] };

    const unexpected = unexpectedFailures([{ ...cancelled(2, 4), reason }], activity);

    expect(unexpected).toEqual([`request failed: GET https://ovc.example/api/v1/tutors ${reason}`]);
  });
});

describe('the failed requests of a watched page whose context the test closed', () => {
  test('a cancellation that started before the marked close and failed after it is forgiven', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [], requests: [2], closes: [3] };

    const unexpected = unexpectedFailures([cancelled(2, 4)], activity);

    expect(unexpected).toEqual([]);
  });

  test('a stale cancellation that failed before the marked close still fails', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [], requests: [2], closes: [4] };

    const unexpected = unexpectedFailures([cancelled(2, 3)], activity);

    expect(unexpected).toEqual([cancellationMessage]);
  });

  test('a cancellation of a request started after the marked close still fails', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [], requests: [3], closes: [2] };

    const unexpected = unexpectedFailures([cancelled(3, 4)], activity);

    expect(unexpected).toEqual([cancellationMessage]);
  });

  test('a transport failure across the marked close still fails', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [], requests: [2], closes: [3] };

    const unexpected = unexpectedFailures([{ ...cancelled(2, 4), reason: 'NS_ERROR_NET_RESET' }], activity);

    expect(unexpected).toEqual(['request failed: GET https://ovc.example/api/v1/tutors NS_ERROR_NET_RESET']);
  });
});

function write(method: string, started: number, failed: number): FailedRequest {
  return {
    ...cancelled(started, failed),
    method,
    description: `${method} https://ovc.example/api/v1/submissions/answers`,
  };
}

describe('the failed requests of a watched page across a client-side route change', () => {
  test('a cancelled GET across a route change is forgiven, whether the change coincides with it or follows it', () => {
    const activity: PageActivity = { documents: [1], routeChanges: [3, 7], requests: [2, 5], closes: [] };

    const unexpected = unexpectedFailures([cancelled(2, 4), cancelled(5, 6)], activity);

    expect(unexpected).toEqual([]);
  });

  test.each(['PUT', 'POST', 'DELETE', 'PATCH'])(
    'an aborted %s still fails when a route change follows it or coincides with it',
    (method) => {
      const activity: PageActivity = { documents: [1], routeChanges: [4, 8], requests: [2, 6], closes: [] };

      const unexpected = unexpectedFailures([write(method, 2, 5), write(method, 6, 7)], activity);

      expect(unexpected).toEqual([
        `request failed: ${method} https://ovc.example/api/v1/submissions/answers NS_BINDING_ABORTED`,
        `request failed: ${method} https://ovc.example/api/v1/submissions/answers NS_BINDING_ABORTED`,
      ]);
    },
  );

  test('an aborted write across a full document navigation stays forgiven', () => {
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2], closes: [] };

    const unexpected = unexpectedFailures([write('PUT', 2, 4)], activity);

    expect(unexpected).toEqual([]);
  });
});

describe('the navigation bookkeeping of a watched page', () => {
  test('a committed document navigation counts once and a link click to another path is a route change', () => {
    const recorder = new PageActivityRecorder();

    recorder.request(true);
    recorder.mainFrameNavigated('https://ovc.example/today');
    const read = recorder.request(false);
    recorder.mainFrameNavigated('https://ovc.example/homework');
    const failed = recorder.failed();

    expect(recorder.activity()).toEqual({ documents: [1], routeChanges: [3], requests: [read], closes: [] });
    expect(unexpectedFailures([cancelled(read, failed)], recorder.activity())).toEqual([]);
    expect(unexpectedFailures([write('PUT', read, failed)], recorder.activity())).toHaveLength(1);
  });

  test('an address update that changes only the query or the hash is not a route change', () => {
    const recorder = new PageActivityRecorder();
    recorder.request(true);
    recorder.mainFrameNavigated('https://ovc.example/students');
    const read = recorder.request(false);

    recorder.mainFrameNavigated('https://ovc.example/students?q=ann');
    recorder.mainFrameNavigated('https://ovc.example/students?q=ann#list');
    const failed = recorder.failed();

    expect(recorder.activity().routeChanges).toEqual([]);
    expect(unexpectedFailures([cancelled(read, failed)], recorder.activity())).toEqual([cancellationMessage]);
  });

  test('a query-only update followed by a return to the earlier path is one route change back', () => {
    const recorder = new PageActivityRecorder();
    recorder.request(true);
    recorder.mainFrameNavigated('https://ovc.example/students');

    recorder.mainFrameNavigated('https://ovc.example/students/42');
    recorder.mainFrameNavigated('https://ovc.example/students/42?tab=notes');
    recorder.mainFrameNavigated('https://ovc.example/students');

    expect(recorder.activity().routeChanges).toEqual([2, 3]);
  });

  test('a document request that never commits leaves the next same-document change uncounted', () => {
    const recorder = new PageActivityRecorder();
    recorder.request(true);
    recorder.mainFrameNavigated('https://ovc.example/files');
    recorder.request(true);

    recorder.mainFrameNavigated('https://ovc.example/today');

    expect(recorder.activity()).toEqual({ documents: [1, 2], routeChanges: [], requests: [], closes: [] });
  });

  test('a marked close is recorded at its own step', () => {
    const recorder = new PageActivityRecorder();
    recorder.request(true);

    recorder.close();

    expect(recorder.activity().closes).toEqual([2]);
  });
});

describe('a request whose page the diagnostics cannot find', () => {
  test('only a request issued before its new tab has a frame is not counted', () => {
    const failures = {
      beforeTheFrame: new Error(
        'Frame for this navigation request is not available, because the request was issued before the frame is created. You can check whether the request is a navigation request by calling isNavigationRequest() method.',
      ),
      serviceWorker: new Error('Service Worker requests do not have an associated frame.'),
      detached: new Error('Target page, context or browser has been closed'),
      nameless: new Error(''),
      notAnError: 'was issued before the frame is created',
    };

    const counted = Object.fromEntries(
      Object.entries(failures).map(([name, thrown]) => [name, frameLookupFailureCounts(thrown)]),
    );

    expect(counted).toEqual({
      beforeTheFrame: false,
      serviceWorker: true,
      detached: true,
      nameless: true,
      notAnError: true,
    });
  });
});

const groupsAddress = 'https://ovc.example/api/v1/groups';
const reloadActivity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2], closes: [] };

function failedAt(address: string, failed: FailedRequest): FailedRequestAt {
  return { address, failed };
}

function noticeOf(text: string): NoticeAt {
  return { text, pageAddress: 'https://ovc.example/homework/new-task' };
}

const groupsNotice = noticeOf(`${groupsAddress} due to access control checks.`);

describe('a WebKit notice of a fetch cancelled by a navigation', () => {
  test('is forgiven when the same address failed as a cancellation left by the navigation', () => {
    const failures = [failedAt(groupsAddress, cancelled(2, 4))];

    const unforgiven = unforgivenNotices([groupsNotice], failures, reloadActivity);

    expect(unforgiven).toEqual([]);
  });

  test('is forgiven with the Fetch API prefix', () => {
    const failures = [failedAt(groupsAddress, cancelled(2, 4))];

    const unforgiven = unforgivenNotices(
      [noticeOf(`Fetch API cannot load ${groupsAddress} due to access control checks.`)],
      failures,
      reloadActivity,
    );

    expect(unforgiven).toEqual([]);
  });

  test('counts when no request to its address failed', () => {
    const failures = [failedAt('https://ovc.example/api/v1/students?state=active', cancelled(2, 4))];

    const unforgiven = unforgivenNotices([groupsNotice], failures, reloadActivity);

    expect(unforgiven).toEqual([groupsNotice]);
  });

  test('counts when the request failed for a reason other than a cancellation', () => {
    const failures = [failedAt(groupsAddress, { ...cancelled(2, 4), reason: 'net::ERR_FAILED' })];

    const unforgiven = unforgivenNotices([groupsNotice], failures, reloadActivity);

    expect(unforgiven).toEqual([groupsNotice]);
  });

  test('counts when the request had been answered', () => {
    const failures = [failedAt(groupsAddress, { ...cancelled(2, 4), answered: true })];

    const unforgiven = unforgivenNotices([groupsNotice], failures, reloadActivity);

    expect(unforgiven).toEqual([groupsNotice]);
  });

  test('counts when the cancelled request started after the navigation', () => {
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2, 4], closes: [] };
    const failures = [failedAt(groupsAddress, cancelled(4, 5))];

    const unforgiven = unforgivenNotices([groupsNotice], failures, activity);

    expect(unforgiven).toEqual([groupsNotice]);
  });

  test('counts when its address is on another origin than the page', () => {
    const elsewhere = 'https://elsewhere.example/api/v1/groups';
    const notice = noticeOf(`${elsewhere} due to access control checks.`);
    const failures = [failedAt(elsewhere, cancelled(2, 4))];

    const unforgiven = unforgivenNotices([notice], failures, reloadActivity);

    expect(unforgiven).toEqual([notice]);
  });

  test('counts when its text differs by a word', () => {
    const notice = noticeOf(`${groupsAddress} due to access control check.`);
    const failures = [failedAt(groupsAddress, cancelled(2, 4))];

    const unforgiven = unforgivenNotices([notice], failures, reloadActivity);

    expect(unforgiven).toEqual([notice]);
  });

  test('pairs each notice with the failure of its address in the same order, so one cancellation forgives one notice', () => {
    const later = {
      text: `${groupsAddress} due to access control checks.`,
      pageAddress: 'https://ovc.example/homework/library',
    };
    const activity: PageActivity = { documents: [1, 3], routeChanges: [], requests: [2, 5], closes: [] };
    const failures = [
      failedAt(groupsAddress, cancelled(2, 4)),
      failedAt(groupsAddress, { ...cancelled(5, 6), reason: 'net::ERR_FAILED' }),
    ];

    const unforgiven = unforgivenNotices([groupsNotice, later], failures, activity);

    expect(unforgiven).toEqual([later]);
  });
});
