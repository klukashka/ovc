import { describe, expect, test } from 'vitest';

import { DocumentReads } from './pendingReads.ts';

interface Read {
  readonly name: string;
}

function documentRequest(): Read {
  return { name: 'document' };
}

function readOfTheDirectChat(): Read {
  return { name: 'direct channel' };
}

function readsWithOneOnTheDirectChat(read: Read): DocumentReads<Read> {
  const reads = new DocumentReads<Read>();
  reads.started(read, 'GET /api/v1/channels/<id>', '/messages/<id>', 1000);
  return reads;
}

describe('the pending reads of the current document', () => {
  test('a read that never ends is pending on its own document, with its age, start page and answer', () => {
    const read = readOfTheDirectChat();
    const reads = readsWithOneOnTheDirectChat(read);

    reads.answered(read, 200);

    expect(reads.pending(6200)).toEqual([
      'GET /api/v1/channels/<id>: started 5200 ms ago on /messages/<id>, response 200 without its end',
    ]);
  });

  test('a read of an unloaded document that never ends is not pending once a new document commits', () => {
    const reads = readsWithOneOnTheDirectChat(readOfTheDirectChat());
    reads.documentRequestStarted(documentRequest());

    reads.mainFrameNavigated();

    expect(reads.pending(6200)).toEqual([]);
  });

  test('a read started after the new document commits is pending on it', () => {
    const reads = readsWithOneOnTheDirectChat(readOfTheDirectChat());
    reads.documentRequestStarted(documentRequest());
    reads.mainFrameNavigated();

    reads.started({ name: 'group channel' }, 'GET /api/v1/channels/<id>', '/messages/<id>', 2000);

    expect(reads.pending(2500)).toEqual([
      'GET /api/v1/channels/<id>: started 500 ms ago on /messages/<id>, no response',
    ]);
  });

  test('a navigation inside the document keeps its reads pending', () => {
    const reads = readsWithOneOnTheDirectChat(readOfTheDirectChat());

    reads.mainFrameNavigated();

    expect(reads.pending(1500)).toEqual([
      'GET /api/v1/channels/<id>: started 500 ms ago on /messages/<id>, no response',
    ]);
  });

  test('a document request that ends without a commit keeps the reads of the shown document pending', () => {
    const reads = readsWithOneOnTheDirectChat(readOfTheDirectChat());
    const answeredWithoutADocument = documentRequest();
    reads.documentRequestStarted(answeredWithoutADocument);
    reads.documentRequestEnded(answeredWithoutADocument);

    reads.mainFrameNavigated();

    expect(reads.pending(1500)).toEqual([
      'GET /api/v1/channels/<id>: started 500 ms ago on /messages/<id>, no response',
    ]);
  });

  test('a document request that interrupts another one still starts a new document when it commits', () => {
    const reads = readsWithOneOnTheDirectChat(readOfTheDirectChat());
    const interrupted = documentRequest();
    reads.documentRequestStarted(interrupted);
    reads.documentRequestStarted(documentRequest());
    reads.documentRequestEnded(interrupted);

    reads.mainFrameNavigated();

    expect(reads.pending(6200)).toEqual([]);
  });

  test('a read that ends is no longer pending', () => {
    const read = readOfTheDirectChat();
    const reads = readsWithOneOnTheDirectChat(read);

    reads.ended(read);

    expect(reads.pending(1500)).toEqual([]);
  });
});
