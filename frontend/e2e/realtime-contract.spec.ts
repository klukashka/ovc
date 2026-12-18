import { authFrame, closeCodes, parseServerFrame } from '../src/lib/realtime/frames.ts';
import { type RealtimeContractSubject, realtimeContract } from '../src/lib/realtime/realtimeContract.ts';
import { type TestAccount, testNetAddress } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { expect, seedVerifiedUser, test } from './fixtures.ts';
import { accountId, closeSockets, nodeSocketFactory } from './realtime.ts';
import {
  accessToken,
  callApi,
  createCard,
  createGroup,
  decideJoinRequest,
  seedActiveStudent,
  seedJoinRequests,
} from './tutoring.ts';

function textField(answer: { readonly body: unknown }, name: string): string {
  const body = answer.body;
  const value =
    typeof body === 'object' && body !== null && name in body ? (body as Record<string, unknown>)[name] : undefined;
  if (typeof value !== 'string') {
    throw new Error(`the answer has no ${name}`);
  }
  return value;
}

async function connectAndType(deployment: Deployment, token: string, channel: string): Promise<() => void> {
  const sockets = nodeSocketFactory(deployment);
  return new Promise((resolve, reject) => {
    let ready = false;
    const socket = sockets({
      onOpen: () => {
        socket.send(authFrame(token));
      },
      onText: (text) => {
        if (ready || parseServerFrame(text)?.type !== 'ready') {
          return;
        }
        ready = true;
        socket.send(JSON.stringify({ type: 'typing.start', payload: { channel_id: channel } }));
        resolve(() => {
          socket.close(closeCodes.client);
        });
      },
      onBinary: () => undefined,
      onClose: (code) => {
        if (!ready) {
          reject(new Error(`the member's socket closed with ${String(code)}`));
        }
      },
    });
  });
}

async function issueLinkedAssignment(
  deployment: Deployment,
  tutor: TestAccount,
  displayName: string,
): Promise<{ readonly student: TestAccount; readonly issueId: string }> {
  const token = await accessToken(deployment, tutor);
  const { student, cardId } = await seedActiveStudent(deployment, tutor, displayName);
  const scheduled = await callApi(deployment, token, 'POST', '/lessons', {
    relationship_id: cardId,
    title: 'Урок для контракта',
    date: '2030-03-12',
    start: '10:00',
    duration_minutes: 60,
    allow_overlap: true,
  });
  expect(scheduled.status).toBe(201);
  const lessons = (scheduled.body as { readonly lessons?: readonly { readonly id?: unknown }[] }).lessons;
  const lesson = lessons?.[0]?.id;
  if (typeof lesson !== 'string') {
    throw new Error('scheduling created no lesson');
  }
  const template = await callApi(deployment, token, 'POST', '/library/templates', {
    title: 'Задание для контракта',
    folder_id: null,
    blocks: [{ id: '5f0c1a2b-3c4d-4e5f-8a6b-7c8d9e0f1a2b', type: 'instruction', text: 'Прочитайте текст' }],
  });
  expect(template.status).toBe(201);
  const issued = await callApi(deployment, token, 'POST', '/issues', {
    template_id: textField(template, 'id'),
    audience: { relationship_id: cardId },
    lesson_id: lesson,
    deadline_at: null,
    answer_policy: 'never',
  });
  expect(issued.status).toBe(201);
  return { student, issueId: textField(issued, 'id') };
}

