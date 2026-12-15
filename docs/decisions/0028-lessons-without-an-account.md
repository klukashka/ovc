# ADR-0028: Lessons and balances on student cards without an account

- Status: accepted, 2026-12-15
- Reviewed: decided by the project owner on 2026-12-01 with the [finance stage plan](../../knowledge/plans/fin.md), wording pending owner review
- Deciders: project owner
- Amends: [ADR-0014](0014-students-join-through-their-tutor.md) on what a provisional student sees and [ADR-0024](0024-legal-documents-and-student-data.md) item 8 on moving future lessons and ledgers at merge and discard
- Related: FR-2, FR-4, FR-19, [ADR-0029](0029-finance-ledger.md), [threat model](../threat-model.md) T-7, T-23, T-34, T-44, T-53

## Context

Tutors teach students who may never register. They need to schedule lessons and keep balances before they send an invitation. A forwarded invitation or an error in an email address could give someone else access to an earlier student's work or financial history. Confirming an email proves control of that address alone.

## Decision

1. From F2, a tutor may schedule one-to-one lessons and series on an `invited` card. Group membership still requires an active relationship. The tutor keeps their reminders and access to the room. No email, room access, chat or notification reaches a student through that card. It has no audience account, freezes an empty roster and keeps its null student colour. The tutor's calendar uses a neutral colour.
2. From F2a, this narrows ADR-0014's partial supersession of [ADR-0005](0005-tutor-centric-domain.md). A `provisional` relationship stays in scope but grants no student access to relationship content. Existing history rights on `ended` links, including reading past work, remain unchanged. Student finance access requires an `active` link. Unverified students retain Home with the confirmation banner, My tutors, Stop studying and Settings. They receive no lessons, materials, homework, direct chat or ledger content, through new download grants, frames, mail or updates. Download addresses signed before F2a may remain usable for their remaining lifetime of at most ten minutes after rollout. Shared lists omit that content. Protected identifier routes reject an unverified student with `403 email_not_verified` before resolving the identifier. The account check leaves the shared routes available to unconfirmed tutors under their existing rules.
3. Suspend direct chat membership at linking and migrate existing provisional memberships. Reclaim preserves suspension and the provisional sequence boundary. Confirmation lifts suspension under the channel lock, preserving the last read position and the shared read position and advancing the digest position to the last message. Earlier unread messages count as unread without triggering a retrospective digest.
4. Plain acceptance keeps the card and its lessons. Activation admits the student to lessons still scheduled. A lesson that already froze an empty roster stays tutor-only with its materials, including when the student confirms during a live lesson. Linked homework then discloses no lesson. A join request never merges cards. It reactivates the ended relationship with its history or links the invited card for the confirmed address.
5. When invitation acceptance merges an invited card into an existing relationship, move future one-to-one lessons and series to the kept card. On discard of a provisional link, move them to the tutor's replacement invited card, including lessons scheduled after acceptance. This applies to removal, Stop studying, unconfirmed-account cleanup, student deletion or purge and a dropped or expired reclaim. The tutor's own deletion still cancels those lessons with `provisional_removed`.
6. Split a moving series at the earliest moved occurrence date, or on the day after `materialised_until` for an open continuation with no moved occurrence without consuming the tutor's series allowance. Extend the scheduling horizon for invited cards. Past occurrences stay on their original row. Take the tutor profile lock first and follow the [account lock order](../../knowledge/specs/accounts.md). From F4, record the successor and move every attached tutor-only ledger by changing its attachment, preserving its origin and entries. Copy finance settings on removal. At merge retain the kept card's settings and preserve a differing source price on moved lessons through overrides.
7. Activation opens a shared ledger at zero unless the same relationship already has one. No earlier ledger history passes to the account. To share an earlier balance the tutor must explicitly choose a source ledger and see the linked account's display name and email. [ADR-0029](0029-finance-ledger.md) governs the expected balance, paired entries and undo.
8. Withdrawal is allowed at any balance. Erase the invited card's name, email and notes, end series and cancel future lessons with `card_withdrawn`. Past lessons of merged or withdrawn cards use `removed_student` in lesson history. The withdrawn ledger and its historical amounts use `withdrawn_student` in financial records.
9. Student purge relabels the ledger `former_student`, removes the student's marks, notes on them and uploaded receipts, clears the student's author references and retains the amounts. Tutor purge deletes that tutor's lessons, ledgers, entries, marks, receipts, income and expenses. Erase private notes on withdrawn individual cards, on lessons left behind on discarded cards after merge or replacement, and on the student’s remaining individual lessons before clearing their identity at purge. Transferred lessons retain their notes. Group notes may mention former participants. Tutor deletion retains notes until lesson purge.

## Alternatives considered

- Requiring registration to schedule a lesson prevents a tutor from recording offline teaching.
- Cancelling future lessons on every provisional discard lets an unconfirmed recipient disrupt the tutor's schedule.
- Automatically sharing the previous balance exposes a debt or credit to whoever accepts the link.

## Consequences

An unintended recipient who confirms their own address can still see upcoming lessons and subsequent shared entries. At merge, future lessons may be charged to that recipient at the invited card's price. Show the linked identity in payment and carry-over dialogs. A deliberate transfer reveals its amount without revealing earlier lessons.

The [legal outline](../../knowledge/analysis/legal-documents-outline-2026-11-23.md) tracks these questions for counsel before first deployment under ADR-0024.

- [verify] What basis covers a person's lessons and financial records if the tutor never invites them and the invitation warranty therefore cannot be relied upon?
- [verify] How should the operator handle notice under article 18 part 3 of 152-FZ for a card with no email address?

## Where it is applied

[Accounts](../../knowledge/specs/accounts.md), [schedule](../../knowledge/specs/schedule.md), [API](../../knowledge/specs/api.md), [messaging](../../knowledge/specs/realtime-and-video.md), [homework](../../knowledge/specs/homework.md), [finance](../../knowledge/specs/finance.md) and the [F2 decisions](../../knowledge/plans/fin-f2-cards-without-account-lessons.md#owner-decisions).
