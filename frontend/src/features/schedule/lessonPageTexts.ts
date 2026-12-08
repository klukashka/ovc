import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type LessonPageTexts = FeatureSections['lessonPage'];

export const lessonPageTextLoaders: TextLoaders<'lessonPage'> = {
  ru: async () => (await import('./lessonPageTexts.ru.ts')).lessonPageTexts,
  en: async () => (await import('./lessonPageTexts.en.ts')).lessonPageTexts,
};
