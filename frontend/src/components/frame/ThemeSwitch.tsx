import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { useThemeChoice } from '../../app/context.ts';
import { MoonIcon, SunIcon, SystemIcon } from '../ui/icons.tsx';

const cycle = {
  system: { Icon: SystemIcon, next: 'light' },
  light: { Icon: SunIcon, next: 'dark' },
  dark: { Icon: MoonIcon, next: 'system' },
} as const;

export function ThemeSwitch(): ReactElement {
  const { t } = useTranslation();
  const [chosen, choose] = useThemeChoice();
  const { Icon, next } = cycle[chosen];
  const label = t(`theme.cycle.${chosen}`);
  return (
    <div role="group" aria-label={t('theme.label')} className="flex p-0.5">
      <button
        type="button"
        aria-label={label}
        data-hint={label}
        onClick={() => {
          choose(next);
        }}
        className="public-theme-cycle"
      >
        <Icon key={chosen} size={20} />
      </button>
    </div>
  );
}
