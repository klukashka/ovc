import type { paymentsTexts } from '../../features/tutors/payments.en.ts';
import type { financeTexts } from '../../features/finance/tutor/texts.en.ts';
import type { assignmentTexts } from '../../features/assignment/texts.en.ts';
import type { bankTexts } from '../../features/bank/bankTexts.en.ts';
import type { invitationPageTexts } from '../../features/auth/invitationTexts.en.ts';
import type { accountPageTexts } from '../../features/auth/accountPageTexts.en.ts';
import type { reclaimTexts } from '../../features/auth/reclaimTexts.en.ts';
import type { builderTexts } from '../../features/builder/texts.en.ts';
import type { firstRunTexts } from '../../features/home/firstRunTexts.en.ts';
import type { homeworkPanelTexts } from '../../features/home/panelTexts.en.ts';
import type { homeworkTexts } from '../../features/homework/texts.en.ts';
import type { libraryTexts } from '../../features/library/texts.en.ts';
import type { groupsTexts } from '../../features/groups/texts.en.ts';
import type { recentUpdateTexts } from '../../features/home/recentUpdateTexts.en.ts';
import type { lessonTexts } from '../../features/finance/tutor/lesson/texts.en.ts';
import type { lessonPageTexts } from '../../features/schedule/lessonPageTexts.en.ts';
import type { newLessonFormTexts } from '../../features/schedule/newLessonTexts.en.ts';
import type { schedulePageTexts } from '../../features/schedule/schedulePageTexts.en.ts';
import type { emailSettingsTexts } from '../../features/settings/emailSettingsTexts.en.ts';
import type { myDataTexts } from '../../features/settings/myDataTexts.en.ts';
import type { settingsTexts } from '../../features/settings/settingsTexts.en.ts';
import type { teachingSettingsTexts } from '../../features/settings/teachingTexts.en.ts';
import type { unsubscribeTexts } from '../../features/settings/unsubscribeTexts.en.ts';
import type { studentCardTexts } from '../../features/students/cardTexts.en.ts';
import type { studentInvitationTexts } from '../../features/students/invitationTexts.en.ts';
import type { joinRequestTexts } from '../../features/students/joinRequestTexts.en.ts';
import type { studentListTexts } from '../../features/students/listTexts.en.ts';
import type { myTutorsTexts } from '../../features/tutors/texts.en.ts';
import type { welcomeTexts } from '../../features/welcome/welcomeTexts.en.ts';
import type { ru } from './ru.ts';

export type Shape<Tree> = { readonly [Key in keyof Tree]: Tree[Key] extends string ? string : Shape<Tree[Key]> };

export type Resources = Shape<typeof ru>;

export interface FeatureSections {
  readonly payments: Shape<typeof paymentsTexts>;
  readonly finance: Shape<typeof financeTexts>;
  readonly welcome: Shape<typeof welcomeTexts>;
  readonly library: Shape<typeof libraryTexts>;
  readonly builder: Shape<typeof builderTexts>;
  readonly bank: Shape<typeof bankTexts>;
  readonly assignment: Shape<typeof assignmentTexts>;
  readonly recentUpdates: Shape<typeof recentUpdateTexts>;
  readonly homework: Shape<typeof homeworkTexts>;
  readonly firstRun: Shape<typeof firstRunTexts>;
  readonly homeworkPanels: Shape<typeof homeworkPanelTexts>;
  readonly reclaim: Shape<typeof reclaimTexts>;
  readonly studentCard: Shape<typeof studentCardTexts>;
  readonly groups: Shape<typeof groupsTexts>;
  readonly myData: Shape<typeof myDataTexts>;
  readonly myTutors: Shape<typeof myTutorsTexts>;
  readonly invitationPage: Shape<typeof invitationPageTexts>;
  readonly settings: Shape<typeof settingsTexts>;
  readonly emailSettings: Shape<typeof emailSettingsTexts>;
  readonly unsubscribe: Shape<typeof unsubscribeTexts>;
  readonly teachingSettings: Shape<typeof teachingSettingsTexts>;
  readonly studentList: Shape<typeof studentListTexts>;
  readonly joinRequests: Shape<typeof joinRequestTexts>;
  readonly newLessonForm: Shape<typeof newLessonFormTexts>;
  readonly lessonFinance: Shape<typeof lessonTexts>;
  readonly lessonPage: Shape<typeof lessonPageTexts>;
  readonly accountPages: Shape<typeof accountPageTexts>;
  readonly studentInvitation: Shape<typeof studentInvitationTexts>;
  readonly schedulePage: Shape<typeof schedulePageTexts>;
}

export type FeatureSection = keyof FeatureSections;

export type TranslationResources = Resources & FeatureSections;

export { isLanguage, type Language, languages } from './languages.ts';
