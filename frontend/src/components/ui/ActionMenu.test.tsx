import { act, cleanup, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, test } from 'vitest';

import { ActionMenu, type MenuItem } from './ActionMenu.tsx';
import { pressWithSafariMouse } from './safariMousePress.ts';

afterEach(() => {
  cleanup();
});

function openMenu(items: readonly MenuItem[]): HTMLElement {
  render(
    <ActionMenu label="More actions" unavailable={false} items={items}>
      More
    </ActionMenu>,
  );
  const button = screen.getByRole('button', { name: 'More actions' });
  act(() => {
    button.click();
  });
  const menu = document.getElementById(button.getAttribute('aria-controls') ?? '');
  if (menu === null) {
    throw new Error('the menu did not open');
  }
  return menu;
}

function itemChoices(chosen: string[]): readonly MenuItem[] {
  return [
    {
      label: 'Stop studying',
      danger: true,
      onChoose: (): void => {
        chosen.push('Stop studying');
      },
    },
    {
      label: 'Rename',
      onChoose: (): void => {
        chosen.push('Rename');
      },
    },
  ];
}

describe('an action menu with a danger item', () => {
  test('renders the danger item last, after a separator, in danger text with a warning icon', () => {
    const items = itemChoices([]);

    const menu = openMenu(items);

    const children = [...menu.children];
    const last = children.at(-1);
    expect(children.map((child) => child.tagName)).toEqual(['BUTTON', 'HR', 'BUTTON']);
    expect(children.at(-2)).toBe(screen.getByRole('separator'));
    expect(last?.textContent).toBe('Stop studying');
    expect(last?.className).toContain('text-danger');
    expect(last?.querySelector('svg[data-outline-icon]')).not.toBeNull();
    expect(children[0]?.className).not.toContain('text-danger');
    expect(children[0]?.querySelector('svg')).toBeNull();
  });

  test('chooses the danger item and returns focus to the menu button', () => {
    const chosen: string[] = [];
    const menu = openMenu(itemChoices(chosen));
    const dangerItem = screen.getByRole('button', { name: 'Stop studying' });

    act(() => {
      dangerItem.click();
    });

    expect(chosen).toEqual(['Stop studying']);
    expect(menu.isConnected).toBe(false);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More actions' }));
  });

  test('renders no separator without a danger item', () => {
    const items: readonly MenuItem[] = [{ label: 'Rename', onChoose: () => undefined }];

    const menu = openMenu(items);

    expect([...menu.children].map((child) => child.tagName)).toEqual(['BUTTON']);
    expect(screen.queryByRole('separator')).toBeNull();
  });

  test('renders no separator when the danger item is the only item', () => {
    const items: readonly MenuItem[] = [{ label: 'Stop studying', danger: true, onChoose: () => undefined }];

    const menu = openMenu(items);

    expect([...menu.children].map((child) => child.tagName)).toEqual(['BUTTON']);
    expect(menu.children[0]?.className).toContain('text-danger');
  });
});

describe('an action menu that becomes unavailable while open', () => {
  test('keeps its items and focus but marks them unavailable and ignores a choice', () => {
    const chosen: string[] = [];
    const items = itemChoices(chosen);
    const menuOf = (unavailable: boolean): ReactElement => (
      <ActionMenu label="More actions" unavailable={unavailable} items={items}>
        More
      </ActionMenu>
    );
    const { rerender } = render(menuOf(false));
    act(() => {
      screen.getByRole('button', { name: 'More actions' }).click();
    });
    const rename = screen.getByRole('button', { name: 'Rename' });
    rename.focus();

    rerender(menuOf(true));
    act(() => {
      screen.getByRole('button', { name: 'Rename' }).click();
    });

    expect(chosen).toEqual([]);
    expect(screen.getByRole('button', { name: 'Rename' }).getAttribute('aria-disabled')).toBe('true');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Rename' }));
  });
});

