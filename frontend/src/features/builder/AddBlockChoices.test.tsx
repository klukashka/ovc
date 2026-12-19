import { cleanup, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { createI18n } from '../../lib/i18n/i18n.ts';
import { type AddBlockCapacity, AddBlockChoices } from './AddBlockChoices.tsx';
import { type Block, duplicateBlock, newMaterialBlock } from './blocks.ts';
import { type DisplayEntries, noDisplayEntries, retainPickedEntries } from './display.ts';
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
  'matching',
  'ordering',
  'cloze',
  'table',
  'long_text',
  'file',
];

async function showAddBar(unavailable: boolean, chosen: Block['type'][], capacity?: AddBlockCapacity): Promise<void> {
  const i18n = await createI18n('ru');
  i18n.addResourceBundle('ru', 'translation', { builder: builderTexts }, true, true);
  render(
    <I18nextProvider i18n={i18n}>
      <AddBlockChoices
        controlId="add-block"
        expanded
        onExpand={() => undefined}
        unavailable={unavailable}
        {...(capacity === undefined ? {} : { capacity })}
        onChoose={(type) => {
          chosen.push(type);
        }}
      />
    </I18nextProvider>,
  );
}

function pickedAttachments(id: string, previous: DisplayEntries = noDisplayEntries): DisplayEntries {
  const file = { filename: id, url: null, expiresAt: null };
  return {
    materials: new Map(previous.materials).set(id, {
      ...file,
      attachmentId: `attachment-${id}`,
      title: id,
      deleted: false,
    }),
    images: new Map(previous.images).set(id, { ...file, width: null, height: null }),
    resources: new Map(previous.resources).set(id, {
      attachment_id: id,
      filename: id,
      media_type: 'application/pdf',
      size_bytes: 10,
      width: null,
      height: null,
      url: '/resource',
      expires_at: '2030-01-01T00:00:00Z',
    }),
  };
}

function picturedQuestion(imageId: string): Block {
  return {
    type: 'short_text',
    id: 'question',
    imageIds: [imageId],
    resourceIds: [imageId],
    prompt: 'Name this',
    acceptedAnswers: [],
    points: 1,
    explanation: '',
  };
}

describe('picked attachments in the block editor', () => {
  test('replacing a material and a picture keeps only the current entries across repeated edits', () => {
    let picked = noDisplayEntries;
    const snapshots: DisplayEntries[] = [];

    for (const id of ['first', 'second', 'last']) {
      const blocks = [newMaterialBlock(id, () => 'material'), picturedQuestion(id)];
      picked = retainPickedEntries(pickedAttachments(id, picked), blocks);
      snapshots.push(picked);
    }

    expect(snapshots).toEqual([pickedAttachments('first'), pickedAttachments('second'), pickedAttachments('last')]);
  });

  test('copies retain shared attachments after the originals are removed', () => {
    const picked = pickedAttachments('shared');
    const originals = [newMaterialBlock('shared', () => 'material'), picturedQuestion('shared')];
    const copies = originals.map((block) => duplicateBlock(block, () => `copy-${block.id}`));
    const combined = retainPickedEntries(picked, [...originals, ...copies]);

    const remaining = retainPickedEntries(combined, copies);

    expect(remaining).toEqual(pickedAttachments('shared'));
  });

  test('removing the last reference releases each attachment independently', () => {
    const picked = pickedAttachments('shared');
    const question = picturedQuestion('shared');

    const remaining = retainPickedEntries(picked, [question]);
    const empty = retainPickedEntries(remaining, []);

    expect(picked).toEqual(pickedAttachments('shared'));
    expect(remaining.materials.size).toBe(0);
    expect(remaining.images).toEqual(picked.images);
    expect(remaining.resources).toEqual(picked.resources);
    expect(empty).toEqual(noDisplayEntries);
  });
});

describe('the add-block bar', () => {
  test('the add bar offers twelve buttons in three named groups, each described by its hint', async () => {
    await showAddBar(false, []);

    const bar = screen.getByRole('region', { name: 'Добавить блок' });
    expect(within(bar).getAllByRole('group')).toHaveLength(3);
    expect(within(bar).getByRole('group', { name: 'Материалы' })).not.toBeNull();
    expect(within(bar).getByRole('group', { name: 'Проверяются автоматически' })).not.toBeNull();
    expect(within(bar).getByRole('group', { name: 'Проверяете вы' })).not.toBeNull();
    expect(within(bar).getAllByRole('button')).toHaveLength(13);
    for (const type of blockTypes) {
      expect(
        within(bar).getByRole('button', { name: builderTexts.types[type], description: builderTexts.hints[type] }),
      ).not.toBeNull();
    }
  });

  test('a bar with a capacity shows its count beside the trigger', async () => {
    await showAddBar(false, [], { label: '3 из 10', fullHint: null });

    const bar = screen.getByRole('region', { name: 'Добавить блок' });
    expect(within(bar).getByText('3 из 10')).not.toBeNull();
    expect(
      within(bar).getByRole('button', { name: builderTexts.types.instruction }).getAttribute('aria-disabled'),
    ).toBe('false');
  });

  test('a full bar marks every button unavailable and describes each with the limit hint', async () => {
    const chosen: Block['type'][] = [];
    await showAddBar(true, chosen, { label: '10 из 10', fullHint: 'В задании банка не больше 10 блоков.' });
    const bar = screen.getByRole('region', { name: 'Добавить блок' });
    const buttons = within(bar).getAllByRole('button');

    for (const button of buttons) button.click();

    expect(within(bar).getByText('10 из 10')).not.toBeNull();
    expect(buttons.every((button) => button.getAttribute('aria-disabled') === 'true')).toBe(true);
    expect(within(bar).getAllByRole('button', { description: /В задании банка не больше 10 блоков\./ })).toHaveLength(
      13,
    );
    expect(chosen).toEqual([]);
  });

  test('a bar without a capacity shows no count', async () => {
    await showAddBar(false, []);

    const bar = screen.getByRole('region', { name: 'Добавить блок' });
    expect(within(bar).queryByText(/^\d+ из \d+$/)).toBeNull();
  });
});
