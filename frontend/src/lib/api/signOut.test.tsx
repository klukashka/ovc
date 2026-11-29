import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import { type FakeAccountSeed, FakeAuthServer, manualScheduler, memoryLocks } from './fakeTransport.ts';
import { Session, SessionContext, useSignOut } from './session.ts';

afterEach(() => {
  cleanup();
});

const account: FakeAccountSeed = {
  id: 'account-maria',
  name: 'Maria',
  email: 'maria@example.invalid',
  password: 'a long enough password',
  role: 'tutor',
};

interface Preparation {
  readonly prepare: () => Promise<void>;
  readonly finish: () => void;
}

function heldPreparation(): Preparation {
  let finish: () => void = () => undefined;
  const settled = new Promise<void>((resolve) => {
    finish = resolve;
  });
  return {
    prepare: () => settled,
    finish: (): void => {
      finish();
    },
  };
}

async function signedIn(): Promise<{ readonly session: Session; readonly server: FakeAuthServer }> {
  const server = new FakeAuthServer();
  server.addAccount(account);
  const session = new Session({
    origin: 'https://ovc.example',
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(account.email, account.password);
  return { session, server };
}

function SignOutButton({ prepare }: { readonly prepare: () => Promise<void> }): ReactElement {
  const signing = useSignOut(() => undefined, undefined, prepare);
  return (
    <button type="button" onClick={signing.signOut}>
      Sign out
    </button>
  );
}

function renderButton(session: Session, preparation: Preparation): void {
  render(
    <SessionContext value={session}>
      <SignOutButton prepare={preparation.prepare} />
    </SessionContext>,
  );
}

async function turns(): Promise<void> {
  for (let turn = 0; turn < 10; turn += 1) {
    await Promise.resolve();
  }
}

describe('signing out with a preparation', () => {
  test('sends no logout while the preparation has not settled', async () => {
    const { session, server } = await signedIn();
    const preparation = heldPreparation();
    renderButton(session, preparation);

    await act(async () => {
      screen.getByRole('button', { name: 'Sign out' }).click();
      await turns();
    });

    expect([server.signOuts, session.snapshot().kind]).toEqual([0, 'signedIn']);
  });

  test('sends the logout once the preparation has settled', async () => {
    const { session, server } = await signedIn();
    const preparation = heldPreparation();
    renderButton(session, preparation);
    await act(async () => {
      screen.getByRole('button', { name: 'Sign out' }).click();
      await turns();
    });

    await act(async () => {
      preparation.finish();
      await turns();
    });

    expect([server.signOuts, session.snapshot().kind]).toEqual([1, 'signedOut']);
  });
});
