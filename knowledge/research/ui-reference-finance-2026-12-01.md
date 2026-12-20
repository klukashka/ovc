# Finance screens: reference study, checked 2026-12-01

Status: agent research, checked 2026-12-01 from public sources; decides nothing. Product behavior is volatile; a task plan citing this study more than a month later rechecks the facts it relies on. Supplies the reference study that the AGENTS.md UI work rule requires for F3, F5, F7, F8, F9 and F10 of the [finance stage plan](../plans/fin.md#7-changes-in-order), as row F1b and its [task plan](../plans/fin-f1b-reference-study.md) define it. "FP" marks a first-party source (the product's own help centre, guide or product page), "TP" a third-party one, and "secondhand" a fact read only through a search result summary, never on the page itself. Numbers refer to the source list at the end.

## Scope and OVC baseline

D- and Q-labels in this study refer to the [finance stage plan](../plans/fin.md), and F-labels to its changes in order (section 7).

The study covers the nine screens of the task plan: the student card's finance section, the tutor's money and attendance dialogs, the tutor's Finances page, the student's balance per tutor, the student's payment mark with the tutor's confirm and reject, the monthly report with other income and expenses, reminder settings, a lesson's private notes and plan, and a card without an account in scheduling. For each it asks where the money facts sit, how an amount is entered and confirmed, how a balance is worded, and who sees what.

Every site's `robots.txt` was read before any page was fetched [39]. No account, trial or sign-in was used. No Weekify page was fetched; Weekify facts come only from the two repository files [37, 38]. Searches used generic product and feature words only [40].

Products read first-party: TutorCruncher, TutorBird, My Music Staff, Wise (the tutoring platform at `wise.live`), Fresha and Zoho Invoice (the small-business invoicing tool), plus Teachworks' billing product page. TutorBird and My Music Staff are sister products whose getting-started guides share the same text [14, 17]; they are named separately below but count as one independent design wherever the count matters.

OVC today, on `main` at `daee0040`:

- **Student card** (`frontend/src/features/students/StudentCardPage.tsx`, `cardTexts.en.ts`): Overview and Lessons sections, tiles for the next lesson, assignments and groups, the name and email details, and a tutor-only Notes field ("Only you see this."). No price, balance or money entry exists.
- **Schedule** (`frontend/src/features/schedule/AudiencePicker.tsx`): the one-to-one audience list asks for `active` cards and accepts `active` or `provisional`; an `invited` card cannot hold a lesson.
- **Lesson page** (`frontend/src/features/schedule/LessonPage.tsx`): no notes or plan field.
- **Settings → Optional emails** (`frontend/src/features/settings/emailSettingsTexts.en.ts`): one switch per group (lesson reminders, lesson changes, assignments, checked work, submitted work, unread messages); no money group.
- The tutor's Finances page, the student's balance, the payment and mark dialogs, attendance marks and the monthly report do not exist.

## 1. The student card's finance section (F5; D6, D7)

Products compared: TutorCruncher, TutorBird and My Music Staff, Fresha, Wise, Weekify (files only).

- **TutorCruncher:** a client's money lives on an Accounting tab of the client profile, which shows two balances side by side: an available balance (payments minus completed lessons and ad hoc charges) and an invoice balance (payments and positive adjustments minus invoices) [1, 2]. Unallocated credit appears as a third figure when present [2]. The tab carries "Manual adjustment" and "View full history", which produces PDF statements of either balance [3, 5].
- **TutorBird and My Music Staff:** each family has one account with itemised transactions and a running balance; calendar-generated charges carry an icon that sets them apart from manual charges, and the guide advises against adding lesson charges by hand [14, 17]. A "Balance Remaining" line at the top shows the balance as of a date the teacher can change, to look back or preview coming charges [14, 17].
- **Fresha:** the client profile's overview shows the wallet balance, and a Wallet tab breaks it into available balance, gift cards, upfront payments, the saved card and rewards [30].
- **Wise:** an admin opens a learner's billing plan ("Manage Billing Plan"), which shows collected, remaining and overdue totals and the plan's invoices, each of which can be edited, deleted or marked paid [20].
- **Weekify:** its store text names payment tracking, and a store review mentions each student's balance; the layout is not established from allowed sources ([weekify-2026-11-23.md](weekify-2026-11-23.md), feature table, "Payments and balances").

Where they agree: the balance is the headline of a money area on the client's own record, with the history one step away and the actions that change it next to it. Automatic lesson charges are visually distinct from manual ones.

What OVC adopts or questions:

- A finance section on the card with the relationship's total as the headline and the latest entries below supports D6 (the tutor sees each ledger's balance and the relationship's total).
- Marking automatic lesson charges apart from corrections, as TutorBird does [14], supports D6's entry kinds (`charge` versus `correction`) and D7's copied price.
- TutorCruncher's two balances [2] differ from OVC's single signed sum per ledger (D6); OVC has no invoices, so one balance per ledger is enough. Several tutor-only ledgers on one card (D6 hand-overs) have no counterpart in any product read.

## 2. The tutor's dialogs: payment, fine, correction, carry-over, attendance (F5; D6, D8, D10)

Products compared: TutorCruncher, Zoho Invoice, Fresha, TutorBird and My Music Staff, Wise.

- **Payment, TutorCruncher:** the "Balance Adjustment" window has a description, a method, an amount and a "send receipt" check box; a deduction uses the method "Balance Correction" with a negative amount, and only admins with accounting edit rights see the button [3]. Each balance update is logged with its type, method and the admin who made it (secondhand [40]).
- **Payment, Zoho Invoice:** "Record Payment" holds the amount, bank charges, a tax-deducted check box, the payment date, a payment mode list, an optional reference, optional notes, an optional attachment and a check box that sends a thank-you email [33].
- **Fine, Fresha:** cancelling an appointment opens a confirmation with a late-cancellation fee check box, an amount capped by the payment policy, a cancellation reason from a list, and a choice to notify the client, which is always sent when a fee is charged [28, 29]. A no-show fee cannot be reversed once charged [28].
- **Fine, TutorCruncher:** a whole lesson can be set to "Cancelled but Chargeable" from a menu beside Cancel [8]; a cancelled lesson is excluded from invoices [7].
- **Attendance, TutorCruncher:** three buttons per student on the lesson: attended and chargeable, did not attend and not chargeable, did not attend but chargeable [8]. A completed lesson is charged; a lesson past its time waits as "Awaiting Confirmation" until someone completes or cancels it [7].
- **Attendance, TutorBird and My Music Staff:** a status first, then a billing option; "Unrecorded" is the default and is billable; the other statuses are present, absent with notice (not billed), absent and billable, and teacher absent (billed with a make-up credit, or not billed) [14, 17]. In a group, exceptions are marked first and the rest set to present in bulk [14, 17]; the newer screen offers one-click statuses and bulk attendance for a day [16].
- **Attendance, Wise:** presence is recorded from who joined the live session, a "Mark Present" box overrides it, and the sessions consumed per student are set separately from the status, so a no-show may still consume a credit or be waived [24, 25].
- **Carry-over between ledgers:** no product read has one.

Where they agree: one compact dialog per money action with an amount, a date and a free-text note; attendance as a small fixed set of per-student marks where the billing effect is explicit in the mark's name; cancellation fees capped and tied to a reason.

What OVC adopts or questions:

- Payment dialog with amount, date and note supports D5 and D6; the receipt attachment of Zoho [33] supports D13's tutor receipt on a payment.
- Per-participant marks named by their billing effect (TutorCruncher [8], TutorBird [14]) support D8's `present`, `absent_free`, `absent_charged` and `not_held`; the label should say whether the mark charges.
- Charging held lessons by default, as TutorBird's billable "Unrecorded" does [14], supports D8 (Q1 A); TutorCruncher instead waits for a person to complete the lesson [7].
- Fresha's fee with a reason list and an amount limit [28] supports D10's fine with a fixed reason, defaulting to the lesson's price.
- D3's carry-over and D6's reversal have no product counterpart; their dialogs rest on OVC's own specification.

## 3. The tutor's Finances page (F5; D6)

Products compared: TutorCruncher, Wise, Zoho Invoice, Teachworks.

- **TutorCruncher:** "Client Balances" lists every client with both balances; filter chips select live clients and a minimum or maximum for either balance; Export downloads the filtered list as CSV; there is no dedicated debtors filter [4].
- **Wise:** the Finance tab has Overview, Learners, Invoices and Transactions tabs; Learners shows one row per billing plan with fees due, due date and last payment, under summary counts of overdue and due fees; Invoices and Transactions filter by this week, this month, the last 90 days or a custom range [20].
- **Zoho Invoice:** the dashboard splits receivables into current and overdue, each opening an ageing report [35].
- **Teachworks:** its billing page promises a quick view of customer balances or a full list of a customer's transactions [13].

Where they agree: one list of every client with the balance as a column, a summary of what is overdue above it, and filters rather than a fixed debtors-first order.

What OVC adopts or questions: a list of every student with the relationship's total supports D6. Whether debtors come first by sort or through a filter is open (see Questions); TutorCruncher's range filter [4] and Wise's overdue count [20] are the two patterns found.

## 4. The student's balance per tutor (F7; D12)

Products compared: TutorBird and My Music Staff, Wise, TutorCruncher, Weekify (files only).

- **TutorBird and My Music Staff:** a parent login (or an adult student) sees "Account & Invoices" with the transaction and invoice history and can pay online there; a child's student login shows no billing [15]. The balance line reads "Balance Remaining" [14, 17], and a label "Balance Owing" is used when money is due (secondhand [40]).
- **Wise:** a student finds fees under a Fees item showing what is paid and what is due per course [21]; a parent sees "Fees Pending" as the outstanding total and one table of billing plans with amount and due date or status [22]. The institute decides whether fees are shown at all [22].
- **TutorCruncher:** the client's own view of the balance is not described on the pages read; the client receives a low-balance email if enabled [6].
- **Weekify:** the student cabinet's balance, its wording, period filters and histories are not established from allowed sources ([weekify-student-money-2026-11-30.md](weekify-student-money-2026-11-30.md), "Not established from allowed sources").

Fewer than three independent designs were read first-party: TutorBird and My Music Staff share one design, and Wise is the second.

Where they agree: the payer sees a balance headline above a history; the balance carries a word that says which way it points ("Remaining", "Owing", "Pending").

What OVC adopts or questions: the headline balance above payment and charge histories supports D12. D12's signed balance without debt wording differs from every product read, which word the direction instead (see Questions). Wise's 90-day and custom range [20] supports D12's 30, 60 or 90 days or a chosen range; TutorBird's balance-as-of-date [14] is a different way to look back.

## 5. The student's payment mark and the tutor's confirm and reject (F7; D12, D13)

Products compared: Wise, Zoho Invoice, TutorCruncher.

- **Wise:** an admin marks an invoice as paid for money collected outside Wise, and transactions are tagged online or offline [20]. Its blog says families who pay outside the platform see a "Pending" state while reminders run (secondhand [40]).
- **Zoho Invoice:** the business records an offline payment with an optional attachment [33]; the customer portal offers only online payment by "Pay Now" [33].
- **TutorCruncher:** a credit request is settled by paying through the card processor or by an admin's "Mark as Paid" (secondhand [40]).
- School fee portals outside the candidate list let a payer upload a proof of payment that stays pending until staff approve it (secondhand [40]); none was read first-party.

No product read first-party lets the payer report an offline payment, attach a receipt or see a rejection. Every first-party flow has the business record or mark the payment itself.

What OVC adopts or questions: the tutor's confirm, which writes the payment, matches the products' admin-side "mark as paid" [20] and supports D12. The student's mark, its receipt picture (D13), the pending state and the visible rejected state rest on OVC's own design and the owner's description of the tutor CRM the owner named, with no first-party product precedent here (see Questions).

## 6. The monthly report, other income and expenses (F8; D11, D14)

Products compared: TutorCruncher, My Music Staff, Zoho Invoice, Wise.

- **TutorCruncher:** "Income Over Time" is a bar chart of revenue over a chosen range at a chosen interval, exportable as CSV [9]; "Income Breakdown" splits income by client, tutor, subject and more, dates income by invoice date or by lesson date, and has no forecast or period comparison [10]. Revenue counts on an accrual basis [9].
- **My Music Staff:** expenses and other revenue are recorded beside the teaching revenue it already holds, with a receipt picture on an entry; reports include Income & Expenses and Billable Hours, as PDF or spreadsheet [19]. An attendance summary and receipt images in the export are mentioned (secondhand [40]).
- **Zoho Invoice:** an expense has a date, a category, an amount, an optional customer and an attached receipt picture [34]; the dashboard shows sales, receipts, receivables and expenses with a pie chart of expense categories [35]; it has no profit and loss report [36].
- **Wise:** the Finance overview charts collected against pending fees with month-by-month tables [20].

Where they agree: earned and received are separate figures; expenses carry a category and an optional receipt picture; reports are filtered by date range and exported.

What OVC adopts or questions: separate earned and received figures (TutorCruncher's two dating bases [10]) support D11; an expense with amount, date, category and receipt [34, 19] supports D14. No product read documents a forecast from scheduled lessons, a previous-month comparison or held-lesson load; those parts of D11 have no precedent here.

## 7. Reminder settings (F9; D15)

Products compared: TutorCruncher, My Music Staff, Wise, Fresha.

- **TutorCruncher:** a low-balance email to the client below a threshold, and a separate low-balance alert to the client's manager with its own threshold, both switched on in accounting settings; a client gets the email only if low-balance reminders are on in the client's own notification settings [6]. A setting can also stop lessons that would take the balance below zero [6].
- **My Music Staff:** invoices can be emailed as soon as they are created, the studio gets a summary four days before invoices go out, and lesson reminders go by email and text with a chosen lead time [18]. Overdue invoice reminders are switched on in studio settings (secondhand [40]).
- **Wise:** global switches for email and WhatsApp and per-group preferences; the pages read name no money reminders [26, 27].
- **Fresha:** a cancellation lets the business choose to notify the client, and a charged fee always notifies [28, 29].

Where they agree: money reminders are opt-in switches; the business sets the threshold; the payer can turn the reminder off.

What OVC adopts or questions: separate tutor and student low-balance crossings with one threshold per relationship (TutorCruncher [6]) support D9 and D15; the student's switch in their own settings supports D15's preference groups. TutorCruncher's negative-balance block [6] has no OVC counterpart.

## 8. A lesson's private notes and plan field (F10; D16)

Products compared: TutorBird, Wise, Fresha.

- **TutorBird:** taking attendance opens notes for the student, separate notes for the parent and private notes for the teacher; students and parents see recent notes on their home page and the full history [15, 16].
- **Wise:** a session's private note is visible only to admins and instructors, usually written before the session; a learner's profile has a separate private note that spans all sessions [23].
- **Fresha:** appointment notes are private to the team, kept per appointment in its records with the date and the author, and can be edited or deleted [32].

Where they agree: a per-session note that only the business sees, separate from a note on the client's record.

What OVC adopts or questions: one tutor-only "notes and plan" field per lesson beside the card's existing Notes supports D16 and matches Wise's split [23]. TutorBird's student- and parent-facing notes [15] are outside D16.

## 9. A card without an account in scheduling (F3; D1, D2)

Products compared: TutorCruncher, Fresha.

- **TutorCruncher:** a client is created by an admin; the welcome email with a password link goes out only if client login is enabled, an email was entered and the welcome email is enabled; it expires after three days and can be resent until the client logs in [11]. Without login details, only admins edit the profile (secondhand [40]).
- **Fresha:** an appointment takes an existing client, a new client created inline, or no client as a walk-in; the client is notified according to the notification settings [31].
- **TutorBird and My Music Staff:** student and parent logins are separate from the student record that the calendar bills [14, 15]; whether a student may be scheduled without a login is not stated.

Fewer than three products were read first-party on this screen.

What OVC adopts or questions: scheduling for a record that has no login and receives no email supports D1. How the calendar marks such a lesson is not documented by either product; D1's neutral tutor-side colour rests on OVC's own design.

## Questions for the task plans

These findings might change a `fin.md` decision; none is decided here.

- **Balance wording (F7, D12).** Every product read words the balance's direction ("Balance Remaining", "Fees Pending"; "Balance Owing" secondhand) [14, 22]; D12 shows a bare signed amount. Does the F7 plan need a label or explanation beside the sign, and how is a minus sign read by screen readers?
- **Student payment mark (F7, D12, D13).** No product read first-party lets a payer report an offline payment or see a rejection. Should the F7 plan treat the mark dialog and its states as new design work needing extra rendered review?
- **Waiting for confirmation (F4, F5, D8).** TutorCruncher holds a past lesson in "Awaiting Confirmation" until a person completes it [7], while TutorBird bills "Unrecorded" by default [14]. Does D8's automatic charge at `ended` need a visible "charged automatically" cue on the card?
- **Chargeable absence versus fine (F5, D8, D10).** Products express a charged absence or late cancellation as an attendance mark or lesson status [8, 14], not as a separate fine kind; Fresha's fee cannot be reversed [28]. Does the F5 plan show `absent_charged` and `fine` so that a tutor cannot charge both for one lesson by mistake?
- **Debtors on the Finances page (F5, D6).** No product read sorts debtors first; TutorCruncher filters by balance range [4] and Wise counts overdue fees [20]. Sort, filter or both?
- **Report dating (F8, D11).** TutorCruncher dates income by invoice or by lesson date [10]. In which month does a reversal or a late mark change count in D11's report?
- **Forecast and comparison (F8, D11).** No product read documents a forecast or a previous-month comparison. Keep them, or keep them simpler?
- **Payment receipt email (F9, D15).** TutorCruncher and Zoho offer a per-payment receipt or thank-you email check box [3, 33]; D15 (Q6c A) sends none. Recorded as an observation for the owner's earlier decision.
- **Negative-balance block (F4, D9).** TutorCruncher can stop lessons that would push a balance below zero [6]; `fin.md` has no such rule. Out of scope unless the owner asks.

## Not checked

- **Teachworks help centre** on `intercom.help`: its `robots.txt` disallows the pattern `/[helpCenterIdentifier]/`, read as covering each help centre's own path, so no Teachworks help article was fetched; Teachworks facts beyond its billing page [13] are not used.
- **TutorBird's separate guide site** `gettingstarted.tutorbird.com`: its `robots.txt` answered with a server error, so nothing there was fetched.
- **Wise's developer documentation** on `wise-app.gitbook.io`: its `robots.txt` redirected to a sign-in host and could not be read, so nothing there was fetched.
- **Weekify**: no page fetched, by rule; every Weekify fact comes from the two repository files [37, 38].
- **Older TutorCruncher article addresses** found by search returned 404; their current replacements were read instead.
- **A school portal's offline payment request page** found by search returned 404; school portals appear only as secondhand.
- No page skipped for rendering only through scripts was relied on; Fresha's client list filters and Wise's student-side payment states were not documented on the pages read.

## Sources

1. TutorCruncher — Client Balance — <https://help.tutorcruncher.com/en/articles/14182820-client-balance> — FP — checked 2026-12-01.
2. TutorCruncher — Invoice vs Available Balance — <https://help.tutorcruncher.com/en/articles/14183187-invoice-vs-available-balance> — FP — checked 2026-12-01.
3. TutorCruncher — Adjusting a Client's Balance — <https://help.tutorcruncher.com/en/articles/14182911-adjusting-a-client-s-balance> — FP — checked 2026-12-01.
4. TutorCruncher — Viewing All Client Balances — <https://help.tutorcruncher.com/en/articles/14183185-viewing-all-client-balances> — FP — checked 2026-12-01.
5. TutorCruncher — Viewing and Generating Balance Statements — <https://help.tutorcruncher.com/en/articles/14183186-viewing-and-generating-balance-statements> — FP — checked 2026-12-01.
6. TutorCruncher — Preventing Negative Balances — <https://help.tutorcruncher.com/en/articles/14183190-preventing-negative-balances> — FP — checked 2026-12-01.
7. TutorCruncher — Lesson Statuses — <https://help.tutorcruncher.com/en/articles/14183043-lesson-statuses> — FP — checked 2026-12-01.
8. TutorCruncher — Marking Lesson Attendance — <https://help.tutorcruncher.com/en/articles/14183041-marking-lesson-attendance> — FP — checked 2026-12-01.
9. TutorCruncher — Income Over Time — <https://help.tutorcruncher.com/en/articles/14183066-income-over-time> — FP — checked 2026-12-01.
10. TutorCruncher — Income Breakdown — <https://help.tutorcruncher.com/en/articles/14183067-income-breakdown> — FP — checked 2026-12-01.
11. TutorCruncher — Creating Clients — <https://help.tutorcruncher.com/en/articles/14182892-creating-clients> — FP — checked 2026-12-01.
12. TutorCruncher — Balances collection index — <https://help.tutorcruncher.com/en/collections/19143451-balances> — FP — checked 2026-12-01 — used only to find articles 1 to 6.
13. Teachworks — Billing features — <https://www.teachworks.com/features/billing> — FP — checked 2026-12-01.
14. TutorBird — Getting Started Guide, The Basics — <https://www.tutorbird.com/?p=65027> — FP — checked 2026-12-01.
15. TutorBird — Getting Started Guide, The Next Level — <https://www.tutorbird.com/?p=68416> — FP — checked 2026-12-01.
16. TutorBird — New attendance experience announcement — <https://www.tutorbird.com/?p=70970> — FP — checked 2026-12-01 — posted 2024-10-23, updated 2025-01-02.
17. My Music Staff — Getting Started Guide, The Basics — <https://www.mymusicstaff.com/?p=65027> — FP — checked 2026-12-01 — same text as [14].
18. My Music Staff — Getting Started Guide, Automate It — <https://www.mymusicstaff.com/?p=68092> — FP — checked 2026-12-01.
19. My Music Staff — Business features — <https://mymusicstaff.com/business-features> — FP — checked 2026-12-01.
20. Wise — The Finance tab — <https://www.wise.live/knowledgebase/admin/9-billing-credits-payouts/the-finance-tab-institute-wide-money-view.html> — FP — checked 2026-12-01.
21. Wise — Checking fees (student) — <https://www.wise.live/knowledgebase/student/6-fees-and-account-balance/6-1-checking-fees.html> — FP — checked 2026-12-01.
22. Wise — Your fees overview (parent) — <https://www.wise.live/knowledgebase/parent/4-fees-and-payments/your-fees-overview.html> — FP — checked 2026-12-01.
23. Wise — Private session notes — <https://www.wise.live/knowledgebase/tutor/2-running-a-live-session/2-4-private-session-notes.html> — FP — checked 2026-12-01.
24. Wise — How attendance is tracked — <https://www.wise.live/knowledgebase/tutor/3-after-the-session/3-3-how-attendance-is-tracked.html> — FP — checked 2026-12-01.
25. Wise — Session status vs consumed — <https://www.wise.live/knowledgebase/tutor/3-after-the-session/3-2-session-status-vs-consumed.html> — FP — checked 2026-12-01.
26. Wise — Manage notifications — <https://www.wise.live/knowledgebase/admin/14-settings-master-reference/manage-notifications.html> — FP — checked 2026-12-01.
27. Wise — Email and WhatsApp notifications — <https://www.wise.live/knowledgebase/admin/11-notifications-and-messaging/email-whatsapp-notifications.html> — FP — checked 2026-12-01.
28. Fresha — Charge no-show and cancellation fees — <https://www.fresha.com/help-center/knowledge-base/payments/617-charge-no-show-and-cancellation-fees> — FP — checked 2026-12-01.
29. Fresha — Cancel appointments — <https://www.fresha.com/help-center/knowledge-base/calendar/286-cancel-appointments> — FP — checked 2026-12-01 — the reason list is not on the page.
30. Fresha — Manage client wallets — <https://www.fresha.com/help-center/knowledge-base/clients/206-manage-client-wallets-1> — FP — checked 2026-12-01.
31. Fresha — Create single appointments — <https://www.fresha.com/help-center/knowledge-base/calendar/25-create-appointments-1> — FP — checked 2026-12-01.
32. Fresha — Update appointments — <https://www.fresha.com/help-center/knowledge-base/calendar/575-update-appointments> — FP — checked 2026-12-01.
33. Zoho Invoice — Payments received — <https://www.zoho.com/us/invoice/help/invoice/payments-received.html> — FP — checked 2026-12-01.
34. Zoho Invoice — Expenses — <https://www.zoho.com/us/invoice/help/expense/expenses.html> — FP — checked 2026-12-01.
35. Zoho Invoice — Dashboard — <https://www.zoho.com/us/invoice/help/dashboard/> — FP — checked 2026-12-01.
36. Zoho Invoice — Profit and loss report — <https://www.zoho.com/us/invoice/kb/reports/profit-and-loss.html> — FP — checked 2026-12-01.
37. [Weekify research of 2026-11-23](weekify-2026-11-23.md) — repository record — read 2026-12-01; its own facts keep their check dates.
38. [Weekify: what a student sees about money](weekify-student-money-2026-11-30.md) — repository record — read 2026-12-01; its own facts keep their check dates.
39. `robots.txt` of `help.tutorcruncher.com`, `intercom.help`, `teachworks.com`, `www.tutorbird.com`, `gettingstarted.tutorbird.com`, `www.mymusicstaff.com`, `www.wise.live`, `wise-app.gitbook.io`, `www.fresha.com`, `www.zoho.com`, `creativeitem.com` and `info.edusuite.asia` — FP — checked 2026-12-01; `www.wise.live/knowledgebase/sitemap.xml` was read to find the Wise articles.
40. Web searches with generic product and feature words (balances, payments, attendance, notes, reports, reminders, offline payment proof) — secondhand search summaries — checked 2026-12-01; every fact marked secondhand comes from them.

## F7 addendum, checked 2026-12-20

First-party public pages checked after reading each host's robots.txt, without an account. These observations describe the interfaces on the date of review. The [F7 plan](../plans/fin-f7-ledger-student-ui.md) retains layout A.

### Reporting an external payment

- [Splitz, Settle Up](https://trysplitz.com/help/fewest-payments/) separates the external payment from the payer's report and asks the recipient to confirm the latter. Keep the tutor's name visible when reporting and leave bank transfer controls outside OVC.
- [Infask, manual transfer](https://infask.com/help/manual-payment-proof) combines evidence upload with an explicit declaration by the payer. The resulting order waits for review. Give the student a visible pending state and make the receipt optional because the tutor can verify a transfer independently.
- [BracketIQ, installment proof](https://bracket-iq.com/help/payment-plans-and-proof) distinguishes the amount due from a submitted receipt. The host accepts the evidence before credit is applied. In OVC a pending mark leaves the signed balance unchanged. Show a rejection reason alongside the mark and avoid suggesting another transfer.

### Student balance

[Stetson University, student dashboard guide](https://www.stetson.edu/administration/bursar/media/student-dashboard-guide.pdf) adds a third independent design to section 4. The student chooses a term and can expand its account detail to inspect transactions and balances. Keep a period selector and the balance above the details. Private lessons span terms, so use rolling ranges or explicit dates and keep the overall balance independent of the selected history.
