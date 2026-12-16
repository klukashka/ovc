import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, test } from 'vitest';
import { builderTexts } from './texts.ru.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { StructuredAnswer } from '../assignment/StructuredAnswer.tsx';
import { initialStructure } from './blocks.ts';
import { StructuredEditor } from './StructuredEditor.tsx';

afterEach(() => {
  cleanup();
});
async function show(element: ReactElement): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { builder: builderTexts }, true, true);
  render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
function Exercise(): ReactElement {
  const [q, set] = useState(initialStructure('cloze'));
  return <StructuredEditor kind="cloze" value={q} onChange={set} error={undefined} />;
}
const prefix = 'я'.repeat(499);
const limit = prefix + '🟢';

test('a pasted key can contain 500 code points but an extra character is rejected', async () => {
  await show(<Exercise />);
  const key = screen.getByLabelText<HTMLInputElement>('Ответ 1');
  key.focus();
  fireEvent.input(key, { inputType: 'insertFromPaste', target: { value: limit } });

  fireEvent.change(key, { target: { value: limit + 'а' } });

  expect(key.hasAttribute('maxlength')).toBe(false);
  expect(key.value).toBe(limit);
  expect(document.activeElement).toBe(key);
  expect(key.getAttribute('aria-invalid')).toBe('true');
  expect(key.getAttribute('aria-describedby')).toBe(screen.getByText('Слишком длинно.').id);
});

async function prepareGap(): Promise<HTMLInputElement> {
  await show(<Exercise />);
  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  const sentence = screen.getByLabelText<HTMLInputElement>('Текст 1');
  fireEvent.change(sentence, { target: { value: prefix } });
  const key = screen.getByLabelText('Ответ 1');
  fireEvent.change(key, { target: { value: '🟢' } });
  return sentence;
}

test('an oversized edit leaves the previous gap key available for merging', async () => {
  await prepareGap();
  const key = screen.getByLabelText<HTMLInputElement>('Ответ 1');

  fireEvent.change(key, { target: { value: limit + 'а' } });

  expect(key.value).toBe('🟢');
  expect(screen.getByText('Слишком длинно.')).toBeTruthy();
});

test('removing a gap restores 500 code points and clears the removed field error', async () => {
  const sentence = await prepareGap();
  fireEvent.change(screen.getByLabelText('Ответ 1'), { target: { value: limit + 'а' } });

  fireEvent.click(screen.getByLabelText('Удалить 1'));

  expect(sentence.value).toBe(limit);
  expect(screen.queryByText('Слишком длинно.')).toBeNull();
});

test('a merge of 501 code points is unavailable', async () => {
  await show(<Exercise />);
  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  fireEvent.change(screen.getByLabelText('Текст 1'), { target: { value: limit } });

  fireEvent.change(screen.getByLabelText('Ответ 1'), { target: { value: 'а' } });

  const remove = screen.getByLabelText<HTMLButtonElement>('Удалить 1');
  expect(remove.disabled).toBe(true);
  expect(remove.getAttribute('aria-describedby')).toBe(screen.getByText('Слишком длинно.').id);
});

test('measurement mode checks adjacent fragments independently', async () => {
  await show(<Exercise />);
  const mode = screen.getByRole('combobox', { name: 'Ответ по позициям' });
  fireEvent.change(mode, { target: { value: 'measurement' } });
  const first = screen.getByLabelText<HTMLInputElement>('Текст 1');
  const second = screen.getByLabelText<HTMLInputElement>('Текст 2');

  fireEvent.change(first, { target: { value: 'а'.repeat(300) } });
  fireEvent.change(second, { target: { value: 'б'.repeat(300) } });

  expect(first.value).toBe('а'.repeat(300));
  expect(second.value).toBe('б'.repeat(300));
  expect(screen.queryByText('Слишком длинно.')).toBeNull();
});

function Steps(): ReactElement {
  const [q, set] = useState(initialStructure('ordering'));
  return <StructuredEditor kind="ordering" value={q} onChange={set} error={undefined} />;
}

