import { apiErrorFrom, type ApiClient } from '../../../lib/api/client.ts';
import type { components } from '../../../lib/api/schema.ts';

type Schema = components['schemas'];
export type FinanceRecord = Schema['FinanceRecord'];
export type RecordFilter = 'all' | FinanceRecord['kind'];
export interface RecordHold {
  readonly key: string;
  readonly body: Schema['FinanceRecordCreate'];
  readonly filename: string | undefined;
}
export type RecordWrite =
  RecordHold | { id: string; body: Schema['FinanceRecordChange'] } | { id: string; version: number };

export async function readRecords(
  client: ApiClient,
  month: string,
  filter: RecordFilter,
  cursor: string | null,
  signal: AbortSignal,
): Promise<Schema['FinanceRecords']> {
  const { data, error, response } = await client.GET('/api/v1/finance/records', {
    params: { query: { month, ...(filter === 'all' ? {} : { kind: filter }), ...(cursor === null ? {} : { cursor }) } },
    signal,
  });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data;
}
export async function readCategories(client: ApiClient, signal: AbortSignal): Promise<string[]> {
  const { data, error, response } = await client.GET('/api/v1/finance/record-categories', { signal });
  if (data === undefined) throw apiErrorFrom(response.status, error);
  return data.categories;
}
export async function writeRecord(client: ApiClient, request: RecordWrite): Promise<void> {
  const { response, error } =
    'key' in request
      ? await client.POST('/api/v1/finance/records', {
          params: { header: { 'Idempotency-Key': request.key } },
          body: request.body,
        })
      : 'body' in request
        ? await client.PATCH('/api/v1/finance/records/{id}', {
            params: { path: { id: request.id } },
            body: request.body,
          })
        : await client.DELETE('/api/v1/finance/records/{id}', {
            params: { path: { id: request.id }, query: { version: request.version } },
          });
  if (!response.ok) throw apiErrorFrom(response.status, error);
}
