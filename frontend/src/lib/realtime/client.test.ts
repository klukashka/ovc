import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, test } from 'vitest';

import { liveRefetch } from '../../app/liveRefetch.ts';
import { submissionKey } from '../../features/assignment/keys.ts';
import { lessonKey } from '../../features/schedule/keys.ts';
import { studentsKey } from '../../features/students/api.ts';
import { FakeAuthServer, type ManualScheduler, manualScheduler, memoryLocks } from '../api/fakeTransport.ts';
import { Session } from '../api/session.ts';
import { eventually } from '../eventually.ts';
import { type ChatSignal, type RealtimeEvent, RealtimeClient, connectWhileSignedIn } from './client.ts';
import { closeCodes } from './frames.ts';
import { FakeGateway } from './fakeGateway.ts';

const origin = 'https://ovc.example';
const tutor = { id: 'tutor-a', name: 'A tutor', email: 'a@example.org', password: 'a long enough password' };
const other = { id: 'tutor-b', name: 'B tutor', email: 'b@example.org', password: 'another long password' };

interface Rig {
  readonly server: FakeAuthServer;
  readonly gateway: FakeGateway;
  readonly session: Session;
  readonly sessionScheduler: ManualScheduler;
  readonly clock: ManualScheduler;
  readonly failures: Error[];
  readonly disconnect: () => void;
}

async function connectedRig(onEvent: (event: RealtimeEvent) => void = () => undefined): Promise<Rig> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount(other);
  const gateway = new FakeGateway(server);
  const sessionScheduler = manualScheduler();
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: sessionScheduler,
  });
  await session.signIn(tutor.email, tutor.password);
  const clock = manualScheduler();
  const failures: Error[] = [];
  const disconnect = connectWhileSignedIn(
    session,
    (epoch): RealtimeClient =>
      new RealtimeClient({
        sockets: gateway.sockets,
        tokens: session,
        epoch,
        scheduler: clock,
        random: (): number => 0.5,
        onEvent,
        onFailure: (error): void => {
          failures.push(error);
        },
        connectedBefore: false,
      }),
  );
  await eventually(() => {
    expect(gateway.readySockets(tutor.id)).toBe(1);
  });
  return { server, gateway, session, sessionScheduler, clock, failures, disconnect };
}

async function passEveryReconnectDelay(clock: ManualScheduler, attempts: number): Promise<readonly number[]> {
  const delays: number[] = [];
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    await eventually(() => {
      expect(clock.pendingDelays()).toHaveLength(1);
    });
    const [delay = 0] = clock.pendingDelays();
    delays.push(delay);
    clock.pass(delay);
  }
  return delays;
}

async function refreshAndReconnect(rig: Rig): Promise<void> {
  const refreshesBefore = rig.server.refreshes;
  rig.gateway.closeAccount(tutor.id, closeCodes.unauthenticated);
  await eventually(() => {
    expect(rig.server.refreshes).toBe(refreshesBefore + 1);
  });
  await passEveryReconnectDelay(rig.clock, 1);
}

async function closeAfterEveryReady(rig: Rig, closes: number): Promise<readonly number[]> {
  const delays: number[] = [];
  for (let close = 0; close < closes; close += 1) {
    const opened = rig.gateway.socketsOpened;
    rig.gateway.closeAccount(tutor.id, closeCodes.reconnect);
    delays.push(...(await passEveryReconnectDelay(rig.clock, 1)));
    await eventually(() => {
      expect(rig.gateway.socketsOpened).toBe(opened + 1);
      expect(rig.gateway.readySockets(tutor.id)).toBe(1);
    });
  }
  return delays;
}

async function afterNextPong(rig: Rig): Promise<void> {
  await eventually(() => {
    expect(rig.clock.pendingDelays()).toEqual([30_000]);
  });
}

async function tokenOf(server: FakeAuthServer, account: typeof other): Promise<unknown> {
  const response = await server.transport().login(account.email, account.password);
  return response.json();
}

interface AdoptionRig {
  readonly server: FakeAuthServer;
  readonly gateway: FakeGateway;
  readonly session: Session;
  readonly clock: ManualScheduler;
  readonly events: RealtimeEvent[];
  readonly readiness: boolean[];
  readonly failures: Error[];
}