describe('an action menu item with a hint', () => {
  test('group headings render as non-interactive labels between groups', () => {
    const items: readonly MenuItem[] = [
      { label: 'Instruction', group: 'Materials', onChoose: () => undefined },
      { label: 'Number', group: 'Checked automatically', onChoose: () => undefined },
    ];

    const menu = openMenu(items);

    expect([...menu.children].map((child) => child.tagName)).toEqual(['P', 'BUTTON', 'HR', 'P', 'BUTTON']);
    expect(screen.getByText('Materials').hasAttribute('tabindex')).toBe(false);
    expect(screen.getByText('Checked automatically').hasAttribute('tabindex')).toBe(false);
    expect(screen.queryByRole('button', { name: 'Materials' })).toBeNull();
  });

  test('a per-item unavailable item cannot be chosen while the others can', () => {
    const chosen: string[] = [];
    openMenu([
      {
        label: 'Duplicate',
        unavailable: true,
        onChoose: (): void => {
          chosen.push('Duplicate');
        },
      },
      {
        label: 'Delete',
        danger: true,
        onChoose: (): void => {
          chosen.push('Delete');
        },
      },
    ]);
    const duplicate = screen.getByRole('button', { name: 'Duplicate' });
    const remove = screen.getByRole('button', { name: 'Delete' });

    act(() => {
      duplicate.click();
      remove.click();
    });

    expect(duplicate.getAttribute('aria-disabled')).toBe('true');
    expect(remove.getAttribute('aria-disabled')).toBe('false');
    expect(chosen).toEqual(['Delete']);
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'More actions' }));
  });

  test('an item with a hint keeps its label alone as its accessible name and exposes the hint as its description', () => {
    const items: readonly MenuItem[] = [
      { label: 'Simple task', hint: 'Instructions and the answer', onChoose: () => undefined },
    ];

    openMenu(items);

    const item = screen.getByRole('button', { name: 'Simple task' });
    expect(item.getAttribute('aria-labelledby')).not.toBeNull();
    expect(document.getElementById(item.getAttribute('aria-labelledby') ?? '')?.textContent).toBe('Simple task');
    expect(document.getElementById(item.getAttribute('aria-describedby') ?? '')?.textContent).toBe(
      'Instructions and the answer',
    );
    expect(item.textContent).toBe('Simple taskInstructions and the answer');
  });
});

describe('an action menu with a primary trigger', () => {
  function renderPrimaryMenu(): void {
    render(
      <ActionMenu label="Create" trigger="primary" unavailable={false} items={itemChoices([])}>
        <svg aria-hidden="true" />
      </ActionMenu>,
    );
  }

  test("a primary trigger's name is its visible text", () => {
    const visibleText = 'Create';

    renderPrimaryMenu();

    const trigger = screen.getByRole('button', { name: visibleText });
    expect(trigger.textContent).toBe(visibleText);
    expect(trigger.hasAttribute('aria-label')).toBe(false);
    expect(trigger.className).toContain('bg-accent');
  });

  test('opening a primary-trigger menu keeps focus on the trigger', () => {
    renderPrimaryMenu();
    const trigger = screen.getByRole('button', { name: 'Create' });
    trigger.focus();

    act(() => {
      trigger.click();
    });

    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(trigger);
  });

  test('Escape in a primary-trigger menu closes it and returns focus to the trigger', () => {
    renderPrimaryMenu();
    const trigger = screen.getByRole('button', { name: 'Create' });
    act(() => {
      trigger.click();
    });
    screen.getByRole('button', { name: 'Rename' }).focus();

    act(() => {
      screen
        .getByRole('button', { name: 'Rename' })
        .dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    });

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(trigger);
  });
});

describe('an action menu opened with the keyboard and then pressed with the mouse in Safari', () => {
  function openWithTheKeyboard(chosen: string[]): HTMLElement {
    render(
      <main tabIndex={-1}>
        <ActionMenu label="More actions" unavailable={false} items={itemChoices(chosen)}>
          More
        </ActionMenu>
      </main>,
    );
    const trigger = screen.getByRole('button', { name: 'More actions' });
    act(() => {
      trigger.focus();
      trigger.click();
    });
    return trigger;
  }

  test('chooses the pressed item', () => {
    const chosen: string[] = [];
    openWithTheKeyboard(chosen);

    pressWithSafariMouse(screen.getByRole('button', { name: 'Rename' }));

    expect(chosen).toEqual(['Rename']);
  });

  test('closes when its button is pressed again', () => {
    const trigger = openWithTheKeyboard([]);

    pressWithSafariMouse(trigger);

    expect(trigger.getAttribute('aria-expanded')).toBe('false');
  });
});
