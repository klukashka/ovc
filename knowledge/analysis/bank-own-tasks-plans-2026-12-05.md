# Own task bank query plans, 2026-12-05

Status: agent record. Measurement of change B3a of the task bank stage, as the [B3a plan](../plans/bank-b3a-own-tasks.md#measurement-needs) defines it.

## First run: criterion not met

### Run

- Test: `TestBankOwnTasksMeasurement` in `backend/internal/api/bank_own_measurement_test.go`, build tag `bank_own_measurement`.
- Tree: commit `48717c3706609ea1fd14375cfde830ffd5797eb2` (`feat/bank-own-tasks-r3`).
- Run by the owner on 2026-12-05, about 12:35 local time, on the idle laptop, through the main checkout's `tools/dev-env.sh`. The one-minute load was 2.6.
- The seeded tables were analysed (`ANALYZE`), not vacuumed, before the plans were explained.
- Outcome line: `--- PASS: TestBankOwnTasksMeasurement (1.92s)`.

The lines below are those relayed from the owner's terminal. The full output was not kept.

### Setup

```
event=measurement.bank_own_setup folders=1000 templates=2000 owner_tasks=10000 other_tutors=10 other_tasks=20000 bank_tasks=30000
```

### Plans

| Statement | Plan | Execution time |
|---|---|---|
| `row_cap_count` | `Seq Scan on bank_tasks (cost=0.00..1534.00 rows=10000 width=24) (actual time=0.003..1.340 rows=10000.00 loops=1)`, `Filter: (tutor_id = '01000000-…'::uuid)`, `Rows Removed by Filter: 20000`, `Buffers: shared hit=1159` | 2.027 ms |
| `budget_sum` | Index Only Scan using `bank_tasks_budget_idx`, `Heap Fetches: 9500` | 1.024 ms |
| `folder_has_contents` | index scans only | 0.016 ms |
| `own_task_read` | Index Scan using `bank_tasks_id_tutor_key` | 0.007 ms |
| `versioned_save` | Index Scan using `bank_tasks_id_tutor_key` | 0.096 ms |
| `purge_reference_batch` | `Seq Scan on attachment_references … rows=0` | 0.008 ms |
| `purge_task_batch` | Index Only Scan using `bank_tasks_tutor_idx` | 0.153 ms |

### Findings

1. **The row-cap count fails the criterion.** It runs as a `Seq Scan` on `bank_tasks`.
   - The count reads `deleted_at` for its live total.
   - The `(tutor_id, id)` index does not hold `deleted_at`, so no index could answer the count alone.
   - The measured tutor holds a third of the table, so the planner preferred reading the whole table to fetching 10,000 heap rows.
2. **The budget sum met the criterion, but fetched 9,500 heap rows.** The seeded tables had not been vacuumed, so the visibility map was empty. Autovacuum sets it on a table at rest, so the unvacuumed seed overstates the heap fetches.
3. **`attachment_references` was empty in the seed,** so the plan of `purge_reference_batch` was explained on an empty table and says nothing about its cost at scale. Its `Seq Scan` is on `attachment_references`, not on `bank_tasks`, so it is outside the criterion. A later measurement that seeds references would cover it.

### Changes made for the second run

- **Index.** Migration `00052_bank_own_tasks.sql` creates `bank_tasks_tutor_idx` as `(tutor_id, id) INCLUDE (deleted_at)`, so the count of live and all tasks can be an index-only scan.
- **Seed.** The test runs `VACUUM (ANALYZE)` on the seeded tables instead of `ANALYZE`, so the visibility map is set as autovacuum leaves it on a table at rest.

The plan's criterion requires a second run, recorded as a new section of this record.

## Second run: criterion met

### Run

- Same test.
- Tree: commit `3efa65ef6e54c06890f3e5ac7fa10297f0798f26` (`feat/bank-own-tasks-r4`), which holds the two changes above.
- Run by the owner on 2026-12-05 on the idle laptop, through the main checkout's `tools/dev-env.sh`.
- The output was saved as `bank-own-measurement-r4.log` in the session's scratch folder, SHA-256 `8337fcaf6cd8f658a5df1ad422d2658a83b065e2cc8707936a9c734f48efb66b`, 117 lines.
- Outcome line: `--- PASS: TestBankOwnTasksMeasurement (1.67s)`.

### Results against the criterion

| Statement | Access to `bank_tasks` | Heap fetches | Execution time |
|---|---|---|---|
| `row_cap_count` | Index Only Scan using `bank_tasks_tutor_idx`, per-tutor `Index Cond` | 0 | 0.869 ms |
| `budget_sum` | Index Only Scan using `bank_tasks_budget_idx`, the budget's partial index | 0 | 0.707 ms |
| `folder_has_contents` | Index Only Scan using `bank_tasks_folder_listing_idx` (never executed: a template answered first) | 0 | 0.016 ms |
| `own_task_read` | Index Scan using `bank_tasks_id_tutor_key` | — | 0.017 ms |
| `versioned_save` | Index Scan using `bank_tasks_id_tutor_key` | — | 0.102 ms |
| `purge_reference_batch` | Index Only Scan using `bank_tasks_id_tutor_key` (never executed: no references) | 0 | 0.014 ms |
| `purge_task_batch` | Index Only Scan using `bank_tasks_tutor_idx`, then Index Scan using `bank_tasks_pkey` | 0 | 0.295 ms |

- No statement has a `Seq Scan` on `bank_tasks`.
- The budget sum is an index-only scan on its partial index.
- The counts probe per tutor.
- So the plan's criterion is met.
- The only `Seq Scan` is on the empty `attachment_references` in `purge_reference_batch`. It is outside the criterion, as the first run's findings say.

### Output

The saved output follows, unchanged except that each tab of its last line is written as four spaces, because the documentation check refuses hard tabs.

```text
=== RUN   TestBankOwnTasksMeasurement
    bank_own_measurement_test.go:198: event=measurement.bank_own_setup folders=1000 templates=2000 owner_tasks=10000 other_tutors=10 other_tasks=20000 bank_tasks=30000
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=Aggregate  (cost=593.41..593.42 rows=1 width=16) (actual time=0.860..0.861 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=  Buffers: shared hit=94
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=  ->  Index Only Scan using bank_tasks_tutor_idx on bank_tasks  (cost=0.41..543.41 rows=10000 width=24) (actual time=0.007..0.552 rows=10000.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=        Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=        Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=        Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=        Buffers: shared hit=94
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=  Buffers: shared hit=4
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=Planning Time: 0.045 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=row_cap_count line=Execution Time: 0.869 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=Aggregate  (cost=478.04..478.05 rows=1 width=8) (actual time=0.702..0.703 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=  Buffers: shared hit=66
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=  ->  Index Only Scan using bank_tasks_budget_idx on bank_tasks  (cost=0.29..454.29 rows=9500 width=8) (actual time=0.004..0.463 rows=9499.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Filter: (id <> '84ba3b20-e996-43d5-9f75-bd48d793d01d'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Rows Removed by Filter: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=        Buffers: shared hit=66
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=  Buffers: shared hit=21
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=Planning Time: 0.060 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=budget_sum line=Execution Time: 0.707 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=Result  (cost=3.15..3.16 rows=1 width=1) (actual time=0.008..0.008 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=  Buffers: shared hit=6
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=  InitPlan 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=    ->  Append  (cost=0.15..21.14 rows=7 width=4) (actual time=0.007..0.008 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=          Buffers: shared hit=6
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=          ->  Index Only Scan using folders_parent_idx on folders children  (cost=0.15..4.17 rows=1 width=4) (actual time=0.002..0.002 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Cond: ((parent_id = '15665bab-6649-434d-bb40-3c48f192d585'::uuid) AND (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Buffers: shared hit=1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=          ->  Index Scan using materials_search_idx on materials  (cost=0.12..8.14 rows=1 width=4) (actual time=0.001..0.001 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Filter: (folder_id = '15665bab-6649-434d-bb40-3c48f192d585'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Buffers: shared hit=2
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=          ->  Index Only Scan using templates_folder_listing_idx on templates  (cost=0.28..4.32 rows=2 width=4) (actual time=0.003..0.003 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Cond: ((tutor_id = '01000000-0000-0000-0000-000000000000'::uuid) AND (folder_id = '15665bab-6649-434d-bb40-3c48f192d585'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Buffers: shared hit=3
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=          ->  Index Only Scan using bank_tasks_folder_listing_idx on bank_tasks  (cost=0.41..4.47 rows=3 width=4) (never executed)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Cond: ((tutor_id = '01000000-0000-0000-0000-000000000000'::uuid) AND (folder_id = '15665bab-6649-434d-bb40-3c48f192d585'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=                Index Searches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=  Buffers: shared hit=246
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=Planning Time: 0.264 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=folder_has_contents line=Execution Time: 0.016 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=Index Scan using bank_tasks_id_tutor_key on bank_tasks  (cost=0.29..8.31 rows=1 width=290) (actual time=0.013..0.013 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=  Index Cond: ((id = '84ba3b20-e996-43d5-9f75-bd48d793d01d'::uuid) AND (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=  Filter: (deleted_at IS NULL)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=  Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=  Buffers: shared hit=3
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=  Buffers: shared hit=37
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=Planning Time: 0.053 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=own_task_read line=Execution Time: 0.017 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=Update on bank_tasks  (cost=0.29..8.31 rows=0 width=0) (actual time=0.088..0.088 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=  Buffers: shared hit=41
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=  ->  Index Scan using bank_tasks_id_tutor_key on bank_tasks  (cost=0.29..8.31 rows=1 width=239) (actual time=0.003..0.003 rows=1.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=        Index Cond: ((id = '84ba3b20-e996-43d5-9f75-bd48d793d01d'::uuid) AND (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=        Filter: (deleted_at IS NULL)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=        Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=        Buffers: shared hit=3
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=  Buffers: shared hit=1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=Planning Time: 0.024 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=versioned_save line=Execution Time: 0.102 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=Limit  (cost=4.32..4.32 rows=1 width=16) (actual time=0.010..0.010 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=  ->  Sort  (cost=4.32..4.32 rows=1 width=16) (actual time=0.009..0.009 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=        Sort Key: attachment_references.attachment_id
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=        Sort Method: quicksort  Memory: 25kB
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=        ->  Nested Loop  (cost=0.29..4.31 rows=1 width=16) (actual time=0.002..0.003 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=              ->  Seq Scan on attachment_references  (cost=0.00..0.00 rows=1 width=32) (actual time=0.002..0.002 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=                    Filter: (ref_kind = 'bank_task'::text)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=              ->  Index Only Scan using bank_tasks_id_tutor_key on bank_tasks  (cost=0.29..4.31 rows=1 width=16) (never executed)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=                    Index Cond: ((id = attachment_references.ref_id) AND (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid))
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=                    Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=                    Index Searches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=  Buffers: shared hit=53
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=Planning Time: 0.085 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_reference_batch line=Execution Time: 0.014 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=Delete on bank_tasks  (cost=7.38..722.64 rows=0 width=0) (actual time=0.282..0.283 rows=0.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=  Buffers: shared hit=500
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=  ->  Nested Loop  (cost=7.38..722.64 rows=100 width=46) (actual time=0.136..0.261 rows=100.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=        Buffers: shared hit=304
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=        ->  HashAggregate  (cost=7.09..8.09 rows=100 width=56) (actual time=0.130..0.136 rows=100.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Group Key: "ANY_subquery".id
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Batches: 1  Memory Usage: 32kB
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Buffers: shared hit=4
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              ->  Subquery Scan on "ANY_subquery"  (cost=0.41..6.84 rows=100 width=56) (actual time=0.098..0.117 rows=100.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                    Buffers: shared hit=4
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                    ->  Limit  (cost=0.41..5.84 rows=100 width=16) (actual time=0.004..0.013 rows=100.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                          Buffers: shared hit=4
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                          ->  Index Only Scan using bank_tasks_tutor_idx on bank_tasks candidate  (cost=0.41..543.41 rows=10000 width=16) (actual time=0.003..0.008 rows=100.00 loops=1)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                                Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                                Heap Fetches: 0
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                                Index Searches: 1
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=                                Buffers: shared hit=4
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=        ->  Index Scan using bank_tasks_pkey on bank_tasks  (cost=0.29..7.14 rows=1 width=22) (actual time=0.001..0.001 rows=1.00 loops=100)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Index Cond: (id = "ANY_subquery".id)
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Index Searches: 100
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=              Buffers: shared hit=300
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=Planning:
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=  Buffers: shared hit=15
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=Planning Time: 0.066 ms
    bank_own_measurement_test.go:201: event=measurement.bank_own_plan statement=purge_task_batch line=Execution Time: 0.295 ms
--- PASS: TestBankOwnTasksMeasurement (1.67s)
PASS
ok      ovc/backend/internal/api    2.346s
```
