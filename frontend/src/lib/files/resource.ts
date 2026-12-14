import type { ApiClient } from '../api/client.ts';
import type { components } from '../api/schema.ts';

export type TaskResource = Pick<
  components['schemas']['StudentTemplateFile'],
  'url' | 'filename' | 'size_bytes' | 'media_type' | 'expires_at'
>;

const resourcePattern =
  /^\/api\/v1\/resources\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\?t=([a-zA-Z0-9_-]{1,512})$/;

export function resourceRequest(url: string): { id: string; t: string } | null {
  const match = resourcePattern.exec(url);
  if (!match || !match[1] || !match[2]) return null;
  return { id: match[1], t: match[2] };
}

export async function loadResource(client: ApiClient, file: TaskResource, signal: AbortSignal): Promise<Blob> {
  const request = resourceRequest(file.url);
  const size = file.size_bytes;
  if (!request || !Number.isSafeInteger(size) || size < 1 || size > 25 * 1024 * 1024)
    throw new Error('invalid_resource');
  const { response } = await client.GET('/api/v1/resources/{id}', {
    params: { path: { id: request.id }, query: { t: request.t } },
    parseAs: 'stream',
    signal,
    redirect: 'error',
    cache: 'no-store',
  });
  const stream = response.body;
  if (
    response.status !== 200 ||
    !stream ||
    response.headers.get('content-length') !== String(size) ||
    response.headers.get('content-type')?.split(';')[0] !== file.media_type
  ) {
    if (stream && !response.bodyUsed) await stream.cancel();
    throw new Error('invalid_resource_response');
  }
  const reader = stream.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  try {
    for (;;) {
      const part = await reader.read();
      signal.throwIfAborted();
      if (part.done) break;
      bytes.set(part.value, offset);
      offset += part.value.length;
    }
    if (offset !== size) throw new Error('invalid_resource_size');
    return new Blob([bytes], { type: file.media_type });
  } finally {
    reader.releaseLock();
    if (offset !== size && !signal.aborted) await stream.cancel();
  }
}