function realSubject(deployment: Deployment, tutor: TestAccount): RealtimeContractSubject {
  return {
    sockets: nodeSocketFactory(deployment),
    token: () => accessToken(deployment, tutor),
    otherAccountToken: async (): Promise<string> =>
      accessToken(deployment, await seedVerifiedUser(deployment, 'Другой репетитор')),
    revoke: async (token): Promise<void> => {
      const answer = await callApi(deployment, token, 'POST', '/auth/logout');
      expect(answer.status).toBe(204);
    },
    closeSockets: async (code): Promise<void> => {
      await closeSockets(deployment, await accountId(deployment, tutor), code);
    },
    changeRelationship: async (): Promise<void> => {
      await createCard(deployment, tutor, 'Карточка для контракта', null);
    },
    changeChannel: async (): Promise<void> => {
      await createGroup(deployment, tutor, 'Группа для контракта', []);
    },
    pinMessage: async (): Promise<void> => {
      const token = await accessToken(deployment, tutor);
      const group = await createGroup(deployment, tutor, 'Группа для закрепления', []);
      const channel = textField(await callApi(deployment, token, 'GET', `/groups/${group}`), 'channel_id');
      const sent = await callApi(deployment, token, 'POST', `/channels/${channel}/messages`, {
        body: 'Закрепите это',
        attachment_ids: [],
      });
      expect(sent.status).toBe(201);
      const pinned = await callApi(deployment, token, 'PUT', `/channels/${channel}/pin`, {
        message_id: textField(sent, 'id'),
      });
      expect(pinned.status).toBe(204);
    },
    recordPayment: async (): Promise<string> => {
      const token = await accessToken(deployment, tutor);
      const { cardId } = await seedActiveStudent(deployment, tutor, 'Ученик для оплаты');
      const path = `/finance/students/${cardId}`;
      const card = await callApi(deployment, token, 'GET', path);
      const ledger = textField(card, 'shared_ledger_id');
      const payment = await fetch(`${deployment.apiUrl}/api/v1${path}/payments`, {
        signal: AbortSignal.timeout(10_000),
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: deployment.origin,
          'X-Forwarded-For': testNetAddress(),
          Authorization: `Bearer ${token}`,
          'Idempotency-Key': cardId,
        },
        body: JSON.stringify({
          amount: 10000,
          payment_date: '2030-03-10',
          destination: {
            kind: 'shared',
            ledger_id: ledger,
            shared_ledger_id: ledger,
            recipient_account_id: textField(card, 'recipient_account_id'),
            student_access: true,
          },
        }),
      });
      expect(payment.status).toBe(200);
      return ledger;
    },
    issueAssignment: async (): Promise<void> => {
      await issueLinkedAssignment(deployment, tutor, 'Ученик для задания');
    },
    assignmentStudent: async (): Promise<{ readonly token: string; readonly submit: () => Promise<void> }> => {
      const { student, issueId } = await issueLinkedAssignment(deployment, tutor, 'Ученица для сдачи');
      const studentToken = await accessToken(deployment, student);
      const issue = await callApi(deployment, await accessToken(deployment, tutor), 'GET', `/issues/${issueId}`);
      const submissions = (issue.body as { readonly submissions?: readonly { readonly id?: unknown }[] }).submissions;
      const submission = submissions?.[0]?.id;
      if (typeof submission !== 'string') {
        throw new Error('the issue lists no submission');
      }
      return {
        token: studentToken,
        submit: async (): Promise<void> => {
          const work = await callApi(deployment, studentToken, 'GET', `/submissions/${submission}`);
          const version = (work.body as { readonly version?: unknown }).version;
          const submitted = await callApi(deployment, studentToken, 'POST', `/submissions/${submission}/submit`, {
            version,
          });
          expect(submitted.status).toBe(200);
        },
      };
    },
    exchangeMessage: async (): Promise<void> => {
      const token = await accessToken(deployment, tutor);
      const group = await createGroup(deployment, tutor, 'Группа для сообщений', []);
      const channel = textField(await callApi(deployment, token, 'GET', `/groups/${group}`), 'channel_id');
      const sent = await callApi(deployment, token, 'POST', `/channels/${channel}/messages`, {
        body: 'Привет',
        attachment_ids: [],
      });
      expect(sent.status).toBe(201);
      const message = textField(sent, 'id');
      const edited = await callApi(deployment, token, 'PATCH', `/messages/${message}`, {
        body: 'Привет всем',
        version: 1,
      });
      expect(edited.status).toBe(200);
      const deleted = await callApi(deployment, token, 'DELETE', `/messages/${message}`);
      expect(deleted.status).toBe(204);
    },
    readChannel: async (): Promise<void> => {
      const token = await accessToken(deployment, tutor);
      const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Ученица для контракта');
      const channel = textField(await callApi(deployment, token, 'GET', `/students/${cardId}`), 'channel_id');
      const sent = await callApi(
        deployment,
        await accessToken(deployment, student),
        'POST',
        `/channels/${channel}/messages`,
        {
          body: 'Здравствуйте',
          attachment_ids: [],
        },
      );
      expect(sent.status).toBe(201);
      const read = await callApi(deployment, token, 'POST', `/channels/${channel}/read`, { seq: 1 });
      expect(read.status).toBe(200);
    },
    memberConnectsAndTypes: async (): Promise<() => void> => {
      const token = await accessToken(deployment, tutor);
      const { student, cardId } = await seedActiveStudent(deployment, tutor, 'Ученик для присутствия');
      const channel = textField(await callApi(deployment, token, 'GET', `/students/${cardId}`), 'channel_id');
      return connectAndType(deployment, await accessToken(deployment, student), channel);
    },
    notificationStudent: async (): Promise<{ readonly token: string; readonly accept: () => Promise<void> }> => {
      const students = await seedJoinRequests(deployment, tutor, 1);
      const student = students[0];
      if (student === undefined) {
        throw new Error('the notification scenario created no requester');
      }
      return {
        token: await accessToken(deployment, student),
        accept: async (): Promise<void> => {
          await decideJoinRequest(deployment, tutor, student.email, 'accept');
        },
      };
    },
  };
}

test.describe('the realtime gateway against the client parser and the fake socket', () => {
  for (const [name, scenario] of Object.entries(realtimeContract)) {
    test(`keeps the contract: ${name}`, async ({ deployment }) => {
      const subject = realSubject(deployment, await seedVerifiedUser(deployment, 'Репетитор для контракта'));

      const run = scenario(subject);

      await expect(run).resolves.toBeUndefined();
    });
  }
});
