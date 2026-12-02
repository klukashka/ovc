import { cleanup, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { AddBlockChoices } from './AddBlockChoices.tsx';
import type { Block } from './blocks.ts';
import { builderTexts } from './texts.ru.ts';

afterEach(() => {
  cleanup();
});

const blockTypes: readonly Block['type'][] = [
  'instruction',
  'material',
  'single_choice',
  'multiple_choice',
  'short_text',
  'short_number',
  'long_text',
  'file',
];

async function showAddBar(unavailable: boolean, chosen: Block['type'][]): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { builder: builderTexts }, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <AddBlockChoices
        controlId="add-block"
        unavailable={unavailable}
        onChoose={(type) => {
          chosen.push(type);
        }}
      />
    </I18nextProvider>,
  );
}

describe('the add-block bar', () => {
  test('the add bar offers eight buttons in three named groups, each described by its hint', async () => {
    await showAddBar(false, []);

    const bar = screen.getByRole('region', { name: 'Добавить блок' });
    expect(within(bar).getAllByRole('group')).toHaveLength(3);
    expect(within(bar).getByRole('group', { name: 'Материалы' })).not.toBeNull();
    expect(within(bar).getByRole('group', { name: 'Проверяются автоматически' })).not.toBeNull();
    expect(within(bar).getByRole('group', { name: 'Проверяете вы' })).not.toBeNull();
    expect(within(bar).getAllByRole('button')).toHaveLength(8);
    for (const type of blockTypes) {
      expect(
        within(bar).getByRole('button', { name: builderTexts.types[type], description: builderTexts.hints[type] }),
      ).not.toBeNull();
    }
  });

  test('at 100 blocks a press on a type inserts nothing', async () => {
    const chosen: Block['type'][] = [];
    await showAddBar(true, chosen);
    const instruction = screen.getByRole('button', { name: 'Инструкция' });

    instruction.click();

    expect(instruction.getAttribute('aria-disabled')).toBe('true');
    expect(chosen).toEqual([]);
  });
});
