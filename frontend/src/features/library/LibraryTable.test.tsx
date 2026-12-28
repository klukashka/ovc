import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createRef } from 'react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import type { Me } from '../../lib/api/session.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import type { LibraryItem } from './api.ts';
import { LibraryTable } from './LibraryTable.tsx';
import { libraryTexts } from './texts.en.ts';

const taskTitle = 'Find the roots';

const tutor: Me = {
  avatar_id: null,
  email: 'maria@example.org',
  email_verified: true,
  id: '00000000-0000-4000-8000-0000000000a1',
  language: 'en',
  name: 'Maria',
  reclaim_pending: false,
  web_push: null,
  role: 'tutor',
  state: 'active',
  theme: 'light',
  timezone: 'Europe/Moscow',
};

const ownTask: LibraryItem = {
  kind: 'task',
  id: '00000000-0000-4000-8000-0000000000b1',
  title: taskTitle,
  folder_id: null,
  path: null,
  updated_at: '2026-12-08T10:00:00Z',
  width: null,
  height: null,
  url: null,
  expires_at: null,
  subject: { id: '00000000-0000-4000-8000-0000000000c1', name: 'Algebra' },
  section: { id: '00000000-0000-4000-8000-0000000000c2', name: 'Equations' },
  topic: { id: '00000000-0000-4000-8000-0000000000c3', name: 'Quadratic equations' },
  block_count: 2,
  version: 1,
};

async function shownTable(confirmed: boolean): Promise<void> {
  const i18n = await createI18n('en');
  i18n.addResourceBundle('en', 'translation', { library: libraryTexts }, true, true);
  await act(async () => {
    render(
      <MemoryRouter>
        <I18nextProvider i18n={i18n}>
          <LibraryTable
            label="Library items"
            folders={[]}
            items={[ownTask]}
            me={{ ...tutor, email_verified: confirmed }}
            bodyRef={createRef<HTMLTableSectionElement>()}
            handlers={{ busyRow: null, issuable: confirmed, confirmed, onCommand: () => undefined }}
          />
        </I18nextProvider>
      </MemoryRouter>,
    );
    await Promise.resolve();
  });
}

function openRowMenu(): string[] {
  const trigger = screen.getByRole('button', { name: `Actions for ${taskTitle}` });
  fireEvent.click(trigger);
  const menu = document.getElementById(trigger.getAttribute('aria-controls') ?? '');
  if (menu === null) {
    throw new Error('the row menu did not open');
  }
  return within(menu)
    .getAllByRole('button')
    .map((item) => item.textContent);
}

afterEach(() => {
  cleanup();
});

describe('a bank task row in the library', () => {
  test('offers Duplicate, Move and Delete to a confirmed tutor', async () => {
    await shownTable(true);

    const commands = openRowMenu();

    expect(commands).toEqual(['Duplicate', 'Move', 'Delete']);
  });

  test('lets an unconfirmed tutor follow the task link without a row menu', async () => {
    await shownTable(false);

    const link = screen.getByRole('link', { name: taskTitle });

    expect(link.getAttribute('href')).toBe(`/bank/tasks/${ownTask.id}?from=library`);
    expect(screen.queryByRole('button', { name: `Actions for ${taskTitle}` })).toBeNull();
  });

  test('links its title to the bank task editor opened from the library and names its kind and place', async () => {
    await shownTable(true);

    const link = screen.getByRole('link', { name: taskTitle });

    expect(link.getAttribute('href')).toBe(`/bank/tasks/${ownTask.id}?from=library`);
    expect(screen.getByRole('rowheader').textContent).toContain('Bank task');
    expect(screen.getAllByText('2 blocks').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Quadratic equations').length).toBeGreaterThan(0);
  });
});