async function rigBeforeAdoption(): Promise<AdoptionRig> {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  server.addAccount(other);
  const gateway = new FakeGateway(server);
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(tutor.email, tutor.password);
  const clock = manualScheduler();
  const events: RealtimeEvent[] = [];
  const readiness: boolean[] = [];
  const failures: Error[] = [];
  connectWhileSignedIn(
    session,
    (epoch): RealtimeClient =>
      new RealtimeClient({
        sockets: gateway.sockets,
        tokens: session,
        epoch,
        scheduler: clock,
        random: (): number => 0.5,
        onEvent: (event): void => {
          events.push(event);
        },
        onReadiness: (ready): void => {
          readiness.push(ready);
        },
        onFailure: (error): void => {
          failures.push(error);
        },
        connectedBefore: false,
      }),
  );
  await eventually(() => {
    expect(gateway.readySockets(tutor.id)).toBe(1);
  });
  return { server, gateway, session, clock, events, readiness, failures };
}

async function reconnectOnce(rig: AdoptionRig): Promise<void> {
  const opened = rig.gateway.socketsOpened;
  rig.gateway.closeAccount(tutor.id, closeCodes.reconnect);
  await passEveryReconnectDelay(rig.clock, 1);
  await eventually(() => {
    expect(rig.gateway.socketsOpened).toBe(opened + 1);
  });
}

