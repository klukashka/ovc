# Unconfirmed student's Home: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public first-party help pages where they could be read; decides nothing. Product behavior is volatile; recheck before relying on it. Supplies the reference study that the AGENTS.md UI work rule requires for F2a's Home change under option B of owner question Q1 (My tutors moves into the main column), as decision D8 of the task plan `knowledge/plans/fin-f2a-unverified-gate.md` asks for that option. "Secondhand" marks a fact read only through a search summary, not on the page itself; numbers refer to the source list at the end.

## Scope and OVC baseline

The screen is Home for a student whose email is not yet confirmed. Under D7 and the gate of the task plan, such a student receives no content of their relationships (no lessons, chats or homework) until the relationship is `active`. The design questions are where the confirmation prompt sits, what fills the main area once the lesson and homework panels are gone, what stays in the side column, and the order on phones.

OVC today, per [pages: Home](../design/web/pages.md#home) and `frontend/src/features/home/HomePage.tsx`:

- The title "Home" and a one-line summary of the day, then `UnconfirmedSections`: the confirmation banner with "Send the link again", above the columns.
- The main column holds the refetch notice, the tutor filter, Next lesson, To do and Recently checked.
- The 300 px side column holds Recent updates, Next seven days and My tutors; My tutors moves first while the student has no tutor. Two columns from 1280 px.
- On phones the columns stack in DOM order: main column, then side column.
- An unconfirmed student reaches only Home, My tutors and Settings in the sidebar, bottom bar and More sheet.

Under Q1 B the confirmation section stays on top; Next lesson, Next seven days, To do and Recently checked are removed; My tutors moves into the main column; Recent updates stays in the side column.

## Products compared

### Airtable (collaboration tool)

- After sign-up, a yellow banner across the top of the home screen asks the person to verify their email; the resend action lives in that banner [1].
- Withheld until verification: upgrading to a paid plan and AI credits; the page does not list what else stays usable, and the home screen otherwise keeps its normal content [1].

### Dropbox (collaboration tool)

- An unverified account can sign in and use its own files; sharing and accepting share requests are blocked until the email is verified [2].
- The verification email is sent when the person first tries an action that needs it, or on request after signing in; the article does not say whether the home shows a banner [2].

### GitHub (collaboration tool)

- Resending the verification email sits in Settings, under Emails, next to the address; following the link lands on the dashboard with a confirmation banner [3].
- Current documentation says an unverified address affects few actions [4]; older help text (secondhand, through a search summary) listed creating repositories, issues and comments among the blocked actions.

### Google Classroom (education)

- The student's Home is the place to view and enter every class; a menu at the top left holds Home and the other sections [5].
- A class the student was invited to by email appears on Home as a class card with a Join button before the student has joined; the page does not say what of the class is visible before joining [6].

### Khan Academy (education), secondhand

- Students enter a class code from the Learner Home or its Teachers tab; a joined class shows on the Learner Home only once the teacher has created an assignment or goal [7]. The article returned HTTP 403 to the fetch, so this rests on a search summary.

### Canvas (education), secondhand

- A pending course invitation appears on the Dashboard with an Accept button; after acceptance the course becomes a card there [8]. The article renders without a readable body for the fetch, so this rests on a search summary.

### Not checked

- Preply and italki: no first-party help article on the unconfirmed or first-run home was found; their help pages only cover changing an email or the lessons page.
- Discord: its help article on resending the verification email returned HTTP 403; a search summary says the prompt is a "Verify" banner at the top of Account settings and that unverified users may be unable to post in servers that require it.

## Where the products agree

- The confirmation prompt is a full-width banner at the top of the screen the person lands on, carrying its own resend action (Airtable [1]; Discord secondhand), or the resend sits beside the address in account settings (GitHub [3]).
- The account stays signed in and navigable; only the actions that reach other people, or paid features, are withheld (Dropbox [2], Airtable [1], GitHub [3, 4]). Nothing found blanks the whole home.
- In education products the main area of a first-run or limited home is the list of relationships (classes or courses), including pending ones shown with their state and a single action (Classroom [5, 6]; Canvas and Khan Academy secondhand [7, 8]). Class content is reached only by entering an active class.
- No source documents the phone order of these screens.

## What OVC adopts, and where it differs

- **Confirmation section on top: supported.** It matches the top-of-home banner with its own resend action [1]. OVC keeps it above the columns, as today.
- **My tutors in the main column: supported.** Education homes put the relationship list in the main area when there is nothing else to act on, and show a pending relationship with its state rather than hiding it [5, 6, 8]. Leaving My tutors in the side column next to an empty main column has no counterpart among the products read.
- **Recent updates in the side column: neutral.** No product documents a secondary activity block on a limited home; it keeps OVC's own column roles from R4b.
- **Differs:** Classroom and Canvas let the person accept a pending class from the card; in OVC the only step is confirming the email, so My tutors shows the provisional tutor without lesson, chat or homework links and the banner stays the one action.
- **Phones: no external evidence.** The stacked order that follows from the DOM, title, confirmation section, My tutors, then Recent updates, keeps the banner first and the relationship list next, consistent with the desktop reading order the products use.

## Sources

1. Airtable Support, "Airtable account email verification", <https://support.airtable.com/docs/account-email-verification>, checked 2026-12-01.
2. Dropbox Help, "How to verify your Dropbox email address", <https://help.dropbox.com/account-access/verify-email>, checked 2026-12-01.
3. GitHub Docs, "Verifying your email address", <https://docs.github.com/en/account-and-profile/how-tos/email-preferences/verifying-your-email-address>, checked 2026-12-01.
4. GitHub Docs, "Email addresses", <https://docs.github.com/en/account-and-profile/concepts/email-addresses>, checked 2026-12-01.
5. Google for Education Help, "Get started with Classroom for students", <https://support.google.com/edu/classroom/answer/9582544?hl=en>, checked 2026-12-01.
6. Google for Education Help, "Join a class with an email invite in Google Classroom", <https://support.google.com/edu/classroom/answer/15605645?hl=en>, checked 2026-12-01.
7. Khan Academy Help Center, "How do my students get started on Khan Academy?", <https://support.khanacademy.org/hc/en-us/articles/360031055631-How-do-my-students-get-started-on-Khan-Academy>, checked 2026-12-01 (secondhand; HTTP 403 on fetch).
8. Instructure Community, "How do I accept an email invitation to join a Canvas course?", <https://community.instructure.com/t5/Student-Guide/How-do-I-accept-an-email-invitation-to-join-a-Canvas-course/ta-p/1563>, checked 2026-12-01 (secondhand; no readable body on fetch).
