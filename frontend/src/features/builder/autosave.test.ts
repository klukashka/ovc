import { describe, expect, test } from 'vitest';

import { apiErrorFrom } from '../../lib/api/client.ts';
import { type ManualScheduler, manualScheduler } from '../../lib/api/fakeTransport.ts';
import {
  type SaveBody,
  type SaveOutcome,
  type SaveRequest,
  type Template,
  TemplateAutosave,
  autosaveDelayMilliseconds,
} from './autosave.ts';

interface PendingSave {
  readonly request: SaveRequest;
  readonly answer: (outcome: SaveOutcome) => Promise<void>;
}

class TemplateServer {
  readonly received: PendingSave[] = [];
  private version: number;
  private lastSaveId: string | null = null;
  private storedTitle = '';
  private storedBlocks: Template['blocks'] = [];

  constructor(version: number) {
    this.version = version;
  }

  readonly send = (request: SaveRequest): Promise<SaveOutcome> =>
    new Promise((resolve) => {
      this.received.push({
        request,
        answer: async (outcome) => {
          resolve(outcome);
          await Promise.resolve();
          await Promise.resolve();
        },
      });
    });

  pending(index: number): PendingSave {
    const save = this.received[index];
    if (save === undefined) {
      throw new Error(`no save number ${String(index)} was sent`);
    }
    return save;
  }

  apply(request: SaveRequest): SaveOutcome {
    if (request.saveId === this.lastSaveId) {
      return { kind: 'saved', template: this.template() };
    }
    if (request.version !== this.version) {
      return { kind: 'conflict' };
    }
    this.version += 1;
    this.lastSaveId = request.saveId;
    this.storedTitle = request.title;
    this.storedBlocks = request.blocks.map((block) => {
      const stored = { ...block };
      delete stored.link_from;
      return stored;
    });
    return { kind: 'saved', template: this.template() };
  }

  get title(): string {
    return this.storedTitle;
  }

  private template(): Template {
    return {
      id: 'template-1',
      title: this.storedTitle,
      folder_id: null,
      blocks: this.storedBlocks,
      version: this.version,
      ready: false,
      problems: [{ block_id: null, code: 'no_blocks' }],
      question_count: 0,
      max_points: 0,
      created_at: '2026-11-10T10:00:00Z',
      updated_at: '2026-11-10T10:00:00Z',
    };
  }
}

const networkError = apiErrorFrom(0, undefined);

function body(title: string): SaveBody {
  return { title, blocks: [] };
}

function duplicateBody(title: string): SaveBody {
  return { title, blocks: [{ id: 'copy', type: 'instruction', text: title, link_from: 'stored-block' }] };
}

function linkOf(save: PendingSave): string | undefined {
  return save.request.blocks[0]?.link_from;
}

function setUp(version = 1): {
  readonly scheduler: ManualScheduler;
  readonly server: TemplateServer;
  readonly autosave: TemplateAutosave;
  readonly saved: Template[];
} {
  const scheduler = manualScheduler();
  const server = new TemplateServer(version);
  const saved: Template[] = [];
  let counter = 0;
  const autosave = new TemplateAutosave({
    scheduler,
    version,
    storedBlockIds: ['stored-block'],
    newSaveId: (): string => {
      counter += 1;
      return `save-${String(counter)}`;
    },
    send: server.send,
    onSaved: (template): void => {
      saved.push(template);
    },
  });
  return { scheduler, server, autosave, saved };
}