describe('realtime client', () => {
  test.each(['upgrade', 'ready'])('retries only once after ten seconds waiting for %s', async (stage) => {
    const rig = await rigBeforeAdoption();
    const release = stage === 'upgrade' ? rig.gateway.holdOpenings() : rig.gateway.holdFrames();
    await reconnectOnce(rig);
    if (stage === 'ready') {
      await eventually(() => {
        expect(rig.gateway.readySockets(tutor.id)).toBe(1);
      });
    }

    rig.clock.pass(9_999);
    const before = rig.gateway.openSockets;
    rig.clock.pass(1);
    const after = rig.gateway.openSockets;
    const retry = rig.clock.pendingDelays();
    release();
    rig.clock.pass(1_000);
    await eventually(() => {
      expect(rig.readiness).toEqual([true, false, true]);
    });

    expect(before).toBe(1);
    expect(after).toBe(0);
    expect(retry).toEqual([1_000]);
    expect(rig.gateway.socketsOpened).toBe(3);
    expect(rig.gateway.openSockets).toBe(1);
    expect(rig.clock.pendingDelays()).toEqual([30_000]);
    expect(rig.failures).toEqual([]);
  });

  test('stopping a pending connection cancels its deadline and cannot retry', async () => {
    const rig = await connectedRig();
    const release = rig.gateway.holdOpenings();
    rig.gateway.closeAccount(tutor.id, closeCodes.reconnect);
    await passEveryReconnectDelay(rig.clock, 1);
    await eventually(() => {
      expect(rig.clock.pendingDelays()).toEqual([10_000]);
    });

    rig.disconnect();
    release();
    rig.clock.pass(12_000);

    expect(rig.clock.pendingDelays()).toEqual([]);
    expect(rig.gateway.openSockets).toBe(0);
    expect(rig.gateway.socketsOpened).toBe(2);
  });

  test('accepts a lesson entity frame without dropping the socket', async () => {
    const events: RealtimeEvent[] = [];
    const rig = await connectedRig((event) => {
      events.push(event);
    });
    const opened = rig.gateway.socketsOpened;

    rig.gateway.changed(tutor.id, 'lesson', 'a-lesson');

    await eventually(() => {
      expect(events).toContainEqual({ kind: 'entity', entity: 'lesson', id: 'a-lesson' });
    });
    expect(rig.failures).toEqual([]);
    expect(rig.gateway.socketsOpened).toBe(opened);
    expect(rig.gateway.readySockets(tutor.id)).toBe(1);
    rig.disconnect();
  });

  test('a homework frame reaches the refetch with its identifiers and refetches only the pages it names', async () => {
    const queryClient = new QueryClient();
    const watched = [
      submissionKey('submission-a'),
      submissionKey('submission-b'),
      lessonKey('lesson-a'),
      lessonKey('lesson-b'),
    ];
    const counts = watched.map(() => ({ value: 0 }));
    const unsubscribes = watched.map((queryKey, index) =>
      new QueryObserver(queryClient, {
        queryKey,
        queryFn: (): Promise<number> => {
          const count = counts[index];
          if (count === undefined) {
            throw new Error('missing counter');
          }
          count.value += 1;
          return Promise.resolve(count.value);
        },
      }).subscribe(() => undefined),
    );
    await eventually(() => {
      expect(counts.map((count) => count.value)).toEqual([1, 1, 1, 1]);
    });
    const events: RealtimeEvent[] = [];
    const refetch = liveRefetch(queryClient);
    const rig = await connectedRig((event) => {
      events.push(event);
      refetch(event);
    });
    await eventually(() => {
      expect(counts.map((count) => count.value)).toEqual([2, 2, 2, 2]);
    });

    rig.gateway.changed(tutor.id, 'submission', 'submission-b', { issue_id: 'issue-a', lesson_ids: ['lesson-a'] });

    await eventually(() => {
      expect(counts.map((count) => count.value)).toEqual([2, 3, 3, 2]);
    });
    expect(events).toContainEqual({
      kind: 'entity',
      entity: 'submission',
      id: 'submission-b',
      issueId: 'issue-a',
      lessonIds: ['lesson-a'],
    });
    rig.disconnect();
    for (const unsubscribe of unsubscribes) {
      unsubscribe();
    }
  });

  test("refreshes once on 4401 and reconnects, or signs out with the refresh's reason", async () => {
    const renewable = await connectedRig();
    const revoked = await connectedRig();
    revoked.server.revokeSessionsOf(tutor.email);

    revoked.gateway.recheck();
    await refreshAndReconnect(renewable);

    await eventually(() => {
      expect(renewable.gateway.readySockets(tutor.id)).toBe(1);
      expect(revoked.session.snapshot().kind).toBe('signedOut');
    });
    expect(renewable.gateway.socketsOpened).toBe(2);
    expect(revoked.session.snapshot()).toEqual({ kind: 'signedOut', reason: 'sessionEnded' });
    expect(revoked.clock.pendingDelays()).toEqual([]);
    expect(revoked.gateway.socketsOpened).toBe(1);
    expect([...renewable.failures, ...revoked.failures]).toEqual([]);
  });

  test('sends each new access token in-band', async () => {
    const rig = await connectedRig();

    rig.sessionScheduler.runAll();

    await eventually(() => {
      expect(rig.gateway.tokensFrom(tutor.id)).toHaveLength(2);
    });
    const [first, renewed] = rig.gateway.tokensFrom(tutor.id);
    expect(renewed).not.toBe(first);
    expect(rig.server.liveSessionOf(renewed ?? '')).not.toBeNull();
    expect(rig.gateway.socketsOpened).toBe(1);
    expect(rig.failures).toEqual([]);
  });

  test('waits at least the listener reconnect delay after 1012, backs off with jitter and refetches after ready', async () => {
    const queryClient = new QueryClient();
    let fetches = 0;
    const observer = new QueryObserver(queryClient, {
      queryKey: studentsKey,
      queryFn: (): Promise<number> => {
        fetches += 1;
        return Promise.resolve(fetches);
      },
    });
    const unsubscribe = observer.subscribe(() => undefined);
    const rig = await connectedRig(liveRefetch(queryClient));
    await eventually(() => {
      expect(fetches).toBe(2);
    });
    rig.gateway.refuseConnections(6);

    rig.gateway.closeAccount(tutor.id, closeCodes.reconnect);
    const delays = await passEveryReconnectDelay(rig.clock, 7);

    await eventually(() => {
      expect(fetches).toBe(3);
    });
    expect(delays).toEqual([1_500, 1_000, 2_000, 4_000, 8_000, 15_000, 15_000]);
    expect(rig.gateway.readySockets(tutor.id)).toBe(1);
    expect(rig.failures).toEqual([]);
    unsubscribe();
  });

  test('marks only the readiness after the first connection as a reconnect', async () => {
    const events: RealtimeEvent[] = [];
    const rig = await connectedRig((event) => {
      events.push(event);
    });

    await closeAfterEveryReady(rig, 1);

    expect(events).toEqual([
      { kind: 'connected', reconnect: false },
      { kind: 'connected', reconnect: true },
    ]);
  });

  test('marks a first readiness after refused attempts as a reconnect', async () => {
    const events: RealtimeEvent[] = [];
    const server = new FakeAuthServer();
    server.addAccount(tutor);
    const gateway = new FakeGateway(server);
    const session = new Session({
      origin,
      transport: server.transport(),
      locks: memoryLocks(),
      scheduler: manualScheduler(),
    });
    await session.signIn(tutor.email, tutor.password);
    gateway.refuseConnections(1);
    const clock = manualScheduler();

    const disconnect = connectWhileSignedIn(
      session,
      (epoch): RealtimeClient =>
        new RealtimeClient({
          sockets: gateway.sockets,
          tokens: session,
          epoch,
          scheduler: clock,
          random: (): number => 0.5,
          onEvent: (event): void => {
            events.push(event);
          },
          onFailure: (): void => undefined,
          connectedBefore: false,
        }),
    );
    await passEveryReconnectDelay(clock, 1);
    await eventually(() => {
      expect(gateway.readySockets(tutor.id)).toBe(1);
    });

    expect(events).toEqual([{ kind: 'connected', reconnect: true }]);
    disconnect();
  });

  test('the backoff starts over only after a pong', async () => {
    const rig = await connectedRig();

    const beforePong = await closeAfterEveryReady(rig, 2);
    rig.clock.pass(30_000);
    await eventually(() => {
      expect(rig.clock.pendingDelays()).toEqual([10_000, 30_000]);
    });
    await afterNextPong(rig);
    const afterPong = await closeAfterEveryReady(rig, 1);

    expect(beforePong).toEqual([1_500, 2_000]);
    expect(afterPong).toEqual([1_500]);
    expect(rig.failures).toEqual([]);
  });

  test('waits up to 60 seconds after 4429', async () => {
    const rig = await connectedRig();
    rig.gateway.refuseConnections(6, closeCodes.tooMany);

    rig.gateway.closeAccount(tutor.id, closeCodes.tooMany);
    const delays = await passEveryReconnectDelay(rig.clock, 7);

    await eventually(() => {
      expect(rig.gateway.readySockets(tutor.id)).toBe(1);
    });
    expect(delays).toEqual([500, 1_000, 2_000, 4_000, 8_000, 16_000, 30_000]);
    expect(rig.failures).toEqual([]);
  });

  test('reconnects when no pong arrives', async () => {
    const rig = await connectedRig();
    rig.gateway.stopAnsweringPings(tutor.id);

    rig.clock.pass(30_000);
    rig.clock.pass(10_000);
    rig.clock.pass(500);

    await eventually(() => {
      expect(rig.gateway.readySockets(tutor.id)).toBe(1);
      expect(rig.gateway.socketsOpened).toBe(2);
    });
    expect(rig.failures).toEqual([]);
  });

  test('closes when the session epoch changes', async () => {
    const rig = await connectedRig();

    await rig.session.adopt(await tokenOf(rig.server, other));

    await eventually(() => {
      expect(rig.gateway.readySockets(other.id)).toBe(1);
    });
    expect(rig.gateway.readySockets(tutor.id)).toBe(0);
    expect(rig.gateway.openSockets).toBe(1);
    expect(rig.gateway.tokensOfferedOnSocketsOf(tutor.id).map((token) => rig.server.issuedBy(token))).toEqual([
      tutor.id,
    ]);
    expect(rig.failures).toEqual([]);
  });

  test('a socket that opens while another account is being adopted never sends the old token', async () => {
    const rig = await rigBeforeAdoption();
    const otherToken = await tokenOf(rig.server, other);
    const releaseOpenings = rig.gateway.holdOpenings();
    await reconnectOnce(rig);
    const accountReads = rig.server.pauseAccountReads();
    const adoption = rig.session.adopt(otherToken);
    await accountReads.answered;

    releaseOpenings();
    const openRightAfterOpening = rig.gateway.openSockets;
    accountReads.resume();
    await adoption;
    await eventually(() => {
      expect(rig.gateway.readySockets(other.id)).toBe(1);
    });

    expect(openRightAfterOpening).toBe(0);
    expect(rig.gateway.offeredTokens.map((token) => rig.server.issuedBy(token))).toEqual([tutor.id, other.id]);
    expect(rig.failures).toEqual([]);
  });

  test('ready, entity and notification frames arriving while another account is being adopted reach no callback', async () => {
    const rig = await rigBeforeAdoption();
    const otherToken = await tokenOf(rig.server, other);
    const releaseFrames = rig.gateway.holdFrames();
    await reconnectOnce(rig);
    await eventually(() => {
      expect(rig.gateway.readySockets(tutor.id)).toBe(1);
    });
    rig.gateway.changed(tutor.id, 'lesson', 'a-lesson');
    rig.gateway.notify(tutor.id, 'a-notification');
    const accountReads = rig.server.pauseAccountReads();
    const adoption = rig.session.adopt(otherToken);
    await accountReads.answered;
    const eventsBefore = rig.events.length;
    const readinessBefore = rig.readiness.length;

    releaseFrames();
    const eventsOfOldAccount = rig.events.slice(eventsBefore);
    const readinessOfOldAccount = rig.readiness.slice(readinessBefore);
    accountReads.resume();
    await adoption;

    expect(eventsOfOldAccount).toEqual([]);
    expect(readinessOfOldAccount).toEqual([]);
    expect(rig.failures).toEqual([]);
  });
});