test('an oversized step shows a length error', async () => {
  await show(<Steps />);
  const step = screen.getByRole('textbox', { name: 'Этап 1' });

  fireEvent.change(step, { target: { value: limit + 'а' } });

  expect(screen.getByText('Слишком длинно.')).toBeTruthy();
});

test('moving identical steps does not transfer a length error', async () => {
  await show(<Steps />);
  const step = screen.getByRole('textbox', { name: 'Этап 1' });
  fireEvent.change(step, { target: { value: limit + 'а' } });

  fireEvent.click(screen.getByLabelText('Ниже 1'));

  expect(screen.queryByText('Слишком длинно.')).toBeNull();
});

async function showAnswer(changes: string[][]): Promise<HTMLInputElement> {
  function Answer(): ReactElement {
    const [parts, set] = useState(['б']);
    return (
      <StructuredAnswer
        kind="cloze"
        view={{ labels: ['', ''], columns: 0, holes: [], choices: [] }}
        value={parts}
        disabled={false}
        onChange={(next) => {
          changes.push(next);
          set(next);
        }}
      />
    );
  }
  await show(<Answer />);
  return screen.getByLabelText<HTMLInputElement>('Ответ 1');
}

function composeAnswer(field: HTMLInputElement): void {
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: limit + 'а' } });
  fireEvent.change(field, { target: { value: limit } });
}

test('an unfinished composition emits no student answer', async () => {
  const changes: string[][] = [];
  const field = await showAnswer(changes);

  composeAnswer(field);

  expect(changes).toEqual([]);
});

test('only the final valid composition reaches the student answer', async () => {
  const changes: string[][] = [];
  const field = await showAnswer(changes);
  composeAnswer(field);

  fireEvent.compositionEnd(field);

  expect(field.hasAttribute('maxlength')).toBe(false);
  expect(field.value).toBe(limit);
  expect(changes).toEqual([[limit]]);
  expect(screen.queryByText('Слишком длинно.')).toBeNull();
});

test('an oversized composition keeps the previous answer and focus', async () => {
  const changes: string[][] = [];
  const field = await showAnswer(changes);
  field.focus();
  fireEvent.compositionStart(field);
  fireEvent.change(field, { target: { value: prefix } });
  fireEvent.change(field, { target: { value: limit + 'а' } });

  fireEvent.compositionEnd(field);

  expect(field.value).toBe('б');
  expect(document.activeElement).toBe(field);
  expect(changes).toEqual([]);
  expect(screen.getByText('Слишком длинно.')).toBeTruthy();
});

test('an oversized paste marks the field invalid and keeps the previous answer', async () => {
  const changes: string[][] = [];
  const field = await showAnswer(changes);

  fireEvent.input(field, { inputType: 'insertFromPaste', target: { value: limit + 'а' } });

  expect(changes).toEqual([]);
  expect(field.value).toBe('б');
  expect(field.getAttribute('aria-invalid')).toBe('true');
});

test('a valid replacement clears the error after an oversized paste', async () => {
  const changes: string[][] = [];
  const field = await showAnswer(changes);
  fireEvent.input(field, { inputType: 'insertFromPaste', target: { value: limit + 'а' } });

  fireEvent.input(field, { inputType: 'insertFromPaste', target: { value: limit } });

  expect(changes).toEqual([[limit]]);
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  expect(screen.queryByText('Слишком длинно.')).toBeNull();
});

