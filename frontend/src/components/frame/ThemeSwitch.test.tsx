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
          <ThemeSwitch />
        </I18nextProvider>
      </PreferencesContext>
    </MediaQueriesContext>,
  );
}

function cycleButton(): HTMLElement {
  return screen.getByRole('button');
}

function press(): void {
  act(() => {
    cycleButton().click();
  });
}

describe('ThemeSwitch', () => {
  test.each([
    ['system', 'light', 'light', 'Светлая тема → Тёмная'],
    ['light', 'dark', 'dark', 'Тёмная тема → Как в системе'],
    ['dark', 'system', 'light', 'Тема как в системе → Светлая'],
  ] as const)('cycles from %s to %s without replacing the focused button', async (initial, choice, applied, label) => {
    const preferences = memoryPreferenceStore({ [preferenceKeys.theme]: initial });
    await showThemeSwitch(preferences, lightScheme);
    const button = cycleButton();
    button.focus();

    press();

    expect(document.activeElement).toBe(button);
    expect(cycleButton()).toBe(button);
    expect(button.getAttribute('aria-label')).toBe(label);
    expect(button.dataset.hint).toBe(label);
    expect(document.documentElement.dataset.theme).toBe(applied);
    expect(document.documentElement.dataset.themePreference).toBe(choice);
    expect(preferences.read(preferenceKeys.theme)).toBe(choice);
  });

  test('returning from Dark to System keeps the dark scheme when the system prefers it', async () => {
    const preferences = memoryPreferenceStore({ [preferenceKeys.theme]: 'dark' });
    await showThemeSwitch(preferences, darkScheme);

    press();

    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.dataset.themePreference).toBe('system');
    expect(preferences.read(preferenceKeys.theme)).toBe('system');
  });

  test.each([null, 'sepia'])('starts at System without rewriting the stored value %s', async (initial) => {
    const preferences = memoryPreferenceStore(initial === null ? {} : { [preferenceKeys.theme]: initial });

    await showThemeSwitch(preferences, lightScheme);

    expect(cycleButton().getAttribute('aria-label')).toBe('Тема как в системе → Светлая');
    expect(preferences.read(preferenceKeys.theme)).toBe(initial);
  });
});
