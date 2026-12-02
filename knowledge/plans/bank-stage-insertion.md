# Task plan: insert the task bank stage into the sub-slices of slice 10 (`chore/bank-stage-insertion`)

Status: approved in principle by the owner on 2026-12-01; wording pending owner review. The change touches `AGENTS.md`, `.claude/` and `docs/` only as this plan lists.

## Problem

On 2026-12-01 the owner decided to insert a new sub-slice of slice 10, the task bank stage (`BANK`), between the interface rework stage (`UI`) and the finance stage (`FIN`). Its scope is proposal 0009, the task bank (`docs/proposals/0009-task-bank.md`): a shared task bank imported by the operator, each tutor's own banks and their entry from the task builder.

`AGENTS.md`, ADR-0011 and ovc-verify name the sub-slices of slice 10 in order for the slice tier, and say that inserting one changes that sentence, meets the security trigger and needs the owner's approval, which the owner gave. The same three files, the development guide and the [interface rework plan](ui-rework.md) also send the interface rework stage's leftovers to the finance stage's list: the first slice review's record, the supplementary review's record (row RX), the follow-ups of both reviews, and every commit in no list that merges after the first review started ("the finance stage until its review starts"). With `BANK` inserted, the earliest sub-slice whose review has not started is `BANK`, so those sentences would contradict the generic rule.

## Outcome

Every file that lists the sub-slices names `BANK` between `UI` and `FIN`; every rule that sends the interface rework stage's records, follow-ups and commits in no list to the finance stage sends them to the task bank stage instead; the stage order rule says the task bank stage starts after the redesign rows merge. Nothing else changes.

## Exact edits

- `AGENTS.md`, slice-tier bullet: `the task bank stage (`BANK`)` inserted between `UI` and `FIN`, with the marker inside the existing parenthetical on the stage names; "integration boundaries with the finance stage's commits", "the finance stage until its review starts", "go to the finance stage's list" and "the finance stage's record lists" now name the task bank stage, with a marker in the closing parenthetical.
- `docs/decisions/0011-tiered-verification.md`: the same edits in the slice tier, and a Reviewed-line entry for 2026-12-01.
- `.claude/skills/ovc-verify/SKILL.md`: the same list insertion and "the task bank stage until its review starts".
- `docs/development.md`: the list in the slice-tier paragraph, "the task bank stage until its review starts", and a Status-line entry for 2026-12-01.
- `docs/threat-model.md`: T-41's list of named stages gains the task bank stage, and a Status-line entry for 2026-12-01.
- `docs/roadmap.md`: the slice 10 intro names a task bank stage, a "Task bank stage" bullet before the finance, booking and task tracker bullet, and a Status-line entry.
- `knowledge/plans/slice-10.md`: the status line, the shape table (a `BANK` row), the not-in-scope table, D49, D51, D63 (the ordered list and a sentence recording the insertion), section 7's stage row and wave 12a, and a changelog entry.
- `knowledge/plans/ui-rework.md`: revision 24 in the status line; section 3's D1 (the order and the U0 bullets note the insertion), K2, row R, row RX and redesign rules 5, 6 and 7 send the records, follow-ups and commits in no list to the task bank stage's list, and rule 7 says the task bank stage starts after the redesign rows merge; a changelog entry.
- `knowledge/reviews/slice-10-known-limitations.md`: the header's list of sub-slice values gains `BANK`, with its marker, and two `BANK` rows track the follow-ups below.
- RX's integration boundaries, in `AGENTS.md`, ADR-0011 and rule 5 of the interface rework plan, cover the commits of the task bank stage's list and of any later sub-slice's list merged before RX's start commit; row RX's Depends-on cell gains the ADR-0018 rewording as a precondition.

Each `docs/` and `AGENTS.md` change carries "(added 2026-12-01 by the owner's decision to insert the task bank stage, pending owner review)" where words were inserted, or "amended" in place of "added" where a word was replaced, or that wording inside an existing parenthetical.

## Hits that stay unchanged, and why