async function selectGap(): Promise<void> {
  await show(<Exercise />);
  const sentence = screen.getByLabelText<HTMLInputElement>('Текст 1');
  fireEvent.change(sentence, { target: { value: 'Один два три' } });
  sentence.setSelectionRange(5, 8);
  const button = screen.getAllByText('Сделать пропуск')[0];
  if (!button) throw new Error('missing action');
  fireEvent.click(button);
}
test('selecting a word makes it a gap', async () => {
  await selectGap();

  expect(screen.getByLabelText<HTMLInputElement>('Ответ 1').value).toBe('два');
  expect(screen.getByLabelText<HTMLInputElement>('Текст 2').value).toBe(' три');
});
test('removing a gap restores the sentence', async () => {
  await selectGap();
  const sentence = screen.getByLabelText<HTMLInputElement>('Текст 1');
  fireEvent.click(screen.getByText(/＋.*Пропуск/));

  fireEvent.click(screen.getByLabelText('Удалить 1'));

  expect(sentence.value).toBe('Один два три');
});
test('reusing a candidate swaps the two matching responses', async () => {
  function Pairs(): ReactElement {
    const [parts, set] = useState(['A', 'B']);
    return (
      <StructuredAnswer
        kind="matching"
        value={parts}
        onChange={set}
        disabled={false}
        view={{ labels: ['Первый', 'Второй'], choices: ['A', 'B'], columns: 0, holes: [] }}
      />
    );
  }
  await show(<Pairs />);

  fireEvent.change(screen.getByLabelText('Первый'), { target: { value: 'B' } });

  expect(screen.getByLabelText<HTMLSelectElement>('Второй').value).toBe('A');
});

test('a partially saved order can be completed explicitly', async () => {
  const changes: string[][] = [];
  await show(
    <StructuredAnswer
      kind="ordering"
      value={['A', '']}
      view={{ labels: [], choices: ['A', 'B'], columns: 0, holes: [] }}
      disabled={false}
      onChange={(v) => {
        changes.push(v);
      }}
    />,
  );

  fireEvent.click(screen.getByText('Оставить этот порядок'));

  expect(changes).toEqual([['A', 'B']]);
});

test('digit positions can reuse any public digit and leave a position unanswered', async () => {
  function Positions(): ReactElement {
    const [parts, set] = useState<string[]>([]);
    return (
      <StructuredAnswer
        kind="cloze"
        view={{ labels: ['A', 'B', ''], columns: 0, holes: [], choices: [], digit_max: 3 }}
        value={parts}
        disabled={false}
        onChange={set}
      />
    );
  }
  await show(<Positions />);
  const a = screen.getByLabelText<HTMLSelectElement>('Ответ 1');
  const b = screen.getByLabelText<HTMLSelectElement>('Ответ 2');

  fireEvent.change(a, { target: { value: '2' } });
  fireEvent.change(b, { target: { value: '2' } });
  const repeated = [a.value, b.value];
  fireEvent.change(a, { target: { value: '' } });

  expect(Array.from(a.options, (o) => o.value)).toEqual(['', '1', '2', '3']);
  expect(repeated).toEqual(['2', '2']);
  expect(a.value).toBe('');
  expect(b.value).toBe('2');
});

test('switching back to free text removes the complete-answer control', async () => {
  await show(<Exercise />);
  const mode = screen.getByRole('combobox', { name: 'Ответ по позициям' });

  fireEvent.change(mode, { target: { value: '7' } });
  fireEvent.click(screen.getByRole('checkbox', { name: 'Ноль баллов за неполный ответ' }));
  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  fireEvent.change(screen.getByLabelText('Ответ 1'), { target: { value: '2' } });
  fireEvent.change(screen.getByLabelText('Ответ 2'), { target: { value: '5' } });
  fireEvent.change(mode, { target: { value: '0' } });

  expect(screen.getByLabelText<HTMLInputElement>('Ответ 1').value).toBe('');
  expect(screen.getByLabelText<HTMLInputElement>('Ответ 2').value).toBe('');
  expect(screen.queryByRole('checkbox', { name: 'Ноль баллов за неполный ответ' })).toBeNull();
});

