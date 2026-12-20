# Task plan: F7, the student's balance and payment marks, and the tutor's confirm and reject

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions. Each part is implemented as its own change when the finance stage reaches it.

Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo").

**Dependencies:**

- F6b, approved as F6a then F6b in [F6's plan](fin-f6-ledger-student-view.md#owner-decisions);
- F5a, whose money formatter, `MoneyField`, dialog key lifecycle and focus table F7 reuses, approved in [F5's plan](fin-f5-ledger-tutor-ui.md#owner-decisions);
- F1b's reference study.

Every line reference is rechecked on the `main` the branch is cut from. Statements this change adds to `docs/` stay pending owner review.

- **Plan rows:** F7a and F7b of the [finance stage plan](fin.md#7-changes-in-order). The trigger is met: uploads in a new flow, and mark notes rendered to the tutor (T-14).
- **Acceptance:** `fin.md` criterion 6 asks for Playwright focus tests (`toBeFocused`) and a rendered-screen review.
- **Reference study:** [`ui-reference-finance-2026-12-01.md`](../research/ui-reference-finance-2026-12-01.md), screens 4 and 5 and its questions on balance wording and the student's payment mark. The [addendum of 2026-12-20](../research/ui-reference-finance-2026-12-01.md#f7-addendum-checked-2026-12-20) supplements the original study for both student screens.

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The student's payments page | **A** | The tutor's name as the heading, the signed balance with the line «Минус — сумма к оплате, плюс — оплачено вперёд.», «Отметить оплату», the range control «30 дней / 60 дней / 90 дней / Период…» and the tabs «Оплаты» / «Занятия»; no merged timeline, no second column, and a page of its own rather than an expanding row on My tutors, which shows «Баланс: …» with the link «Оплаты» (D2, D4) | F7a |
| The student's mark dialog | **A** | One stacked form in F5's field order: amount, date, «Комментарий для репетитора», and «Чек» as a file button with the file name, a progress bar and «Убрать»; the refusals as field errors or the dialog's alert; no drop zone and no second step (D5) | F7a |
| The tutor's marks on the card's Finances tab | **A** | A block «Отметки ученика» above the entries: each pending mark with date, amount, the student's comment, «Чек», «Подтвердить» and «Отклонить…», and the rejected marks of 30 days under the collapsed group «Отклонённые (n)»; not a banner, not rows inside the entries list and not a separate switch (D6) | F7b |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Problem

After F6, the backend serves a student's shared ledger, payment marks with receipts, and the tutor's confirm and reject, but no page uses them.

- **The student** cannot see their balance or mark a payment.
- **The tutor** cannot see pending marks or decide them, and cannot attach their own receipt to a payment.

## Outcome

- **The student's My tutors list** shows each tutor's balance. A tutor's payments page (`/tutors/{tutor_id}/payments`) shows:
  - the balance;
  - the payments with the student's own marks, pending and rejected;
  - the lessons' charges, cancellations and fines;
  - a 30, 60 or 90-day or custom range;
  - «Отметить оплату», a dialog with date, amount, an optional note and an optional receipt picture.
- **The tutor's card Finances tab** (F5a) gains a «Отметки ученика» block with pending and recently rejected marks, «Подтвердить» and «Отклонить…», and receipt links. Payment entries gain «Прикрепить чек…» and a receipt link. The Finances page (F5b) shows how many marks wait per student.

## Facts

1. **Student navigation** (`frontend/src/app/sections.ts:37-43`, `:62-70`):
   - sections: Home, Schedule, Homework, Messages and My tutors, then Settings;
   - phone bar: Home, Schedule, Homework, Messages and More;
   - the More sheet holds My tutors;
   - `features/tutors/` holds `MyTutorsPage.tsx`, `TutorList.tsx` and `StopStudying.tsx`.
2. **Upload clients:** `features/assignment/AnswerFiles.tsx`, `features/library/upload.ts` and `features/messages/uploads.ts` start and complete upload intents against F6b's contract, with the fake upload contract tested in `lib/api/fakeUploadContract.test.ts`.
3. **F5a's pieces** (approved):
   - `formatMoney` and `parseMoney`;
   - `MoneyField`;
   - the dialog key lifecycle (F5 D4): keys held across lost answers, replaced after a definitive answer;
   - the focus table (F5 D7);
   - the tutor-only key prefix `['finance', 'tutor']`;
   - the rendering rule for T-14 (text nodes only).

   F5 Q6 A records the lost-answer and partial-failure states as known limitations proved by the server and the rendered review.
4. **F6's routes** (approved):
   - `GET /me/finance/tutors` and `GET /me/finance/tutors/{tutor_id}?from=&to=&cursor=` (active only, `404` otherwise);
   - mark create and delete;
   - `GET /finance/students/{id}/marks?state=`;
   - confirm and reject;
   - `POST /finance/entries/{id}/receipt`;
   - the `payment_mark` and `ledger_entry` download kinds, minted by `GET /api/v1/attachments/{id}?ref=…`;
   - the `payment_mark` frame.
5. **Limits** (`fin.md` D12, F6 D3, Q4 A):
   - amounts from 1 to 100,000 ₽;
   - notes and reasons of at most 500 characters;
   - 5 pending marks;
   - 10 marks a day;
   - JPEG, PNG or WebP receipts of at most 5 MB;
   - a 25 MB allowance per student and relationship counting open uploads and receipts bound to pending and rejected marks.

## Decisions

### D1. Two changes (Q3)

- **F7a `feat/ledger-student-page`:** the student's balance on My tutors, the payments page and the mark dialog.
- **F7b `feat/ledger-marks-tutor`:**
  - the tutor's marks block, confirm and reject;
  - the tutor's receipt on a payment, and receipt links;
  - the waiting count on the Finances page, adding `pending_marks` to F5b's balances route.

Each part is one branch and one commit with both reviewers and its own rendered-screen review. F7a's commit revises `fin.md` section 7. F8 and F12 then depend on F7b.

### D2. Where the student finds money (Q1)

- **My tutors.** Each tutor's row on My tutors shows «Баланс: −2 400 ₽» from `GET /me/finance/tutors`, with the link «Оплаты».
- **The payments page.** `/tutors/{tutor_id}/payments` is a lazy page under the My tutors section, so the section stays current and no navigation item is added. The entry chunk grows only by the route entry.
- **Home** gets no balance in F7.
- **Not reachable.** A relationship that is not `active` has no balance and no link: the route answers `404`, and the page shows the shared not-found state.

### D3. Balance wording for the student (Q2)

`fin.md` D12 shows the balance "as positive or negative, with no separate debt wording". Every product the study read words the direction instead (study screen 4, "Questions for the task plans").

F7 keeps D12's sign and adds one explanatory line under the headline: «Минус — сумма к оплате, плюс — оплачено вперёд.» The headline's accessible name spells the sign out («минус 2 400 рублей»), so a screen reader does not drop it, and meaning never rests on colour. The tutor's wording stays F5's.

### D4. The payments page (F7a)

- **Headline.** The tutor's display name as the page heading, then the balance, the explanatory line, and the primary action «Отметить оплату».
- **Range.** A filter row with the pressed-state choices «30 дней», «60 дней», «90 дней» and «Период…». «Период…» opens a dialog with two date fields, at most 366 days apart. The range is kept in the address (`?range=30|60|90` or `?from=&to=`), so Back undoes it. The status «Показано: {n}» follows `StudentsPage`.
- **Tabs.** «Оплаты» and «Занятия» are `RouteTabs` kept in `?tab=`.
  - **Оплаты** lists payments and the student's own marks, newest first.
    - A mark shows «Ожидает подтверждения» (info tone), «Отклонено» (danger tone) with the tutor's reason as text, or nothing once confirmed, since the payment entry then stands for it.
    - A pending mark has «Удалить отметку…», a destructive confirmation that opens on Cancel.
    - A receipt shows as «Чек», as a plain link: `<a target="_blank" rel="noopener noreferrer">` to the address minted in that response (D8a). It is shown on a pending mark and, through `ledger_entry`, on the payment a confirmed mark became. It is hidden on a rejected mark, for which the student may not mint (`fin.md` D13).
  - **Занятия** lists charges, fines, cancellations and corrections.
    - A charge shows the lesson's date, time and title, a «Группа» tag for group lessons, and the price.
    - A one-to-one absence or cancellation shows its reason.
    - A group fine shows «Штраф» with its amount only.
    - A correction shows its note only when the tutor made it visible.
    - A carry-over shows «Перенос баланса» with no ledger names.
    - A reversal shows «Отмена записи», linked to its entry.
- **Paging.** Each tab pages its entries 50 at a time with Show more. The unpaged marks of the range are merged into «Оплаты» only down to the oldest loaded entry, and the rest appear as Show more loads further pages, so the list stays in date order. Both tabs share the entry cursor. Keep Show more on an empty tab while a cursor remains, since later pages can contain matching entries.
- **Empty.** «За этот период записей нет.»
- **Live updates.** The final `queriesOf` mapping:
  - `ledger` refetches `['finance', 'tutor']` and `['finance', 'student']`;
  - `payment_mark` refetches both prefixes;
  - `relationship` refetches My tutors and `['finance', 'student']`, so an ended relationship's balance and page fall to the not-found state;
  - `lesson` refetches `['finance', 'tutor']` (F5 D6a) and `['finance', 'student']`.

  The prefixes live in the import-free `frontend/src/lib/api/financeKeys.ts`, as F5 places them, since `liveRefetch.ts` is in the entry chunk. They do not live in `finance/shared/`. The two prefixes never share a key.

### D5. The mark dialog (F7a)

- **Heading:** «Отметить оплату», with the tutor's name under it as text.
- **Fields,** in this order, as F5's payment dialog has them:
  - amount (`MoneyField`, 1 to 100,000 ₽), which takes focus first (`pages.md:684`);
  - date, today by default, not in the future;
  - «Комментарий для репетитора», optional, at most 500 characters;
  - «Чек», optional: a file button accepting `image/jpeg,image/png,image/webp`.
- **The receipt field.**
  - **Upload.** Choosing a file starts its upload intent at once, through the existing upload client pattern, with the scope `relationship` and the relationship identifier from F6's answer (D8a). The field shows the file's name as text, a progress bar, and «Убрать».
  - **«Убрать» and closing the dialog** free nothing on the server. No route deletes an upload intent, so a dropped pending receipt counts against the student's 25 MB allowance and the tutor's quota until it expires after 24 hours (`files.md:121`, `:130`). The upload API returns the same `429` for the open count, hourly rate and byte allowance. The field therefore says «Достигнут лимит загрузок или лимит 25 МБ для чеков у этого репетитора. Неотправленные файлы освободятся в течение суток.» (T-20, Risks).
  - **Refusals.** Client-side checks refuse a type outside the three and a size over 5 MB, with field errors. The server's refusals map to the same field:
    - «Можно приложить JPEG, PNG или WebP.»;
    - «Файл больше 5 МБ.»;
    - the shared upload limit message above for `429`.
  - **Pending upload.** Submitting while the upload runs waits for it, with the submit `aria-busy`.
  - **No preview.** The picture is never rendered inline: it is the student's own file, and the tutor sees it only through a download.
- **Key lifecycle.** As F5 D4: one `Idempotency-Key` per open, held across lost answers.
- **Refusals.**
  - A `409 too_many_pending` shows «У вас уже 5 отметок ждут подтверждения. Дождитесь ответа репетитора.» as the dialog's alert.
  - A `429` on creating a mark shows «Сегодня можно отметить не больше 10 оплат.».
- **Success.** The dialog closes, «Отметка отправлена репетитору.» is announced, and focus returns to «Отметить оплату».

### D6. The tutor's marks (F7b)

- **The block.** The card's Finances tab shows «Отметки ученика» above the entries whenever a mark is pending or was rejected within 30 days.
  - **A pending mark:** the date, amount, the student's comment as text, «Чек» when present, «Подтвердить», and «Отклонить…».
  - **Rejected marks:** selected by decision time over the last 30 days and listed under the collapsed group «Отклонённые (n)», with their reason.
- **«Подтвердить»** opens a confirmation dialog. It names the amount and the linked account's display name and email (`fin.md:137`, T-53), says «Оплата будет записана на баланс, который видит ученик.», and opens on Cancel. For ended relationships show suspended access instead of claiming visibility. Replace missing recipient details after account deletion with a deletion notice. Confirming writes the payment.
- **«Отклонить…»** asks for an optional reason (at most 500 characters), with the hint «Ученик увидит причину.», and focus on the reason.
- **Receipts on payments.** Owner clarification for F7b, pending owner review. Serialize attachment with reversal. Refuse a new bind after reversal with `409 conflict`. Keep an earlier receipt readable under the same access checks and allow authorized replay of its successful bind.
  - A payment entry with a receipt shows «Чек».
  - Only an unreversed payment without one has «Прикрепить чек…» in its menu, a dialog with the same file field as D5 (F6 D6).
  - F5a's payment dialog gains the same optional «Чек» field, which makes saving a two-write flow:
    1. **The payment** is written under its own key, as F5 D4 defines.
    2. **The bind.** Only after the payment's answer, or its replay after «Повторить», gives the entry identifier, `POST /finance/entries/{id}/receipt` binds the receipt under a second key. The bind key is not held: a failed bind closes the dialog (step 4), and a retry goes through «Прикрепить чек…» with a new key. A bind that did commit then answers `409`, and the refetch shows «Чек».
    3. **Scope.** The upload's `relationship` scope must equal the relationship the entry's ledger is attached to (F6 D6). That relationship is always the card's own: F4 refuses with `404` a payment on a tutor-only ledger attached elsewhere (F4 D10), and F4 D5 attaches a handed-over ledger to the kept relationship.
    4. **When the bind fails.** The dialog closes with a notice focused, so the payment is never written twice.
       - After a definitive refusal (a `409` second receipt, a `404` expired upload, or a quota refusal), the notice reads «Оплата записана, чек не прикреплён.».
       - After a lost bind answer, the bind may have committed, so the notice reads «Оплата записана. Чек мог не прикрепиться — проверьте запись.».
       - The tab refetches, and the entry's menu keeps «Прикрепить чек…» while it has no receipt.
- **Finances page.** F5b's balances route gains `pending_marks` per student row, scoped like the rest of the row. It counts the pending marks of every relationship the row stands for, including ended relationships, whose marks stay decidable (F6 Q2 A). A card without an account has no marks, so its count is 0. The page shows «Ждут подтверждения: 2» on the row. F7b adds the field to `api.md`.

### D6a. Response fields F7 needs (an amendment to the approved F6b and F5a, Q5)

F6's and F5's approved answers do not yet name receipt fields, and F7 needs them. This changes two approved plans and adds per-response minting of `inline` addresses, which meets the security trigger (T-27, T-35). It therefore needs the owner's approval (Q5).

Once approved, it is recorded in F6's and F5's plans as a later decision affecting them. Where it lands:

- **The plan's own part:** each part of the amendment lands in the commit of its own plan, F6b's fields in F6b and F5a's in F5a, if that change has not merged yet.
- **A part whose change has already merged:** it lands in F7a's conditional backend part, also when only one of the two has merged, with:
  - `backend-checks`;
  - the backend schemas;
  - `api.md`;
  - the list-response clause of `files.md:233`;
  - the threat-model rows;
  - F7a's security-profile reviewer covering the minting.

The fields:

- **The student's read.** `GET /me/finance/tutors/{tutor_id}` returns `relationship_id`.
  - **Pending marks.** Each pending mark carries `receipt: {attachment_id, address, expires_at} | null`.
  - **Payment entries.** Each `payment` entry on the shared ledger carries the same field.
  - **Confirmed and rejected marks** carry `receipt: null`. A confirmed mark's receipt shows on its payment entry; a rejected mark's may not be minted.
  - **Bound.** Marks stay unpaged, as F6 D2 has them. Only pending marks (at most 5, F6 D3) and payment entries (at most 50 a page) carry an address, so one answer mints at most 55.
- **The tutor's answers.** F6's tutor marks list, and F5a's `GET /finance/students/{id}/entries` (`fin-f5:181`), carry the same field on pending marks and payment entries.
- **The addresses.**
  - Each `address` is minted per response with the `inline` disposition, in a `no-store` answer, as the list pattern of `files.md:233` does.
  - It is served under the file route's sandbox content security policy.
  - The client refetches the list four minutes after it received the answer, measured on its own clock. It does not compare against the server's `expires_at`, so clock skew cannot cause repeated refetches. A frame-driven refetch mints new addresses; the old ones simply expire.
  - **Residual (T-27): none.** The approved F6 already refuses minting and serving a rejected mark's receipt to the student (`fin-f6-ledger-student-view.md` D6 mint rules, criterion 20). Serving re-runs that query, so an address minted before a rejection answers `404` after it.
  - **An expired address clicked late** opens the file route's `404` page in the new tab, for example after a background tab's timers were throttled. This is accepted: the page that holds the link refetches as soon as it is visible again, and the next click works.

D8a below rests on these fields.

### D7. Focus

The rows add to F5's focus table, whose rows also apply unchanged to F7's dialogs:

- Escape or Cancel returns focus to the opener;
- the reused-key status;
- reopening a held request;
- a vanished subject goes to the changed-meanwhile notice (F5 D6a), which criterion 21 relies on. Each row has its own Playwright `toBeFocused` test unless it is marked (F5 Q6 A), following F5's Q6 A.

| Move | Focus goes to |
|---|---|
| Open «Отметить оплату» | the amount field |
| Open «Период…» | the first date field |
| Apply «Период…» | «Период…», with «Показано: n» announced |
| Press a range choice | that choice, with «Показано: n» announced |
| «Убрать» a chosen receipt | the file button |
| Expand or collapse «Отклонённые (n)» | its disclosure button, which stays focused |
| The payment is saved but its receipt bind fails | the notice: «Оплата записана, чек не прикреплён.» after a definitive refusal, or «Оплата записана. Чек мог не прикрепиться — проверьте запись.» after a lost bind answer (F5 Q6 A) |
| Save a mark | «Отметить оплату», with «Отметка отправлена репетитору.» announced |
| Open «Удалить отметку…» | Cancel |
| Delete a mark, whose row disappears | the «Оплаты» tab panel's heading, with «Отметка удалена.» announced |
| Open «Подтвердить» | Cancel |
| Confirm a mark, whose row leaves the block | the block's heading, or the entries heading when the block empties, with «Оплата записана.» announced |
| Open «Отклонить…» | the reason field |
| Reject a mark | the block's heading, with «Отметка отклонена.» announced |
| Open «Прикрепить чек…» | the file button |
| Attach a receipt | the entry's «Чек» link, with «Чек прикреплён.» announced |
| A changed-meanwhile refusal (the mark was already decided or deleted, `409`/`404`) | the changed-meanwhile notice (F5 Q6 A: holding the live refetch so that the click reaches a stale state is not "observing an in-flight state", the only purpose ADR-0009 item 9 allows; the live close of criterion 21 is tested instead) |
| A mark creation limit refusal (`409 too_many_pending`, `429`) | the dialog's alert |
| A `422` that the client's checks leave no way to produce (F5 Q6 A) | the dialog's alert |
| A refused receipt file | the receipt field's error |
| A lost answer (F5 Q6 A) | «Повторить» |

### D8. Rendering and data rules

- **Text only (T-14).** The student's comment, the tutor's rejection reason, receipt file names, the tutor's and student's names and lesson titles render as text nodes only, following F5's rule.
- **D8a. Receipts.** A receipt opens only through the address minted in the `no-store` answer that lists it (D6a), as a plain link, never through `window.open` after an `await`, which Safari blocks. An expired address is replaced by refetching the list. The application already sends `Referrer-Policy: no-referrer` on every page (`frontend/security-headers.ts`, `api/middleware.go:90`; `AGENTS.md`, credentials in URLs; T-27).
- **Role guard.** `/tutors/{tutor_id}/payments` is a student route. A tutor who opens it gets the not-found page.
- **Separate queries.** Student queries use the `['finance', 'student']` prefix and are enabled only for the `student` role. Tutor queries keep `['finance', 'tutor']`.

## Tier, security trigger and threats

- **Tier:** standard for F7a and F7b.
- **Security trigger:** met for both.
  - **F7a:** student uploads (T-13, T-35), the mark and upload limits (T-20), receipt addresses and the referrer (T-27, `files.md`), student scope in the frontend (T-6) and text rendering (T-14).
  - **F7b:** mark notes and names rendered to the tutor (T-14), the confirm dialog's linked account (T-53), the tutor's uploads (T-13) and a new field on F5b's route (T-5, T-6).
- **Reviews.** This plan gets a security-profile planning reviewer before the owner's approval. Each part gets a fresh standard reviewer and a fresh security-profile reviewer.
- **Threat model.** Each part updates `docs/threat-model.md` with its evidence.
- **Change checks:**
  - F7a: `frontend-checks`, `e2e` and `docs-checks`, plus `backend-checks` when D6a lands in F7a;
  - F7b: those plus `backend-checks` for `pending_marks`.

## Acceptance criteria

Each Playwright test has one Act. Each focus row of D7 that is not marked has its own `toBeFocused` test.

1. (F7a) My tutors shows each `active` tutor's balance with the sign, and a link to the payments page. An ended relationship shows neither.
2. The payments page shows the balance with the explanatory line. The headline's accessible name contains «минус» for a negative balance.
3. Pressing «90 дней» lists entries of the last 90 days, keeps `range=90` in the address, and announces «Показано: n».
4. Back after pressing «90 дней» restores the 30-day list.
5. The «Занятия» tab shows a one-to-one absence with its reason, and a group fine as «Штраф» with its amount and no reason.
6. Saving a mark with 1 500 and no receipt adds «Ожидает подтверждения» to «Оплаты», and the balance is unchanged.
7. Saving a mark with a 200 KB PNG receipt adds the mark with «Чек».
8. Choosing a 6 MB file shows «Файл больше 5 МБ.» on the field, and the field has `aria-invalid`.
9. Choosing a PDF shows «Можно приложить JPEG, PNG или WebP.».
10. A sixth mark shows the five-pending alert.
11. Confirming «Удалить отметку…» on a pending mark removes it.
12. A rejected mark shows «Отклонено» with its reason as literal text. Proved with a reason containing `<b>x</b>`.
13. A student whose relationship ended gets the not-found state at `/tutors/{tutor_id}/payments`.
14. The student's pages send no request to a tutor `/finance/` path, observed through Playwright request events without interception.
15. In CI, check the receipt link's `target="_blank"` and `rel="noopener noreferrer"`. Fetch its exact same-origin address without credentials or redirects and check `200`, the PNG signature and the file response headers. In the local rendered review click the link and check that the new tab opens that address, answers `200` and displays the image. The browser's standalone image viewer can trigger CSP errors under the file policy. Keep that policy and strict browser diagnostics intact (owner decision 2026-12-20).
16. A component test proves that names, the reason, the comment and the file name render as text (T-14).
16a. A rejected mark on the student's page shows no «Чек».
16b. A correction with `note_visible=false` shows no note on the student's page.
16c. A tutor opening `/tutors/{tutor_id}/payments` gets the not-found page.
16d. Only future lessons can be renamed. Two Playwright tests cover this criterion. Renaming a future lesson triggers a successful student history read through the live WebSocket update while «Занятия» remains selected. A lesson renamed before it ends and subsequently charged appears under its final title, with the old title absent.
16e. CI's bundle check passes for the entry chunk and for the existing first-load budget «a student's Home», which F7a must not grow beyond its limit. Each readiness report records both sizes. The payments page is a lazy route with no first-load budget of its own.
    - `PaymentsPage.tsx` is listed in `studentPages` of `frontend/scripts/bundle-budget.ts`.
    - The finance code is split so the student page reaches no tutor-only module (T-6):
      - `src/features/finance/shared/` holds the money formatter, `MoneyField`, the receipt field and the shared finance texts; the key prefixes stay in `lib/api/financeKeys.ts`;
      - `src/features/finance/tutor/` holds F5's and F7b's tutor modules and is added to `tutorOnlyFolders`;
      - the student's hooks live in `src/features/tutors/`.
    - This places F5a's files in those two folders, part of Q5's amendment.
    - The texts load as feature sections, only on the finance pages:
      - the texts both roles use, in `finance/shared/`;
      - the student's, in `tutors/`;
      - the tutor's, in `finance/tutor/`.

17. (F7b) A pending mark shows in the card's «Отметки ученика» with the student's comment as literal text.
18. Confirming it adds a payment entry with the mark's amount to the card.
18a. With a mark confirmed through the API in Arrange, the student's page shows the payment with no pending mark, and the payment's «Чек» link.
19. The confirm dialog shows the linked account's display name and email.
20. Rejecting with a reason makes the student's page show «Отклонено» and the reason.
21. With the tutor's confirm dialog open (Arrange), the student's deletion of that mark through the API (Act) closes the dialog through the live refetch, and focuses the changed-meanwhile notice (F5 D6a).
21a. Saving a payment with a receipt whose upload has expired writes the payment, and focuses «Оплата записана, чек не прикреплён.».
    - In Arrange, the receipt is uploaded, then the shared fake clock is advanced past 24 hours.
    - Arrange then waits, with a deadline, for the signed-in account menu button to be visible after the clock jump, and for the date field to hold the chosen date. It asserts nothing.
22. «Прикрепить чек…» on an unreversed payment without a receipt attaches one, and the entry shows «Чек». Reversal removes the attach action but keeps that link. The API tests cover refusal after reversal and replay of a previous bind.
23. The payment dialog's «Чек» field attaches the receipt to the new payment.
24. The Finances page row shows «Ждут подтверждения: 1» for a student with one pending mark.
25. An integration test proves that `pending_marks` counts only the caller's own students and only pending marks, including those of an ended relationship.
25a. CI's bundle check passes as in criterion 16e, and F7b's tutor modules sit in `src/features/finance/tutor/`.
26. The readiness report of each part has a Rendered-screen review section covering the screens below. Each part's CI `change` run passes on its branch's one commit.

## Rendered-screen review

On the local stack through `tools/dev-env.sh`, with synthetic accounts, the shared fake clock and synthetic receipt pictures, in the built-in browser. Russian, with English for overflow, light and dark, at 1280, 800 and 360 px. The implementing agent runs it, and the stage's frontend reviewer repeats it. The design review skill is `ui-design-review:ui-review`, run locally only.

- **F7a:**
  - My tutors with balances;
  - the payments page, each tab, the range dialog and empty;
  - the mark dialog, empty, uploading, with each error, and the lost-answer state (F5 Q6 A).
- **F7b:**
  - the card's marks block with pending and rejected marks;
  - the confirm and reject dialogs;
  - «Прикрепить чек…»;
  - the Finances page row;
  - the changed-meanwhile notice after a confirm or reject;
  - the lost-answer state of the confirm, reject and attach dialogs, produced by stopping the local backend (F5 Q6 A).

**Known limitations.** Each part adds rows to `knowledge/reviews/slice-10-known-limitations.md` for its rows marked (F5 Q6 A). Each row names the state, why no allowed test produces it, and the rendered review that showed it. The rows are:

- F7a: the mark dialog's lost answer and its unproducible `422`;
- F7b: the changed-meanwhile refusal of confirm and reject, and the lost answers of confirm, reject, attach and the receipt bind.

The owner accepts these rows under Q6.

## Previews

The previews are local, ignored by Git and not kept in the repository; the owner reviewed them before approving this plan.

Static previews in gitignored `backend/tmp/mockup/fin-f7/`, with synthetic data, in both themes, at desktop 1280 and 360 px, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)):

- `my-tutors.html`: My tutors with balances;
- `payments.html`: the student's payments page, both tabs and the range choices;
- `mark-dialog.html`: the mark dialog empty, uploading and with an error;
- `tutor-marks.html`: the card's marks block and the confirm and reject dialogs.

## Files

- **F7a:**
  - `frontend/src/features/tutors/` (`TutorList.tsx`, `api.ts`, `PaymentsPage.tsx`, `PaymentHistory.tsx`, `PaymentHistory.test.tsx`, `PaymentRange.tsx`, `MarkDialog.tsx`, `RemoveMark.tsx`, tutor and payment texts);
  - `frontend/src/lib/i18n/resources.ts` (the payments section);
  - `frontend/src/lib/api/fakeTransport.ts` and `transportContract.ts` (student balances);
  - `frontend/src/features/finance/shared/` (`money.ts`, `ReceiptField.tsx`), reusing the existing split and the prefixes in `lib/api/financeKeys.ts`;
  - `frontend/scripts/bundle-budget.ts` (`studentPages`, `tutorOnlyFolders`);
  - F6b already supplies the relationship and receipt fields, so the conditional D6a backend changes are unnecessary;
  - `router.tsx`;
  - `liveRefetch.ts` and `liveRefetch.test.ts`;
  - the Playwright `frontend/e2e/finance-student.spec.ts`;
  - `knowledge/design/web/pages.md`, `states.md`;
  - `docs/threat-model.md`;
  - `knowledge/plans/fin.md` (the two rows), this plan and `knowledge/research/ui-reference-finance-2026-12-01.md` (the addendum).
- **F7b:**
  - `frontend/src/features/finance/tutor/` (the marks block, dialogs, receipt field on the payment dialog);
  - `FinancesPage.tsx`;
  - `backend/queries/finance_balances.sql`, generated dbgen and client types, `services/finance`, `schemas/finance.go` and tests for `pending_marks`;
  - `services/finance/receipts.go` and `finance_receipts_test.go` for reversed payments, plus `knowledge/specs/api.md` and `knowledge/specs/finance.md`;
  - `pages.md`;
  - `docs/threat-model.md`;
  - Playwright tests.

## Order of work

F7a, then F7b. Each is gated before the next is cut. Nothing is deployed between them, since OVC is not deployed and a stage closes as a whole, so marks that students send before F7b merges are only test data. F7a may start once F6b and F5a have merged.

## Risks

- **A student misreads a signed balance.** The explanatory line, the spelled-out accessible name, and Q2 leave the wording to the owner.
- **Receipts show card digits or bank names.** They are never rendered inline, are opened only through short-lived addresses, never enter an export, and are deleted with rejected marks after 30 days.
- **A confirmation to the wrong account (T-53).** The confirm dialog names the linked account.
- **Test budget.** About 25 Playwright tests, sharing the finance fixtures with F5. They are consolidated into journeys if the budget is threatened.

## Owner decisions

On 2026-12-20 the owner approved the two tests for criterion 16d, the common upload limit message, Show more on an empty tab with a cursor, registration of the payments translations and the live refetch and balance transport tests (pending owner review).

The owner chose A for each of the following decisions on 2026-12-01:

- **Q1:** the balance and payments live on My tutors, with an «Оплаты» page per tutor.
- **Q2:** a signed balance with the explanatory line, read as within `fin.md` D12.
- **Q3:** two changes, F7a then F7b.
- **Q4:** the study addendum is written before F7a. Any design change resulting from it goes back to the owner.
- **Q5:** D6a's amendment to F6b and F5a is approved, including the folder split of the finance code.
- **Q6:** F7's own known limitations are accepted on the same terms as F5's Q6 A.

## Owner questions

- **Q1. Where does the student find their balance and payments?**
  - **A (recommended):** on My tutors, with each tutor's balance and an «Оплаты» page per tutor, and no new section.
  - B: a new student section «Оплата», listing every tutor's balance.
- **Q2. How is the student's balance worded?**
  - **A (recommended):** a signed amount, with the line «Минус — сумма к оплате, плюс — оплачено вперёд.» and a spelled-out accessible name. The legend line words the direction once, so choosing A accepts the reading that D12 rules out a debt label on the amount, not an explanation of the sign.
  - B: words like the tutor's («К оплате: 2 400 ₽» / «Оплачено вперёд: 1 200 ₽»), which amends D12.
  - C: a signed amount only, with no legend line, as D12 reads literally.
- **Q3. One change or two?**
  - **A (recommended):** F7a (the student's page and dialog), then F7b (the tutor's marks and receipts).
  - B: one change.
- **Q4. The reference study is thin for these screens.** It has two independent designs for the student's balance and none read first-party for a payer-reported payment (study screens 4 and 5). `AGENTS.md` asks for at least three per screen.
  - **A (recommended):** before F7a's code, an addendum to the finance reference study is written and committed with F7a. It covers two screens:
    - the payer-reported payment: at least three products where the payer records a payment that the other party sees and confirms, for example shared-expense apps with "record a payment";
    - the student's balance: enough designs to bring it to three.

    It reads only public pages, under the study's `robots.txt` rules. If it finds a better pattern, any change to this approved design goes back to the owner as a question before code.
  - B: an owner-approved exception for these two screens, recorded in F7a's plan, with the extra rendered review of every mark state that this plan already has.
- **Q5. Approve the amendment of D6a to the approved F6b and F5a?** The amendment adds `relationship_id` and `receipt` fields with per-response minted `inline` addresses: on pending marks (at most 5) and payment entries (at most 50 a page), so at most 55 per answer.
  - **A (recommended):** yes, as D6a defines it, landing where D6a says, with its security review. This also covers placing F5a's frontend modules in `finance/shared/` and `finance/tutor/` (criterion 16e).
  - B: no inline addresses. The client mints on click through the existing mint route into a tab opened before the request. This adds a popup-handling path for Safari, but no list minting.
- **Q6. Accept F7's own known limitations?** These are the rows listed under "Known limitations" in the rendered-screen review section. They extend F5's Q6 A, which accepted only F5a's states, to F7's dialogs.
  - **A (recommended):** accept them on the same terms as F5 Q6 A: the server's replay is proved by F4 and F6, and each state is reviewed rendered on the local stack.
  - B: as F5 Q6 B, a restartable backend helper for the end-to-end tests, shared with F5.
