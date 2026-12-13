import { expect, test } from 'vitest';
import { ownStudentBlocks } from './taskView.ts';

test('the bank preview carries measurement mode but never the keys or scale', () => {
  const task = [
    {
      type: 'cloze' as const,
      id: 'measure',
      prompt: 'V',
      points: 1,
      structure: {
        decimal_pair: true,
        labels: ['V', '±', ''],
        columns: 0,
        holes: [],
        keys: ['20', '0.5'],
        scale: [1, 0, 0],
      },
    },
  ];

  const [block] = ownStudentBlocks(task);

  if (block?.type !== 'cloze') throw new Error('missing measurement');
  expect(block.structure).toStrictEqual({
    decimal_pair: true,
    labels: ['V', '±', ''],
    columns: 0,
    holes: [],
    choices: [],
  });
});
