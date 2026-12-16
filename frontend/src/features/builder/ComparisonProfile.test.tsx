import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, expect, test } from 'vitest';
import { builderTexts } from './texts.ru.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { ComparisonProfile } from './ComparisonProfile.tsx';
import { blockInput, newBlock, type TemplateBlockInput } from './blocks.ts';

afterEach(cleanup);

test('exam spelling is opt-in and preserved in the template input', async () => {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { builder: builderTexts }, true, true);
  const block = newBlock('short_text', () => 'question');
  if (block.type !== 'short_text') throw new Error('wrong block');
  const changes: TemplateBlockInput[] = [];
  render(
    <I18nextProvider i18n={i18n}>
      <ComparisonProfile
        block={block}
        onChange={(b) => {
          changes.push(blockInput(b));
        }}
      />
    </I18nextProvider>,
  );

  fireEvent.change(screen.getByRole('combobox', { name: 'Проверка написания' }), { target: { value: 'es_exam_v1' } });

  expect(blockInput(block)).not.toHaveProperty('comparison_profile');
  expect(changes[0]?.comparison_profile).toBe('es_exam_v1');
});
