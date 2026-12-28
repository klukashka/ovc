import type { ReactElement } from 'react';
import { type RouteObject, type RouterNavigateOptions, type To, createBrowserRouter } from 'react-router';

import { RouteFocus } from '../components/frame/RouteFocus.tsx';
import { AddressTokenHolder } from '../features/auth/AddressToken.tsx';
import { InvitationTokenHolder } from '../features/auth/InvitationToken.tsx';
import type { RouteHandle } from '../app/handles.ts';
import { signInAddress } from './access.ts';
import { Gate } from './Gate.tsx';
import { lazyPage } from './LazyPage.tsx';
import { NotFoundPage } from './NotFoundPage.tsx';
import { loadSignInPage } from './signInPageModule.ts';

function page(path: string, title: RouteHandle['title'], element: ReactElement): RouteObject {
  const handle: RouteHandle = { title };
  return { path, element, handle };
}

const messagesPage = lazyPage(
  async () => (await import('../features/messages/MessagesPage.tsx')).MessagesPage,
  'fluid',
);
const todayPage = lazyPage(async () => (await import('../features/home/TodayPage.tsx')).TodayPage);
const studentsPage = lazyPage(
  async () => (await import('../features/students/StudentsPage.tsx')).StudentsPage,
  'fluid',
);
const studentCardPage = lazyPage(
  async () => (await import('../features/students/StudentCardPage.tsx')).StudentCardPage,
);
const financesPage = lazyPage(
  async () => (await import('../features/finance/tutor/FinancesPage.tsx')).FinancesPage,
  'fluid',
);
const groupsPage = lazyPage(async () => (await import('../features/groups/GroupsPage.tsx')).GroupsPage, 'fluid');
const groupPage = lazyPage(async () => (await import('../features/groups/GroupPage.tsx')).GroupPage);
const libraryPage = lazyPage(async () => (await import('../features/library/LibraryPage.tsx')).LibraryPage, 'fluid');
const boardEditorPage = lazyPage(
  async () => (await import('../features/library/boards/BoardEditorPage.tsx')).BoardEditorPage,
  'fluid',
);
const builderPage = lazyPage(async () => (await import('../features/builder/BuilderPage.tsx')).BuilderPage);
const bankPage = lazyPage(async () => (await import('../features/bank/BankPage.tsx')).BankPage, 'fluid');
const ownTaskEditorPage = lazyPage(async () => (await import('../features/bank/OwnTaskEditor.tsx')).OwnTaskEditorPage);
const basketPage = lazyPage(async () => (await import('../features/bank/BasketPage.tsx')).BasketPage);
const issuedPage = lazyPage(async () => (await import('../features/homework/IssuedPage.tsx')).IssuedPage, 'fluid');
const issuePage = lazyPage(async () => (await import('../features/homework/IssuePage.tsx')).IssuePage);
const reviewQueuePage = lazyPage(
  async () => (await import('../features/review/ReviewQueuePage.tsx')).ReviewQueuePage,
  'fluid',
);
const reviewPage = lazyPage(async () => (await import('../features/review/ReviewPage.tsx')).ReviewPage);
const homeworkPage = lazyPage(async () => (await import('../features/assignment/HomeworkPage.tsx')).HomeworkPage);
const assignmentPage = lazyPage(async () => (await import('../features/assignment/AssignmentPage.tsx')).AssignmentPage);
const teachingSettingsPage = lazyPage(
  async () => (await import('../features/settings/TeachingSettingsPage.tsx')).TeachingSettingsPage,
);
const schedulePage = lazyPage(
  async () => (await import('../features/schedule/SchedulePage.tsx')).SchedulePage,
  'fluid',
);
const newLessonPage = lazyPage(async () => (await import('../features/schedule/NewLessonPage.tsx')).NewLessonPage);
const issueAssignmentPage = lazyPage(
  async () => (await import('../features/homework/IssueAssignmentPage.tsx')).IssueAssignmentPage,
);
const newTaskPage = lazyPage(async () => (await import('../features/homework/NewTaskPage.tsx')).NewTaskPage);
const lessonPage = lazyPage(async () => (await import('../features/schedule/LessonPage.tsx')).LessonPage);
const homePage = lazyPage(async () => (await import('../features/home/HomePage.tsx')).HomePage);
const programsPage = lazyPage(async () => (await import('../features/program/MyProgramsPage.tsx')).MyProgramsPage);
const myTutorsPage = lazyPage(async () => (await import('../features/tutors/MyTutorsPage.tsx')).MyTutorsPage);
const profileSettingsPage = lazyPage(
  async () => (await import('../features/settings/ProfileSettingsPage.tsx')).ProfileSettingsPage,
);
const accountSettingsPage = lazyPage(
  async () => (await import('../features/settings/AccountSettingsPage.tsx')).AccountSettingsPage,
);
const myDataPage = lazyPage(async () => (await import('../features/settings/MyDataPage.tsx')).MyDataPage);
const notificationSettingsPage = lazyPage(
  async () => (await import('../features/settings/NotificationSettingsPage.tsx')).NotificationSettingsPage,
);
const unsubscribePage = lazyPage(
  async () => (await import('../features/settings/UnsubscribePage.tsx')).UnsubscribePage,
);
const welcomePage = lazyPage(async () => (await import('../features/welcome/WelcomePage.tsx')).WelcomePage);
const signInPage = lazyPage(loadSignInPage);
const signUpChoicePage = lazyPage(async () => (await import('../features/auth/SignUpPages.tsx')).SignUpChoicePage);
const tutorSignUpPage = lazyPage(async () => (await import('../features/auth/SignUpPages.tsx')).TutorSignUpPage);
const studentSignUpPage = lazyPage(async () => (await import('../features/auth/SignUpPages.tsx')).StudentSignUpPage);
const forgotPasswordPage = lazyPage(
  async () => (await import('../features/auth/PasswordPages.tsx')).ForgotPasswordPage,
);
const privacyPage = lazyPage(async () => (await import('../features/legal/LegalPage.tsx')).PrivacyPage);
const consentPage = lazyPage(async () => (await import('../features/legal/LegalPage.tsx')).ConsentPage);
const termsPage = lazyPage(async () => (await import('../features/legal/LegalPage.tsx')).TermsPage);
const verifyEmailPage = lazyPage(async () => (await import('../features/auth/VerifyEmailPage.tsx')).VerifyEmailPage);
const resetPasswordPage = lazyPage(async () => (await import('../features/auth/PasswordPages.tsx')).ResetPasswordPage);
const invitationPage = lazyPage(async () => (await import('../features/auth/InvitationPage.tsx')).InvitationPage);
const reclaimPage = lazyPage(async () => (await import('../features/auth/ReclaimPage.tsx')).ReclaimPage);

