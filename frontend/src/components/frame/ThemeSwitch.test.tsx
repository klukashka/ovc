import { act, cleanup, render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { afterEach, describe, expect, test } from 'vitest';

import { darkSchemeQuery } from '../../app/accountPreferences.ts';
import { MediaQueriesContext, PreferencesContext, fixedMediaQueries } from '../../app/context.ts';
import { createI18n } from '../../lib/i18n/i18n.ts';
import { type PreferenceStore, memoryPreferenceStore, preferenceKeys } from '../../lib/preferences/store.ts';
import { ThemeSwitch } from './ThemeSwitch.tsx';

afterEach(() => {
  cleanup();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.themePreference;
});

const lightScheme: readonly string[] = [];
const darkScheme: readonly string[] = [darkSchemeQuery];

async function showThemeSwitch(preferences: PreferenceStore, scheme: readonly string[]): Promise<void> {
  const i18n = await createI18n('ru');
  render(
    <MediaQueriesContext value={fixedMediaQueries(scheme)}>
      <PreferencesContext value={preferences}>
        <I18nextProvider i18n={i18n}>
          <ThemeSwitch placement="alone" />
        </I18nextProvider>
      </PreferencesContext>
    </MediaQueriesContext>,
  );
}

function themeButton(name: string): HTMLElement {
  return screen.getByRole('button', { name });
}

function pressedThemes(): string[] {
  return screen
    .getAllByRole('button')
    .filter((button) => button.getAttribute('aria-pressed') === 'true')
    .map((button) => button.getAttribute('aria-label') ?? '');
}

function press(name: string): void {
  act(() => {
    themeButton(name).click();
  });
}

describe('ThemeSwitch', () => {
  test('choosing Dark presses it, applies the dark theme and remembers the choice', async () => {
    const preferences = memoryPreferenceStore();
    await showThemeSwitch(preferences, lightScheme);

    press('Тёмная');

    expect(pressedThemes()).toEqual(['Тёмная']);
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('dark');
    expect(preferences.read(preferenceKeys.theme)).toBe('dark');
  });

  test('choosing System applies the scheme the media query reports', async () => {
    const preferences = memoryPreferenceStore({ [preferenceKeys.theme]: 'light' });
    await showThemeSwitch(preferences, darkScheme);

    press('Как в системе');

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    expect(preferences.read(preferenceKeys.theme)).toBe('system');
  });

  test('the pressed button keeps focus after a choice', async () => {
    await showThemeSwitch(memoryPreferenceStore(), lightScheme);
    themeButton('Светлая').focus();

    press('Светлая');

    expect(document.activeElement).toBe(themeButton('Светлая'));
  });

  test('a stored value outside the closed set shows System pressed', async () => {
    const preferences = memoryPreferenceStore({ [preferenceKeys.theme]: 'sepia' });

    await showThemeSwitch(preferences, lightScheme);

    expect(pressedThemes()).toEqual(['Как в системе']);
    expect(preferences.read(preferenceKeys.theme)).toBe('sepia');
  });
});
