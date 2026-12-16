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

const boundary = 'а'.repeat(499) + '🟢';

function TableEditor(): ReactElement {
  const [q, set] = useState(initialStructure('table'));
  return <StructuredEditor kind="table" value={q} onChange={set} error={undefined} />;
}

function ResponseFields({ kind }: { readonly kind: 'cloze' | 'table' }): ReactElement {
  const [parts, set] = useState<string[]>([]);
  const { labels, columns, holes } = initialStructure(kind);
  return (
    <StructuredAnswer
      kind={kind}
      view={{ labels, columns, holes, choices: [] }}
      value={parts}
      disabled={false}
      onChange={set}
    />
  );
}

const textFields = [
  { name: 'cloze label', element: <Exercise />, label: 'Текст 1' },
  { name: 'cloze key', element: <Exercise />, label: 'Ответ 1' },
  { name: 'table label', element: <TableEditor />, label: 'Ячейка 1, 1' },
  { name: 'table key', element: <TableEditor />, label: 'Ячейка 2, 2' },
  { name: 'gap answer', element: <ResponseFields kind="cloze" />, label: 'Ответ 1' },
  { name: 'table answer', element: <ResponseFields kind="table" />, label: 'Ответ 1' },
];

test.each(textFields)('$name accepts 500 code points including an emoji', async ({ element, label }) => {
  await show(element);
  const field = screen.getByLabelText<HTMLInputElement>(label);

  fireEvent.input(field, { target: { value: 'а'.repeat(500) } });
  const ordinary = field.value;
  fireEvent.input(field, { inputType: 'insertFromPaste', target: { value: boundary } });

  expect(field.hasAttribute('maxlength')).toBe(false);
  expect(ordinary).toBe('а'.repeat(500));
  expect(field.value).toBe(boundary);
  expect(screen.queryByRole('alert')).toBeNull();
});

test.each(textFields)('$name rejects an oversized paste without truncating it', async ({ element, label }) => {
  await show(element);
  const field = screen.getByLabelText<HTMLInputElement>(label);
  fireEvent.change(field, { target: { value: 'Прежнее значение' } });

  fireEvent.input(field, { inputType: 'insertFromPaste', target: { value: boundary + 'я' } });

  expect(field.value).toBe('Прежнее значение');
  expect(screen.getByRole('alert').textContent).toContain('Слишком длинно');
  expect(field.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
});

test('typing past the limit keeps the full answer until a valid edit clears the error', async () => {
  await show(<ResponseFields kind="cloze" />);
  const field = screen.getByLabelText<HTMLInputElement>('Ответ 1');
  fireEvent.change(field, { target: { value: boundary } });

  fireEvent.input(field, { inputType: 'insertText', target: { value: boundary + 'я' } });
  const rejected = [field.value, field.getAttribute('aria-invalid')];
  fireEvent.change(field, { target: { value: 'Можно' } });

  expect(rejected).toEqual([boundary, 'true']);
  expect(field.value).toBe('Можно');
  expect(field.hasAttribute('aria-invalid')).toBe(false);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('composition publishes only the completed valid answer', async () => {
  const changes: string[][] = [];
  await show(
    <StructuredAnswer
      kind="cloze"
      view={{ labels: ['A', ''], choices: [], holes: [], columns: 0 }}
      value={['']}
      disabled={false}
      onChange={(parts) => {
        changes.push(parts);
      }}
    />,
  );
  const field = screen.getByLabelText('Ответ 1');

  fireEvent.compositionStart(field);
  fireEvent.input(field, { target: { value: 'а' }, isComposing: true });
  fireEvent.input(field, { target: { value: boundary + 'я' }, isComposing: true });
  fireEvent.compositionEnd(field, { target: { value: boundary } });

  expect(changes).toEqual([[boundary]]);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('an oversized composition restores the previous key and reports the limit', async () => {
  await show(<Exercise />);
  const field = screen.getByLabelText<HTMLInputElement>('Ответ 1');
  fireEvent.change(field, { target: { value: boundary } });

  fireEvent.compositionStart(field);
  fireEvent.input(field, { target: { value: boundary + 'я' }, isComposing: true });
  fireEvent.compositionEnd(field);

  expect(field.value).toBe(boundary);
  expect(screen.getByRole('alert').textContent).toContain('Слишком длинно');
});

test('removing a gap discards its rejected paste without marking the next answer invalid', async () => {
  await show(<Exercise />);
  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  const first = screen.getByLabelText('Ответ 1');
  fireEvent.change(first, { target: { value: 'Один' } });
  fireEvent.change(screen.getByLabelText('Ответ 2'), { target: { value: 'Два' } });
  fireEvent.input(first, { inputType: 'insertFromPaste', target: { value: boundary + 'я' } });
  const warning = screen.getByRole('alert');

  fireEvent.click(screen.getByLabelText('Удалить 1'));

  const remaining = screen.getByLabelText<HTMLInputElement>('Ответ 1');
  expect(warning.isConnected).toBe(false);
  expect(remaining.value).toBe('Два');
  expect(remaining.hasAttribute('aria-invalid')).toBe(false);
  expect(remaining.hasAttribute('aria-describedby')).toBe(false);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('moving an ordering step does not transfer a length warning to its neighbour', async () => {
  function Steps(): ReactElement {
    const [q, set] = useState(initialStructure('ordering'));
    return <StructuredEditor kind="ordering" value={q} onChange={set} error={undefined} />;
  }
  await show(<Steps />);
  const first = screen.getByRole('textbox', { name: 'Этап 1' });
  fireEvent.change(first, { target: { value: 'Один' } });
  fireEvent.change(screen.getByRole('textbox', { name: 'Этап 2' }), { target: { value: 'Два' } });
  fireEvent.input(first, { inputType: 'insertFromPaste', target: { value: boundary + 'я' } });
  const warning = screen.getByRole('alert');
  const down = screen.getByLabelText('Ниже 1');
  down.focus();

  fireEvent.click(down);

  const neighbour = screen.getByRole<HTMLInputElement>('textbox', { name: 'Этап 1' });
  expect(warning.isConnected).toBe(false);
  expect(neighbour.value).toBe('Два');
  expect(neighbour.hasAttribute('aria-invalid')).toBe(false);
  expect(neighbour.hasAttribute('aria-describedby')).toBe(false);
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Этап 2' }).value).toBe('Один');
  expect(document.activeElement).toBe(down);
});

test.each([499, 500])('merging a gap counts %i letters and one emoji by code point', async (letters) => {
  await show(<Exercise />);
  fireEvent.click(screen.getByText(/＋.*Пропуск/));
  const field = screen.getByLabelText<HTMLInputElement>('Текст 1');
  const prefix = 'а'.repeat(letters);
  fireEvent.change(field, { target: { value: prefix } });
  fireEvent.change(screen.getByLabelText('Ответ 1'), { target: { value: '🟢' } });
  const remove = screen.getByLabelText<HTMLButtonElement>('Удалить 1');

  fireEvent.click(remove);

  expect(field.value).toBe(letters === 499 ? boundary : prefix);
  expect(screen.getByLabelText<HTMLInputElement>('Ответ 1').value).toBe(letters === 499 ? '' : '🟢');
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
