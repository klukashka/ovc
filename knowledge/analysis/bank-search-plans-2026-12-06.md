# Task bank search query plans, 2026-12-06

Status: agent record. Measurement of change B3b of the task bank stage, as the [B3b plan](../plans/bank-b3b-shared-read.md#measurement-needs) defines it.

## Earlier runs

1. **On commit `b8ad94c97a646ce02218d73eae5eaa6e69d3a06a`** the run stopped while seeding: the node seed's untyped `NULL` values made a `UNION` fail with `UNION types text and uuid cannot be matched`. The seed now types them as `NULL::uuid`. No plan was explained.
2. **On commit `d837e7f2c2b681f056bb2a58ee5d3bf10524c780`**, run by the owner on 2026-12-06 at about 04:27 local time, every statement met the criterion except one: `exam_structure_availability` took `Execution Time: 186.651 ms`, with JIT compilation (`Total 15.711 ms`). The full output is kept outside the repository with SHA-256 `0050a97cab4da6ab5986a5ce043a000fd583140b4e5848288ef65c293c9ef23a`.
   - The count ran as two correlated subplans, each looped once per structure line (`loops=20`).
   - The shared subplan rechecked about 3,250 heap rows of the subject and exam per line (`Heap Blocks: exact=65000`).
   - The own subplan filtered the tutor's 10,000 tasks per line through `bank_tasks_budget_idx` (`Rows Removed by Filter: 9425`).
   - Under 500 ms, but it grows with the number of lines times the subject's tasks, so the query was changed before readiness: it now counts each bank once, grouped by line, over two new indexes, `shared_tasks_structure_line_idx` on `(state, exam_id, subject_id, line)` and `bank_tasks_structure_line_idx` on `(tutor_id, exam_id, subject_id, line)` for live tasks.

## Run

- Test: `TestBankSearchMeasurement` in `backend/internal/api/bank_search_measurement_test.go`, build tag `bank_search_measurement`.
- Tree: commit `0e329840a0a222659de6c72f44060c60fdbdf7e6` (`feat/bank-shared-read-r4`).
- Run by the owner on 2026-12-06, at about 12:24 local time, on the idle laptop, through the main checkout's `tools/dev-env.sh`. The load was not recorded.
- Outcome line: `--- PASS: TestBankSearchMeasurement (7.27s)`.
- The full output is kept outside the repository, with SHA-256 `7a03a157084fcccf2838a76b1d02fdb62e71a81f62d1900198d50368179e0fbd`. The lines below are quoted from it.

## Setup

```
event=measurement.bank_search_setup nodes=228 shared_tasks=50000 owner_tasks=10000 other_tutors=10 other_tasks=20000
```

Of the 50,000 shared tasks 45,000 are listed. The frequent word matches all 45,000 listed tasks, 90% of the table's rows; the rare word matches 50 tasks, none of them listed.

## Plans

| Statement | Plan | Execution time |
|---|---|---|
| `shared_listing` | `Index Scan using shared_tasks_listing_idx on shared_tasks`, `Index Cond: (state = 'listed'::text)` | 0.043 ms |
| `shared_total` | `Index Only Scan using shared_tasks_listing_idx on shared_tasks`, `Heap Fetches: 0` | 4.400 ms |
| `shared_listing_topic` | `Index Scan using shared_tasks_listing_place_idx on shared_tasks` | 0.238 ms |
| `shared_total_topic` | `Index Only Scan using shared_tasks_listing_place_idx on shared_tasks`, `Heap Fetches: 0` | 0.069 ms |
| `shared_listing_frequent_q` | `Index Scan using shared_tasks_listing_idx on shared_tasks`, `Filter: (search @@ '''реш'' \| ''решите'''::tsquery)` | 0.027 ms |
| `shared_total_frequent_q` | `Seq Scan on shared_tasks (cost=0.00..13250.00 rows=45022 width=16) (actual time=0.007..18.935 rows=45000.00 loops=1)`, `Rows Removed by Filter: 5000` | 20.147 ms |
| `shared_listing_rare_q` | `Bitmap Index Scan on shared_tasks_search_gin_idx` under a `Bitmap Heap Scan on shared_tasks` | 0.362 ms |
| `shared_total_rare_q` | `Bitmap Index Scan on shared_tasks_search_gin_idx` under a `Bitmap Heap Scan on shared_tasks` | 0.026 ms |
| `own_listing_folder` | `Index Scan using bank_tasks_folder_listing_idx on bank_tasks`, `Index Cond: ((tutor_id = …) AND (folder_id = …))` | 0.038 ms |
| `own_total_folder` | `Index Only Scan using bank_tasks_folder_listing_idx on bank_tasks`, `Heap Fetches: 0` | 0.020 ms |
| `own_listing_q` | `Index Scan using bank_tasks_search_idx on bank_tasks`, `Index Cond: (tutor_id = …)`, `Filter: (search @@ …)` | 0.052 ms |
| `own_total_q` | `Index Scan using bank_tasks_budget_idx on bank_tasks (cost=0.29..2714.29 rows=9476 width=16) (actual time=0.018..4.544 rows=9500.00 loops=1)`, `Index Cond: (tutor_id = …)`, `Filter: (search @@ …)` | 4.834 ms |
| `exam_structure_availability` | `Merge Left Join` of `bank_exam_structures_pkey` with two `GroupAggregate` nodes over `Index Scan using shared_tasks_structure_line_idx` and `Index Scan using bank_tasks_structure_line_idx`, no JIT | 10.623 ms |

## Findings

1. **Every statement takes under 500 ms.** The slowest is `shared_total_frequent_q` at 20.147 ms, about 1% of the 2 s statement timeout.
2. **A `q` that matches a minority of rows uses the GIN index.** The rare word's listing and total both run a `Bitmap Index Scan on shared_tasks_search_gin_idx`.
3. **A `q` that matches most rows does not.** The planner reads the frequent word through the listing index with a filter, stopping after one page of 21 rows, and counts its total with a `Seq Scan on shared_tasks`. The word matches all 45,000 listed tasks, so reading the table beats fetching 45,000 rows through the GIN index. The owner accepted a `Seq Scan` on `shared_tasks` for any total or listing whose filter matches most rows, under 500 ms, on 2026-12-06; the [B3b plan's criterion](../plans/bank-b3b-shared-read.md#measurement-needs) records it.
4. **The own listing probes per tutor.** Every own statement starts from an index whose leading column is `tutor_id`. `own_total_q` counts the frequent word through `bank_tasks_budget_idx` with a filter: the word matches 9,500 of the tutor's 10,000 tasks, so the per-tutor probe beats the GIN index. No statement reads `bank_tasks` by `Seq Scan`.
5. **The exam structure count no longer grows with its lines.** It fell from 186.651 ms to 10.623 ms: each bank is read once over its new structure index and grouped by line, instead of once per line, and JIT no longer runs.
