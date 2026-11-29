import { act, cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';

import { SchedulerContext } from '../app/clock.ts';
import { type ManualScheduler, manualScheduler } from '../lib/api/fakeTransport.ts';
import { useWarmUpAfterDelay, warmUpDelayMilliseconds } from './warmUp.ts';

afterEach(() => {
  cleanup();
});

interface CountingLoader {
  readonly load: () => Promise<unknown>;
  readonly calls: () => number;
}

function countingLoader(outcome: 'resolves' | 'rejects'): CountingLoader {
  let count = 0;
  return {
    load: (): Promise<unknown> => {
      count += 1;
      return outcome === 'resolves' ? Promise.resolve('module') : Promise.reject(new TypeError('module load failed'));
    },
    calls: () => count,
  };
}

function WarmsUp({ load }: { readonly load: () => Promise<unknown> }): null {
  useWarmUpAfterDelay(load);
  return null;
}

function mountWarmUp(scheduler: ManualScheduler, loader: CountingLoader): void {
  render(
    <SchedulerContext value={scheduler}>
      <WarmsUp load={loader.load} />
    </SchedulerContext>,
  );
}

describe('the warm-up of a lazily loaded module', () => {
  test('starts the load once when its delay passes', () => {
    const scheduler = manualScheduler();
    const loader = countingLoader('resolves');
    mountWarmUp(scheduler, loader);

    act(() => {
      scheduler.pass(warmUpDelayMilliseconds);
    });

    expect(loader.calls()).toBe(1);
  });

  test('does not start the load before its delay passes', () => {
    const scheduler = manualScheduler();
    const loader = countingLoader('resolves');
    mountWarmUp(scheduler, loader);

    act(() => {
      scheduler.pass(warmUpDelayMilliseconds - 1);
    });

    expect(loader.calls()).toBe(0);
  });

  test('a load that fails leaves no unhandled rejection', async () => {
    const scheduler = manualScheduler();
    const loader = countingLoader('rejects');
    mountWarmUp(scheduler, loader);

    await act(async () => {
      scheduler.pass(warmUpDelayMilliseconds);
      await Promise.resolve();
    });

    expect(loader.calls()).toBe(1);
  });
});
