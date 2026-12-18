import type { Mark, Participant } from './api.ts';

export interface AttendanceWrite {
  readonly id: string;
  readonly key: string;
  readonly body: Mark;
}

export interface Draft {
  readonly marks: ReadonlyMap<string, Mark>;
  readonly whole: boolean;
  readonly reason: NonNullable<Mark['reason']>;
}

export function draftFor(rows: readonly Participant[], held: readonly AttendanceWrite[] = []): Draft {
  const marks = new Map<string, Mark>(rows.map((row) => [row.relationship_id, { mark: row.mark, reason: row.reason }]));
  for (const request of held) marks.set(request.id, request.body);
  const values = [...marks.values()];
  return {
    marks,
    whole: values.every((row) => row.mark === 'not_held'),
    reason: values.find((row) => row.mark === 'not_held')?.reason ?? 'tutor',
  };
}

export function retryWrites(
  failed: readonly { readonly request: AttendanceWrite; readonly held: boolean }[],
  newKey: () => string,
): AttendanceWrite[] {
  return failed.map(({ request, held }) => (held ? request : { ...request, key: newKey() }));
}

export function changes(rows: readonly Participant[], draft: Draft, newKey: () => string): AttendanceWrite[] {
  return rows.flatMap((row) => {
    const body: Mark | undefined = draft.whole
      ? { mark: 'not_held', reason: draft.reason }
      : draft.marks.get(row.relationship_id);
    if (body === undefined || (!draft.whole && row.mark === body.mark && row.reason === body.reason)) return [];
    return [{ id: row.relationship_id, key: newKey(), body }];
  });
}