describe('template autosave', () => {
  test('the delay before a save is exactly 1000 milliseconds', () => {
    const { scheduler, server, autosave } = setUp();

    autosave.changed(body('Past simple'));
    scheduler.pass(999);
    const beforeOneSecond = server.received.length;
    scheduler.pass(1);

    expect(beforeOneSecond).toBe(0);
    expect(server.received).toHaveLength(1);
  });

  test('a save is sent one second after the last change, with the latest text only', () => {
    const { scheduler, server, autosave } = setUp();

    autosave.changed(body('P'));
    scheduler.pass(autosaveDelayMilliseconds - 1);
    autosave.changed(body('Past simple'));
    scheduler.pass(autosaveDelayMilliseconds - 1);
    const beforeDelay = server.received.length;
    scheduler.pass(1);

    expect(beforeDelay).toBe(0);
    expect(server.received.map((save) => save.request.title)).toEqual(['Past simple']);
    expect(autosave.snapshot()).toEqual({ kind: 'saving' });
  });

  test('a save answering after newer typing keeps that typing and sends it next with the new version', async () => {
    const { scheduler, server, autosave } = setUp(4);
    autosave.changed(body('Week 1'));
    scheduler.pass(autosaveDelayMilliseconds);
    autosave.changed(body('Week 12'));
    scheduler.pass(autosaveDelayMilliseconds);
    const inFlightWhileTyping = server.received.length;

    const first = server.pending(0);
    await first.answer(server.apply(first.request));

    expect(inFlightWhileTyping).toBe(1);
    expect(server.received.map((save) => [save.request.title, save.request.version])).toEqual([
      ['Week 1', 4],
      ['Week 12', 5],
    ]);
    expect(autosave.snapshot()).toEqual({ kind: 'saving' });
  });

  test('a retry after an uncertain failure resends the identical body under the same save identifier', async () => {
    const { scheduler, server, autosave, saved } = setUp(2);
    autosave.changed(body('Fractions'));
    scheduler.pass(autosaveDelayMilliseconds);
    const lost = server.pending(0);
    server.apply(lost.request);
    await lost.answer({ kind: 'uncertain', error: networkError });
    const failed = autosave.snapshot();
    autosave.changed(body('Fractions and decimals'));
    scheduler.pass(autosaveDelayMilliseconds);

    const replay = server.pending(1);
    await replay.answer(server.apply(replay.request));
    const next = server.pending(2);
    await next.answer(server.apply(next.request));

    expect(failed).toEqual({ kind: 'failed', reason: 'uncertain', error: networkError });
    expect([replay.request.title, replay.request.saveId, replay.request.version]).toEqual(['Fractions', 'save-1', 2]);
    expect([next.request.title, next.request.saveId, next.request.version]).toEqual([
      'Fractions and decimals',
      'save-2',
      3,
    ]);
    expect(server.title).toBe('Fractions and decimals');
    expect(saved.map((template) => template.version)).toEqual([3, 4]);
    expect(autosave.snapshot()).toEqual({ kind: 'saved' });
  });

  test('a stale version stops autosave and keeps the unsaved changes until a reload', async () => {
    const { scheduler, server, autosave } = setUp(1);
    server.apply({ title: 'Changed in another tab', blocks: [], version: 1, saveId: 'other-tab' });
    autosave.changed(body('Mine'));
    scheduler.pass(autosaveDelayMilliseconds);
    const stale = server.pending(0);
    await stale.answer(server.apply(stale.request));
    autosave.changed(body('Mine, typed after'));
    scheduler.pass(autosaveDelayMilliseconds);
    const sentDuringConflict = server.received.length;
    const unsavedDuringConflict = autosave.unsaved;

    autosave.reloaded(2, []);

    expect(sentDuringConflict).toBe(1);
    expect(unsavedDuringConflict).toBe(true);
    expect(autosave.unsaved).toBe(false);
    expect(autosave.snapshot()).toEqual({ kind: 'saved' });
  });

  test('a blank title is never sent, and the title typed after it is', () => {
    const { scheduler, server, autosave } = setUp();

    autosave.changed(body('  '));
    scheduler.pass(autosaveDelayMilliseconds * 3);
    const blankStatus = autosave.snapshot();
    autosave.changed(body('Verbs'));
    scheduler.pass(autosaveDelayMilliseconds);

    expect(blankStatus).toEqual({ kind: 'blankTitle' });
    expect(server.received.map((save) => save.request.title)).toEqual(['Verbs']);
  });

  test('a rate-limited save is sent again after Retry-After under a new save identifier', async () => {
    const { scheduler, server, autosave } = setUp();
    autosave.changed(body('Verbs'));
    scheduler.pass(autosaveDelayMilliseconds);
    const limited = server.pending(0);
    await limited.answer({ kind: 'rateLimited', retryAfterSeconds: 3, error: networkError });
    scheduler.pass(2999);
    const sentBeforeRetryAfter = server.received.length;

    scheduler.pass(1);

    expect(sentBeforeRetryAfter).toBe(1);
    expect(server.received.map((save) => save.request.saveId)).toEqual(['save-1', 'save-2']);
  });

  test('typing and Retry during a Retry-After wait never send before it ends', async () => {
    const { scheduler, server, autosave } = setUp();
    autosave.changed(body('Verbs'));
    scheduler.pass(autosaveDelayMilliseconds);
    const limited = server.pending(0);
    await limited.answer({ kind: 'rateLimited', retryAfterSeconds: 30, error: networkError });

    autosave.changed(body('Verbs and nouns'));
    scheduler.pass(autosaveDelayMilliseconds);
    autosave.retry();
    scheduler.pass(28_998);
    const sentDuringWait = server.received.length;
    scheduler.pass(2);

    expect(sentDuringWait).toBe(1);
    expect(server.received.map((save) => save.request.title)).toEqual(['Verbs', 'Verbs and nouns']);
  });

  test('a flush during a Retry-After wait sends once the wait ends', async () => {
    const { scheduler, server, autosave } = setUp();
    autosave.changed(body('Verbs'));
    scheduler.pass(autosaveDelayMilliseconds);
    const limited = server.pending(0);
    await limited.answer({ kind: 'rateLimited', retryAfterSeconds: 5, error: networkError });

    const flushed = autosave.flush();
    scheduler.pass(4999);
    const sentDuringWait = server.received.length;
    scheduler.pass(1);
    const resent = server.pending(1);
    await resent.answer(server.apply(resent.request));

    expect(sentDuringWait).toBe(1);
    expect(await flushed).toBe(true);
  });

  test('a flush waits for the save in flight and for the typing after it', async () => {
    const { scheduler, server, autosave } = setUp();
    autosave.changed(body('A'));
    scheduler.pass(autosaveDelayMilliseconds);
    autosave.changed(body('AB'));
    const flushed = autosave.flush();

    const first = server.pending(0);
    await first.answer(server.apply(first.request));
    const second = server.pending(1);
    await second.answer(server.apply(second.request));

    expect(await flushed).toBe(true);
    expect(server.title).toBe('AB');
  });

  test('repeated additions and deletions retain only the blocks in the confirmed template', async () => {
    const { scheduler, server, autosave } = setUp();
    const ids = ['first', 'second', 'third'];
    const snapshots: string[][] = [];
    const known = ['stored-block', ...ids];

    for (const id of ids) {
      autosave.changed({ title: 'Draft', blocks: [{ id, type: 'instruction', text: id }] });
      scheduler.pass(autosaveDelayMilliseconds);
      const added = server.pending(server.received.length - 1);
      await added.answer(server.apply(added.request));
      snapshots.push(known.filter((key) => autosave.holds(key)));
      autosave.changed(body('Draft'));
      scheduler.pass(autosaveDelayMilliseconds);
      const removed = server.pending(server.received.length - 1);
      await removed.answer(server.apply(removed.request));
      snapshots.push(known.filter((key) => autosave.holds(key)));
    }

    expect(snapshots).toEqual([['first'], [], ['second'], [], ['third'], []]);
    expect(server.received).toHaveLength(6);
  });

  test('a lost copy response keeps the previous IDs until replay confirms the copy before its deletion', async () => {
    const { scheduler, server, autosave } = setUp();
    autosave.changed(duplicateBody('Copy'));
    scheduler.pass(autosaveDelayMilliseconds);
    const lost = server.pending(0);
    server.apply(lost.request);
    await lost.answer({ kind: 'uncertain', error: networkError });
    const afterFailure = [autosave.holds('stored-block'), autosave.holds('copy')];

    autosave.changed(body('Empty'));
    scheduler.pass(autosaveDelayMilliseconds);
    const replay = server.pending(1);
    await replay.answer(server.apply(replay.request));
    const afterReplay = [autosave.holds('stored-block'), autosave.holds('copy')];
    const deletion = server.pending(2);
    await deletion.answer(server.apply(deletion.request));

    expect(afterFailure).toEqual([true, false]);
    expect(replay.request).toEqual(lost.request);
    expect(linkOf(replay)).toBe('stored-block');
    expect(afterReplay).toEqual([false, true]);
    expect(autosave.holds('stored-block')).toBe(false);
    expect(autosave.holds('copy')).toBe(false);
  });

  test('the save after the one that stored a duplicate sends it without its link_from', async () => {
    const { scheduler, server, autosave } = setUp(1);
    autosave.changed(duplicateBody('Copy'));
    scheduler.pass(autosaveDelayMilliseconds);
    const first = server.pending(0);
    await first.answer(server.apply(first.request));

    autosave.changed(duplicateBody('Copy, edited'));
    scheduler.pass(autosaveDelayMilliseconds);

    expect(server.pending(1).request.blocks).toEqual([{ id: 'copy', type: 'instruction', text: 'Copy, edited' }]);
  });

  test('a duplicate whose first save failed is sent again with its link_from', async () => {
    const { scheduler, server, autosave } = setUp(1);
    autosave.changed(duplicateBody('Copy'));
    scheduler.pass(autosaveDelayMilliseconds);
    await server.pending(0).answer({ kind: 'uncertain', error: networkError });

    autosave.retry();

    expect(linkOf(server.pending(1))).toBe('stored-block');
  });
});