test('chat frames emit refetch hints without making their payload authoritative', async () => {
  const events: RealtimeEvent[] = [];
  const rig = await connectedRig((event) => {
    events.push(event);
  });

  rig.gateway.messageExchanged(tutor.id, 'channel-a', 'message-a', 5);
  rig.gateway.channelRead(tutor.id, 'channel-a');

  await eventually(() => {
    expect(events.filter((event) => event.kind !== 'connected')).toEqual([
      { kind: 'message', change: 'new', channelId: 'channel-a', messageId: 'message-a', seq: 5 },
      { kind: 'message', change: 'updated', channelId: 'channel-a', messageId: 'message-a' },
      { kind: 'message', change: 'deleted', channelId: 'channel-a', messageId: 'message-a' },
      { kind: 'read', channelId: 'channel-a' },
    ]);
  });
  rig.disconnect();
});

test('typing rejected before the close event leaves the next socket free to send', async () => {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  const gateway = new FakeGateway(server);
  const clock = manualScheduler();
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(tutor.email, tutor.password);
  const client = new RealtimeClient({
    sockets: gateway.sockets,
    tokens: session,
    epoch: session.currentEpoch(),
    scheduler: clock,
    random: (): number => 0.5,
    connectedBefore: false,
    onEvent: (): void => undefined,
    onFailure: (error): void => {
      throw error;
    },
  });
  client.start();
  await eventually(() => {
    expect(clock.pendingDelays()).toEqual([30_000]);
  });

  gateway.closeAccount(tutor.id, closeCodes.reconnect);
  const duringClose = client.sendTyping('channel', true);
  const delays = await passEveryReconnectDelay(clock, 1);
  await eventually(() => {
    expect(clock.pendingDelays()).toEqual([30_000]);
  });
  const afterReconnect = client.sendTyping('channel', true);
  client.stop();

  expect(duringClose).toBe(false);
  expect(delays).toEqual([1_500]);
  expect(gateway.socketsOpened).toBe(2);
  expect(afterReconnect).toBe(true);
  expect(clock.pendingDelays()).toEqual([]);
});

