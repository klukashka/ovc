import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type SchedulePageTexts = FeatureSections['schedulePage'];

export const schedulePageTextLoaders: TextLoaders<'schedulePage'> = {
  ru: async () => (await import('./schedulePageTexts.ru.ts')).schedulePageTexts,
  en: async () => (await import('./schedulePageTexts.en.ts')).schedulePageTexts,
};
