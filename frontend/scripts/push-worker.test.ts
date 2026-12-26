import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

import { workerMessages } from '../src/lib/push/workerMessages.ts';

const rows = [
  { name: 'Reminder', field: 'reminder' },
  { name: 'Lesson moved, cancelled or series changed', field: 'schedule' },
  { name: 'Fallback', field: 'fallback' },
] as const;

test('worker texts match the approved device notification table in both languages', (): void => {
  const states = readFileSync(new URL('../../knowledge/design/web/states.md', import.meta.url), 'utf8');
  const start = states.indexOf('**Device notifications**');
  const end = states.indexOf('**Email groups,**', start);
  const deviceRows = states.slice(start, end).split('\n');

  const published = rows.map(({ name }) => {
    const row = deviceRows.find((line) => line.startsWith(`| ${name} |`));
    return row
      ?.split('|')
      .slice(2, 4)
      .map((value) => value.trim());
  });

  expect(published).toEqual(rows.map(({ field }) => [workerMessages.en[field], workerMessages.ru[field]]));
});