test('chat signals use the existing ready socket and typing starts and stops share a two-second window', async () => {
  const server = new FakeAuthServer();
  server.addAccount(tutor);
  const gateway = new FakeGateway(server);
  const clock = manualScheduler();
  const session = new Session({
    origin,
    transport: server.transport(),
    locks: memoryLocks(),
    scheduler: manualScheduler(),
  });
  await session.signIn(tutor.email, tutor.password);
  const signals: ChatSignal[] = [];
  const failures: string[] = [];
  const client = new RealtimeClient({
    sockets: gateway.sockets,
    tokens: session,
    epoch: session.currentEpoch(),
    scheduler: clock,
    random: (): number => 0.5,
    connectedBefore: false,
    onEvent: (): void => undefined,
    onChatSignal: (signal): void => {
      signals.push(signal);
    },
    onFailure: (error): void => {
      failures.push(error.message);
    },
  });
  const beforeReady = client.sendTyping('channel', true);
  client.start();
  await eventually(() => {
    expect(gateway.readySockets(tutor.id)).toBe(1);
  });

  const first = client.sendTyping('channel', true);
  const immediateStop = client.sendTyping('channel', false);
  clock.pass(1_999);
  const early = client.sendTyping('channel', true);
  clock.pass(1);
  const stop = client.sendTyping('channel', false);
  gateway.memberTyped(tutor.id, 'student', 'channel');
  await eventually(() => {
    expect(signals).toHaveLength(2);
  });
  await eventually(() => {
    expect(failures).toHaveLength(2);
  });
  client.stop();
  const afterClose = client.sendTyping('channel', true);

  expect([beforeReady, first, immediateStop, early, stop, afterClose]).toEqual([
    false,
    true,
    false,
    false,
    true,
    false,
  ]);
  expect(gateway.socketsOpened).toBe(1);
  expect(signals).toEqual([
    { type: 'presence', userId: 'student', online: true },
    { type: 'typing', channelId: 'channel', userId: 'student' },
  ]);
  expect(failures.every((failure) => failure.endsWith('not_found'))).toBe(true);
  expect(clock.pendingDelays()).toEqual([]);
});
