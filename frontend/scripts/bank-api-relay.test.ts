import { once } from 'node:events';
import { type Server, createServer, request } from 'node:http';
import { createConnection } from 'node:net';
import { expect, test } from 'vitest';

import { startBankApiRelay } from '../e2e/bank-api-relay.ts';
import { realtimePath } from '../src/lib/realtime/socket.ts';

const picture = '/api/v1/files/12345678-1234-1234-1234-123456789abc?t=synthetic';
const search = '/api/v1/bank/own/search';
const alternateSearch = '/api/v1/bank/shared/search';

async function listen(server: Server): Promise<number> {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('test_listener_missing');
  return address.port;
}

function phaseError(finish: () => void): string {
  try {
    finish();
    return 'none';
  } catch (error) {
    return error instanceof Error ? error.message : 'unknown';
  }
}

async function close(server: Server): Promise<void> {
  const closed = once(server, 'close');
  server.close();
  server.closeAllConnections();
  await closed;
}

function requestTerminal(url: string, method: string, signal: AbortSignal): Promise<number | 'disconnected'> {
  return new Promise((resolve) => {
    const sent = request(url, { agent: false, method, signal }, (answer) => {
      answer.resume();
      answer.once('end', () => {
        resolve(answer.statusCode ?? 0);
      });
    });
    sent.once('error', () => {
      resolve('disconnected');
    });
    sent.end();
  });
}

test('BANK relay forwards unrelated traffic and disarms after the exact image and search disconnects', async () => {
  const backend = createServer((req, res) => {
    req.setEncoding('utf8');
    let body = '';
    req.on('data', (part: string) => {
      body += part;
    });
    req.once('end', () => {
      res.writeHead(201, 'Created', { 'X-Relay-Proof': 'upstream' });
      res.end(JSON.stringify([req.method, req.url, req.headers['x-relay-proof'], body]));
    });
  });
  const relay = await startBankApiRelay(await listen(backend));
  const selection = relay.arm(picture, search, 1);
  const signal = AbortSignal.timeout(3000);

  try {
    const wrongToken = await fetch(relay.url + picture + '-other', { signal });
    const wrongMethod = await fetch(relay.url + picture, { signal, method: 'POST', body: 'test' });
    const otherPath = await fetch(relay.url + alternateSearch, {
      signal,
      method: 'POST',
      body: 'payload',
      headers: { 'X-Relay-Proof': 'client' },
    });
    const wrongQuery = await fetch(relay.url + search + '?other=1', { signal, method: 'POST' });
    const drops = await Promise.all([
      requestTerminal(relay.url + picture, 'GET', signal),
      requestTerminal(relay.url + search, 'POST', signal),
    ]);
    selection.finish();
    const restored = await fetch(relay.url + picture, { signal });
    const proof = await otherPath.text();
    const restoredProof = await restored.text();

    expect([wrongToken.status, wrongMethod.status, wrongQuery.status, otherPath.status, restored.status]).toEqual([
      201, 201, 201, 201, 201,
    ]);
    expect(otherPath.headers.get('x-relay-proof')).toBe('upstream');
    expect(proof).toBe(JSON.stringify(['POST', alternateSearch, 'client', 'payload']));
    expect(restoredProof).toBe(JSON.stringify(['GET', picture, null, '']));
    expect(drops).toEqual(['disconnected', 'disconnected']);
  } finally {
    try {
      await relay.stop();
    } finally {
      await close(backend);
    }
  }
});

test('BANK relay preserves the upgrade stream while a picture fault is armed', async () => {
  const backend = createServer();
  backend.on('upgrade', (_request, socket, head) => {
    socket.write('HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\n');
    socket.write(head);
    socket.pipe(socket);
  });
  const relay = await startBankApiRelay(await listen(backend));
  const socket = createConnection({ host: '127.0.0.1', port: Number(new URL(relay.url).port) });
  socket.setEncoding('utf8');
  socket.setTimeout(3000, () => {
    socket.destroy(new Error('test_upgrade_timeout'));
  });
  const selection = relay.arm(picture, search, 0);

  let stopped = false;
  try {
    const reply = new Promise<string>((resolve, reject) => {
      let received = '';
      socket.on('data', (part: string) => {
        received += part;
        if (received.endsWith('relay-payload')) resolve(received);
      });
      socket.once('error', reject);
    });
    socket.write(
      `GET ${realtimePath} HTTP/1.1\r\nHost: localhost\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\nrelay-payload`,
    );
    const received = await reply;
    selection.cancel();
    const closed = once(socket, 'close');
    await relay.stop();
    stopped = true;
    await closed;

    expect(socket.destroyed).toBe(true);
    expect(received).toBe(
      'HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: websocket\r\n\r\nrelay-payload',
    );
  } finally {
    socket.destroy();
    try {
      if (!stopped) await relay.stop();
    } finally {
      await close(backend);
    }
  }
});

test('BANK relay rejects an incomplete and an over-consumed phase and releases each one', async () => {
  const backend = createServer((_request, response) => {
    response.writeHead(204).end();
  });
  const relay = await startBankApiRelay(await listen(backend));
  const signal = AbortSignal.timeout(3000);
  const imageAddress = relay.url + picture;

  try {
    const incomplete = relay.arm(picture, search, 1);
    const incompleteError = phaseError(incomplete.finish);

    const excessive = relay.arm(picture, search, 0);
    const first = await requestTerminal(imageAddress, 'GET', signal);
    const second = await requestTerminal(imageAddress, 'GET', signal);
    const excessiveError = phaseError(excessive.finish);

    const restored = await requestTerminal(imageAddress, 'GET', signal);

    expect(incompleteError).toBe('bank_relay_selection_count_invalid');
    expect(excessiveError).toBe('bank_relay_selection_count_invalid');
    expect(first).toBe('disconnected');
    expect(second).toBe(204);
    expect(restored).toBe(204);
  } finally {
    try {
      await relay.stop();
    } finally {
      await close(backend);
    }
  }
});