test.each([true, false])(
  'removing a digit position keeps its key out of the prompt after mode switch: %s',
  async (switchMode) => {
    await show(<Exercise />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Ответ по позициям' }), { target: { value: '7' } });
    fireEvent.click(screen.getByText(/＋.*Пропуск/));
    fireEvent.change(screen.getByLabelText('Текст 1'), { target: { value: 'A: ' } });
    fireEvent.change(screen.getByLabelText('Текст 2'), { target: { value: 'B: ' } });
    fireEvent.change(screen.getByLabelText('Ответ 1'), { target: { value: '2' } });

    if (switchMode)
      fireEvent.change(screen.getByRole('combobox', { name: 'Ответ по позициям' }), { target: { value: '0' } });
    fireEvent.click(screen.getByLabelText('Удалить 1'));

    expect(screen.getByLabelText<HTMLInputElement>('Текст 1').value).toBe('A: B: ');
  },
);

test('measurement mode fixes the fields and scale and rejects a negative uncertainty', async () => {
  await show(<Exercise />);
  const mode = screen.getByRole('combobox', { name: 'Ответ по позициям' });
  fireEvent.change(screen.getByLabelText('Текст 1'), { target: { value: 'V: ' } });

  fireEvent.change(mode, { target: { value: 'measurement' } });
  fireEvent.change(screen.getByLabelText('Показание'), { target: { value: '-10,25' } });
  fireEvent.change(screen.getByLabelText('Абсолютная погрешность'), { target: { value: '-0.5' } });

  expect(screen.getByRole('alert').textContent).toContain('неотрицательной');
  expect(screen.getByText('Шкала баллов · 1 / 0 / 0')).not.toBeNull();
  expect(screen.queryByRole('button')).toBeNull();
  expect(screen.getByText('При смене режима правильные ответы сотрутся.')).not.toBeNull();
});
test('leaving measurement mode clears both keys and does not move them into the prompt', async () => {
  await show(<Exercise />);
  const mode = screen.getByRole('combobox', { name: 'Ответ по позициям' });
  fireEvent.change(screen.getByLabelText('Текст 1'), { target: { value: 'V: ' } });
  fireEvent.change(mode, { target: { value: 'measurement' } });
  fireEvent.change(screen.getByLabelText('Показание'), { target: { value: '-10,25' } });
  fireEvent.change(screen.getByLabelText('Абсолютная погрешность'), { target: { value: '0.5' } });

  fireEvent.change(mode, { target: { value: '0' } });
  const cleared = ['Ответ 1', 'Ответ 2'].map((label) => screen.getByLabelText<HTMLInputElement>(label).value);
  fireEvent.click(screen.getByLabelText('Удалить 1'));

  expect(cleared).toEqual(['', '']);
  expect(screen.getByLabelText<HTMLInputElement>('Текст 1').value).toBe('V: ');
});

test('measurement mode never truncates a third gap', async () => {
  await show(<Exercise />);

  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  fireEvent.click(screen.getByText(/＋.*Пропуск/));

  expect(screen.getByRole<HTMLOptionElement>('option', { name: 'Показание и погрешность' }).disabled).toBe(true);
});

test('measurement input preserves partial and malformed drafts and marks invalid numbers', async () => {
  function Measurement(): ReactElement {
    const [parts, set] = useState(['-2,500', '']);
    return (
      <StructuredAnswer
        kind="cloze"
        view={{ decimal_pair: true, labels: ['Показание: ', 'Погрешность: ', ''], choices: [], holes: [], columns: 0 }}
        value={parts}
        disabled={false}
        onChange={set}
      />
    );
  }
  await show(<Measurement />);
  const uncertainty = screen.getByLabelText<HTMLInputElement>('Абсолютная погрешность');

  fireEvent.change(uncertainty, { target: { value: '1 5' } });
  const invalid = [uncertainty.value, uncertainty.getAttribute('aria-invalid')];
  fireEvent.change(uncertainty, { target: { value: '0.025' } });

  expect(invalid).toEqual(['1 5', 'true']);
  expect(uncertainty.getAttribute('aria-invalid')).toBeNull();
  expect(screen.getByLabelText<HTMLInputElement>('Показание').value).toBe('-2,500');
});
