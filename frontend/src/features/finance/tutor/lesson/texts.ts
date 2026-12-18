import type { TextLoaders } from '../../../../lib/i18n/featureTexts.ts';

export const lessonFinanceLoaders: TextLoaders<'lessonFinance'> = {
  en: async () => (await import('./texts.en.ts')).lessonTexts,
  ru: async () => (await import('./texts.ru.ts')).lessonTexts,
};
