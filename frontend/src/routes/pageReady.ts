import type { Scheduler } from '../lib/api/session.ts';

export function readyOrLimit(
  load: () => Promise<unknown>,
  scheduler: Scheduler,
  limitMilliseconds: number,
): Promise<void> {
  return new Promise((resolve) => {
    const cancelLimit = scheduler.schedule(limitMilliseconds, resolve);
    const settled = (): void => {
      cancelLimit();
      resolve();
    };
    void load().then(settled, settled);
  });
}
