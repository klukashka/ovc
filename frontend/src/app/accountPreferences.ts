import type { i18n } from 'i18next';

import { meThemeValues } from '../lib/api/schema.ts';
import type { Me } from '../lib/api/session.ts';
import { reportLanguageLoadFailure, switchLanguage } from '../lib/i18n/i18n.ts';
import { type PreferenceStore, preferenceKeys } from '../lib/preferences/store.ts';

export const darkSchemeQuery = '(prefers-color-scheme: dark)';

export type ThemePreference = Me['theme'];

export function resolvedTheme(preference: ThemePreference, prefersDark: boolean): 'light' | 'dark' {
  if (preference === 'system') {
    return prefersDark ? 'dark' : 'light';
  }
  return preference;
}

export function storedThemePreference(preferences: PreferenceStore): ThemePreference {
  const stored = preferences.read(preferenceKeys.theme);
  return meThemeValues.find((theme) => theme === stored) ?? 'system';
}

export function applyThemePreference(
  preference: ThemePreference,
  preferences: PreferenceStore,
  root: HTMLElement,
  prefersDark: boolean,
): void {
  preferences.write(preferenceKeys.theme, preference);
  root.dataset.themePreference = preference;
  root.dataset.theme = resolvedTheme(preference, prefersDark);
}

export function followSystemTheme(root: HTMLElement, scheme: MediaQueryList): () => void {
  function follow(): void {
    if (root.dataset.themePreference === 'system') {
      root.dataset.theme = resolvedTheme('system', scheme.matches);
    }
  }
  scheme.addEventListener('change', follow);
  return (): void => {
    scheme.removeEventListener('change', follow);
  };
}

export async function applyAccountPreferences(
  me: Me,
  preferences: PreferenceStore,
  translations: i18n,
  root: HTMLElement,
  prefersDark: boolean,
): Promise<void> {
  applyThemePreference(me.theme, preferences, root, prefersDark);
  const applied =
    translations.language === me.language ||
    (await switchLanguage(translations, me.language).catch((error: unknown) => {
      reportLanguageLoadFailure(error);
      return false;
    }));
  if (applied) {
    preferences.write(preferenceKeys.language, me.language);
  }
}
