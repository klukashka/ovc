import { act, cleanup, render, screen } from '@testing-library/react';
import { type ReactElement, useState } from 'react';
import { MemoryRouter, Route, Routes } from 'react-router';
import { afterEach, describe, expect, test } from 'vitest';

import { pressWithSafariMouse } from '../../components/ui/safariMousePress.ts';
import { ChatActions } from './ChatActions.tsx';
import { chatTexts } from './texts.en.ts';

afterEach(() => {
  cleanup();
});

function GroupChat(): ReactElement {
  const [membersOpen, setMembersOpen] = useState(false);
  return (
    <>
      <ChatActions
        texts={chatTexts}
        destination={{ to: '/groups/algebra', label: 'Group card' }}
        members={{
          listId: 'members',
          open: membersOpen,
          toggle: (): void => {
            setMembersOpen((shown) => !shown);
          },
        }}
      />
      {membersOpen ? <ul id="members" aria-label="Members" /> : null}
    </>
  );
}

function openChatActions(): HTMLElement {
  render(
    <MemoryRouter initialEntries={['/messages/algebra']}>
      <main tabIndex={-1}>
        <Routes>
          <Route path="/messages/algebra" element={<GroupChat />} />
          <Route path="/groups/algebra" element={<h1>Algebra</h1>} />
        </Routes>
      </main>
    </MemoryRouter>,
  );
  const button = screen.getByRole('button', { name: 'Chat actions' });
  act(() => {
    button.click();
  });
  return button;
}

describe('Chat actions pressed with the mouse in Safari', () => {
  test('Members shows the member list and returns focus to the menu button', () => {
    const button = openChatActions();

    pressWithSafariMouse(screen.getByRole('button', { name: 'Members' }));

    expect(screen.getByRole('list', { name: 'Members' })).toBeDefined();
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(button);
  });

  test('the card link opens the card', () => {
    openChatActions();

    pressWithSafariMouse(screen.getByRole('link', { name: 'Group card' }));

    expect(screen.getByRole('heading', { name: 'Algebra' })).toBeDefined();
  });

  test('a second press on the menu button closes the menu', () => {
    const button = openChatActions();

    pressWithSafariMouse(button);

    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryByRole('link', { name: 'Group card' })).toBeNull();
  });
});
