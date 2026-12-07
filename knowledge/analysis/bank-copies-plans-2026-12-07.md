# Task bank copy query plans, 2026-12-07

Status: agent record. Measurement of change B3c-a of the task bank stage, as the [B3c plan](../plans/bank-b3c-copies.md#measurement) defines it. B3c-a measures every statement of the plan's list except the basket read and a draw's candidate read, which B3c-b measures in its own record.

## Earlier runs

1. **On commit `f6faf1fa0603b7f8cf3daa39fcb9bde975f47e59`** (`feat/bank-copies-r3`), run by the owner on 2026-12-07, the test failed and then hung until its 30-minute timeout: `FAIL ovc/backend/internal/api 1800.648s`. The full output is kept outside the repository with SHA-256 `9ca46e70d20b48faedde4f25851cf93540a32d009e02fb15b22064e122afa71f`.
   - `duplicate_keys` failed with `ERROR: insert or update on table "bank_copy_keys" violates foreign key constraint "bank_copy_keys_link_fkey" (SQLSTATE 23503)`. Each statement was explained in its own rolled-back transaction, so the links that `duplicate_links` had copied were gone when the key copy ran.
   - The test failed while that transaction was still open, so the cleanup waited on it until the timeout.
   - The test now runs a statement's preparing statement, the link copy, in the same transaction before explaining the key copy, and rolls the transaction back before it fails.
2. **On commit `1006d9f214cd48abf369ed74d1cd11d889f5446f`** (`feat/bank-copies-r4`), run by the owner on 2026-12-07, the test passed, `--- PASS: TestBankCopiesMeasurement (2.36s)`, but one statement failed the criterion. The full output is kept outside the repository with SHA-256 `d3486354f3dbbe2447c5fa336edc985a60bbae01fad13efbe631a4b78a1fe29d`.
   - `purge_link_batch` read the table as `Seq Scan on bank_source_links  (cost=0.00..981.69 rows=40069 width=47) (actual time=0.008..1.839 rows=40000.00 loops=1)`, the outer side of a `Hash Semi Join` whose 500 candidates came from `bank_source_links_tutor_idx`. `Execution Time: 5.261 ms`.
   - The delete now also filters its outer side by the tutor, `AND tutor_id = @tutor_id`, as the expiry batch filters its outer side by `removed_at`, so the planner reads it through `bank_source_links_tutor_idx`.

## Run

- Test: `TestBankCopiesMeasurement` in `backend/internal/api/bank_copies_measurement_test.go`, build tag `bank_copies_measurement`.
- Tree: commit `cccbed463c91898ad6a719075addd6db1135a71c` (`feat/bank-copies-r5`).
- Run by the owner on 2026-12-07 on the idle laptop, through the main checkout's `tools/dev-env.sh`. The load was not recorded.
- The seeded tables were vacuumed and analysed (`VACUUM (ANALYZE)`) before the plans were explained.
- Outcome line: `--- PASS: TestBankCopiesMeasurement (2.36s)`.
- The full output is kept outside the repository with SHA-256 `c3b61ba8e9ddd295dccc54ad27c1c7dd4c7c1f5ae9e622b689cc1442ad2f517a`, and is reproduced under Output below.

## Setup

```
event=measurement.bank_copies_setup shared_tasks=20000 owner_tasks=10000 owner_links=20000 other_tutors=10 other_links=20000
```

The measured tutor holds 20,000 of the 40,000 links, half of the table.

## Results against the criterion

| Statement | Access | Execution time |
|---|---|---|
| `reconcile_read` | Index Scan using `bank_source_links_pkey` | 0.011 ms |
| `reconcile_mark_removed` | Index Scan using `bank_source_links_pkey` under the `Update` | 0.072 ms |
| `reconcile_restore` | Index Scan using `bank_source_links_removed_idx` under the `Update` | 0.005 ms |
| `link_from_copy` | Index Scan using `bank_source_links_pkey` in a `Nested Loop` under the `Insert` | 0.075 ms |
| `link_from_key_read` | Index Scan using `bank_copy_keys_pkey` | 0.007 ms |
| `duplicate_links` | Index Scan using `bank_source_links_pkey` under the `Insert` | 0.144 ms |
| `duplicate_keys` | Index Scan using `bank_copy_keys_pkey` under the `Insert` | 0.119 ms |
| `warning_read` | `Merge Join` of Index Scans using `bank_source_links_pkey` and `bank_copy_keys_pkey` | 0.016 ms |
| `source_names_read` | Index Scan using `bank_source_links_pkey`, then `shared_tasks_pkey` per link | 0.018 ms |
| `source_names_page` | Index Scan using `bank_source_links_pkey`, then `shared_tasks_pkey` per link | 0.025 ms |
| `copy_lock_states` | `LockRows` over a Bitmap Index Scan on `shared_tasks_pkey` | 0.056 ms |
| `copy_lock_content` | `LockRows` over a Bitmap Index Scan on `shared_tasks_pkey` | 0.033 ms |
| `expiry_batch` | Index Scan using `bank_source_links_removed_idx` on both sides of a `Hash Semi Join` | 3.100 ms |
| `purge_link_batch` | Index Scan using `bank_source_links_tutor_idx` on both sides of a `Hash Semi Join` | 3.886 ms |

## Findings

1. **No statement reads a table by `Seq Scan`.** The output holds no `Seq Scan` line, so no statement reads `bank_source_links`, `bank_copy_keys`, `shared_tasks` or `bank_tasks` by one. `bank_basket_entries` does not exist in B3c-a.
2. **The expiry and takedown lookups use their indexes.** The expiry batch reads both of its sides through `bank_source_links_removed_idx`, and the restore reads through the same index. B3c-a's takedown checks are the copy locks, `copy_lock_states` and `copy_lock_content`, and the held-link reads, which reach `shared_tasks` through `shared_tasks_pkey`. The lookup of every copy of one source, through `bank_source_links_shared_task_idx`, belongs to B4's takedown command and its measurement.
3. **The batches are bounded.** Each of the expiry and purge batches deletes 500 links, its `LIMIT`. Each delete also fires the `bank_copy_keys_link_fkey` trigger once per deleted link, `calls=500`.
4. **The purge batch reads the tutor's links per batch.** Its outer side reads all 20,000 of the measured tutor's links through `bank_source_links_tutor_idx` to delete 500 of them, in 3.886 ms. That cost falls as the purge proceeds, since each batch leaves fewer links, and the purge runs in the worker, not in a request.
5. **A draw's candidate read is not measured here.** Draws and the basket belong to B3c-b, whose record covers them and that part of the criterion.
6. So the plan's criterion is met for the statements B3c-a adds.

## Output

The saved output follows, unchanged except that each tab of its last line is written as four spaces, because the documentation check refuses hard tabs.

```text
=== RUN   TestBankCopiesMeasurement
    bank_copies_measurement_test.go:250: event=measurement.bank_copies_setup shared_tasks=20000 owner_tasks=10000 owner_links=20000 other_tutors=10 other_links=20000
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=Index Scan using bank_source_links_pkey on bank_source_links  (cost=0.41..24.37 rows=10 width=40) (actual time=0.006..0.007 rows=10.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=  Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=  Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=  Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=  Buffers: shared hit=8
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=Planning Time: 0.031 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_read line=Execution Time: 0.011 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=Update on bank_source_links  (cost=0.44..24.44 rows=0 width=0) (actual time=0.051..0.051 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=  Buffers: shared hit=23
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=  ->  Index Scan using bank_source_links_pkey on bank_source_links  (cost=0.44..24.44 rows=9 width=14) (actual time=0.005..0.006 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=        Filter: ((removed_at IS NULL) AND (block_id <> ALL ('{02ec60e3-abff-4cd0-9f59-44bb137547df,12bec6d3-e2e7-47c9-b8e8-0517d9642889,38f3e32b-2c42-42ac-8e90-47eb5ee1a854,68a57d83-28d7-4e92-8b2f-3e6765c75eb7,8d462bea-910e-4923-89dc-8395a13467a4,91c6945b-f6b6-43e3-91be-842d4b89d68f,c64b8fe1-d9b8-47f3-abb1-e1c62940bc62,cbb3167c-b08a-4834-84ef-83dbac400f01,cf625f36-1909-487f-a495-8d367396ddb6}'::uuid[])))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=        Rows Removed by Filter: 9
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=  Buffers: shared hit=3
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=Planning Time: 0.024 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_mark_removed line=Execution Time: 0.072 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=Update on bank_source_links  (cost=0.31..4.33 rows=0 width=0) (actual time=0.002..0.002 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=  Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=  ->  Index Scan using bank_source_links_removed_idx on bank_source_links  (cost=0.31..4.33 rows=1 width=14) (actual time=0.002..0.002 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=        Index Cond: (removed_at >= '2030-02-08 10:00:00+00'::timestamp with time zone)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=        Filter: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid) AND (block_id = ANY ('{02ec60e3-abff-4cd0-9f59-44bb137547df,12bec6d3-e2e7-47c9-b8e8-0517d9642889,38f3e32b-2c42-42ac-8e90-47eb5ee1a854,68a57d83-28d7-4e92-8b2f-3e6765c75eb7,8d462bea-910e-4923-89dc-8395a13467a4,91c6945b-f6b6-43e3-91be-842d4b89d68f,c64b8fe1-d9b8-47f3-abb1-e1c62940bc62,cbb3167c-b08a-4834-84ef-83dbac400f01,cf625f36-1909-487f-a495-8d367396ddb6,f5ddd2ec-411d-4e7c-b57b-54bbdc184680}'::uuid[])))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=  Buffers: shared hit=3
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=Planning Time: 0.023 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=reconcile_restore line=Execution Time: 0.005 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Insert on bank_source_links  (cost=0.41..9.92 rows=0 width=0) (actual time=0.016..0.016 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=  Buffers: shared hit=12
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=  ->  Nested Loop  (cost=0.41..9.92 rows=1 width=89) (actual time=0.005..0.006 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=        ->  ProjectSet  (cost=0.00..0.03 rows=1 width=32) (actual time=0.001..0.002 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=              ->  Result  (cost=0.00..0.01 rows=1 width=0) (actual time=0.000..0.000 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=        ->  Index Scan using bank_source_links_pkey on bank_source_links source  (cost=0.41..8.44 rows=1 width=73) (actual time=0.003..0.003 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=              Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid) AND (block_id = (unnest('{02ec60e3-abff-4cd0-9f59-44bb137547df}'::uuid[]))))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=              Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=              Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=  Buffers: shared hit=3
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Planning Time: 0.049 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Trigger for constraint bank_source_links_tutor_id_fkey: time=0.010 calls=1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Trigger for constraint bank_source_links_shared_task_id_fkey: time=0.041 calls=1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_copy line=Execution Time: 0.075 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=Index Scan using bank_copy_keys_pkey on bank_copy_keys  (cost=0.41..8.44 rows=1 width=54) (actual time=0.005..0.005 rows=1.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=  Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid) AND (block_id = ANY ('{02ec60e3-abff-4cd0-9f59-44bb137547df}'::uuid[])))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=  Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=  Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=  Buffers: shared hit=15
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=Planning Time: 0.023 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=link_from_key_read line=Execution Time: 0.007 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=Insert on bank_source_links  (cost=0.41..24.37 rows=0 width=0) (actual time=0.034..0.034 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=  Buffers: shared hit=90
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=  ->  Index Scan using bank_source_links_pkey on bank_source_links bank_source_links_1  (cost=0.41..24.37 rows=10 width=112) (actual time=0.003..0.005 rows=10.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=        Buffers: shared hit=8
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=Planning Time: 0.019 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=Trigger for constraint bank_source_links_tutor_id_fkey: time=0.024 calls=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=Trigger for constraint bank_source_links_shared_task_id_fkey: time=0.081 calls=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_links line=Execution Time: 0.144 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=Insert on bank_copy_keys  (cost=0.41..24.37 rows=0 width=0) (actual time=0.025..0.026 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=  Buffers: shared hit=48
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=  ->  Index Scan using bank_copy_keys_pkey on bank_copy_keys bank_copy_keys_1  (cost=0.41..24.37 rows=10 width=135) (actual time=0.002..0.004 rows=10.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=  Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=Planning Time: 0.026 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=Trigger for constraint bank_copy_keys_link_fkey: time=0.090 calls=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=duplicate_keys line=Execution Time: 0.119 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=Merge Join  (cost=0.83..48.79 rows=9 width=103) (actual time=0.007..0.010 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=  Merge Cond: (link.block_id = copied.block_id)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=  Buffers: shared hit=8
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=  ->  Index Scan using bank_source_links_pkey on bank_source_links link  (cost=0.41..24.37 rows=9 width=57) (actual time=0.004..0.004 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Filter: (removed_at IS NULL)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Rows Removed by Filter: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=  ->  Index Scan using bank_copy_keys_pkey on bank_copy_keys copied  (cost=0.41..24.37 rows=10 width=112) (actual time=0.002..0.003 rows=10.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=  Buffers: shared hit=9
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=Planning Time: 0.069 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=warning_read line=Execution Time: 0.016 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=Nested Loop  (cost=0.70..99.11 rows=9 width=32) (actual time=0.006..0.012 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=  Buffers: shared hit=31
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=  ->  Index Scan using bank_source_links_pkey on bank_source_links link  (cost=0.41..24.37 rows=9 width=32) (actual time=0.003..0.004 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = '7ffb44fb-a4ba-4119-914c-5d0553caf77c'::uuid))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Filter: (removed_at IS NULL)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Rows Removed by Filter: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Buffers: shared hit=4
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=  ->  Index Scan using shared_tasks_pkey on shared_tasks shared  (cost=0.29..8.30 rows=1 width=32) (actual time=0.001..0.001 rows=1.00 loops=9)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Index Cond: (id = link.shared_task_id)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Index Searches: 9
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=        Buffers: shared hit=27
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=  Buffers: shared hit=30
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=Planning Time: 0.090 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_read line=Execution Time: 0.018 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=Nested Loop  (cost=0.70..191.97 rows=18 width=48) (actual time=0.013..0.019 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=  Buffers: shared hit=37
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=  ->  Index Scan using bank_source_links_pkey on bank_source_links link  (cost=0.41..46.48 rows=18 width=48) (actual time=0.010..0.011 rows=9.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Index Cond: ((item_kind = 'template'::text) AND (item_id = ANY ('{7ffb44fb-a4ba-4119-914c-5d0553caf77c,0b3c7a52-3f7e-4e21-9a3d-5c1f0e2d4b6a}'::uuid[])))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Filter: (removed_at IS NULL)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Rows Removed by Filter: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Index Searches: 2
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=  ->  Index Scan using shared_tasks_pkey on shared_tasks shared  (cost=0.29..8.08 rows=1 width=32) (actual time=0.001..0.001 rows=1.00 loops=9)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Index Cond: (id = link.shared_task_id)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Index Searches: 9
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=        Buffers: shared hit=27
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=  Buffers: shared hit=12
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=Planning Time: 0.065 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=source_names_page line=Execution Time: 0.025 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=LockRows  (cost=152.83..153.08 rows=20 width=61) (actual time=0.042..0.049 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=  Buffers: shared hit=62
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=  ->  Sort  (cost=152.83..152.88 rows=20 width=61) (actual time=0.039..0.039 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=        Sort Key: id
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=        Sort Method: quicksort  Memory: 25kB
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=        Buffers: shared hit=22
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=        ->  Bitmap Heap Scan on shared_tasks  (cost=81.95..152.40 rows=20 width=61) (actual time=0.015..0.033 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=              Recheck Cond: (id = ANY ('{7e210791-0616-4de3-9c8e-c009690d58b8,7e227602-53f0-4096-89a1-93bb51ca329b,7e22dcd4-c4ce-48f0-b112-58e141990bf8,7e25d3af-8bfe-4558-a255-7b495d6e7a34,7e2a523c-3f31-4064-aa3b-a18b562bda1f,7e2a6d1a-d75b-4c15-939e-0bd790fe98ac,7e2bb24b-19c6-4c8e-a9d3-95404f441302,7e2d53a3-5517-4cb0-b48e-f4e5cf7902eb,7e2e6a6c-1e41-4940-8b28-52744edc46f7,7e3528f3-fbe6-4846-9b72-d525ed9f9984,7e36a0f2-2a5f-4f4f-9dce-e722e631627b,7e3871e8-b229-4d9d-b336-68940dbdf0b7,7e38d1f4-de00-488a-b480-91a2d8d7c2cf,7e3b4552-2203-4ab9-aae5-16ae01c9da9f,7e3d09a2-6494-44b0-88a3-0d3891b261e4,7e40e667-8679-4fee-9c92-c082a939363d,7e41126f-e126-4206-a2bc-10f85422d8f4,7e4266e0-0fef-4a92-a862-267bdfe7472d,7e4292b7-d34e-498a-8d58-0a7b0e387719,7e43d926-e22e-4e10-a50f-4486897bc107}'::uuid[]))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=              Heap Blocks: exact=20
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=              Buffers: shared hit=22
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=              ->  Bitmap Index Scan on shared_tasks_pkey  (cost=0.00..81.90 rows=20 width=0) (actual time=0.009..0.009 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=                    Index Cond: (id = ANY ('{7e210791-0616-4de3-9c8e-c009690d58b8,7e227602-53f0-4096-89a1-93bb51ca329b,7e22dcd4-c4ce-48f0-b112-58e141990bf8,7e25d3af-8bfe-4558-a255-7b495d6e7a34,7e2a523c-3f31-4064-aa3b-a18b562bda1f,7e2a6d1a-d75b-4c15-939e-0bd790fe98ac,7e2bb24b-19c6-4c8e-a9d3-95404f441302,7e2d53a3-5517-4cb0-b48e-f4e5cf7902eb,7e2e6a6c-1e41-4940-8b28-52744edc46f7,7e3528f3-fbe6-4846-9b72-d525ed9f9984,7e36a0f2-2a5f-4f4f-9dce-e722e631627b,7e3871e8-b229-4d9d-b336-68940dbdf0b7,7e38d1f4-de00-488a-b480-91a2d8d7c2cf,7e3b4552-2203-4ab9-aae5-16ae01c9da9f,7e3d09a2-6494-44b0-88a3-0d3891b261e4,7e40e667-8679-4fee-9c92-c082a939363d,7e41126f-e126-4206-a2bc-10f85422d8f4,7e4266e0-0fef-4a92-a862-267bdfe7472d,7e4292b7-d34e-498a-8d58-0a7b0e387719,7e43d926-e22e-4e10-a50f-4486897bc107}'::uuid[]))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=                    Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=                    Buffers: shared hit=2
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=  Buffers: shared hit=3
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=Planning Time: 0.031 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_states line=Execution Time: 0.056 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=LockRows  (cost=152.83..153.08 rows=20 width=215) (actual time=0.017..0.022 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=  Buffers: shared hit=62
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=  ->  Sort  (cost=152.83..152.88 rows=20 width=215) (actual time=0.015..0.016 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=        Sort Key: id
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=        Sort Method: quicksort  Memory: 29kB
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=        Buffers: shared hit=22
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=        ->  Bitmap Heap Scan on shared_tasks  (cost=81.95..152.40 rows=20 width=215) (actual time=0.007..0.012 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=              Recheck Cond: (id = ANY ('{7e210791-0616-4de3-9c8e-c009690d58b8,7e227602-53f0-4096-89a1-93bb51ca329b,7e22dcd4-c4ce-48f0-b112-58e141990bf8,7e25d3af-8bfe-4558-a255-7b495d6e7a34,7e2a523c-3f31-4064-aa3b-a18b562bda1f,7e2a6d1a-d75b-4c15-939e-0bd790fe98ac,7e2bb24b-19c6-4c8e-a9d3-95404f441302,7e2d53a3-5517-4cb0-b48e-f4e5cf7902eb,7e2e6a6c-1e41-4940-8b28-52744edc46f7,7e3528f3-fbe6-4846-9b72-d525ed9f9984,7e36a0f2-2a5f-4f4f-9dce-e722e631627b,7e3871e8-b229-4d9d-b336-68940dbdf0b7,7e38d1f4-de00-488a-b480-91a2d8d7c2cf,7e3b4552-2203-4ab9-aae5-16ae01c9da9f,7e3d09a2-6494-44b0-88a3-0d3891b261e4,7e40e667-8679-4fee-9c92-c082a939363d,7e41126f-e126-4206-a2bc-10f85422d8f4,7e4266e0-0fef-4a92-a862-267bdfe7472d,7e4292b7-d34e-498a-8d58-0a7b0e387719,7e43d926-e22e-4e10-a50f-4486897bc107}'::uuid[]))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=              Heap Blocks: exact=20
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=              Buffers: shared hit=22
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=              ->  Bitmap Index Scan on shared_tasks_pkey  (cost=0.00..81.90 rows=20 width=0) (actual time=0.004..0.004 rows=20.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=                    Index Cond: (id = ANY ('{7e210791-0616-4de3-9c8e-c009690d58b8,7e227602-53f0-4096-89a1-93bb51ca329b,7e22dcd4-c4ce-48f0-b112-58e141990bf8,7e25d3af-8bfe-4558-a255-7b495d6e7a34,7e2a523c-3f31-4064-aa3b-a18b562bda1f,7e2a6d1a-d75b-4c15-939e-0bd790fe98ac,7e2bb24b-19c6-4c8e-a9d3-95404f441302,7e2d53a3-5517-4cb0-b48e-f4e5cf7902eb,7e2e6a6c-1e41-4940-8b28-52744edc46f7,7e3528f3-fbe6-4846-9b72-d525ed9f9984,7e36a0f2-2a5f-4f4f-9dce-e722e631627b,7e3871e8-b229-4d9d-b336-68940dbdf0b7,7e38d1f4-de00-488a-b480-91a2d8d7c2cf,7e3b4552-2203-4ab9-aae5-16ae01c9da9f,7e3d09a2-6494-44b0-88a3-0d3891b261e4,7e40e667-8679-4fee-9c92-c082a939363d,7e41126f-e126-4206-a2bc-10f85422d8f4,7e4266e0-0fef-4a92-a862-267bdfe7472d,7e4292b7-d34e-498a-8d58-0a7b0e387719,7e43d926-e22e-4e10-a50f-4486897bc107}'::uuid[]))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=                    Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=                    Buffers: shared hit=2
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=  Buffers: shared hit=15
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=Planning Time: 0.032 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=copy_lock_content line=Execution Time: 0.033 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=Delete on bank_source_links  (cost=33.84..218.82 rows=0 width=0) (actual time=1.539..1.540 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=  Buffers: shared hit=1734
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=  ->  Hash Semi Join  (cost=33.84..218.82 rows=6 width=71) (actual time=0.347..1.407 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=        Hash Cond: ((bank_source_links.item_kind = "ANY_subquery".item_kind) AND (bank_source_links.item_id = "ANY_subquery".item_id) AND (bank_source_links.block_id = "ANY_subquery".block_id))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=        Buffers: shared hit=661
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=        ->  Index Scan using bank_source_links_removed_idx on bank_source_links  (cost=0.28..154.16 rows=3939 width=47) (actual time=0.006..0.817 rows=4000.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              Index Cond: (removed_at < '2030-02-08 10:00:00+00'::timestamp with time zone)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              Buffers: shared hit=586
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=        ->  Hash  (cost=24.81..24.81 rows=500 width=106) (actual time=0.338..0.339 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              Buckets: 1024  Batches: 1  Memory Usage: 74kB
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              Buffers: shared hit=75
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=              ->  Subquery Scan on "ANY_subquery"  (cost=0.28..24.81 rows=500 width=106) (actual time=0.113..0.299 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                    Buffers: shared hit=75
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                    ->  Limit  (cost=0.28..19.81 rows=500 width=49) (actual time=0.002..0.150 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                          Buffers: shared hit=75
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                          ->  Index Scan using bank_source_links_removed_idx on bank_source_links expired  (cost=0.28..154.16 rows=3939 width=49) (actual time=0.002..0.130 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                                Index Cond: (removed_at < '2030-02-08 10:00:00+00'::timestamp with time zone)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                                Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=                                Buffers: shared hit=75
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=Planning:
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=  Buffers: shared hit=11
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=Planning Time: 0.079 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=Trigger for constraint bank_copy_keys_link_fkey: time=1.528 calls=500
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=expiry_batch line=Execution Time: 3.100 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=Delete on bank_source_links  (cost=32.32..908.57 rows=0 width=0) (actual time=2.739..2.740 rows=0.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=  Buffers: shared hit=1320
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=  ->  Hash Semi Join  (cost=32.32..908.57 rows=31 width=71) (actual time=0.145..2.629 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=        Hash Cond: ((bank_source_links.item_kind = "ANY_subquery".item_kind) AND (bank_source_links.item_id = "ANY_subquery".item_id) AND (bank_source_links.block_id = "ANY_subquery".block_id))
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=        Buffers: shared hit=320
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=        ->  Index Scan using bank_source_links_tutor_idx on bank_source_links  (cost=0.29..718.84 rows=19974 width=47) (actual time=0.008..1.448 rows=20000.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              Buffers: shared hit=310
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=        ->  Hash  (cost=23.28..23.28 rows=500 width=106) (actual time=0.135..0.136 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              Buckets: 1024  Batches: 1  Memory Usage: 74kB
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=              ->  Subquery Scan on "ANY_subquery"  (cost=0.29..23.28 rows=500 width=106) (actual time=0.004..0.098 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                    Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                    ->  Limit  (cost=0.29..18.28 rows=500 width=41) (actual time=0.002..0.059 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                          Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                          ->  Index Scan using bank_source_links_tutor_idx on bank_source_links candidate  (cost=0.29..718.84 rows=19974 width=41) (actual time=0.002..0.040 rows=500.00 loops=1)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                                Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                                Index Searches: 1
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=                                Buffers: shared hit=10
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=Planning Time: 0.076 ms
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=Trigger for constraint bank_copy_keys_link_fkey: time=1.125 calls=500
    bank_copies_measurement_test.go:253: event=measurement.bank_copies_plan statement=purge_link_batch line=Execution Time: 3.886 ms
--- PASS: TestBankCopiesMeasurement (2.36s)
PASS
ok      ovc/backend/internal/api    2.980s
```
