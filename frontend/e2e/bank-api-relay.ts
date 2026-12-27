import { createServer, request as httpRequest } from 'node:http';
import { type Socket, createConnection } from 'node:net';

import { realtimePath } from '../src/lib/realtime/socket.ts';

export interface BankRelayPhase {
  readonly finish: () => void;
  readonly cancel: () => void;
}

export interface BankApiRelay {
  readonly url: string;
  readonly arm: (picture: string, search: string, searchFailures: number) => BankRelayPhase;
  readonly stop: () => Promise<void>;
}

const loopback = '127.0.0.1';
const imagePath = /^\/api\/v1\/files\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\?t=[^&#]+$/;
const searches = new Set(['/api/v1/bank/own/search', '/api/v1/bank/shared/search']);

const hopHeaders = [
  'connection',
  'keep-alive',
  'proxy-connection',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
];

export function endToEndHeaders(rawHeaders: readonly string[]): string[] {
  const omitted = new Set(hopHeaders);
  for (let i = 0; i < rawHeaders.length; i += 2) {
    if (rawHeaders[i]?.toLowerCase() !== 'connection') continue;
    for (const name of (rawHeaders[i + 1] ?? '').toLowerCase().split(',')) omitted.add(name.trim());
  }
  const result: string[] = [];
  for (let i = 0; i < rawHeaders.length; i += 2) {
    const name = rawHeaders[i];
    const value = rawHeaders[i + 1];
    if (name !== undefined && value !== undefined && !omitted.has(name.toLowerCase())) result.push(name, value);
  }
  return result;
}

interface Selection {
  readonly picture: string;
  readonly search: string;
  readonly searchFailures: number;
  pictures: number;
  searches: number;
}

export async function startBankApiRelay(port: number): Promise<BankApiRelay> {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('bank_relay_upstream_invalid');
  const sockets = new Set<Socket>();
  let phase: Selection | undefined;
  let stopping = false;
  const own = (socket: Socket): void => {
    sockets.add(socket);
    socket.once('close', () => {
      sockets.delete(socket);
    });
  };
  const server = createServer((incoming, outgoing) => {
    const path = incoming.url ?? '';
    if (stopping || !path.startsWith('/api/')) {
      incoming.destroy();
      return;
    }
    if (phase !== undefined) {
      if (incoming.method === 'GET' && path === phase.picture) {
        phase.pictures = Math.min(2, phase.pictures + 1);
        if (phase.pictures === 1) {
          incoming.destroy();
          return;
        }
      }
      if (phase.searchFailures > 0 && incoming.method === 'POST' && path === phase.search) {
        phase.searches = Math.min(phase.searchFailures + 1, phase.searches + 1);
        if (phase.searches <= phase.searchFailures) {
          incoming.destroy();
          return;
        }
      }
    }
    const forwarded = httpRequest(
      {
        host: loopback,
        port,
        path,
        method: incoming.method,
        headers: endToEndHeaders(incoming.rawHeaders),
        agent: false,
      },
      (answer) => {
        if (answer.statusCode === undefined) {
          outgoing.destroy();
          return;
        }
        outgoing.writeHead(answer.statusCode, answer.statusMessage, endToEndHeaders(answer.rawHeaders));
        answer.once('error', () => {
          outgoing.destroy();
        });
        answer.pipe(outgoing);
      },
    );
    forwarded.once('socket', own);
    forwarded.once('error', () => {
      outgoing.destroy();
    });
    incoming.once('error', () => {
      forwarded.destroy();
    });
    outgoing.once('close', () => {
      forwarded.destroy();
    });
    incoming.pipe(forwarded);
  });
  server.on('connection', own);
  server.on('upgrade', (incoming, socket, head) => {
    if (stopping || incoming.method !== 'GET' || incoming.url !== realtimePath) {
      socket.destroy();
      return;
    }
    const upstream = createConnection({ host: loopback, port });
    own(upstream);
    const headers: string[] = [];
    for (let i = 0; i < incoming.rawHeaders.length; i += 2) {
      headers.push(`${incoming.rawHeaders[i] ?? ''}: ${incoming.rawHeaders[i + 1] ?? ''}\r\n`);
    }
    upstream.write(`GET ${realtimePath} HTTP/${incoming.httpVersion}\r\n${headers.join('')}\r\n`, 'latin1');
    upstream.write(head);
    socket.once('error', () => {
      upstream.destroy();
    });
    upstream.once('error', () => {
      socket.destroy();
    });
    socket.once('close', () => {
      upstream.destroy();
    });
    upstream.once('close', () => {
      socket.destroy();
    });
    socket.pipe(upstream).pipe(socket);
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, loopback, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('bank_relay_listener_invalid');
  return {
    url: `http://${loopback}:${String(address.port)}`,
    arm: (picture, search, searchFailures): BankRelayPhase => {
      if (
        stopping ||
        phase !== undefined ||
        !imagePath.test(picture) ||
        !searches.has(search) ||
        !Number.isInteger(searchFailures) ||
        searchFailures < 0 ||
        searchFailures > 1
      )
        throw new Error('bank_relay_selection_invalid');
      const selection = { picture, search, searchFailures, pictures: 0, searches: 0 };
      phase = selection;
      const cancel = (): void => {
        if (phase === selection) phase = undefined;
      };
      return {
        cancel,
        finish: (): void => {
          if (phase !== selection) throw new Error('bank_relay_phase_inactive');
          cancel();
          if (selection.pictures !== 1 || selection.searches !== selection.searchFailures)
            throw new Error('bank_relay_selection_count_invalid');
        },
      };
    },
    stop: (): Promise<void> => {
      stopping = true;
      phase = undefined;
      return new Promise((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(new Error('bank_relay_stop_failed'));
        });
        for (const socket of sockets) socket.destroy();
      });
    },
  };
}
