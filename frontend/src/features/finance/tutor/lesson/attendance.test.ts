import { describe, expect, test } from 'vitest';

import type { Participant } from './api.ts';
import { type AttendanceWrite, changes, draftFor, retryWrites } from './attendance.ts';

function participant(id: string): Participant {
  return {
    relationship_id: id,
    display_name: null,
    mark: 'present',
    reason: null,
    joined_video: false,
    handled: false,
    handled_price: null,
    handled_free: false,
    charge_entry_id: null,
  };
}

describe('attendance writes', () => {
  test('keeps a changed reason even if the mark stays the same and omits untouched participants', () => {
    const rows: Participant[] = [participant('one'), { ...participant('two'), mark: 'absent_free', reason: 'illness' }];
    const draft = draftFor(rows);
    const marks = new Map(draft.marks).set('two', { mark: 'absent_free', reason: 'holiday' });

    const requests = changes(rows, { ...draft, marks }, () => 'key');

    expect(requests).toEqual([{ id: 'two', key: 'key', body: { mark: 'absent_free', reason: 'holiday' } }]);
  });
  test('a whole lesson change gives each participant a separate key and a common reason', () => {
    const rows = [participant('one'), participant('two')];
    const draft = draftFor(rows);
    let next = 0;

    const requests = changes(rows, { ...draft, whole: true, reason: 'holiday' }, () => String(++next));

    expect(requests).toEqual([
      { id: 'one', key: '1', body: { mark: 'not_held', reason: 'holiday' } },
      { id: 'two', key: '2', body: { mark: 'not_held', reason: 'holiday' } },
    ]);
  });
  test('reuses the original request after a lost response but replaces a refused key', () => {
    const lost: AttendanceWrite = { id: 'one', key: 'held', body: { mark: 'absent_charged', reason: 'holiday' } };
    const refused: AttendanceWrite = { id: 'two', key: 'old', body: { mark: 'absent_free', reason: 'illness' } };

    const pending = retryWrites(
      [
        { request: lost, held: true },
        { request: refused, held: false },
      ],
      () => 'fresh',
    );

    expect(pending).toEqual([lost, { ...refused, key: 'fresh' }]);
  });
});
