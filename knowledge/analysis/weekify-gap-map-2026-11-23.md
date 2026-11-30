# Weekify against OVC: a gap map, 2026-11-23

Status: agent analysis written 2026-11-23 for the interface rework stage of slice 10 (D49 of the [slice 10 plan](../plans/slice-10.md)); it decides nothing. The owner's decisions it cites were taken by multiple-choice questions on 2026-11-23 and are recorded in [proposal 0007](../../docs/proposals/0007-tutor-crm-scope.md) (pending owner review). Weekify's facts come from the [Weekify research](../research/weekify-2026-11-23.md), which also says how much to trust each; "owner" marks what proposal 0007 records as the owner's description of 2026-11-23. OVC's facts come from the [functional requirements](../../docs/requirements/functional.md), the specifications in `knowledge/specs/` and the page design in `knowledge/design/web/` at commit `15317dc`. On 2026-12-01, by the owner's decision to respect Weekify's `robots.txt`, the Weekify column was revised: facts that only paths `robots.txt` disallows supported now read "not established from allowed sources", while the OVC side, the verdicts and the stages are unchanged. By the owner's further decision of the same day, facts read from the rendered Weekify home page, whose content scripts from disallowed paths render, count as script-derived and were removed as well.

## Why this map exists

On 2026-11-23 the owner asked that OVC contain all the logic Weekify («Викифай») has, that a Weekify user can move their data into OVC, that every user can download their tables, schedule and financial reports as a file, that Messages follow the familiar messenger pattern, and that homework become intuitive, with files and photos as tasks and as answers. This map compares the two products feature by feature so that each owner comment lands in a named place.

## The two models in one paragraph each

- **Weekify** is a tutor's CRM. Its store descriptions name a student database, a schedule shared with students, lesson notes, payment tracking with a financial overview, 12 key metrics and online booking, and a store review mentions each student's balance. The student need never sign in (owner). Its homework, video lessons, chat and export are not established from allowed sources.
- **OVC** is a shared workspace of a tutor and their adult students. A student is a person with an account ([ADR-0014](../../docs/decisions/0014-students-join-through-their-tutor.md)); a student card without an account (`invited`) exists, but lessons, chats and homework attach only once the student has accepted (`provisional` or `active`). OVC hosts the lesson itself (BigBlueButton), the chats and the whole homework cycle with automatic and tutor checking. It keeps no money records.

## Verdicts

- **already in OVC**: OVC has the capability at least as fully; no work in this stage.
- **in OVC, UI rework**: OVC has it, and the owner's comments or the [UI guidelines research](../research/ui-guidelines-2026-11-23.md) ask for a better interface; planned in the [interface rework stage plan](../plans/ui-rework.md).
- **new scope**: neither the requirements nor a planned slice cover it; it widens the product and goes through proposal 0007 before any requirement or decision record changes.
- **out of scope**: not planned, with the reason.