export const tutorPages: RouteObject[] = [
  page('/today', 'page.today', todayPage),
  page('/students', 'page.students', studentsPage),
  page('/students/:studentId', 'page.student', studentCardPage),
  page('/finances', 'page.finances', financesPage),
  page('/groups', 'page.groups', groupsPage),
  page('/groups/:groupId', 'page.group', groupPage),
  page('/schedule/new', 'page.newLesson', newLessonPage),
  page('/homework/library', 'page.library', libraryPage),
  page('/homework/library/whiteboards/:boardId', 'page.library', boardEditorPage),
  page('/homework/issue', 'page.issueAssignment', issueAssignmentPage),
  page('/homework/new-task', 'page.newTask', newTaskPage),
  page('/homework/templates/:templateId', 'page.builder', builderPage),
  page('/bank', 'page.bank', bankPage),
  page('/bank/tasks/:taskId', 'page.bankTask', ownTaskEditorPage),
  page('/bank/basket', 'page.basket', basketPage),
  page('/homework/issued', 'page.issued', issuedPage),
  page('/homework/issued/:issueId', 'page.issue', issuePage),
  page('/homework/review', 'page.review', reviewQueuePage),
  page('/homework/review/:submissionId', 'page.reviewSubmission', reviewPage),
  page('/settings/teaching', 'page.settingsTeaching', teachingSettingsPage),
];

export const studentPages: RouteObject[] = [
  page('/home', 'page.home', homePage),
  page('/homework', 'page.homework', homeworkPage),
  page('/homework/:submissionId', 'page.assignment', assignmentPage),
  page('/programs', 'page.programs', programsPage),
  page('/programs/:programId', 'page.programs', programsPage),
  page(
    '/tutors/:tutorId/payments',
    'page.tutors',
    lazyPage(async () => (await import('../features/tutors/PaymentsPage.tsx')).PaymentsPage),
  ),
  page('/tutors', 'page.tutors', myTutorsPage),
];

