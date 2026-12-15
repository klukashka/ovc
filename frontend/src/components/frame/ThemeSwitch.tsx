import { type ReactElement, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  type ThemePreference,
  applyThemePreference,
  darkSchemeQuery,
  storedThemePreference,
} from '../../app/accountPreferences.ts';
import { useMediaQuery, usePreferences } from '../../app/context.ts';
import { type IconProps, MoonIcon, SunIcon, SystemIcon } from '../ui/icons.tsx';
import { type SwitchPlacement, switchGroupClass } from './switchPlacement.ts';

const themeChoices = [
  { theme: 'system', Icon: SystemIcon },
  { theme: 'light', Icon: SunIcon },
  { theme: 'dark', Icon: MoonIcon },
] as const satisfies readonly {
  readonly theme: ThemePreference;
  readonly Icon: (props: IconProps) => ReactElement;
}[];

export function ThemeSwitch({ placement = 'alone' }: { readonly placement?: SwitchPlacement }): ReactElement {
  const { t } = useTranslation();
  const preferences = usePreferences();
  const prefersDark = useMediaQuery(darkSchemeQuery);
  const [chosen, setChosen] = useState<ThemePreference>(() => storedThemePreference(preferences));

  function choose(theme: ThemePreference): void {
    applyThemePreference(theme, preferences, document.documentElement, prefersDark);
    setChosen(theme);
  }

  return (
    <div role="group" aria-label={t('theme.label')} className={switchGroupClass[placement]}>
      {themeChoices.map(({ theme, Icon }) => {
        const pressed = chosen === theme;
        const name = t(`theme.${theme}`);
        return (
          <button
            key={theme}
            type="button"
            aria-pressed={pressed}
            aria-label={name}
            data-hint={name}
            onClick={() => {
              choose(theme);
            }}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-sm desktop:pointer-fine:min-h-10 desktop:pointer-fine:min-w-10 ${pressed ? 'border border-border-strong bg-field text-text' : 'border border-transparent text-text-muted hover:text-text'}`}
          >
            <Icon />
          </button>
        );
      })}
    </div>
  );
}
