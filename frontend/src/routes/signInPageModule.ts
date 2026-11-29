import type { ComponentType } from 'react';

import type { Scheduler } from '../lib/api/session.ts';
import { readyOrLimit } from './pageReady.ts';

export const signInPageWaitMilliseconds = 3_000;

export async function loadSignInPage(): Promise<ComponentType> {
  return (await import('../features/auth/SignInPage.tsx')).SignInPage;
}

export function signInPageReadyOrLimit(scheduler: Scheduler): Promise<void> {
  return readyOrLimit(loadSignInPage, scheduler, signInPageWaitMilliseconds);
}
