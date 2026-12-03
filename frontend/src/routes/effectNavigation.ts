import { useCallback, useEffect, useState } from 'react';
import { type NavigateFunction, type NavigateOptions, type To, useNavigate } from 'react-router';

export type ScheduleNavigation = (to: To, options?: NavigateOptions) => () => void;

function asError(failure: unknown): Error {
  return failure instanceof Error ? failure : new Error('navigation_failed', { cause: failure });
}

async function settle(navigate: NavigateFunction, to: To, options: NavigateOptions | undefined): Promise<void> {
  await navigate(to, options);
}

export function useNavigateAfterEffects(): ScheduleNavigation {
  const navigate = useNavigate();
  const [failure, setFailure] = useState<Error | null>(null);
  const scheduleNavigation = useCallback(
    (to: To, options?: NavigateOptions): (() => void) => {
      let cancelled = false;
      queueMicrotask(() => {
        if (cancelled) {
          return;
        }
        settle(navigate, to, options).catch((error: unknown) => {
          setFailure(asError(error));
        });
      });
      return () => {
        cancelled = true;
      };
    },
    [navigate],
  );
  if (failure !== null) {
    throw failure;
  }
  return scheduleNavigation;
}

export function Redirect({ to }: { readonly to: string }): null {
  const scheduleNavigation = useNavigateAfterEffects();
  useEffect(() => scheduleNavigation(to, { replace: true }), [scheduleNavigation, to]);
  return null;
}
