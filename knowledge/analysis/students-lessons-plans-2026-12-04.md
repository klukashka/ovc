# Query plans of the Students list's current lesson and no-lesson filter (2026-12-04)

Status: agent record of the project owner's measurement run of 2026-12-04. It is evidence, not a decision.

Outcome: the scan of a card's open lessons is bounded with the partial index `lessons_relationship_open_idx` on `lessons (relationship_id, starts_at, id) WHERE status IN ('scheduled', 'live')`, migration `backend/migrations/00051_lessons_open_by_card.sql`, rather than with a lower bound on `starts_at`. The owner's decision of 2026-12-04 left the choice between the two to this measurement. The run after the index is recorded below once the owner has made it.

## Why

The visual redesign's supplementary slice review (`knowledge/reviews/slice-10-ui-redesign-slice-review.md`, finding 3) found that the Students list's current-lesson query and its `no_lesson` filter scan a card's whole lesson history. Both run on every load of the tutor's Students page, so their cost grows with the years a tutor works with a student.

## Method

- **Test:** `TestStudentsLessonsMeasurement` in `backend/internal/api/students_lessons_measurement_test.go`, behind the build tag `students_lessons_measurement`, so no check runs it.
- **Data:** synthetic only, seeded through the integration-test fixture's own test database:
  - one tutor with 101 cards, 100 of them active, in 5 groups of 20;
  - 150 ended one-to-one lessons per active card;
  - 50 ended lessons per group, each with its frozen roster;
  - 5 future scheduled lessons per active card;
  - one live one-to-one lesson and one live group lesson with its roster;
  - then `ANALYZE`.
- **Statements:** the test reads `ListCardsCurrentLesson` from `backend/queries/lessons.sql` and `ListTutorRelationships` from `backend/queries/relationships.sql`, so the plans are those of the committed queries. It runs `EXPLAIN (ANALYZE, BUFFERS)` on:
  - `current_lesson_page`: a page of 50 cards;
  - `no_lesson_list`: active and provisional cards with `no_lesson`, limit 51.
- **Run:** by the owner on the idle laptop, through the main checkout's `tools/dev-env.sh`, on the change's roster fix before the index migration. Its queries and measurement test are identical to the merged ones; only the migration and this record were added afterwards:

  ```
  /Users/klukashka/Work/ovc/tools/dev-env.sh go test -tags students_lessons_measurement ./internal/api -run '^TestStudentsLessonsMeasurement$' -count=1 -parallel=1 -timeout=30m -v
  ```

## Results before the index (2026-12-04, about 17:50 local time)

Recorded lines, verbatim:

- `event=measurement.students_lessons_setup cards=101 groups=5 own_history=15150 roster_rows_seeded=5000 future=505 lessons=15907 roster_rows=5020 page=50`
- `current_lesson_page`:
  - top node: `Nested Loop Left Join (cost=109.18..5456.16 rows=50 width=270) (actual time=0.040..0.885 rows=21.00 loops=1)`, `Buffers: shared hit=882`;
  - the own-lesson branch is a BitmapOr of `lessons_live_ends_idx`, plus a BitmapAnd of `lessons_relationship_starts_idx` (rows=150.02 loops=50) and `lessons_scheduled_ends_idx` (rows=505 loops=50), with `Buffers: shared hit=500`;
  - `Planning Time: 0.474 ms`, `Execution Time: 0.909 ms`.
- `no_lesson_list`:
  - `Seq Scan on relationships … Rows Removed by Filter: 102`;
  - SubPlan 2 is `Seq Scan on lessons own (cost=0.00..585.84 rows=507 width=32) (actual time=0.692..0.724 rows=507.00 loops=1)` with `Filter: (status = ANY ('{scheduled,live}'::text[]))`, `Rows Removed by Filter: 15400`, `Buffers: shared hit=387`;
  - `Planning Time: 0.330 ms`, `Execution Time: 0.804 ms`.
- `--- PASS: TestStudentsLessonsMeasurement (4.01s)`, `ok ovc/backend/internal/api 4.606s`.

A second run on the same commit and worktree printed the same setup line and the same plan shapes, with these timings:

- `current_lesson_page`: `Planning Time: 0.670 ms`, `Execution Time: 1.370 ms`.
- `no_lesson_list`: `Planning Time: 0.469 ms`, `Execution Time: 1.259 ms`. SubPlan 2 was again `Seq Scan on lessons own … Rows Removed by Filter: 15400`, `Buffers: shared hit=387`, actual time `1.100..1.141`.
- `--- PASS: TestStudentsLessonsMeasurement (1.08s)`.

The plans are stable across the two runs. The timings differ by under a millisecond, which is noise at this size. The finding rests on the plan shapes and on the rows read, not on the timings.

## Reading

- **`no_lesson_list`:** the own-lesson `NOT EXISTS` is a hashed subplan over a sequential scan of every lesson in the database. It reads 15 907 rows to keep 507, so its cost grows with all lesson history, not with the tutor's open lessons.
- **`current_lesson_page`:** each card's own-lesson branch reads that card's whole history through `lessons_relationship_starts_idx`, 150 rows per card. It then intersects them with every scheduled or live lesson through the two ends indexes, 505 rows per card. Both grow with history.
- **Group branch:** it already uses the partial `lessons_group_scheduled_idx`.
- **Roster branch:** it may read every roster row of the student account through `lesson_roster_student_idx`, across all tutors, and then look up each lesson to keep the live ones. That read grows with the student's group-lesson history. It showed no cost at this size: 50 roster rows per student. The join is an inner join, so the planner may instead start from the few live lessons through `lessons_live_starts_idx` and probe the roster's primary key. The run after the index records which plan it chooses.

## Choice

- **A lower bound on `starts_at` does not fit.** The `no_lesson` filter has no time condition: a scheduled lesson of next year still counts. A bound on the current-lesson branch would also have to cover the longest lesson plus its end grace exactly, or it would drop a running long lesson.
- **The partial index fits both statements.** It holds only scheduled and live lessons, so it grows with a card's open lessons and not with its history:
  - for `no_lesson`, it serves the per-card probe of the own-lesson `NOT EXISTS`;
  - for the current lesson, it serves the ordered `LIMIT 1` of the own-lesson branch.

  Both predicates, `status IN ('scheduled', 'live')` and `status = 'live' OR (status = 'scheduled' AND starts_at <= now)`, imply the index's predicate, so the planner may use it.

## Results after the index

Pending: the owner's run of the same command on the change's final commit. Acceptance criterion 2 of the change, no sequential scan or full-history read of a card's lessons, is checked against that run.
