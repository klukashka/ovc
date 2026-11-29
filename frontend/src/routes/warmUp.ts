import { useEffect } from 'react';

import { useScheduler } from '../app/clock.ts';

export const warmUpDelayMilliseconds = 2_000;

const warmUpOutcomeHasNoConsequence = (): undefined => undefined;

export function useWarmUpAfterDelay(load: () => Promise<unknown>): void {
  const scheduler = useScheduler();
  useEffect(
    () =>
      scheduler.schedule(warmUpDelayMilliseconds, () => {
        void load().then(warmUpOutcomeHasNoConsequence, warmUpOutcomeHasNoConsequence);
      }),
    [scheduler, load],
  );
}
