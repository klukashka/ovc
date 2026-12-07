import type { FeatureSections } from '../../lib/i18n/resources.ts';
import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';

export type BankTexts = FeatureSections['bank'];

export const bankTextLoaders: TextLoaders<'bank'> = {
  ru: async () => (await import('./texts.ru.ts')).bankTexts,
  en: async () => (await import('./texts.en.ts')).bankTexts,
};
