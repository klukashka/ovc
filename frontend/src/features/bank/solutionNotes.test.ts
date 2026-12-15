import { describe, expect, it } from 'vitest';

import { solutionNotes } from './solutionNotes.ts';

describe('solutionNotes', () => {
  it('separates a confirmed key, the rationale, scoring and both references', () => {
    const explanation =
      'Ключ ФИПИ · 5.\n\nПояснение OVC. Разбор.\n\n1 балл за верный ответ, иначе 0. Критерии ФИПИ, с. 24. Ключ ФИПИ, с. 25.';

    const notes = solutionNotes({ block_id: 'a', accepted_answers: ['5'], explanation });

    expect(notes).toEqual({
      key: 'ФИПИ',
      byOVC: true,
      explanation: 'Разбор.',
      scoring: '1 балл за верный ответ, иначе 0.',
      criteriaPage: '24',
      keyPage: '25',
    });
  });

  it('splits a page followed by a period and an exact decimal without closing punctuation', () => {
    const explanation =
      'Ключ ФИПИ, с. 18. 0,2\n\nПояснение OVC. Два периода.\n\n1 балл за полностью верный ответ, иначе 0.';

    const notes = solutionNotes({ block_id: 'b', value: '0.2', tolerance: '0', explanation });

    expect(notes).toEqual({
      key: 'ФИПИ',
      keyPage: '18',
      byOVC: true,
      explanation: 'Два периода.',
      scoring: '1 балл за полностью верный ответ, иначе 0.',
    });
  });

  it.each([
    'Ключ OVC: 5. Разбор. Критерии ФИПИ, с. 2. Ключ ФИПИ, с. 3.',
    'Ключ ФИПИ, с. 18. 5,2\n\nПояснение OVC. Разбор.',
    'Ключ ФИПИ · 51. Другое значение.',
    'Ключ OVC: 5. **Разбор**',
    'Не используйте Критерии ФИПИ, с. 5.',
    'Не используйте\nКритерии ФИПИ, с. 5.',
    'Пояснение OVC. Критерии ФИПИ, с. 5.',
    'Ключ ФИПИ, с. 2: 5. Критерии ФИПИ, с. 2. Ключ ФИПИ, с. 3.',
    'Верный ответ — 1 балл, иначе 0.\rВажная оговорка',
  ])('preserves ambiguous or formatted content: %s', (explanation) => {
    const entry = { block_id: 'a', accepted_answers: ['5'], explanation };

    const notes = solutionNotes(entry);

    expect(notes.explanation).toBe(explanation);
  });
});
