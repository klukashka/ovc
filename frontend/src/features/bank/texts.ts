import type { FeatureSections } from '../../lib/i18n/resources.ts';
import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';

export type BankTexts = FeatureSections['bank'];

export const bankTextLoaders: TextLoaders<'bank'> = {
  ru: async () => (await import('./bankTexts.ru.ts')).bankTexts,
  en: async () => (await import('./bankTexts.en.ts')).bankTexts,
};
