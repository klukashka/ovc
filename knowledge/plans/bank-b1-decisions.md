# Task plan: B1, the task bank stage's decisions and threat model (`docs/bank-decisions`)

Status: approved by the owner on 2026-12-04 with the answers under Owner decisions; merges after RX and B0. Written against `main` at `c3a32783` ("Record the interface rework stage's first slice review") with the stage plan of `docs/bank-plan-r2` (`1ae438d0`). Statements that this change adds to `docs/` and `AGENTS.md` stay pending owner review.

- **Plan row:** B1 of the [task bank stage plan](task-bank.md#7-changes-in-order). Its trigger is "met (agent configuration and the threat model; authorization; answer-key visibility)", and it depends on B0 and on RX having merged. See also the plan's acceptance criterion 2 and section 6.
- **Line references** are at `c3a32783`. They are rechecked on the `main` the branch is cut from.

## Sources

- **Stage plan** `knowledge/plans/task-bank.md`, revision 4, approved by the owner on 2026-12-04. It holds:
  - decisions D1 to D10 (section 3);
  - the owner's answers Q1 to Q5, M1 and M2 (section 4);
  - conflicts (section 5), the contract list (section 6), the rows (section 7) and the criteria (section 8).
- **Proposal** `docs/proposals/0009-task-bank.md`: the B1 row of its Plan (line 99), its questions for the lawyer (lines 130–139), and the owner's decisions of 2026-12-01 under Decision (lines 150–165).
- **Decision records:**
  - ADR-0005, refined by this change;
  - ADR-0009, item 1 (item 14 moves to B2 under this plan's Q1 B);
  - ADR-0024, amended for the user agreement;
  - ADR-0008 (data residency), not changed.
- **Format** follows the approved task plan `knowledge/plans/fin-f1a-contracts.md`.

## Problem

The task bank's decisions exist only in a proposal and an agent-written plan. `knowledge/README.md` says plans are not decisions. The documents that every later row implements against still describe a product in which nothing about the bank exists:

- the requirements;
- the decision records;
- the signed-address and authorization rules of `AGENTS.md` and ADR-0009;
- the threat model;
- the legal record.

In particular:

- no tutor reads another party's answer keys;
- no reference kind covers a bank task;
- no operator content reaches tutors.

## Outcome

One documentation commit lands the decision and threat parts of section 6 of the stage plan:

- FR-6.4 to FR-6.7 and the amendments of FR-14, FR-16 and FR-18;
- one decision record for the operator-curated task bank;
- the header lines that link it from ADR-0005 and ADR-0024;
- the amendment of ADR-0009 item 1;
- the two `AGENTS.md` bullets;
- two new threat entries and twelve amended ones;
- the legal record marked `[verify]`.

No code, migration, test, specification of behaviour or rendered page changes. The specifications and screen design are B2.

## Scope

**In B1:** the files listed under "Files and order of work".

**Not in B1:**

- every specification and design file (B2);
- proposal 0009's status change to `accepted` (B2, stage plan section 6);
- the package-layers rows (B3a, B3b, B4);
- the reference studies (BR1 to BR4);
- the finance stage's contracts.

## Facts the plan relies on (checked at `c3a32783`)

- **Fact 1. Free identifiers.**
  - The last decision record is `docs/decisions/0026-github-hosting-and-ci.md`, and the last threat is T-49 (`docs/threat-model.md:97`).
  - FR-6 ends at FR-6.3 (`docs/requirements/functional.md:70`), and FR-16 has only FR-16.1 (`:169`).
  - `git grep` finds ADR-0027, T-50 and T-51 only in the finance plans. The finance stage's [F1a task plan](fin-f1a-contracts.md), D1, approved on 2026-12-01, takes the next free numbers at its own branch cut. So B1 takes ADR-0027, T-50 and T-51 if they are still free at its cut (stage plan section 5, "Numbers").
- **Fact 2. Signed addresses.**
  - `AGENTS.md:77` and ADR-0009 item 1 (`0009-owner-approved-exceptions-and-visibility.md:17-26`) list the referencing items: a message; from slice 8 a material, template or lesson; from slice 9 an issue's snapshot, answers or a review revision.
  - The bank's kinds are not among them.
  - F1a (fact 2 there) will later add the finance kinds to the same bullet. B1 merges first, because `BANK` precedes `FIN`.
- **Fact 3. Authorization.** `AGENTS.md:70-74` names three relationship rules. None of them covers content that every tutor reads.
- **Fact 4. Search lock exception.**
  - ADR-0009 item 14 (`:50`) and the "Fakes are the only test doubles" bullet of `AGENTS.md` (`:106`) allow one lock pattern: `LOCK TABLE messages IN ACCESS EXCLUSIVE MODE`, only in `backend/internal/api/chat_search_test.go`.
  - The owner chose Q2 A on 2026-12-04, extending it to the bank's search.
  - The bank's table names are fixed only by B2's `data-model.md` (Q1 below).
- **Fact 5. Legal documents.**
  - ADR-0024 item 4 (`0024-legal-documents-and-student-data.md:18`) makes the user agreement a public offer of the free service, reviewed by a lawyer before the first deployment.
  - Item 6 (`:20`) makes the operator's contact a constant or operator setting.
  - The legal outline's last section, "Facts the policy needs that the repository does not settle" (`knowledge/analysis/legal-documents-outline-2026-11-23.md:100`), collects open items.
- **Fact 6. Threat assets.**
  - The assets list (`threat-model.md:7-15`) names "answer keys" only as part of a tutor's practice. It has no operator content.
  - The entries to amend are T-5 (`:53`), T-9 (`:57`), T-13 (`:61`), T-14 (`:62`), T-18 (`:66`), T-20 (`:68`), T-22 (`:70`), T-27 (`:75`), T-30 (`:78`), T-34 (`:82`), T-35 (`:85`) and T-48 (`:96`).
  - T-41 (`:88`) covers this change's edit of `AGENTS.md`.
- **Fact 7. ADR-0005's header** already carries "superseded in part by ADR-0014" (`0005-tutor-centric-domain.md:3`, `:7`). Refinements elsewhere use the "Amended by" form (`0008-hosting-and-data-residency.md:6-8`).
- **Fact 8. The gate is not documentation-only.** `AGENTS.md` lies outside `docs/` and `knowledge/`. So the merge gate is a `full` run (`tools/merge-gate.sh` `docs_only_change`, as `fin-f1a-contracts.md` fact 10 describes).

## Decisions

- **D1. Identifiers are taken at the branch cut.** If ADR-0027, T-50 and T-51 are free on the `main` the branch is cut from, B1 uses them. Otherwise it takes the next free ones and replaces every mention in `knowledge/plans/task-bank.md` in the same commit, with a changelog line there. The finance plans are not edited: F1a renumbers itself (F1a D1).
- **D2. Requirements** (pending owner review, each marked "(task bank stage, pending owner review)"):
  - **FR-6.4:** every active tutor with a confirmed email searches and filters a shared bank of tasks the operator publishes, checks an answer to an automatically scored block, opens a task's solution, and copies tasks into their own bank or basket.
  - **FR-6.5:** a tutor keeps an own bank of tasks in the same taxonomy, private to them, and saves a builder block to it.
  - **FR-6.6:** a tutor collects up to 100 tasks in a basket and builds a template from it, from a draw per line or topic, or as a full exam variant.
  - **FR-6.7:** the builder's add-block bar copies tasks from either bank into the template.
  - **Amended FR-14.2:** operator files count against no tutor's quota, also in copies and snapshots.
  - **New FR-16.2:** the operator imports, publishes, takes down and restores shared tasks, and maintains the taxonomy and exam structures with the command-line tool, each action audited.
  - **Amended FR-18.2:** the export holds the own bank's tasks and the basket.
  - FR-6's closing line links the bank's decision record. Its specification link is added in B2.
- **D3. One decision record, ADR-0027 "An operator-curated task bank".** Status "accepted" on the merge date, "decided by the project owner on 2026-12-01 with proposal 0009 and on 2026-12-04 with the task bank stage plan, wording pending owner review". It has Context, Decision, Alternatives, Consequences and "Where it is applied". Its Decision covers, from the stage plan's D1 to D10 and the proposal's Decision:
  - **Banks and readers:** the shared and own banks; the readers and refusals.
  - **Keys:** keys visible to every reader, with the accepted key-lookup residual; Check and Solution.
  - **Source links:** on the tutor's side only, with the 30-day window of Q3 A.
  - **Content:** no attribution of persons; the taxonomy and exam structures maintained by the operator.
  - **Import:** through `ovc-admin`, with pictures staged in PostgreSQL and moved by the worker, so `ovc-admin` holds no storage credentials (Q1 A of the stage plan).
  - **Takedown and snapshots:** tombstones and restore; ordinary and legal takedown; the snapshot erasure fallback (an audited `ovc-admin` command for named issues).
  - **Notices:** the notice channel and the target times of Q4 A, each `[verify]`.
  - **Not built now:** tutor contributions to the shared bank, as later decisions; the monetisation answers M1 A and M2 A, as "recorded for later proposals, nothing built".

  Its Alternatives repeat the proposal's. Its Consequences list the `[verify]` questions (D7). Its header carries "Refines: ADR-0005" and "Amends: ADR-0024".

- **D4. Header lines**, in the form of `0008-hosting-and-data-residency.md:6-8`, each "(pending owner review)":
  - ADR-0005 gains `- Refined by: [ADR-0027](0027-….md): tutors read operator content in the shared bank; no tutor reaches another tutor's own bank`;
  - ADR-0024 gains `- Amended by: [ADR-0027](0027-….md): the user agreement's task bank section and the notice channel`.

  `docs/decisions/README.md` gains ADR-0027's row.

- **D5. `AGENTS.md` and ADR-0009** (T-41). Exactly two bullets change, each with "(task bank stage, decided by the owner on 2026-12-04, pending owner review)":
  - **Credentials in URLs** (`AGENTS.md:77`) and ADR-0009 item 1 gain: "from the task bank stage, an own-bank task (reference kind `bank_task`), for its owning tutor while the task exists, and a shared task (`shared_task`), for every reader of the bank while the task is listed, re-checked when the address is served". Every existing bound stays: the 10-minute lifetime, and the binding to attachment, kind, item and disposition.
  - **Authorization** (`AGENTS.md:70-74`) gains a fourth sub-bullet: "every active tutor with a confirmed email reads the shared task bank the operator publishes; a tutor's own bank is reached only by that tutor, and a student reaches no bank route".
  - The extension of ADR-0009 item 14 and of the "Fakes are the only test doubles" bullet (`AGENTS.md:106`) to the bank's search moves to B2 (Q1 B), and B1 records that move in a changelog line of the stage plan.
- **D6. Threat model.**
  - **Assets:** the list gains "Operator content: the shared bank's tasks, keys, solutions and pictures, and the rights in them".
  - **T-50, keys readable by every tutor.** Controls: no keys in listings, the per-task Solution, rate limits, `no-store`, the Issue warning, and no source link in snapshots. Residual, accepted by the owner on 2026-12-01: a student with a tutor account finds the key of a shared task issued unchanged, and a shared picture's identifier, generated name and metadata mark a task as from the bank.
  - **T-51, imported content.** It covers rights, untrusted text and pictures, notices, takedown, tombstones, the operator tooling and staged pictures. Residuals:
    - a legal takedown also removes copies a tutor edited;
    - it cannot reach copies retyped or pasted by hand, including a block re-sent under a new identifier without a link.
  - **The twelve amendments** of fact 6, as the stage plan's section 6 and proposal 0009's B1 row list them. Each is worded "specified, pending implementation in B<n>" with the row that implements it, so the model never claims a control the code lacks.
  - **T-41:** names this change's two bullets and B2's extension of item 14.
  - **The status line** records the change.
- **D7. Legal record**, as F1a's Q4 A placed its own: ADR-0027's Consequences list each `[verify]` item:
  - the six questions for the lawyer of proposal 0009;
  - the user agreement's bank section and the notice channel;
  - the target times of Q4 A: one working day for an authority's notice, three otherwise.

  The legal outline's last section gains one bullet per item, linking the record. OVC stays the only operator. There is no new processor and no service outside Russia.

## Components, contracts and documents

The change touches:

- the requirements;
- one new decision record and the decision index;
- ADR-0005, ADR-0009 and ADR-0024;
- `AGENTS.md`;
- the threat model;
- the legal outline.

No component's behaviour changes.

## Verification tier and security trigger

**Standard tier, security trigger met.** The families are:

- agent configuration (`AGENTS.md`, ADR-0009, T-41);
- authorization;
- answer-key visibility;
- the threat model itself.

Following the pre-release rule of ovc-verify, this task plan gets no security-profile planning review. Before readiness, one fresh standard reviewer and one fresh security-profile reviewer review the complete diff. Each gets the stage plan and proposal 0009 as the approved sources to check fidelity against.

## Threat mapping

| Threat | Effect | Criteria |
|---|---|---|
| T-41 | Affected: D5 changes `AGENTS.md` and ADR-0009 | 5, 6 |
| T-50, T-51 | New (D6) | 4 |
| T-5, T-9, T-13, T-14, T-18, T-20, T-22, T-27, T-30, T-34, T-35, T-48 | Amended in text only, each pending its row | 4 |
| ADR-0005, ADR-0024 | Refined and amended by ADR-0027 (D4) | 3 |

## Observability

No code, so no event changes in B1. ADR-0027 states the logging contract that B2 writes into `observability.md`: no query, answer or task text in any record, and counts and identifiers only for operator actions.

## Acceptance criteria

Numbers follow D1. If D1 shifts them, each criterion uses the allocated numbers.

1. `grep -c "FR-6\.[4-7]" docs/requirements/functional.md` prints at least 4. `grep -c "task bank stage, pending owner review" docs/requirements/functional.md` prints at least 7 (FR-6.4 to FR-6.7, FR-14.2, FR-16.2, FR-18.2).
2. `ls docs/decisions/0027-*.md` lists one file, and `grep -c "pending owner review" docs/decisions/0027-*.md` prints at least 1.
3. Decision record links:
   - `grep -c "^- Refines: \[ADR-0005\]\|^- Amends: \[ADR-0024\]" docs/decisions/0027-*.md` prints 2;
   - `grep -c "^- Refined by: \[ADR-0027\]" docs/decisions/0005-tutor-centric-domain.md` prints 1;
   - `grep -c "^- Amended by: \[ADR-0027\]" docs/decisions/0024-legal-documents-and-student-data.md` prints 1, and both lines contain "pending owner review";
   - `docs/decisions/README.md` has a row for ADR-0027.
4. Threat model:
   - `grep -c "^| T-50 \|^| T-51 " docs/threat-model.md` prints 2;
   - `grep -n "Operator content" docs/threat-model.md` shows the assets line;
   - for each of the twelve amended threats, `grep -n "^| T-<n> " docs/threat-model.md` contains "task bank stage";
   - `grep -n "^| T-50 " docs/threat-model.md` contains "accepted by the owner".
5. Signed addresses and authorization:
   - `grep -c "bank_task" AGENTS.md docs/decisions/0009-owner-approved-exceptions-and-visibility.md` and the same for `shared_task` print at least 1 for each file;
   - `grep -n "reads the shared task bank" AGENTS.md` prints the authorization sub-bullet;
   - `git diff -U0 main -- AGENTS.md` shows hunks only inside the "Authorization" and "Credentials in URLs" bullets.
6. Search lock (Q1 B): `grep -c "bank_search" AGENTS.md docs/decisions/0009-owner-approved-exceptions-and-visibility.md` prints 0 for each file; ADR-0027's "Where it is applied" names B2 as the change that amends item 14; the stage plan's changelog has a revision 5 line recording the move.
7. Legal record and decision content:
   - `grep -c "\[verify\]" docs/decisions/0027-*.md` prints at least 8;
   - `knowledge/analysis/legal-documents-outline-2026-11-23.md` links ADR-0027 at least 8 times in its last section;
   - `grep -n "30 days" docs/decisions/0027-*.md` and `grep -n "PostgreSQL" docs/decisions/0027-*.md` each print a line (Q3 A, Q1 A of the stage plan);
   - `grep -n "snapshot" docs/decisions/0027-*.md` shows the erasure fallback.
8. `git diff --name-only main` lists only the files under "Files and order of work". No file under `backend/`, `frontend/`, `knowledge/specs/`, `.claude/` or `.github/` changes.
9. The merge gate's `full` run passes (fact 8).

## Files and order of work

1. `docs/decisions/0027-operator-curated-task-bank.md`, `docs/decisions/README.md`, and the header lines of `0005-tutor-centric-domain.md` and `0024-legal-documents-and-student-data.md` (D1, D3, D4).
2. `docs/requirements/functional.md` (D2).
3. `docs/threat-model.md` (D6).
4. `AGENTS.md` and `docs/decisions/0009-owner-approved-exceptions-and-visibility.md` (D5).
5. `knowledge/analysis/legal-documents-outline-2026-11-23.md` (D7).
6. `knowledge/plans/task-bank.md`: the revision 5 changelog line (Q1 B), B2's row, and the renumbering if D1 renumbers; this task plan as `knowledge/plans/bank-b1-decisions.md`.

The decision record comes first, so that the requirements and threats cite it.

## Change checks

These come from `docs/development.md`'s change-check table:

- Gitleaks over staged changes;
- the documentation checks over every Markdown file;
- the full check list, because `AGENTS.md` lies outside the documentation folders.

A `change` dispatch runs all five CI jobs, and the merge gate is a `full` run. Markdown is edited by hand, and no formatter runs on it.

## Rendered-screen review

Not applicable: no rendered page changes.

## Known limitations

None expected. Between B1 and the rows that implement them, the threat entries carry "pending implementation in B<n>", which is the repository's existing convention.

## Risks

- **Collision with the finance stage's F1a.** Both edit `AGENTS.md:77`, ADR-0009 item 1 and the threat model. D1 settles the numbers. F1a's D9 already says that it merges the finance kinds into the bullet that B1 rewords and shows the owner the merged bullet.
- **Wording an exception before the table exists.** Q1 below decides whether item 14 is reworded now or in B2.
- **Fidelity drift** from the stage plan and the proposal. Both reviewers check each statement against the cited decision.
- **The legal record outruns the lawyer.** Every legal statement is `[verify]`, and nothing in B1 publishes text to users.

## Owner questions

- **Q1. When are ADR-0009 item 14 and the `AGENTS.md` test-double bullet extended to the bank's search (stage plan Q2 A)?**
  - **A:** in B1, as the stage plan's section 6 orders. The new wording names `backend/internal/api/bank_search_test.go` and "the bank's task tables named in `knowledge/specs/data-model.md`". The exception would then point at tables that B2 names afterwards.
  - **B (recommended):** in B2, together with `data-model.md`, so that the exception names its exact tables in the same commit that defines them, as item 14 names `messages`. The stage plan's B1 criterion bullet for Q2 then moves to B2, recorded in a changelog line of the stage plan. B2 meets the agent configuration family for this.
- **Q2. How does ADR-0005 show the refinement?**
  - **A (recommended):** a "Refined by: ADR-0027" header line. ADR-0005 stays whole, because the shared bank adds operator content that every tutor reads and changes no relationship rule.
  - **B:** "Amended by", the form other amendments use, which reads as a change to ADR-0005's rules.
- **Q3. When may B1 merge?**
  - **A (recommended):** after RX has merged and B0 has merged, as the stage plan orders.
  - **B:** as soon as this task plan is approved, before RX.

## Owner decisions

The owner answered every question with the recommended option and approved this plan on 2026-12-04, relayed by the coordinating session:

- **Q1:** B. The search-test exception of ADR-0009 item 14 and the `AGENTS.md` test-double bullet moves to B2, with a changelog line in the stage plan.
- **Q2:** A. ADR-0005 gains a "Refined by: ADR-0027" header line.
- **Q3:** A. B1 merges after RX and after B0.

## Implementation notes

- Issuing has been a page since change U2 of the interface rework plan, so ADR-0027 and the stage plan say "Issue page" where proposal 0009 says "Issue dialog".