export const sharedPages: RouteObject[] = [
  page(
    '/settings/account/external',
    'page.settingsAccount',
    lazyPage(async () => (await import('../features/auth/ExternalLinkPage.tsx')).ExternalLinkPage),
  ),
  page('/schedule', 'page.schedule', schedulePage),
  page('/lessons/:lessonId', 'page.lesson', lessonPage),
  page('/messages', 'page.messages', messagesPage),
  page('/messages/:channelId', 'page.messages', messagesPage),
  page('/settings/profile', 'page.settingsProfile', profileSettingsPage),
  page('/settings/account', 'page.settingsAccount', accountSettingsPage),
  page('/settings/notifications', 'page.settingsNotifications', notificationSettingsPage),
  page('/settings/data', 'page.settingsData', myDataPage),
];

const frames: RouteObject[] = [
  {
    element: <Gate audience="guest" />,
    children: [
      page('/', 'page.welcome', welcomePage),
      page(signInAddress, 'page.signIn', signInPage),
      page('/signup', 'page.signUp', signUpChoicePage),
      page('/signup/tutor', 'page.signUpTutor', tutorSignUpPage),
      page('/signup/student', 'page.signUpStudent', studentSignUpPage),
    ],
  },
  {
    element: <Gate audience="public" />,
    children: [
      page('/forgot-password', 'page.forgotPassword', forgotPasswordPage),
      page('/privacy', 'page.privacy', privacyPage),
      page('/consent', 'page.consent', consentPage),
      page('/terms', 'page.terms', termsPage),
    ],
  },
  {
    element: <AddressTokenHolder />,
    children: [
      {
        element: <Gate audience="public" />,
        children: [
          page('/verify-email', 'page.verifyEmail', verifyEmailPage),
          page('/reset-password', 'page.resetPassword', resetPasswordPage),
          page('/unsubscribe', 'page.unsubscribe', unsubscribePage),
        ],
      },
    ],
  },
  {
    path: '/invite/:token?',
    element: <InvitationTokenHolder />,
    children: [
      {
        element: <Gate audience="public" />,
        children: [
          {
            index: true,
            element: invitationPage,
            handle: { title: 'page.invitation' } satisfies RouteHandle,
          },
        ],
      },
    ],
  },
  {
    element: <Gate audience="reclaim" />,
    children: [page('/reclaim', 'page.reclaim', reclaimPage)],
  },
  { element: <Gate audience="tutor" />, children: tutorPages },
  { element: <Gate audience="student" />, children: studentPages },
  { element: <Gate audience="shared" />, children: sharedPages },
  { element: <Gate audience="unmatched" />, children: [page('*', 'page.notFound', <NotFoundPage />)] },
];

export const routes: RouteObject[] = [{ element: <RouteFocus />, children: frames }];

type BrowserRouter = ReturnType<typeof createBrowserRouter>;
type RouterSubscriber = Parameters<BrowserRouter['subscribe']>[0];

function committingLocationChangesSynchronously(router: BrowserRouter, subscriber: RouterSubscriber): RouterSubscriber {
  let deliveredLocation = router.state.location;
  return (state, options) => {
    const locationChanged = state.location !== deliveredLocation;
    deliveredLocation = state.location;
    subscriber(state, locationChanged ? { ...options, flushSync: true } : options);
  };
}

export function withSynchronousNavigation(router: BrowserRouter): BrowserRouter {
  const navigate = router.navigate.bind(router);
  const subscribe = router.subscribe.bind(router);
  router.navigate = (to: number | To | null, options?: RouterNavigateOptions): Promise<void> =>
    typeof to === 'number' ? navigate(to) : navigate(to, { ...options, flushSync: true });
  router.subscribe = (subscriber: RouterSubscriber): (() => void) =>
    subscribe(committingLocationChangesSynchronously(router, subscriber));
  return router;
}

export function createRouter(): BrowserRouter {
  return withSynchronousNavigation(createBrowserRouter(routes));
}
