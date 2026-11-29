import { describe, expect, test } from 'vitest';

import { manualScheduler } from '../lib/api/fakeTransport.ts';
import { readyOrLimit } from './pageReady.ts';

const limit = 3_000;

function settledFlag(promise: Promise<void>): { readonly settled: () => boolean } {
  let settled = false;
  void promise.then(() => {
    settled = true;
  });
  return { settled: () => settled };
}

async function turns(): Promise<void> {
  for (let turn = 0; turn < 5; turn += 1) {
    await Promise.resolve();
  }
}

describe('waiting for a page module up to a limit', () => {
  test('settles once the load resolves, before the limit', async () => {
    const scheduler = manualScheduler();
    let finish: () => void = () => undefined;
    const loading = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const waiting = settledFlag(readyOrLimit(() => loading, scheduler, limit));

    finish();
    await turns();

    expect([waiting.settled(), scheduler.pendingDelays()]).toEqual([true, []]);
  });

  test('settles once the load fails, without rejecting', async () => {
    const scheduler = manualScheduler();
    let fail: () => void = () => undefined;
    const loading = new Promise<void>((_resolve, reject) => {
      fail = (): void => {
        reject(new TypeError('module load failed'));
      };
    });
    const waiting = settledFlag(readyOrLimit(() => loading, scheduler, limit));

    fail();
    await turns();

    expect([waiting.settled(), scheduler.pendingDelays()]).toEqual([true, []]);
  });

  test('settles at the limit while the load still hangs', async () => {
    const scheduler = manualScheduler();
    const waiting = settledFlag(readyOrLimit(() => new Promise<void>(() => undefined), scheduler, limit));

    scheduler.pass(limit);
    await turns();

    expect(waiting.settled()).toBe(true);
  });

  test('does not settle before the limit while the load still hangs', async () => {
    const scheduler = manualScheduler();
    const waiting = settledFlag(readyOrLimit(() => new Promise<void>(() => undefined), scheduler, limit));

    scheduler.pass(limit - 1);
    await turns();

    expect(waiting.settled()).toBe(false);
  });
});
