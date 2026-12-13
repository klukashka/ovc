import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, test } from 'vitest';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { StructuredAnswer } from '../assignment/StructuredAnswer.tsx';
import { initialStructure } from './blocks.ts';
import { StructuredEditor } from './StructuredEditor.tsx';

afterEach(() => {
  cleanup();
});
async function show(element: ReactElement): Promise<void> {
  const i18n = await createI18n('ru');
  render(<I18nextProvider i18n={i18n}>{element}</I18nextProvider>);
}
function Exercise(): ReactElement {
  const [q, set] = useState(initialStructure('cloze'));
  return <StructuredEditor kind="cloze" value={q} onChange={set} error={undefined} />;
}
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
