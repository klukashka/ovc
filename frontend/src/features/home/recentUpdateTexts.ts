import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';

export const recentUpdateTextLoaders: TextLoaders<'recentUpdates'> = {
  en: async () => (await import('./recentUpdateTexts.en.ts')).recentUpdateTexts,
  ru: async () => (await import('./recentUpdateTexts.ru.ts')).recentUpdateTexts,
};
