import type { TextLoaders } from '../../lib/i18n/featureTexts.ts';
import type { FeatureSections } from '../../lib/i18n/resources.ts';

export type StudentInvitationTexts = FeatureSections['studentInvitation'];

export const studentInvitationTextLoaders: TextLoaders<'studentInvitation'> = {
  ru: async () => (await import('./invitationTexts.ru.ts')).studentInvitationTexts,
  en: async () => (await import('./invitationTexts.en.ts')).studentInvitationTexts,
};
