import type { ReactElement } from 'react';
import { useTranslation } from 'react-i18next';

import { usePreferences } from '../../app/context.ts';
import { reportLanguageLoadFailure, switchLanguage } from '../../lib/i18n/i18n.ts';
import { type Language, languages } from '../../lib/i18n/resources.ts';
import { preferenceKeys } from '../../lib/preferences/store.ts';
import { type SwitchPlacement, switchGroupClass } from './switchPlacement.ts';

const languageButtonPadding: Readonly<Record<SwitchPlacement, string>> = { alone: 'px-3', strip: 'px-2' };

export function LanguageSwitch({
  onChosen,
  placement = 'alone',
}: {
  readonly onChosen?: ((language: Language) => void) | undefined;
  readonly placement?: SwitchPlacement;
}): ReactElement {
  const { t, i18n } = useTranslation();
  const preferences = usePreferences();

  function choose(language: Language): void {
    switchLanguage(i18n, language).then((applied) => {
      if (applied) {
        preferences.write(preferenceKeys.language, language);
        onChosen?.(language);
      }
    }, reportLanguageLoadFailure);
  }

  return (
    <div role="group" aria-label={t('language.label')} className={switchGroupClass[placement]}>
      {languages.map((language) => {
        const pressed = i18n.language === language;
        return (
          <button
            key={language}
            type="button"
            lang={language}
            aria-pressed={pressed}
            onClick={() => {
              choose(language);
            }}
            className={`min-h-11 rounded-sm ${languageButtonPadding[placement]} text-small desktop:pointer-fine:min-h-10 ${pressed ? 'border border-border-strong bg-field font-medium text-text' : 'border border-transparent text-text-muted hover:text-text'}`}
          >
            {t(`language.${language}`)}
          </button>
        );
      })}
    </div>
  );
}
