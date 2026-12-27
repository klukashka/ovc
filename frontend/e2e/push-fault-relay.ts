import { createServer, request } from 'node:http';
import type { Socket } from 'node:net';

import { endToEndHeaders } from './bank-api-relay.ts';

type PushMethod = 'PUT' | 'DELETE';
type Interruption = 'before-request' | 'after-successful-response';
export interface PushFaultRelay {
  readonly url: string;
  readonly arm: (method: PushMethod, points: readonly Interruption[]) => { finish(): void; cancel(): void };
  readonly stop: () => Promise<void>;
}

export const pushSubscriptionPath = '/api/v1/push/subscription';
const loopback = '127.0.0.1';

export async function startPushFaultRelay(port: number): Promise<PushFaultRelay> {
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error('push_fault_upstream_invalid');
  const sockets = new Set<Socket>();
  let phase:
    { method: PushMethod; points: Interruption[]; pendingResponses: number; invalidResponse: boolean } | undefined;
  const own = (socket: Socket): void => {
    sockets.add(socket);
    socket.once('close', () => sockets.delete(socket));
  };
  const server = createServer((incoming, outgoing) => {
    if (incoming.url !== pushSubscriptionPath) {
      incoming.destroy();
      return;
    }
    const selection = phase?.method === incoming.method ? phase : undefined;
    const point = selection?.points.shift();
    if (point === 'before-request') {
      incoming.destroy();
      return;
    }
    if (point === 'after-successful-response' && selection !== undefined) selection.pendingResponses++;
    const upstream = request(
      {
        host: loopback,
        port,
        path: pushSubscriptionPath,
        method: incoming.method,
        headers: endToEndHeaders(incoming.rawHeaders),
        agent: false,
      },
      (response) => {
        if (point === 'after-successful-response' && selection !== undefined && response.statusCode === 204) {
          response.once('end', () => {
            selection.pendingResponses--;
            outgoing.destroy();
          });
          response.once('error', () => outgoing.destroy());
          response.resume();
          return;
        }
        if (point === 'after-successful-response' && selection !== undefined) selection.invalidResponse = true;
        if (response.statusCode === undefined) {
          outgoing.destroy();
          return;
        }
        outgoing.writeHead(response.statusCode, response.statusMessage, endToEndHeaders(response.rawHeaders));
        response.once('error', () => outgoing.destroy());
        response.pipe(outgoing);
      },
    );
    upstream.once('socket', own);
    upstream.once('error', () => outgoing.destroy());
    incoming.once('error', () => upstream.destroy());
    outgoing.once('close', () => upstream.destroy());
    incoming.pipe(upstream);
  });
  server.on('connection', own);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, loopback, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('push_fault_listener_invalid');
  return {
    url: `http://${loopback}:${String(address.port)}`,
    arm: (method, points): ReturnType<PushFaultRelay['arm']> => {
      if (phase !== undefined || points.length < 1 || points.length > 2) throw new Error('push_fault_phase_invalid');
      const selection = { method, points: [...points], pendingResponses: 0, invalidResponse: false };
      phase = selection;
      const cancel = (): void => {
        if (phase === selection) phase = undefined;
      };
      return {
        cancel,
        finish: (): void => {
          if (
            phase !== selection ||
            selection.points.length !== 0 ||
            selection.pendingResponses !== 0 ||
            selection.invalidResponse
          ) {
            throw new Error('push_fault_phase_incomplete');
          }
          cancel();
        },
      };
    },
    stop: async (): Promise<void> => {
      phase = undefined;
      await new Promise<void>((resolve, reject) => {
        server.close((error) => {
          if (error === undefined) resolve();
          else reject(error);
        });
        for (const socket of sockets) socket.destroy();
      });
    },
  };
}
