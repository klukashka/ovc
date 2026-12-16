import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { type Answer, emptyAnswer } from './api.ts';
import { type Answering, StudentBlocks } from './StudentBlocks.tsx';
import type { StudentBlock } from './studentView.ts';
import { assignmentTexts } from './texts.ru.ts';

afterEach(() => {
  cleanup();
});

const prompt = 'Переведите слово «кошка»';

const questions: readonly [string, StudentBlock][] = [
  ['a short answer', { type: 'short_text', id: 'block-1', prompt, images: [] }],
  [
    'a single choice',
    {
      type: 'single_choice',
      id: 'block-1',
      prompt,
      images: [],
      options: [
        { id: 'option-1', text: 'cat' },
        { id: 'option-2', text: 'dog' },
      ],
    },
  ],
];

async function renderQuestion(block: StudentBlock, answering: Answering | null = null): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { assignment: assignmentTexts }, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <StudentBlocks
        assignment={{ title: 'Домашнее задание', blocks: [block] }}
        origin="https://ovc.example"
        answering={answering}
      />
    </I18nextProvider>,
  );
}

describe('a question of the student view', () => {
  test.each(questions)('announces %s with its prompt as the description of its group', async (_name, block) => {
    await renderQuestion(block);

    expect(screen.queryByRole('group', { name: 'Вопрос 1', description: prompt })).not.toBeNull();
  });
});

const fileQuestion = {
  type: 'file',
  id: 'file-question',
  prompt,
  images: [],
  allowedKinds: ['pdf'],
  maxFiles: 1,
} as const;

test('an existing file-only question keeps its original upload control', async () => {
  await renderQuestion(fileQuestion);

  expect(screen.getByLabelText(assignmentTexts.attach)).toBeInstanceOf(HTMLInputElement);
  expect(screen.queryByRole('radio')).toBeNull();
});

test('the written alternative accepts twenty thousand Unicode characters', async () => {
  await renderQuestion({ ...fileQuestion, allowTextAnswer: true });
  fireEvent.click(screen.getByRole('radio', { name: assignmentTexts.mode.text }));
  const field = screen.getByRole('textbox');
  const text = '😀'.repeat(20_000);

  fireEvent.change(field, { target: { value: text + 'x' } });

  expect(field).toHaveProperty('value', text);
});

async function renderRecovery(current: Answer, uploading: boolean): Promise<Answer[]> {
  const changes: Answer[] = [];
  const mine = { ...emptyAnswer, text: 'Мой ответ' };
  const id = fileQuestion.id;
  const answering: Answering = {
    answers: new Map([[id, current]]),
    editable: new Set([id]),
    invalid: new Set(),
    uploading: new Set(uploading ? [id] : []),
    correctOptions: () => new Set(),
    fileControl: () => null,
    onChange: (_, answer) => {
      changes.push(answer);
    },
    below: (_, restore) => (
      <button
        type="button"
        onClick={(event) => {
          restore?.(mine, event.currentTarget, () => {
            changes.push(mine);
          });
        }}
      >
        {assignmentTexts.conflict.use}
      </button>
    ),
  };
  await renderQuestion({ ...fileQuestion, allowTextAnswer: true }, answering);
  return changes;
}

test('restoring text while a file is uploading leaves the answer alone', async () => {
  const changes = await renderRecovery(emptyAnswer, true);

  fireEvent.click(screen.getByRole('button', { name: assignmentTexts.conflict.use }));

  expect(changes).toEqual([]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test('restoring another written answer applies it once without clearing or asking to switch', async () => {
  const changes = await renderRecovery({ ...emptyAnswer, text: 'Другой ответ' }, false);

  fireEvent.click(screen.getByRole('button', { name: assignmentTexts.conflict.use }));

  expect(changes).toEqual([{ ...emptyAnswer, text: 'Мой ответ' }]);
  expect(screen.queryByRole('dialog')).toBeNull();
});
