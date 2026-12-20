import { apiErrorFrom, type ApiClient } from '../../../lib/api/client.ts';
import type { components } from '../../../lib/api/schema.ts';
type Schema = components['schemas'];
export type Card = Schema['FinanceCard'];
export type Ledger = Schema['FinanceLedger'];
export type Entry = Schema['FinanceEntry'];
export type Fine = Schema['FineableLesson'];
export type Write =
  | { kind: 'pay'; body: Schema['PaymentChange'] }
  | { kind: 'correction'; body: Schema['CorrectionChange'] }
  | { kind: 'penalty'; body: Schema['FineChange'] }
  | { kind: 'settings'; body: Schema['FinanceSettingsChange'] }
  | { kind: 'carry'; body: Schema['CarryOverChange'] }
  | { kind: 'undo'; body: Schema['UndoChange'] }
  | { kind: 'reverse'; body: Schema['ReverseChange'] };
export async function submit(client: ApiClient, id: string, key: string, write: Write): Promise<string | undefined> {
  const params = { path: { id }, header: { 'Idempotency-Key': key } };
  function checked({ response, error }: { response: Response; error?: unknown }): void {
    if (!response.ok) throw apiErrorFrom(response.status, error);
  }
  switch (write.kind) {
    case 'pay': {
      const result = await client.POST('/api/v1/finance/students/{id}/payments', { params, body: write.body });
      checked(result);
      return result.data?.entries.find((entry) => entry.kind === 'payment')?.id;
    }
    case 'correction':
      checked(await client.POST('/api/v1/finance/students/{id}/corrections', { params, body: write.body }));
      break;
    case 'penalty':
      checked(await client.POST('/api/v1/finance/lessons/{id}/fines', { params, body: write.body }));
      break;
    case 'carry':
      checked(await client.POST('/api/v1/finance/students/{id}/carry-overs', { params, body: write.body }));
      break;
    case 'undo':
      checked(await client.POST('/api/v1/finance/carry-overs/{id}/undo', { params, body: write.body }));
      break;
    case 'reverse':
      checked(await client.POST('/api/v1/finance/entries/{id}/reverse', { params, body: write.body }));
      break;
    case 'settings':
      checked(
        await client.PATCH('/api/v1/finance/students/{id}/settings', { params: { path: { id } }, body: write.body }),
      );
  }
  return undefined;
}

export async function bindReceipt(client: ApiClient, entryId: string, uploadId: string, key: string): Promise<void> {
  const { response, error } = await client.POST('/api/v1/finance/entries/{id}/receipt', {
    params: { path: { id: entryId }, header: { 'Idempotency-Key': key } },
    body: { receipt_upload_id: uploadId },
  });
  if (!response.ok) throw apiErrorFrom(response.status, error);
}

export async function readCard(client: ApiClient, id: string, signal: AbortSignal): Promise<Card> {
  const { data, error, response } = await client.GET('/api/v1/finance/students/{id}', {
    params: { path: { id } },
    signal,
  });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data;
}
export async function readEntries(
  client: ApiClient,
  id: string,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Schema['FinanceEntries']> {
  const { data, error, response } = await client.GET('/api/v1/finance/students/{id}/entries', {
    params: { path: { id }, query: cursor === null ? {} : { cursor } },
    signal,
  });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data;
}
export async function readFines(client: ApiClient, id: string, signal: AbortSignal): Promise<Fine[]> {
  const { data, error, response } = await client.GET('/api/v1/finance/students/{id}/fineable-lessons', {
    params: { path: { id } },
    signal,
  });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data.lessons;
}

export type Balance = Schema['FinanceBalance'];
export type BalanceSummary = Schema['FinanceBalanceSummary'];

export async function searchBalances(
  client: ApiClient,
  search: string,
  debt: boolean,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Schema['FinanceBalances']> {
  const { data, error, response } = await client.POST('/api/v1/finance/balances/search', {
    body: {
      ...(search === '' ? {} : { q: search }),
      ...(debt ? { debt: 1 } : {}),
      ...(cursor === null ? {} : { cursor }),
    },
    signal,
  });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data;
}