## Students and groups

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Student card | A student database (store description); its fields not established from allowed sources | Display name, optional email, colour, private notes; end and restore a relationship (FR-2) | already in OVC for name, email and notes | — |
| Birthday on the card and a birthday reminder | Not established from allowed sources | No | new scope (owner, 2026-11-23: every Weekify feature except parents' access) | Proposal 0007, finance stage; widens the personal data collected, so the policy and consent texts of [proposal 0006](../../docs/proposals/0006-legal-documents-and-student-data.md) change with it |
| Phone and messenger links on the card | Not established from allowed sources | No | out of scope: OVC collects only what a feature needs (AGENTS.md, Security); no OVC feature uses a phone number | — |
| Parents' contacts and a parents' cabinet | Not established from allowed sources | No; OVC serves adults ([proposal 0003](../../docs/proposals/0003-students-aged-14-and-over.md) is pending) | out of scope (owner, 2026-11-23) | — |
| Students who never sign in, with lessons and a balance | Yes (owner) | No: lessons need an accepted relationship | new scope (owner, 2026-11-23: allow it, as Weekify does) | Proposal 0007, finance stage; needs a decision record amending ADR-0014 and the scope rules of FR-4 |
| Adding many students by pasting a list of names | Not established from allowed sources | One card at a time | new scope, deferred with the Weekify import (owner, 2026-11-23) | Proposal 0007, deferred part |
| Groups | Not established from allowed sources | Groups with colour, chat, lessons, issued work, archive (FR-3) | already in OVC | — |

## Schedule and lessons

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Weekly schedule | A schedule shared with students (store description) and a full-week view (a store review); a week template not established | Weekly series on one or more weekdays with an end rule, kept in the tutor's wall-clock time (FR-4.2, ADR-0007) | already in OVC | — |
| Move, cancel, add a one-off lesson | Not established from allowed sources | Yes, a single lesson or this and following (FR-4.3) | already in OVC | — |
| Week and month views | A full-week view, praised in a store review; month view, load and earnings not established | Week and month, agenda on phones (FR-4.5) | already in OVC; earnings come with finances | Finance stage |
| Other events in the calendar (a webinar, time for marking) | Not established from allowed sources | No | new scope, small | Proposal 0007, finance stage, as the owner may strike it in review |
| Per-lesson plan and notes for the tutor | Lesson notes (store description); lesson plans not established | A lesson description and materials, visible to participants; no private lesson notes | new scope, small | Proposal 0007, finance stage |
| Attendance | Not established from allowed sources | Join events exist on the provider side; not recorded as attendance | new scope | Proposal 0007, finance stage (from proposal 0001) |
| Calendar export | Not established from allowed sources | Not in the first release ([product](../../docs/product.md)) | new scope, as a one-time `.ics` file in the export | Interface rework stage, export change |
| A subscribed calendar feed with a secret address | Not established from allowed sources | No | out of scope for now: a long-lived credential in a URL, which AGENTS.md allows only where a specification and ADR-0009 define it | — |

## Money

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Lesson price, per student or per lesson | Not established from allowed sources | No | new scope | Finance stage (proposal 0007, absorbing [proposal 0001](../../docs/proposals/0001-payment-ledger.md)) |
| Payments, balances, automatic debit for a held lesson | Payment tracking (store description) and each student's balance (a store review); automatic debits not established | No | new scope | Finance stage |
| Prepaid and owed totals ("deposits", "credits") | Not established from allowed sources | No | new scope | Finance stage |
| Cancellation fine | Not established from allowed sources | No | new scope | Finance stage |
| Packages of lessons | Not established from allowed sources | No | new scope (proposal 0001 already has them) | Finance stage |
| Other income and expenses, net income | Not established from allowed sources | No | new scope | Finance stage |
| Statistics: 12 metrics, forecast, month comparison | 12 key metrics (store description); which metrics not established | Homework analytics after the MVP (FR-11.2 to FR-11.4); no money statistics | new scope | Finance stage |
| A receipt picture on a payment | Not established from allowed sources | No | new scope; a new upload context | Finance stage |
| A student marks their own payment for the tutor to confirm | Not established from allowed sources | No | new scope | Finance stage |
| Low-balance and payment-received reminders | Reminders, mentioned in store reviews; their kinds not established | No | new scope | Finance stage, through OVC's channels |
| Online payment by students, fiscal receipts | Not established from allowed sources | No | out of scope: a regulated flow; proposal 0001 excludes it | — |
| Monthly financial report as a file | Not established from allowed sources | No | new scope | Finance stage adds its sheets to the export of the interface rework stage |

## Homework and materials

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Homework | Not established from allowed sources | Templates of blocks, issuing with a deadline and an answer policy, autosaved answers, submission, review and feedback (FR-6 to FR-11) | already in OVC, far beyond Weekify | — |
| Auto-checked tests | Not established from allowed sources | Single and multiple choice, short text, short number (FR-7.2) | already in OVC | — |
| Free answers checked by the tutor | Not established from allowed sources | Long text and file answers (FR-7.3), the review queue (FR-10) | already in OVC | — |
| A photo or file as the student's answer | Not established from allowed sources | `file` questions take pictures (JPEG, PNG, WebP, GIF), PDF, office documents and audio, 1 to 5 files ([files](../specs/files.md#contexts-and-limits)) | in OVC, UI rework: a plainer path on computers; a camera-first answer on phones comes with the phone design the owner postponed on 2026-11-23 | Interface rework stage; the camera with the deferred phone design |
| A file or photo attached to the task itself | Not established from allowed sources | Only through a library material block, or up to three prompt pictures | in OVC, UI rework: attach directly while writing the task (owner, 2026-11-23: a simple task path beside the builder) | Interface rework stage |
| An intuitive way to set a task | — | The builder of eight block types, then the Issue dialog | in OVC, UI rework | Interface rework stage |
| Materials library | Not established from allowed sources | Folders, materials, search (FR-6) | already in OVC | — |

## Communication and notifications

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Chat between tutor and student | Not established from allowed sources | Direct and group chats with files, edit, delete, unread, presence, typing (FR-12) | in OVC, UI rework: the familiar messenger pattern (owner, 2026-11-23: an interface like Telegram's inside OVC, no bridge) | Interface rework stage |
| Chat carried over Telegram | — | — | out of scope: message content would leave Russia ([ADR-0008](../../docs/decisions/0008-hosting-and-data-residency.md)); the owner chose the interface only | — |
| Lesson reminders | Reminders, mentioned in store reviews; their number and times not established | Email 24 hours and 1 hour before (FR-13.2); web push planned in 10.4 | already in OVC; configurable times are not planned | — |
| Morning summary of the day | Not established from allowed sources | No | new scope, small | Finance stage, with the other reminders |
| Notifications through a bot in VK or MAX | An integration with MAX (iOS version notes); a MAX or VK bot is among the Weekify features the owner listed (owner); Telegram not established | Email, in-app, web push planned | deferred: chosen by the owner on 2026-11-23 and left out for now later the same day; Telegram out of scope as above | Proposal 0007, deferred part; if taken up, it needs a decision record against ADR-0008 and a lawyer's assessment first |
| Video lessons and a whiteboard | Not established from allowed sources; the store description does not mention video lessons | BigBlueButton rooms (FR-5) | already in OVC | — |

## Other tools

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Online booking: a public link with free slots, requests to accept | Booking requests through online booking (store description); slots not established | Not in the first release ([product](../../docs/product.md)) | new scope (owner, 2026-11-23) | Booking stage: a new public page and a new trust boundary |
| Task tracker for the tutor | A task tracker (iOS version notes); its layout not established | No | new scope (owner, 2026-11-23) | Task tracker stage |
| Link shortener with QR codes | Not established from allowed sources | No | out of scope: unrelated to tutoring, and a redirect service is an abuse surface; the owner may raise it in review | — |
| Sign-in through VK, Telegram or MAX | Not established from allowed sources | Email and password | out of scope: another identity provider and its personal data | — |
| Session list, sign out everywhere | Session management in the mobile app (iOS version notes) | Sign out of all devices (FR-1.4) | already in OVC | — |
| Mobile apps | iOS and RuStore (store listings) | Phone layouts (10.3), installable web app (10.4); store apps after the MVP | already planned | — |

## Data portability

| Feature | Weekify | OVC today | Verdict | Where |
|---|---|---|---|---|
| Export of the user's data as files | Not established from allowed sources | No | new scope (owner, 2026-11-23: one ZIP with XLSX tables, an `.ics` calendar, the files and a machine-readable JSON copy) | Interface rework stage |
| Import of a Weekify user's data | An export, a file import or a public API is not established from allowed sources | — | deferred (owner, 2026-11-23: drop the idea for now) | Proposal 0007, deferred part, with a trigger |
| Import from a spreadsheet | Not established from allowed sources | No | deferred with the Weekify import | Proposal 0007, deferred part |

## What OVC has that Weekify's allowed sources do not show

Video lessons with a whiteboard and presentation, direct and group chats, the whole homework cycle with automatic and tutor checking, corrected files and feedback, a materials library, students who study with several tutors in one account, email notifications with one-click unsubscribe, two interface languages, and an operator command-line tool. Weekify's strength is the money side and the "students who never sign in" model; proposal 0007 brings both.

## Legal notes for the new scope

- **Export.** A tutor's export holds what the tutor already sees about their students, a student's export holds the student's own work. With OVC as the only operator ([proposal 0006](../../docs/proposals/0006-legal-documents-and-student-data.md), decision 2), a tutor's download of student data is a use of data the tutor already has access to, but the file then leaves OVC's protection; the user agreement should say the tutor is responsible for the files they download `[verify with a lawyer]`. A student's export supports their right of access under article 14 of 152-FZ, but does not by itself answer such a request, because private tutor notes are not in it ([legal gaps](legal-gaps-2026-11-22.md)).
- **Students without an account.** Their data rests on the same basis as the name and email a tutor enters before an invitation: the legitimate interests of item 7 of part 1 of article 6, supported by the tutor's warranty (proposal 0006, decision 3), but held indefinitely rather than until an invitation expires, and with lesson and money records added; this is a new question for the lawyer `[verify]`.
- **Birthday.** A new category of a student's personal data; the policy and consent texts list it.
- **Weekify import.** Deferred. Any later import from a file the user obtained lawfully, for example from Weekify's support, is the user's own action; automated reading of Weekify's service is not planned, because OVC would handle the user's Weekify session.
- **MAX or VK bot, deferred.** If taken up, a new recipient of personal data (at least a messenger account identifier and the notification text); Russian services, but a new processor or an independent operator, so it needs the lawyer and a decision record before it is built.
