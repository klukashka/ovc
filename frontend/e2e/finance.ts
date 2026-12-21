import { type TestAccount, newTestAccount, seedAccount, testNetAddress } from './accounts.ts';
import type { Deployment } from './deployment.ts';
import { type TestControl, expect, seedVerifiedUser } from './fixtures.ts';
import { localClock, localDate, scheduleLessons } from './schedule.ts';
import { acceptSignedIn, accessToken, callApi, createCard } from './tutoring.ts';

export const zone = 'Europe/Moscow';
export const price = 150000;

interface Card {
  readonly tutor: TestAccount;
  readonly student: TestAccount;
  readonly cardId: string;
  readonly link: string;
  readonly path: string;
  readonly date: string;
}

export async function dueLesson(deployment: Deployment, control: TestControl, active = false): Promise<Card> {
  const tutor = await seedVerifiedUser(deployment, 'Мария');
  const student = active ? await seedAccount(deployment, 'Анна', 'student', 'ru') : newTestAccount('Анна', 'student');
  const { id: cardId, link } = await createCard(deployment, tutor, student.name, student.email);
  if (active) await acceptSignedIn(deployment, student, link);
  const path = '/finance/students/' + cardId;
  const settings = await callApi(deployment, await accessToken(deployment, tutor), 'PATCH', path + '/settings', {
    default_price: price,
    expected_default_price: null,
    low_balance_threshold: active ? 0 : null,
    expected_low_balance_threshold: null,
  });
  if (settings.status !== 200) throw new Error('Cannot set the lesson price');
  const now = await control.now();
  const hour = 3600000;
  let start = (Math.floor(now / hour) + 2) * hour;
  if (localDate(start, zone) !== localDate(start + 2 * hour, zone)) start += 2 * hour;
  const date = localDate(start, zone);
  await scheduleLessons(deployment, tutor, {
    relationship_id: cardId,
    title: 'Практика',
    date,
    start: localClock(start, zone),
    duration_minutes: 60,
  });
  await control.advance(Math.ceil((start + 2 * hour - now) / 1000));
  return { tutor, student, cardId, link, path, date };
}

export async function charge(deployment: Deployment, control: TestControl, card: Card): Promise<string> {
  const token = await accessToken(deployment, card.tutor);
  async function chargedLedger(): Promise<string | undefined> {
    await control.tick();
    const { body, status } = await callApi(deployment, token, 'GET', card.path + '/entries');
    if (
      status !== 200 ||
      typeof body !== 'object' ||
      body === null ||
      !('entries' in body) ||
      !Array.isArray(body.entries)
    )
      throw new Error('Missing finance entries');
    const entries: readonly unknown[] = body.entries;
    for (const entry of entries) {
      if (
        typeof entry === 'object' &&
        entry !== null &&
        'kind' in entry &&
        entry.kind === 'charge' &&
        'ledger_id' in entry &&
        typeof entry.ledger_id === 'string'
      )
        return entry.ledger_id;
    }
    return undefined;
  }
  let ledger: string | undefined;
  await expect
    .poll(async () => {
      ledger = await chargedLedger();
      return ledger !== undefined;
    })
    .toBe(true);
  if (ledger === undefined) throw new Error('Missing charged ledger');
  return ledger;
}

export async function writeFinance(
  deployment: Deployment,
  account: TestAccount,
  path: string,
  body: unknown,
): Promise<void> {
  const token = await accessToken(deployment, account);
  const response = await fetch(deployment.apiUrl + '/api/v1' + path, {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Origin: deployment.origin,
      'Content-Type': 'application/json',
      'X-Forwarded-For': testNetAddress(),
      Authorization: 'Bearer ' + token,
      'Idempotency-Key': crypto.randomUUID(),
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error('Finance write answered ' + String(response.status));
  await response.arrayBuffer();
}

export async function paidLesson(deployment: Deployment, control: TestControl, extraCredit = 0): Promise<Card> {
  const card = await dueLesson(deployment, control);
  const ledger = await charge(deployment, control, card);
  await writeFinance(deployment, card.tutor, card.path + '/payments', {
    amount: price + extraCredit,
    payment_date: card.date,
    destination: {
      kind: 'tutor_only',
      ledger_id: ledger,
      shared_ledger_id: null,
      recipient_account_id: null,
      student_access: false,
    },
  });
  return card;
}
