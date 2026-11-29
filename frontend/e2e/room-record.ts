import type { Page } from '@playwright/test';

import { redactAddress, redactPath } from './diagnostic-redaction.ts';

export interface RoomRecord {
  readonly report: () => string;
}

const lessonPath = /^\/api\/v1\/lessons\/[^/]+$/;

export async function installRoomRecord(page: Page, notice: string): Promise<RoomRecord> {
  const startedAt = Date.now();
  const events: string[] = [];
  const note = (line: string): void => {
    if (events.length < 400) events.push(`${String(Date.now() - startedAt)} ${line}`);
  };
  await page.exposeBinding('roomRecordNotice', (_source, shown: unknown) => {
    note(`notice ${shown === true ? 'shown' : 'hidden'}`);
  });
  await page.exposeBinding('roomRecordFrame', (_source, source: unknown) => {
    const text = typeof source === 'string' ? source : 'none';
    note(`frame src ${text === 'none' ? text : redactAddress(text)}`);
  });
  await page.addInitScript((text: string) => {
    let shown = false;
    let frameSource = 'none';
    const report = globalThis as unknown as {
      roomRecordNotice: (value: boolean) => void;
      roomRecordFrame: (value: string) => void;
    };
    const check = (): void => {
      const now = document.querySelector('body')?.textContent.includes(text) === true;
      if (now !== shown) {
        shown = now;
        report.roomRecordNotice(now);
      }
      const frame = document.querySelector('iframe');
      const source = frame === null ? 'none' : (frame.getAttribute('src') ?? 'none');
      if (source !== frameSource) {
        frameSource = source;
        report.roomRecordFrame(source);
      }
    };
    new MutationObserver(check).observe(document, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['src'],
    });
  }, notice);
  page.on('request', (request) => {
    const address = new URL(request.url());
    if (address.pathname.startsWith('/api/v1/lessons/')) {
      note(`request ${request.method()} ${redactPath(address.pathname)}`);
    }
  });
  page.on('response', (response) => {
    const address = new URL(response.url());
    if (!address.pathname.startsWith('/api/v1/lessons/')) return;
    const method = response.request().method();
    if (method !== 'GET') {
      note(`answer ${String(response.status())} ${method} ${redactPath(address.pathname)}`);
      return;
    }
    if (!lessonPath.test(address.pathname)) return;
    void response
      .json()
      .then((body: unknown) => {
        const lesson = typeof body === 'object' && body !== null ? (body as Record<string, unknown>) : {};
        note(
          `lesson ${String(response.status())} status=${String(lesson.status)} room_open=${String(lesson.room_open)}`,
        );
      })
      .catch(() => {
        note(`lesson ${String(response.status())} unreadable`);
      });
  });
  page.on('websocket', (socket) => {
    socket.on('framereceived', (frame) => {
      const payload = typeof frame.payload === 'string' ? frame.payload : frame.payload.toString('utf8');
      const type = /"type"\s*:\s*"([a-z_.]+)"/.exec(payload)?.[1] ?? 'other';
      const entity = /"entity"\s*:\s*"([a-z_]+)"/.exec(payload)?.[1] ?? '';
      note(`socket ${type}${entity === '' ? '' : ` ${entity}`}`);
    });
  });
  return { report: () => JSON.stringify(events) };
}
