# Task plan: F5, the tutor's finance interface (`feat/ledger-tutor-ui`)

Status: approved by the owner on 2026-12-01 with the answers under Owner decisions.

Written against `main` at `5c32b828` ("Add the redesign rows R12 to R17 from the owner's review of the local demo"). F5 depends on F4c and F1b. F4 is split into F4a, F4b and F4c by the owner's answer Q1 A to [F4's task plan](fin-f4-ledger-core.md#owner-decisions). F1b is the finance reference study. Every line reference is rechecked on the `main` the branch is cut from. Statements this change adds to `docs/` stay pending owner review.

- Plan row: F5 of the [finance stage plan](fin.md#7-changes-in-order) (`fin.md:427`): "The card's finance section, the payment, fine, correction, carry-over and attendance dialogs, the tutor's Finances page with balances". Trigger met (rendering of names, notes and amounts, T-14).
- `fin.md` criterion 6 asks for Playwright tests of the dialogs' focus moves (`toBeFocused`) and a rendered-screen review section.
- Reference study: [`knowledge/research/ui-reference-finance-2026-12-01.md`](../research/ui-reference-finance-2026-12-01.md), screens 1 to 3 and its "Questions for the task plans", which this plan answers or puts to the owner.

## The owner's chosen layouts

On 2026-12-07 the owner compared static previews of the open layouts, three or four variants per screen with their pros and cons, in both themes at 1280 and 360 px, and chose (pending owner review):

| Screen | Chosen | What it fixes | Change |
|---|---|---|---|
| The card's Finances tab | **A** | One column: a headline block with the worded total («Долг ученика» / «Предоплата» / «Баланс»), the price and threshold line, «Записать оплату» with the tab's menu and «Изменить цену и порог…», and the per-ledger list only when there are several ledgers; below it one chronological list of entries, newest first, each with date, kind, the «автоматически» tag on lesson charges, the ledger tag where several exist, the signed amount and its menu; the side column keeps the card's Notes (D3) | F5a |
| The money dialogs (payment, fine, correction) | **A** | A modal with the fields stacked top to bottom: amount first, date, note with «Видно только вам», and «Куда записать» only when several ledgers exist; the linked account's name and email under the heading; the lost-answer state as a notice at the top with the form locked and «Повторить» / «Отмена»; full screen on phones. No quick-fill amounts and no side panel (D4) | F5a |
| The attendance dialog | **A** | One fieldset per participant with three radio options named by their effect («Был», «Не был, без оплаты», «Не был, с оплатой»), a reason select under an absence, the «подключался к видео» hint, and a separate «Урок не состоялся» checkbox that disables the choices; a partial failure keeps the dialog open with «Сохранено» on saved participants and the error on the failed one (D4) | F5a |
| The Finances page | **A** | A summary line of the owed and prepaid totals, the filter chips «Все» and «С долгом», a table of every student ordered by name with the worded balance and, from F7b, «Ждут подтверждения: n», and read-only «Бывшие ученики» rows below; no summary tiles, card grid or detail pane (D3, Q3 A, Q4 A) | F5b |

Each choice stays within this plan's decisions; it adds no rule of its own. The previews stay in the session's scratch folder and are not committed.

## Problem

After F4, the backend keeps ledgers, charges, attendance marks and the tutor's money writes, but no page shows or changes them. The frontend has no finance, balance, payment or attendance code, no money formatter and no money input. The tutor needs four things:

- to see a student's balance and history;
- to record payments, fines and corrections, and undo them;
- to mark attendance;
- to see who owes what across all students.

## Outcome

- **Card.** A new Finances tab on the student card shows:
  - the relationship's total;
  - each ledger's balance, when there is more than one;
  - the price and the low-balance threshold;
  - the entries, newest first.

  The tab's actions are:
  - "Record a payment" as the primary action;
  - "Fine", "Correction" and "Show the balance to this student" (the carry-over) in its menu;
  - a per-entry "Undo".
- **Lesson page.** It gains, for the tutor:
  - an Attendance block with a marks dialog;
  - a price row with its dialog;
  - on a cancelled lesson, "Fine for cancellation".
- **Group.** The group's edit dialog gains its default price.
- **Finances page.** A new tutor section, Finances (`/finances`), lists every student's total, with a debt filter and a summary line.
- **Unchanged.** No student page changes (F7).

## Facts

1. **The card's structure** (`frontend/src/features/students/StudentCardPage.tsx`):
   - `Page` with actions and the `CardActions` menu (`:1368-1444`);
   - `CardWithLessons` (`:1131`) and `CardColumns` over `PageColumns` (`:717`), with the Notes side column (`:266`);
   - the tabs `overview`, `lessons` and `homework` through `RouteTabs` and `?tab=` (`:963-999`, `:1106-1129`);
   - the tab spec at `pages.md:241-280`, which already names a later "Progress" tab (`:252-256`).
2. **Dialogs.**
   - `ModalDialog` (`frontend/src/components/ui/Dialog.tsx:50`) uses the native `<dialog>`, with `initialFocus`, `returnFocus` (`:38-48`, `:93`), `busy` and a full-screen phone class (`:6-7`).
   - Form pieces: `TextField` (`Form.tsx:44`, text, email and password only), `ActionButton` with `aria-disabled` (`:162`), `fieldMessage` (`:33`), and `FormProblems` for more than three fields.
   - Rules:
     - a destructive confirmation without fields opens on Cancel, otherwise focus goes to the first field (`pages.md:685`);
     - a phone dialog is full screen (`:680`);
     - danger actions are covered in `tokens.md`.
3. **Lesson page.**
   - `LessonActionsMenu` (`frontend/src/features/schedule/LessonPage.tsx:402-439`) holds "Cancel lesson" and "End series".
   - `CancelLessonDialog` has no reason field (`LessonDialogs.tsx:446-574`).
   - The roster shows as a list in `AboutLesson` (`LessonPage.tsx:189`, `:209`).
4. **Navigation.**
   - The tutor sections are Today, Schedule, Students, Groups, Homework, Messages and Settings (`frontend/src/app/sections.ts:32-38`).
   - The phone bar holds Today, Schedule, Homework, Messages and More. The More sheet holds Students and Groups (`:67-75`).
   - Routes are lazy pages in `frontend/src/routes/router.tsx:20-92`, with labels in `en.ts:56` and `:99`.
   - The entry budget is 184 KB (`frontend/scripts/bundle-budget.ts:32`). The last recorded entry was 182.8 KB (`knowledge/plans/r3b-message-actions.md:29`).
5. **List pattern.**
   - `StudentsPage` uses `RouteTabs`, filters, a search with a 300 ms delay, `DataTable` columns that fold under the name on phones, Show more with `useFocusOnFirstNewRow`, and the status "Shown: {n}" (`StudentsPage.tsx:98-129`, `:245`, `:385-429`, `:583-618`).
   - There is no sorting.
6. **Formatting and i18n.**
   - `Intl.NumberFormat` is used ad hoc (`storageAmount.ts:29`), and there is no money helper.
   - i18next with ICU, with Russian plural forms (`ru.ts:30`).
   - Feature texts load per section (`resources.ts:26-48`).
   - "Numbers use Intl.NumberFormat" (`states.md:617-631`).
   - Numeric inputs use `inputMode="decimal"` (`homework/TaskQuestions.tsx:180`).
7. **Live refetch.** `queriesOf(entity)` maps frame kinds to query keys (`frontend/src/app/liveRefetch.ts:21-38`). F4c adds the `ledger` kind.
8. **Tones and layout.**
   - `StatusWord` tones (`StatusWord.tsx`);
   - content at most 1120 px, with a 300 px side column from 1280 px (`tokens.md:38-44`, `pages.md:667-673`);
   - lists as tables with a filter row.
9. **Focus tests.**
   - Playwright `toBeFocused` examples: `students.spec.ts:534-539`, `:861-871`;
   - danger confirmations: `frontend/e2e/dangerActions.ts`;
   - component tests: `Dialog.test.tsx:26-44`.
10. **F4's routes** (F4 D10, `fin-f4-ledger-core.md:378-385`):
    - reading the card's finance;
    - listing one ledger's entries;
    - changing settings and prices;
    - setting one participant's mark;
    - writing entries.

    F4 D10 names no read of a lesson's attendance and handled prices, no list of fineable lessons, no relationship-wide entry list and no list of balances across students. `api.md`'s finance rows are F1a's and are not yet merged.
11. **Idempotency** (F4 D8, `fin-f4-ledger-core.md:308-321`):
    - keys are scoped to `(caller, route, key)`, and the hash covers the path identifiers and the body;
    - a key is stored only when its write commits;
    - a stored key with another hash answers `409 idempotency_key_reused`.

## Decisions

### D1. Two changes (Q5)

- **F5a `feat/ledger-tutor-card`:**
  - the money formatter and input;
  - the card's Finances tab and its dialogs;
  - the lesson page's attendance, price and fine;
  - the group's default price.
- **F5b `feat/ledger-tutor-finances`:**
  - the balances list route;
  - the Finances section and page;
  - its navigation entries.

Each part is one branch and one commit with both reviewers and its own rendered-screen review. `fin.md` section 7 gains the two rows in F5a's commit. F7 and F8 then depend on F5a, and F8 also on F5b.

### D1a. The reads F5a needs (F5a, backend)

F5a consumes F1a's and F4's routes as written in `api.md` at its branch cut. Where one of the four reads below is missing there, F5a adds it, tutor-only, with `backend-checks`, `api.md` rows pending owner review, and T-5 and T-6 mappings:

The paths sit under the tutor's `/finance` namespace, so they cannot collide with F4's per-ledger listing or with F7's student reads. An unconfirmed tutor gets `403 email_not_verified`, as other tutor routes do.

- `GET /finance/groups/{id}/price`: the current group default. Save it independently of the name and colour. If that first change succeeded and the price failed, keep the saved fields and retry only the price.
- `GET /finance/lessons/{id}`: the lesson's price override or "free", whether the price is still editable, and the attendance rows. Each row has the participant's relationship identifier and display name, the mark, the reason, the handled marker and the handled price, the current charge's entry identifier, and the video-join hint.
- `GET /finance/students/{id}/entries?cursor=`: the entries of every ledger attached to the relationship, newest first, 30 a page, each with its ledger's identifier and kind.
- `GET /finance/students/{id}/fineable-lessons`: the relationship's cancelled lessons, each with its participant and any unreversed fine for that participant.

Each answers `404` to a student, to another tutor and outside the caller's scope. Its schema is tutor-only and is never embedded in a student schema. Scope tests prove all four. The [API contract](../specs/api.md#finance) includes origin, title, reversal status and fine amounts. Receipts are null until F6. The student lesson schemas stay free of price and attendance fields (F4 D10's contract test).

### D2. Money on screen

- **Display.** `formatMoney(kopecks, locale)` in `frontend/src/lib/format/money.ts` uses `Intl.NumberFormat(locale, {style: 'currency', currency: 'RUB'})`. Kopecks are shown only when they are not zero. A minus sign is used, never brackets.
- **Input.** `MoneyField` is a text input with `inputMode="decimal"`. `parseMoney` accepts digits, one decimal comma or point, at most two decimals, and spaces as group separators. It returns kopecks, or a field error: "Enter an amount in roubles, for example 1500 or 1500,50."
  - Bounds follow F4's CHECKs: more than 0 and at most 1,000,000.00 ₽, with transfers carried over without typing.
  - A server `422` maps to the same field through `fieldMessage`.
  - `parseMoney` is intricate enough for unit tests (`AGENTS.md`).
- **Balance wording for the tutor** (Q1). The headline shows the signed total with a word:
  - «Долг ученика: 2 400 ₽» for a negative total;
  - «Предоплата: 1 200 ₽» for a positive total;
  - «Баланс: 0 ₽» for zero.

  The word carries the sign for screen readers, so meaning never rests on the minus or on colour (`states.md`). The student's own view stays without debt wording (`fin.md` D12, F7).

### D3. The card's Finances tab (F5a)

- **Tab.** `CardTab` gains `finance` («Финансы»), placed after Lessons for every card state that has finance settings, `invited` included. It is not shown for discarded cards, which have no page.
- **Headline.** The relationship's total with D2's wording, and under it:
  - the price: «Цена урока: 1 500 ₽» or «Цена не указана»;
  - the threshold: «Напомнить, когда баланс ниже 3 000 ₽» or none. Zero alerts on debt and a blank field disables reminders;
  - the action «Изменить цену и порог…».
- **Several ledgers.** When the relationship has more than one ledger, a list shows each ledger's balance:
  - the shared one as «Видит ученик»;
  - tutor-only ones as «Только вы» with their origin: «до принятия приглашения», «перенесено с объединённой карточки», «перенесено при удалении».

  This answers the study's note that no product has several ledgers on one card (study screen 1).
- **Entries.** A list of the entries, 30 at a time with Show more, newest first. Each entry shows:
  - its date;
  - its kind label: «Урок», «Штраф», «Оплата», «Корректировка», «Перенос баланса» or «Отмена записи»;
  - the lesson's title as a link where it has one;
  - the signed amount;
  - for a tutor-only entry when there are several ledgers, the ledger's name;
  - its state: reversed entries show «отменено» and the reversal's date.

  Automatic lesson charges carry the label «автоматически», set apart from corrections (study screen 1, TutorBird). Notes render as text, never markup (T-14).
- **Actions.**
  - The primary action is «Записать оплату».
  - The tab's menu holds «Начислить штраф…», «Корректировка…» and «Показать баланс ученику…». The carry-over item is offered only when a shared ledger exists and a tutor-only ledger has a non-zero balance.
  - Each entry that F4 allows to be undone has a menu with «Отменить запись…». A carry-over's `transfer` entry has «Отменить перенос…».
- **Empty.** «Записей пока нет.»
- **Live updates.** A `ledger` frame refetches the tab through `queriesOf`.

### D4. The dialogs (F5a)

Each dialog is a `ModalDialog` and follows `pages.md:680-685`.

**The key's lifecycle** (F4 D8). A dialog holds one `Idempotency-Key` per write it sends: one for a payment, fine, correction, carry-over or undo, and one per changed participant in the attendance dialog.

- **Lost answers.** A key is kept, and the form locked against edits, across a network error or a `5xx` answer, since the write may have committed. The actions offered are «Повторить», which resends the same body with the same key, and «Отмена».
  - The held key and body stay in the page's memory for that dialog's subject (the relationship, or the lesson and participant) until a definitive answer.
  - Reopening the dialog for the same subject offers the held request again with «Предыдущая запись могла сохраниться. Повторить её?».
  - Closing the page drops the hold, and the tab's refetch then shows whether the write committed.
- **New keys.** After a definitive answer the key is replaced: a `422`, a `409` about a stale amount, a `404`, or a success.
- **A reused key.** `409 idempotency_key_reused` cannot happen in normal use. If it comes, the dialog closes, the tab refetches, and the status «Запись могла сохраниться — проверьте список.» is announced, with focus on it.

**Linked account** (`fin.md:137`, T-53). Every dialog that writes to a `shared` ledger shows the linked account's display name and email under its heading, as text: payment and correction dialogs on shared targets, and the carry-over dialog always. For payments and corrections display even a single destination and label private entries as tutor-only. Send the displayed [destination](../specs/api.md#tutor-operations) unchanged. Never retarget an open form on refetch. On `409 ledger_changed` refresh and require a new explicit choice and submission with a fresh key.

**Notes.**

- A payment's or fine's note is sent with `note_visible=false` and labelled «Видно только вам».
- Only a shared correction offers «Показать заметку ученику».
- The fine dialog says, for a one-to-one lesson, «Ученик увидит причину штрафа.» (`fin.md:186`).

- **«Записать оплату».** Fields:
  - amount;
  - date, today by default;
  - note, optional, at most 500 characters;
  - when more than one ledger exists, «Куда записать» with the shared ledger first.

  Focus starts on the amount. On success the dialog closes, focus returns to the opener, and a polite status «Оплата записана.» is announced.
- **«Начислить штраф».** From the tab, it asks for:
  - the lesson, a list of the relationship's cancelled lessons;
  - the amount, defaulting to the lesson's price;
  - the reason, from D8's fixed list: «по инициативе репетитора», «болезнь», «ученик пропустил», «праздник».

  From a cancelled lesson's page, the lesson is fixed. For a group lesson, the participant comes from its attendance rows.

  A participant who already has an unreversed fine on that lesson shows «Штраф уже начислен: 1 500 ₽». That participant cannot be chosen until the fine is undone. This prevents the common mistake. Two tabs open before either refetches can still fine twice, since the server allows several fines (`fin.md` D10); the tutor undoes the extra one.
- **«Корректировка».** Fields:
  - the direction: «Уменьшить баланс» or «Увеличить баланс»;
  - the amount;
  - the note, required;
  - the same ledger choice as for a payment;
  - «Показать заметку ученику» for shared targets only, off by default and reset on every target change.
- **«Показать баланс ученику»** (the carry-over, `fin.md` D3).
  - It shows the linked account's display name and email.
  - It shows the source tutor-only ledger, chosen when there are several, with its balance.
  - It shows a sentence saying what moves: a credit becomes visible to the student; a debt becomes the student's to pay.
  - The expected amount is taken when the dialog opens and does not change while the dialog stays open, even when a live refetch updates the tab behind it. It sends the balance it showed as the expected amount. A `409` about a stale amount follows the changed-meanwhile rule of `pages.md:262` and `:264`: the dialog closes, the tab refetches, and the notice «Баланс изменился. Проверьте сумму и перенесите снова.» is shown and focused.
  - It is not offered while the relationship is `provisional` or the card shows no account (F4 D10).
  - A balance above the transfer bound of 100,000,000.00 ₽ (`fin.md:128`) would need more than a hundred maximal entries, so F5 offers no partial carry-over. F4's refusal of such a carry-over is shown as the dialog's alert, and this is recorded as a known limitation of F5a.
- **«Отменить запись» and «Отменить перенос».** Destructive confirmations that open on Cancel (`expectDangerConfirmation`).
  - They name the entry and its amount.
  - The undo of a carry-over shows the shared ledger's current balance and sends it as the expected amount (`fin.md:131`). It handles its `409` as above.
  - **Lesson charges.** «Отменить запись» is not offered on a `charge`. A lesson's charge changes only through its attendance mark, so the mark and the charge never disagree (`fin.md:208`). The entry's menu offers «Изменить посещаемость…», which opens the lesson's attendance dialog.
- **«Изменить цену и порог».** Fields: the default price and the threshold, both optional. An empty price means «Цена не указана».
- **Attendance** («Отметить посещаемость…», on the lesson page).
  - A fieldset per participant with three radio options named by their effect (study screen 2): «Был», «Не был, без оплаты», «Не был, с оплатой». An absence also needs a reason from D8's list.
  - A separate checkbox «Урок не состоялся» requires a single reason, disables the per-participant choices and charges nobody.
  - A participant whose video join was requested shows the hint «подключался к видео» (`fin.md` D8, Q9 A).
  - Focus starts on the first participant's checked radio.
  - **Saving.** «Сохранить» sends only the participants whose mark or reason changed. It sends them one after another, each through F4's per-participant route under its own key; «Урок не состоялся» sends one request per participant. After all of them:
    - when every request succeeded, the dialog closes;
    - when one failed, the dialog stays open. Each saved participant shows «Сохранено», and the failed one shows its error inline. Focus moves to the first failed participant's legend. «Сохранить» then resends only the participants not yet saved.
- **«Цена урока»** (lesson page). The choices are «По цене ученика или группы», «Своя цена» with an amount, and «Бесплатно». It is offered only while the lesson's finance read says the price is editable, since a charge copies the price at handling (`fin.md` D7, F4 D7). The server refuses a later change with F4's `409`, which follows the changed-meanwhile rule (D7).
- **The group's default price.** A field in the group's existing edit dialog.

### D5. The lesson page (F5a)

`AboutLesson` is shared by both roles (`LessonPage.tsx:189`). The finance query is therefore enabled only when the signed-in role is `tutor`. Its key lives under the tutor-only prefix `['finance', 'tutor', …]`, which F7's student keys never share. The lesson page's tutor view gains three things in `AboutLesson`:

- an Attendance row for a lesson that has attendance rows: each participant's mark and, after handling, «начислено 1 500 ₽», «бесплатно» or «без цены»;
- «Отметить посещаемость…» in that row;
- a Price row with «Изменить…».

`LessonActionsMenu` («Действия с уроком») is today shown only while the lesson is scheduled or live (`pages.md:160`, `menuShown` at `LessonPage.tsx:690`). On a cancelled lesson it is now shown to the tutor with a single item, «Начислить штраф…», and no Cancel or End series. `pages.md:160` is amended to say so. The cancel dialog itself does not change (Q2).

### D6. The Finances page (F5b)

- **Route.** F5b adds `POST /finance/balances/search` with `no-store`, tutor-only and scoped to the caller's own relationships. An unconfirmed tutor gets `403 email_not_verified`, as other tutor list routes do at the branch cut. Send the search text, debt filter and cursor in the unlogged JSON body only. Verify that neither names nor cursor values appear in URLs or logs. Its rows come in two kinds, in one keyset order:
  1. **Students.** Every relationship that is not discarded, ordered by display name then identifier. Each row has:
     - `kind: student`, the relationship's identifier, display name and state;
     - the total over the ledgers attached to it;
     - the last payment's date and the default price.
  2. **Former students** (Q4). Every discarded relationship that has an attached ledger with a non-zero balance, ordered by discard time then identifier. Each row has:
     - `kind: former`, the fixed label (`withdrawn_student` or `former_student`), `name: null` and no email;
     - the total over only the ledgers attached to that discarded row, so a handed-over ledger is counted once, on its successor.

  The paging and filters:
  - The opaque cursor encodes the kind and the position, so Show more moves from the students into the former students.
  - The keyset is `(lower(display_name), id)` for students. A rename or a discard between pages may skip or repeat a row, as the Students list's keyset already may. The next refetch corrects it.
  - A former-kind cursor sent with `q` answers `422 validation_failed` at `body.cursor`.
  - Totals are computed per page in one grouped query over the caller's attached ledgers, with `debt=1` applied to the grouped sum for the page only. That is bounded by the tutor's own number of relationships.
  - `debt=1` keeps negative totals of both kinds.
  - `q` filters students by name and drops former students.
  - The first page has an unfiltered summary of all students’ debt, debtor count and prepayments, plus former students’ debt separately (`debt_total`, `debtor_count`, `prepaid_total`, `former_debt_total`). The owner chose this on 2026-12-18, pending owner review. Neither filter changes these figures.
  - F5b adds the route to `api.md`, pending owner review, unless F1a already lists it. It maps the route to T-5, T-6 and T-34.
- **Former students on the page:** the `former` rows are listed under the heading «Бывшие ученики», read-only and without a link, under their label: «Приглашение отозвано» or «Ученик удалил аккаунт».
- **Section.** `/finances` («Финансы») is a tutor section after Messages in the sidebar, and in the phone More sheet after Groups. It is a lazy page.
  - **Entry chunk.** The section label, its icon, the router entry, and the finance key prefix that `liveRefetch.ts` imports enter it. The key prefix lives in a module with no imports.
  - **Budget.** The estimated growth is under 0.5 KB, against about 1.2 KB of headroom (`bundle-budget.ts:32`, last recorded 182.8 KB). Each part's readiness report records the entry size at the branch cut and after. CI's bundle check decides.
- **Page.** A filter row with search and a pressed-state chip «С долгом» (`debt=1` in the address). Above the table, the summary «Долг всего: 12 400 ₽ у 3 учеников» (Q3). Columns: student, balance with D2's wording, last payment, and price. On phones these fold under the name. Show more and «Показано: {n}» follow `StudentsPage`.
- **Order** is by name, with debt found through the chip (study screen 3: filters, not a fixed debtors-first order).
- **Live updates.** A `ledger` frame refetches the list. A `relationship` frame also refreshes the balances list so a withdrawn invitation loses its name and link without a reload (owner decision of 2026-12-18, pending owner review).

### D6a. Live refetch keys

A `ledger` frame carries only a ledger identifier (F4 D13). So `queriesOf` maps the `ledger` kind to the whole tutor finance prefix `['finance', 'tutor']`. That prefix covers:

- the card's tab;
- the entries;
- the lesson finance read;
- the fineable lessons;
- the balances list.

Every finance query lives under it.

`queriesOf('lesson')` also refetches the tutor finance prefix, so a cancel or an end updates the lesson finance read and the fineable lessons.

An open dialog whose subject disappears after a refetch follows the same changed-meanwhile rule (`pages.md:160`, `:262`, `:264`). The dialog closes, and the existing changed-meanwhile notice is shown and focused. Two examples: an entry already undone in another tab, or a carry-over no longer offered.

### D7. Texts, focus and tests

- **Texts.** In English and Russian, in a `finance` feature section loaded only by the tab, the dialogs and the page.
- **Focus.** One destination per move, following `pages.md:160`, `:268` and `:407`: return focus to the opener and announce. When the opener was a menu item, focus returns to the menu button. Each move has its own Playwright `toBeFocused` test (`AGENTS.md`, `fin.md` criterion 6):

| Move | Focus goes to |
|---|---|
| Open the payment, correction, price, threshold or group-price dialog | the first field |
| Open the fine dialog from the tab | the lesson choice |
| Open the fine dialog from a lesson page | the amount |
| Open the carry-over dialog | the source-ledger choice when there are several ledgers, otherwise Cancel, because it exposes a balance to the linked account (T-53) |
| Open «Отменить запись» or «Отменить перенос» | Cancel |
| Open the attendance dialog | the first participant's checked radio |
| Save the payment («Записать оплату») | that button, with «Оплата записана.» announced |
| Save the fine, correction or carry-over from the tab's menu | the tab's «Ещё» menu button, with its status announced |
| Save the fine from a cancelled lesson's page | the lesson page's «Действия с уроком» menu button, with its status announced |
| Undo an entry, whose own menu disappears | the entries heading, with «Запись отменена.» announced |
| A reused key (`409 idempotency_key_reused`) (Q6) | the status «Запись могла сохраниться — проверьте список.» |
| Save the attendance | «Отметить посещаемость…», with «Посещаемость сохранена.» announced |
| Save the price or threshold | the opener, with «Сохранено.» announced |
| Escape or Cancel | the opener, or the menu button for a menu item |
| A changed-meanwhile refusal of a single-write dialog (`404`, a stale-amount `409`, the price's `409`) | the dialog closes, and the changed-meanwhile notice is focused (`pages.md:160`, `:262`, `:264`) |
| Any other refusal (`422`, a transfer-bound refusal) of a single-write dialog (Q6: the client's checks leave no `422` that the interface can produce, and a transfer-bound refusal needs more than a hundred maximal entries) | the dialog's alert, with the dialog kept open |
| A failed attendance participant, with a participant-level refusal or a lost answer; the dialog stays open (Q6). A lesson-level `404`, or a lesson that vanished, follows the vanished-subject row instead | that participant's legend |
| A lost answer in a single-write dialog, which locks the form (Q6) | «Повторить» |
| Reopening a dialog whose request is held (Q6) | «Повторить» in the prompt «Предыдущая запись могла сохраниться…» |
| A vanished subject (D6a) | the changed-meanwhile notice |
| Show more | the first new row |

### D8. Reference study and the questions it raised

The study's questions for F5 are answered as follows:

- **"Charged automatically" cue:** yes, the entry's label (D3).
- **Chargeable absence versus fine.** The attendance dialog charges absences, and the fine dialog lists only cancelled lessons. So a held lesson cannot get both a fine and an absence charge by mistake. A cancelled lesson has no attendance charge (`fin.md` D8).
- **Debtors:** a filter chip and a summary, not a fixed order (Q3).

D2's balance wording answers the study's balance-wording question for the tutor. F7 answers it for the student.

## Tier, security trigger and threats

- **Tier:** standard for F5a and F5b.
- **Security trigger: met** for both.
  - F5a renders the tutor's notes, names and amounts (T-14) and sends money writes with idempotency keys (T-52).
  - F5a may also add the three tutor-only reads of D1a (T-5, T-6), and shows the linked account in shared-ledger dialogs (T-53).
  - **Rendering rule (T-14):** every name, email, note, ledger label and lesson title is rendered as a React text node. There is no `dangerouslySetInnerHTML`, and no i18next `Trans` with markup around a user value. Link `href` values are built from identifiers only.
  - F5b adds a backend route that lists the tutor's relationships with totals (T-5, T-6) and renders names (T-14).
- **Review:** each part gets a fresh standard reviewer and a fresh security-profile reviewer, and this plan gets a security-profile planning reviewer before the owner's approval.
- **Threats.** Each part updates `docs/threat-model.md`:
  - T-14 (notes and names as text; no markup rendering);
  - T-5 and T-6 (F5b's route scope);
  - T-52 (keys per dialog open).
- **Change checks:**
  - F5a: `frontend-checks`, `e2e` and `docs-checks`, plus `backend-checks` when it adds a D1a read;
  - F5b: `backend-checks`, `frontend-checks`, `e2e` and `docs-checks`.

## Acceptance criteria

1. (F5a) Unit tests of `parseMoney` cover:
   - `1500`, `1 500`, `1500,5`, `1500.50`;
   - refusals: `0`, `-1`, `1,234`, `1500,505`, letters, and an amount above 1,000,000.00 ₽.

   `formatMoney` gives «1 500 ₽» and «1 500,50 ₽» in Russian.
Each Playwright test below has one Act; earlier steps are its Arrange. Focus tests are listed in the table under D7, one test per row.

2. On a card whose lessons the worker charged with the shared fake clock, opening the Finances tab shows the total with «Долг ученика» and the entries with «автоматически».
3. Saving «Записать оплату» with 1 500 adds a payment entry and the new total, and announces «Оплата записана.».
4. With the first payment request held by `page.route` and released with `route.continue()` without arguments, a second click on the submit, which carries `aria-busy`, leaves exactly one payment in the tab. This proves the busy guard.
   - A separate integration-level test resends the same request with the same key and gets the replay, which proves the server side (F4).
5. An amount `abc` shows the field error, and the field has `aria-invalid`.
6. The lost-answer state (a network error or a `5xx` answer, the locked form and «Повторить») is proved as the owner answers Q6. The server half, a resend under the same key replaying once, is proved by F4's integration tests.
7. Confirming «Отменить запись…» on a payment marks it «отменено», and its menu then offers no undo.
7a. Opening a `charge` entry's menu shows «Изменить посещаемость…» and no undo.
8. Payment and correction dialogs show the linked name and email for shared destinations. Switch to private and verify note disclosure resets. Simulate activation during editing and verify a stale save requires a fresh choice without automatic resubmission.
9. The carry-over dialog shows the linked account's display name and email.
10. A carry-over confirmed after another payment to its source ledger answers «Баланс изменился…», and shows the new balance.
11. A carry-over confirmed with the current balance writes the transfer pair, and the ledgers show the new balances.
12. A `provisional` card's tab offers no carry-over item.
13. A card holding a merged card's ledger lists «Видит ученик» and «Только вы — перенесено с объединённой карточки», each with its balance.
14. In the attendance dialog of an ended group lesson, saving «Не был, без оплаты» with a reason for one participant reverses that participant's charge, and the card's tab shows it «отменено».
15. Checking «Урок не состоялся» disables the participant choices.
16. An attendance save in which one participant's request fails keeps the dialog open: «Сохранено» on the others and the error on the failed one. F4 gives no per-participant refusal that a test can produce without interception, so this is proved as the owner answers Q6, like criterion 6.
17. On a cancelled lesson's page, saving «Начислить штраф…» with the default amount adds a fine to the card.
18. A held lesson's page offers no fine.
19. A participant with an unreversed fine is shown as already fined and cannot be chosen.
20. A lesson whose price was set to «Бесплатно» through the dialog (Arrange) has no charge after one worker `Tick` past its end (Act).
21. After cancellation or the first handling, the Price row offers no change (Playwright).
21a. After cancellation or the first handling, a price change sent through the API answers `409` (integration test).
22. The group's default price, once saved, is the price of the next group lesson's charge.
23. A student's lesson page shows no Attendance or Price row. The page sends no request to a `/finance` path, observed through Playwright's request events without interception.
24. An integration test proves that each D1a read answers `404` to a student and to another tutor.
25. A component test proves that a display name, an email, a note, a ledger label and a lesson title, each containing `<b>x</b>`, render as that literal text, and that no link `href` contains them (T-14).
26. Every row of D7's focus table that is not marked "(Q6)" has its own passing `toBeFocused` test. The rows marked "(Q6)" are proved as the owner answers Q6.

27. (F5b) Integration tests of `POST /finance/balances/search`:
    - it lists only the caller's relationships;
    - it answers `404` to a student, `401` without a session and `403` to an unconfirmed tutor;
    - `debt=1` keeps negative totals only, and `summary` sums the students';
    - a former row has `name: null` and no email;
    - a ledger handed over to a successor is counted once;
    - with `limit=1`, paging walks the students and then the former students;
    - a former-kind cursor with `q` answers `422`.
28. The Finances page lists a debtor and a creditor with D2's wording.
29. Pressing «С долгом» lists only the debtor, with «Долг всего: … у 1 ученика» and «Показано: 1».
30. Back after pressing the chip restores the unfiltered list.
31. A withdrawn card's non-zero ledger shows under «Бывшие ученики» as a row without a link, under its label.
32. «Финансы» is in the tutor sidebar after «Сообщения» and in the phone More sheet. A student has neither, and `/finances` shows the student the not-found page.
33. CI's bundle check passes. The readiness report records the entry size at the branch cut and after.

34. (both parts) The readiness report of each part has a Rendered-screen review section covering the screens below. Each part's CI `change` run passes on its branch's one commit.

## Rendered-screen review

On the local stack through `tools/dev-env.sh`, with synthetic accounts and the shared fake clock, in the built-in browser. Russian, with English for overflow, light and dark, at 1280, 800 and 360 px. The design review skill is `ui-design-review:ui-review`, run locally only.

- **F5a:** the Finances tab with one and with three ledgers, empty and full; each dialog with its error states; the lesson page's Attendance and Price rows on a one-to-one and on a group lesson.
- **F5b:** the Finances page with and without the chip, with former students, and empty.

## Previews

The previews are local, ignored by Git and not kept in the repository; the owner reviewed them before approving this plan.

Static previews in gitignored `backend/tmp/mockup/fin-f5/`, with synthetic data, both themes, desktop 1280 and 360 px, in the palette the owner chose for R17 ([interface rework plan](ui-rework.md#7-changes-in-order)):

- `card-finance.html`: the tab with two ledgers, and empty;
- `payment.html`: the payment and carry-over dialogs;
- `attendance.html`: the lesson page's rows and the attendance dialog for a group lesson;
- `finances.html`: the Finances page with the chip pressed.

## Files

- **F5a:**
  - `frontend/src/lib/format/money.ts` and its tests, `frontend/src/components/ui/MoneyField.tsx`;
  - `frontend/src/features/finance/` (the tab, dialogs, API hooks and texts) and an import-free `frontend/src/lib/api/financeKeys.ts`, which `liveRefetch.ts` imports. F5a's readiness report also records the entry size;
  - for D1a's reads: `backend/queries/finance.sql`, `repositories/finance.go`, `services/finance`, `api/finance_routes.go`, `knowledge/specs/api.md` and their tests;
  - `StudentCardPage.tsx`, `LessonPage.tsx`, `LessonDialogs.tsx`, the group edit dialog;
  - `liveRefetch.ts`, `resources.ts`;
  - the Playwright `frontend/e2e/finance-tutor.spec.ts`;
  - `knowledge/design/web/pages.md`, `states.md`, `docs/threat-model.md`;
  - `knowledge/plans/fin.md` (the two rows).
- **F5b:**
  - `backend/queries/finance.sql`, `repositories/finance.go`, `services/finance`, `api/finance_routes.go` and tests;
  - `frontend/src/features/finance/FinancesPage.tsx`, `sections.ts`, `router.tsx`, `en.ts`, `ru.ts`;
  - `knowledge/specs/api.md` if F1a lacks the route;
  - `pages.md`, `navigation.md`, `docs/threat-model.md`;
  - Playwright tests.

## Order of work

F5a, then F5b. Each is gated before the next is cut. F5a may start once F4c merges.

## Risks

- **A crowded card:** the tab keeps finance out of Overview, and the headline stays one line at 360 px (previews).
- **Money input mistakes:** a strict parser, server bounds, and the idempotency key per dialog open.
- **Entry budget:** the global chunk takes only the label, the icon, the route entry and an import-free key module, and the measured size is recorded (criterion 33).
- **Test budget:** about twelve Playwright tests, reusing the students fixtures and the shared clock. If the budget is threatened, they are consolidated into journeys.

## Owner decisions

All decided by the owner on 2026-12-01:

- **Q1:** A. The headline reads «Долг ученика» / «Предоплата» / «Баланс».
- **Q2:** A. The fine is applied afterwards, from the cancelled lesson or the tab; the cancel dialog is unchanged.
- **Q3:** A. Debtors are shown through the «С долгом» chip and the summary, ordered by name.
- **Q4:** A, the recommended option, approved with the plan. Ledgers of withdrawn or purged cards are read-only «Бывшие ученики» rows.
- **Q5:** A, the recommended option, approved with the plan. Two changes: F5a, then F5b.
- **Q6:** A. The untestable failure states are known limitations. F4 proves the server's replay, and F5a's rendered-screen review produces the states on the local stack.

**A later decision affects this plan.** On 2026-12-01 the owner answered Q5 A to [F7's task plan](fin-f7-ledger-student-ui.md#owner-decisions). It amends F5a as F7's D6a and criterion 16e define:

- `GET /finance/students/{id}/entries` carries `receipt` on payment entries;
- F5a's frontend modules sit in `src/features/finance/shared/` (money formatter, `MoneyField`, shared texts) and `src/features/finance/tutor/` (listed in `tutorOnlyFolders`);
- the key prefixes stay in `src/lib/api/financeKeys.ts`.

This lands in F5a's commit if F5a has not merged.

## Owner questions

- **Q1. How does the tutor's headline word the balance?**
  - **A (recommended):** «Долг ученика: 2 400 ₽» / «Предоплата: 1 200 ₽» / «Баланс: 0 ₽».
  - B: a bare signed amount, «Баланс: −2 400 ₽», as the student will see it.
- **Q2. Where is a cancellation fine applied?**
  - **A (recommended):** afterwards, from the cancelled lesson's page or the card's tab; the cancel dialog stays unchanged.
  - B: also a «Начислить штраф» checkbox with amount and reason inside the cancel dialog, as booking tools do.
- **Q3. How does the Finances page show debtors?**
  - **A (recommended):** a «С долгом» filter chip and the summary line, ordered by name.
  - B: debtors first by default, with no chip.
  - C: both.
- **Q4. What does the page show for ledgers of withdrawn or purged cards?**
  - **A (recommended):** read-only rows under «Бывшие ученики» with the balance, no link.
  - B: also a ledger page with its entries and undo, which needs its own route and review.
- **Q5. One change or two?**
  - **A (recommended):** F5a (card, dialogs and lesson page), then F5b (the Finances page and its route).
  - B: one change.
- **Q6. How are the failure states proved that no allowed test technique can produce?** These are the payment's lost answer (a network error or a `5xx` after the write may have committed) and the attendance dialog's partial failure. Playwright allows no request failure outside `language.spec.ts`, mocks are forbidden, and the end-to-end deployment is shared per worker.
  These rows are covered by the question:
  - criterion 6;
  - criterion 16;
  - the D7 focus rows for the lost-answer state, the reopen prompt and a failed attendance participant;
  - the reused-key status, which only a forged request can produce;
  - the alert row for other refusals of a single-write dialog.

  **Criterion 16 at F5a's branch cut.** F5a checks whether F4's mark route refuses a participant whose relationship has been removed or withdrawn meanwhile, with a participant-level `404` or `409`.
  - If it does, criterion 16 and its focus row become a real Playwright test with no interception. The Arrange changes two participants, discards one participant's relationship through the API, and then saves.
  - If it does not, they stay under this question.
  - **A (recommended):** record these as known limitations of F5a in `knowledge/reviews/slice-10-known-limitations.md`, carried to the stage's slice review. The server's replay under one key is proved by F4's integration tests. In F5a's rendered-screen review, which the implementing agent runs and the stage's frontend reviewer repeats (ovc-verify), the reviewer produces the states on the local stack and reviews them rendered:
  - the lost-answer state, by stopping the local backend process before a submit;
  - the partial failure, by the real refusal described below where F4 gives one, or else recorded as not produced. The reused-key status gets no test.
  - B: add a restartable backend helper to the end-to-end fixtures. A test holds a request with `page.route` and stops the backend. It then releases the request with `route.continue()` without arguments, which is already allowed, so the request fails. Last, it restarts the backend. This works for the payment and for the second participant of an attendance save, and needs no interception change. It is a test-tooling change with its own review, and a run-time cost from restarting a worker's backend. Stopping the process changes no database connection, so the database rules of `AGENTS.md` Testing are not touched; the reviewers of that change confirm it. The reused-key status still gets no test.
  - C: an owner-approved, narrow exception in `AGENTS.md` and ADR-0009 item 9, with the frontend lint configuration, letting `frontend/e2e/finance-tutor.spec.ts` call `route.abort()` without arguments on the payment request and on one attendance request. That change meets the security trigger (agent configuration), so it needs its own security review. The reused-key status still gets no test.