- `docs/decisions/0018-targeted-checks-and-merge-gate.md` (the gate speed-up `f1d6df5` "belongs to the finance stage's scope", and "before the finance stage's first feature change"): dated records of a past gate and a past owner decision. The first is stale under rule 7 and is reworded in its own change (owner decisions and follow-ups below).
- `docs/proposals/0007-tutor-crm-scope.md`, `knowledge/analysis/*`, `knowledge/research/*`, `knowledge/design/web/pages.md`, `knowledge/plans/r4b-student-home.md`, `knowledge/plans/r1b-panel-resizing.md`, `knowledge/plans/r5b-schedule-quick-create.md`, `knowledge/plans/home-live-lesson.md`, `knowledge/plans/feature-texts-heading-focus.md`, `knowledge/plans/redesign.md` and `knowledge/plans/ui-redesign-review-scope.md`: historical plans and records, or mentions of the finance and phone stages as features, not lists of the sub-slice order.
- Known-limitations rows "Carried into the finance stage (FIN)" and "Open for the finance stage's slice review": owner or agent decisions that carried a named entry into a named stage; carrying is to a named sub-slice, not to "the next" one.
- `knowledge/plans/fin.md`: its status line and section 2 already say that once this change merges, the task bank stage's closing record takes RX's place in its list; the rest of its list rule is reworded in its own change (owner decisions and follow-ups below).
- The changelog entries of `slice-10.md` and `ui-rework.md` stay as written on their dates.
- `knowledge/plans/fin-f1a-contracts.md` facts 2 and 3 and question Q1: dated facts of a task plan written before the insertion, which already provide for the task bank stage "once inserted"; the other finance task plans name banks only as payment details.

## Tier and security trigger

Standard tier. The trigger is met: the change amends agent configuration and verification policy (`AGENTS.md`, `.claude/`, ADR-0011) and the sub-slice mapping of the slice tier, threat T-41, and updates T-41 in the same change. So one fresh standard reviewer and one fresh security-profile reviewer review the complete diff.

## Acceptance criteria

1. `grep -c -F 'the interface rework stage (`UI`), the task bank stage (`BANK`), the finance stage (`FIN`), the booking stage (`BOOK`)' AGENTS.md docs/decisions/0011-tiered-verification.md .claude/skills/ovc-verify/SKILL.md knowledge/plans/slice-10.md` prints 1 for each file.
2. ``grep -c -F 'the interface rework stage `UI`, the task bank stage `BANK`, the finance stage `FIN`' docs/development.md`` prints 1.
3. ``grep -c -F 'the interface rework stage (`UI`), the finance stage (`FIN`)'`` over the same five files prints 0 for each.
4. `grep -c -E "finance stage until its review starts|go to the finance stage's list|goes to the finance stage's list|joins the finance stage's scope|boundaries with the finance stage|commits of the finance stage's list|so the finance stage starts after"` prints 0 for `AGENTS.md`, ADR-0011, ovc-verify, the development guide and the slice 10 plan, and for `ui-rework.md` only lines that note the change "since revision 24" or are dated changelog entries.
5. `grep -c "task bank stage until its review starts"` prints 1 for `AGENTS.md`, ADR-0011, ovc-verify and the development guide.
6. `grep -c -E "(added|amended) 2026-12-01 by the owner's decision to insert the task bank stage, pending owner review"` prints at least 1 for `AGENTS.md`, ADR-0011, ovc-verify, the development guide, the threat model, the roadmap and the slice 10 plan.
7. `grep -c "the interface rework, task bank, finance, booking, task tracker and phone stages" docs/threat-model.md` prints 1, and ``grep -c '`BANK` (the task bank stage' knowledge/reviews/slice-10-known-limitations.md`` prints 1.
8. The documentation checks, Gitleaks and the agent configuration checks pass in CI.

## Change checks

`AGENTS.md` is not in the change-checks table of the development guide, so the change runs the full check list: a `change` dispatch of every check job of `.github/workflows/gate.yml`.

## Risks

- **A missed list.** Another file may name the order; the repository-wide search for "the phone stage", "finance stage" and `FIN` over `AGENTS.md`, `docs/`, `knowledge/` and `.claude/` was handled hit by hit above.
- **Commits already counted for the finance stage.** Rule 7 now sends commits in no list to the task bank stage, while ADR-0018 and `fin.md` name some of them for the finance stage, and the owner decided that the generic rule applies (below).
- **The proposal's path.** Proposal 0009 merged before this change and is cited by path, not linked.

## Owner decisions (2026-12-01)

1. **Commits in no list** that already merged and that `fin.md` section 2 and ADR-0018 count for the finance stage (for example `f1d6df5`): the owner decided that they go to the task bank stage's list, as the generic rule now says, and that `fin.md` and ADR-0018 are reworded in their own changes, not in this one.
2. **Known-limitations rows carried into `FIN`** before the insertion: the owner decided that they stay carried into `FIN`, a named stage.

Follow-ups, each tracked as a `BANK` row in `knowledge/reviews/slice-10-known-limitations.md`:

- a change that rewords the sentence of `docs/decisions/0018-targeted-checks-and-merge-gate.md` that places the gate speed-up `f1d6df5` in the finance stage's scope; it merges before the supplementary slice review (RX) starts, which row RX of the interface rework plan names as a precondition;
- a change that rewords section 2 of `knowledge/plans/fin.md` so that the commits in no list after RX's start commit go to the task bank stage's list; it merges before the task bank stage's slice review starts, and the finance stage's record (FX) maps every commit on `main` from the start commit of the task bank stage's slice review.
