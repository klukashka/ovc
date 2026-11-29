import type { ComponentType } from 'react';

export async function loadSignInPage(): Promise<ComponentType> {
  return (await import('../features/auth/SignInPage.tsx')).SignInPage;
}
