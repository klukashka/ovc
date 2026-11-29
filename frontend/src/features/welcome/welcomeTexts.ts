import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type WelcomeTexts = FeatureSections['welcome'];

export const welcomeTextLoaders: TextLoaders<'welcome'> = {
  ru: async (): Promise<WelcomeTexts> => (await import('./welcomeTexts.ru.ts')).welcomeTexts,
  en: async (): Promise<WelcomeTexts> => (await import('./welcomeTexts.en.ts')).welcomeTexts,
};
