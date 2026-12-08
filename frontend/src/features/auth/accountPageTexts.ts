import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type AccountPageTexts = FeatureSections['accountPages'];

export const accountPageTextLoaders: TextLoaders<'accountPages'> = {
  ru: async () => (await import('./accountPageTexts.ru.ts')).accountPageTexts,
  en: async () => (await import('./accountPageTexts.en.ts')).accountPageTexts,
};
