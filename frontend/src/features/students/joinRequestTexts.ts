import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type JoinRequestTexts = FeatureSections['joinRequests'];

export const joinRequestTextLoaders: TextLoaders<'joinRequests'> = {
  ru: async () => (await import('./joinRequestTexts.ru.ts')).joinRequestTexts,
  en: async () => (await import('./joinRequestTexts.en.ts')).joinRequestTexts,
};
