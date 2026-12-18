import type { TextLoaders } from '../../../lib/i18n/featureTexts.ts';
export const financeTextLoaders: TextLoaders<'finance'> = {
  en: async () => (await import('./texts.en.ts')).financeTexts,
  ru: async () => (await import('./texts.ru.ts')).financeTexts,
};
