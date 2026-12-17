import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { type Answer, emptyAnswer } from './api.ts';
import { RestoreAnswer, StudentBlocks } from './StudentBlocks.tsx';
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

async function renderQuestion(block: StudentBlock): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { assignment: assignmentTexts }, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <StudentBlocks assignment={{ title: 'Домашнее задание', blocks: [block] }} origin="https://ovc.example" />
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

async function showRestore(editable: boolean, uploading: boolean, loading = false, conflict = false): Promise<Answer[]> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { assignment: assignmentTexts }, true, true);
  const changes: Answer[] = [];
  render(
    <I18nextProvider i18n={i18n}>
      <RestoreAnswer
        block={{ ...fileQuestion, allowTextAnswer: true }}
        current={{ ...emptyAnswer, text: 'Сохранённый' }}
        mine={{ ...emptyAnswer, text: 'Мой' }}
        editable={editable}
        uploading={uploading}
        loading={loading}
        conflict={conflict}
        onApply={(answer) => {
          changes.push(answer);
        }}
      />
    </I18nextProvider>,
  );
  return changes;
}

test('a kept answer of the same format applies once without clearing the field', async () => {
  const changes = await showRestore(true, false);

  fireEvent.click(screen.getByRole('button', { name: assignmentTexts.conflict.use }));

  expect(changes).toEqual([{ ...emptyAnswer, text: 'Мой' }]);
  expect(screen.queryByRole('dialog')).toBeNull();
});

test.each([
  { editable: false, uploading: false, loading: false, conflict: false },
  { editable: true, uploading: true, loading: false, conflict: false },
  { editable: true, uploading: false, loading: true, conflict: false },
  { editable: true, uploading: false, loading: false, conflict: true },
])('restore is guarded with %o', async ({ editable, uploading, loading, conflict }) => {
  const changes = await showRestore(editable, uploading, loading, conflict);
  const button = screen.getByRole('button', { name: assignmentTexts.conflict.use });

  fireEvent.click(button);

  expect(button.getAttribute('aria-disabled')).toBe('true');
  expect(changes).toEqual([]);
});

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
