# Task bank basket query plans, 2026-12-07

Status: agent record. Measurement of change B3c-b of the task bank stage, as the [B3c plan](../plans/bank-b3c-copies.md#measurement) defines it. B3c-b measures the basket's reads and writes, a draw's candidate reads, the export's basket read and the basket's purge batch; the other statements of the plan's list are in the [B3c-a record](bank-copies-plans-2026-12-07.md).

## Earlier runs

1. **On commit `2764e4c2dab395d7f5688ab7ee1dbe48af371bb8`** (`feat/bank-basket-r1`), run by the owner on 2026-12-07, the test failed while seeding, before any statement was explained: `--- FAIL: TestBankBasketMeasurement (2.05s)`. The full output is kept outside the repository with SHA-256 `c8cf7ea460c04da24bd1fc505cc74be9a7c78feb7a9fd7bf65bc8a9f0db1e9bd`.
   - The own-task seed failed with `ERROR: new row for relation "bank_tasks" violates check constraint "bank_tasks_deleted_at_root" (SQLSTATE 23514)`: it seeded every twentieth own task as deleted but kept its blocks, and a deleted task holds no blocks and no block bytes.
   - The seed now gives a deleted task `[]` as its blocks and 0 as its block bytes. The change's code was not affected.

## Run

- Test: `TestBankBasketMeasurement` in `backend/internal/api/bank_basket_measurement_test.go`, build tag `bank_basket_measurement`.
- Tree: commit `b043e9d674a0016036328d37737cb960d97a06c6` (`feat/bank-basket-r3`), on `main` at `bdc55bed`, so migration 00055 of the bank import lies below the basket's 00056.
- Run by the owner on 2026-12-07 on the idle laptop, through the main checkout's `tools/dev-env.sh`. The load was not recorded.
- The seeded tables were vacuumed and analysed (`VACUUM (ANALYZE)`) before the plans were explained, and each statement was explained in its own rolled-back transaction.
- Outcome line: `--- PASS: TestBankBasketMeasurement (2.22s)`.
- The full output is kept outside the repository with SHA-256 `5dd32087b08e961a3fdef9a38aaa0892d16064607ae195d19cdbd54676ff6d79`, and is reproduced under Output below.

## Setup

```text
event=measurement.bank_basket_setup topics=50 shared_tasks=20000 owner_tasks=10000 basket_entries=1100 other_tutors=10
```

The 20,000 shared tasks spread over 50 topics and 20 lines of one exam, every twentieth one unlisted; the measured tutor's 10,000 own tasks spread the same way, every twentieth one deleted. The measured tutor's basket holds 100 entries, some of them unavailable, and each of ten other tutors holds 100 entries, 1,100 entries in all.

## Results against the criterion

| Statement | Access | Execution time |
|---|---|---|
| `basket_drop` | Index Scan using `bank_basket_entries_position_key` under the `Delete`, with hashed subplans over Index Only Scans of `shared_tasks_draw_topic_idx` and `bank_tasks_tutor_idx` | 1.400 ms |
| `basket_read` | Bitmap Index Scan on `bank_basket_entries_position_key` | 0.026 ms |
| `basket_count` | Bitmap Index Scan on `bank_basket_entries_position_key` | 0.020 ms |
| `basket_entry_of_task` | Index Scan using `bank_basket_entries_shared_task_idx` | 0.006 ms |
| `basket_reorder` | Bitmap Index Scan on `bank_basket_entries_position_key` in a `Hash Join` under the `Update` | 1.167 ms |
| `basket_shared_tasks` | Bitmap Index Scan on `shared_tasks_pkey` | 0.061 ms |
| `basket_own_tasks` | Index Scan using `bank_tasks_tutor_idx` | 0.051 ms |
| `draw_topic` | `Limit` over a `Merge Append` of a `Limit` over an Index Only Scan of `shared_tasks_draw_topic_idx` and a `Limit` over an Index Only Scan of `bank_tasks_draw_topic_idx` | 0.117 ms |
| `draw_line` | `Limit` over a `Merge Append` of a `Limit` over an Index Only Scan of `shared_tasks_draw_line_idx` and a `Limit` over an Index Only Scan of `bank_tasks_draw_line_idx` | 0.293 ms |
| `draw_structure` | Index Scan using `bank_exam_structures_pkey` | 0.004 ms |
| `export_basket` | Bitmap Index Scan on `bank_basket_entries_position_key`, `Merge Right Join`s with Index Scans of `bank_tasks_tutor_idx` and `shared_tasks_pkey` | 0.134 ms |
| `purge_basket_batch` | Bitmap Index Scans on `bank_basket_entries_position_key` in a `Hash Semi Join` under a `Limit` | 0.091 ms |

## Findings

1. **No statement reads a table by `Seq Scan`.** The output holds no `Seq Scan` line, so no statement reads `bank_basket_entries`, `shared_tasks` or `bank_tasks` by one.
2. **A draw's candidate read is bounded by its `LIMIT`.** Each branch of the union and the union itself sit under a `Limit` node, and both branches read their draw index in order, so a read stops after at most 2,000 candidates per branch. In this seed a topic holds 600 candidates and a line 1,500, fewer than the limit of 2,000, so the run shows the bounded plan shape but not a read cut short by the limit.
3. **The drop check reads the whole shared bank's index and the tutor's whole own bank on every basket read and build.** The two availability tests of the drop statement run as hashed subplans: one reads all 20,000 entries of `shared_tasks_draw_topic_idx` and keeps the 1,000 that are not listed (`Rows Removed by Filter: 19000`), the other reads all 10,000 of the tutor's own tasks through `bank_tasks_tutor_idx` and keeps the 500 deleted ones (`Rows Removed by Filter: 9500`), in 1.400 ms. That cost grows with the size of the shared bank and of the tutor's own bank, not with the basket. It stays within the criterion, which forbids sequential scans, but it is recorded in the [slice 10 known limitations](../reviews/slice-10-known-limitations.md): per-entry probes keyed on each entry's task would bound it by the basket's 100 entries.
4. **The structure read found no lines.** The seed holds no exam structure, so `draw_structure` read its primary key and returned nothing; the table holds at most 40 lines per exam and subject.
5. **The purge batch is bounded** by its `LIMIT` and reads only the tutor's entries through `bank_basket_entries_position_key`.
6. So the plan's criterion is met for the statements B3c-b adds.

## Output

The saved output follows, unchanged except that each tab is written as four spaces, because the documentation check refuses hard tabs.

```text
=== RUN   TestBankBasketMeasurement
    bank_basket_measurement_test.go:215: event=measurement.bank_basket_setup topics=50 shared_tasks=20000 owner_tasks=10000 basket_entries=1100 other_tutors=10
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=Delete on bank_basket_entries entry  (cost=0.28..1692.59 rows=75 width=6) (actual time=1.373..1.381 rows=4.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=  Buffers: shared hit=274
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=  ->  Index Scan using bank_basket_entries_position_key on bank_basket_entries entry  (cost=0.28..1692.59 rows=75 width=6) (actual time=1.369..1.376 rows=4.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        Filter: ((ANY (shared_task_id = (hashed SubPlan 2).col1)) OR (ANY (bank_task_id = (hashed SubPlan 4).col1)))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        Rows Removed by Filter: 96
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        Buffers: shared hit=264
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        SubPlan 2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=          ->  Index Only Scan using shared_tasks_draw_topic_idx on shared_tasks shared  (cost=0.41..1038.41 rows=1000 width=16) (actual time=0.806..0.859 rows=1000.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Filter: (state <> 'listed'::text)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Rows Removed by Filter: 19000
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Buffers: shared hit=171
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=        SubPlan 4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=          ->  Index Only Scan using bank_tasks_tutor_idx on bank_tasks own  (cost=0.29..506.29 rows=500 width=16) (actual time=0.005..0.410 rows=500.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Filter: (deleted_at IS NOT NULL)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Rows Removed by Filter: 9500
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=                Buffers: shared hit=89
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=  Buffers: shared hit=231
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=Planning Time: 0.256 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_drop line=Execution Time: 1.400 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=Sort  (cost=22.62..22.87 rows=100 width=52) (actual time=0.018..0.020 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=  Sort Key: "position"
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=  Sort Method: quicksort  Memory: 30kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=  Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=  ->  Bitmap Heap Scan on bank_basket_entries  (cost=5.05..19.30 rows=100 width=52) (actual time=0.007..0.013 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=        Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=        Heap Blocks: exact=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=        Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=        ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.03 rows=100 width=0) (actual time=0.003..0.003 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=              Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=              Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=              Buffers: shared hit=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=Planning Time: 0.015 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_read line=Execution Time: 0.026 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=Aggregate  (cost=19.80..19.81 rows=1 width=12) (actual time=0.013..0.014 rows=1.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=  Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=  ->  Bitmap Heap Scan on bank_basket_entries  (cost=5.05..19.30 rows=100 width=20) (actual time=0.005..0.008 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=        Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=        Heap Blocks: exact=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=        Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=        ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.03 rows=100 width=0) (actual time=0.003..0.003 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=              Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=              Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=              Buffers: shared hit=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=  Buffers: shared hit=6
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=Planning Time: 0.026 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_count line=Execution Time: 0.020 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=Index Scan using bank_basket_entries_shared_task_idx on bank_basket_entries  (cost=0.28..8.30 rows=1 width=52) (actual time=0.004..0.004 rows=1.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=  Index Cond: (shared_task_id = '00021e60-ef2f-4ace-ba29-a8742717113c'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=  Filter: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=  Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=  Buffers: shared hit=3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=Planning Time: 0.018 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_entry_of_task line=Execution Time: 0.006 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=Update on bank_basket_entries entry  (cost=7.82..22.54 rows=0 width=0) (actual time=1.116..1.117 rows=0.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=  Buffers: shared hit=1662 dirtied=6 written=6
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=  ->  Hash Join  (cost=7.82..22.54 rows=9 width=54) (actual time=0.128..0.146 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=        Hash Cond: (entry.id = ordered.id)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=        Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=        ->  Bitmap Heap Scan on bank_basket_entries entry  (cost=5.05..19.30 rows=100 width=22) (actual time=0.006..0.012 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              Heap Blocks: exact=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.03 rows=100 width=0) (actual time=0.003..0.003 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=                    Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=                    Buffers: shared hit=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=        ->  Hash  (cost=1.52..1.52 rows=100 width=64) (actual time=0.120..0.120 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              Buckets: 1024  Batches: 1  Memory Usage: 18kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=              ->  Subquery Scan on ordered  (cost=0.00..1.52 rows=100 width=64) (actual time=0.101..0.113 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=                    ->  ProjectSet  (cost=0.00..0.52 rows=100 width=20) (actual time=0.001..0.006 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=                          ->  Result  (cost=0.00..0.01 rows=1 width=0) (actual time=0.000..0.000 rows=1.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=  Buffers: shared hit=14
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=Planning Time: 0.057 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=Trigger for constraint bank_basket_entries_position_key: time=0.035 calls=50
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_reorder line=Execution Time: 1.167 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=Bitmap Heap Scan on shared_tasks  (cost=121.82..282.31 rows=47 width=202) (actual time=0.012..0.057 rows=47.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Recheck Cond: (id = ANY ('{00021e60-ef2f-4ace-ba29-a8742717113c,00063529-cc28-4a00-b9e6-97661588b840,000651b8-cbb2-4a63-a710-131d35d4fc42,000cb8dc-9534-4f75-9111-37509fc2737e,00178db1-23e9-49fb-b12e-89eefa737961,001cb237-74d1-4fd5-943a-38dac2ae10a3,001fa047-4a6e-48cc-8f72-9181649fca41,00218eed-9872-4f24-9c06-a1497d85ccdb,0023c2c6-881b-423e-b681-a159c2109988,0024fe6b-8df2-4276-9ad8-d145e506cf30,00253c61-0988-4247-a61f-64dd2df9d83c,0027aaff-1b46-464d-b3e6-f14fdcae87b3,002a39ca-c72c-40fa-b4bf-63808b6d1d94,002c9df0-3ea6-4427-ae9f-7036155988c7,002e968e-8cce-488e-9fc4-978e1709d155,0033d9ef-40f8-4301-9da3-9f6598c1e24e,003a4268-d8b7-4d6d-8940-906d543e0e51,003c5149-9e8c-4739-a441-6aeba14d4691,00427169-9302-4067-a2b9-6b7513ccb4cd,00430436-694e-4e98-b6ec-675762d5f013,00430e51-2515-4371-ba2f-23bf1d4f87e0,004560b6-50a4-4e8e-bdc6-8530eabe1c6f,0047749d-1f08-404c-8227-679e795809f5,00490860-0acd-44bf-89ab-6b492a0f5949,004b7b5e-ab7e-4f4e-8715-cd1478dc77d2,004fef5f-3e46-4c3e-9c5b-1502f6fb63d7,00543029-ad80-46bd-a104-6de71d19bf77,006512ba-f90a-4f7e-87fd-eb55b9bd00e1,006c9cbf-370d-4f59-a4b6-1735de7cc77b,0071b444-9c11-4964-ac33-4b43ae67e079,0073d392-f044-45b3-b8a5-d83159d527b0,00745a03-ee81-4479-b80e-58d317304fe0,00778bfc-80ce-417a-899f-e712e601e27f,0077f97a-a73a-4df4-a837-dc6b5ee72284,007f7eac-c127-4115-85c2-77fe7476945b,0080b934-12d7-4e6c-8771-168c3a6ca1d7,0084c1c0-4183-4e40-b3d9-c9aca18cda6c,00894205-5bde-4fed-ad50-9f5a4ed8a4c6,0089d4e6-fcda-4bf2-87e9-efd84b4172ba,008b1e41-dc1a-4f77-b5d4-42d79fb36df3,008d4be1-ec16-454a-a72a-486f4e29c709,008def59-3b56-46bc-99b3-b81c3aa0cd66,00962520-e883-4f18-8e20-181671062ccc,0097a274-9f89-4762-82c4-6880f45407d3,0098327f-a9ef-495d-9a39-409b38ffd325,009c7d98-861d-43ee-86d0-2881483228b1,00a348cc-105f-4fb0-87c4-351e3c9f56ce,00a5ca31-c5bd-4006-9626-6f1feec55cea,00a776fc-9162-45e9-bbd3-505ffb8308cb,00aa22a0-bdde-477c-bd6a-d00ff01f47d7}'::uuid[]))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Filter: (state = 'listed'::text)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Rows Removed by Filter: 3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Heap Blocks: exact=49
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Buffers: shared hit=51
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  ->  Bitmap Index Scan on shared_tasks_pkey  (cost=0.00..121.68 rows=50 width=0) (actual time=0.007..0.007 rows=50.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=        Index Cond: (id = ANY ('{00021e60-ef2f-4ace-ba29-a8742717113c,00063529-cc28-4a00-b9e6-97661588b840,000651b8-cbb2-4a63-a710-131d35d4fc42,000cb8dc-9534-4f75-9111-37509fc2737e,00178db1-23e9-49fb-b12e-89eefa737961,001cb237-74d1-4fd5-943a-38dac2ae10a3,001fa047-4a6e-48cc-8f72-9181649fca41,00218eed-9872-4f24-9c06-a1497d85ccdb,0023c2c6-881b-423e-b681-a159c2109988,0024fe6b-8df2-4276-9ad8-d145e506cf30,00253c61-0988-4247-a61f-64dd2df9d83c,0027aaff-1b46-464d-b3e6-f14fdcae87b3,002a39ca-c72c-40fa-b4bf-63808b6d1d94,002c9df0-3ea6-4427-ae9f-7036155988c7,002e968e-8cce-488e-9fc4-978e1709d155,0033d9ef-40f8-4301-9da3-9f6598c1e24e,003a4268-d8b7-4d6d-8940-906d543e0e51,003c5149-9e8c-4739-a441-6aeba14d4691,00427169-9302-4067-a2b9-6b7513ccb4cd,00430436-694e-4e98-b6ec-675762d5f013,00430e51-2515-4371-ba2f-23bf1d4f87e0,004560b6-50a4-4e8e-bdc6-8530eabe1c6f,0047749d-1f08-404c-8227-679e795809f5,00490860-0acd-44bf-89ab-6b492a0f5949,004b7b5e-ab7e-4f4e-8715-cd1478dc77d2,004fef5f-3e46-4c3e-9c5b-1502f6fb63d7,00543029-ad80-46bd-a104-6de71d19bf77,006512ba-f90a-4f7e-87fd-eb55b9bd00e1,006c9cbf-370d-4f59-a4b6-1735de7cc77b,0071b444-9c11-4964-ac33-4b43ae67e079,0073d392-f044-45b3-b8a5-d83159d527b0,00745a03-ee81-4479-b80e-58d317304fe0,00778bfc-80ce-417a-899f-e712e601e27f,0077f97a-a73a-4df4-a837-dc6b5ee72284,007f7eac-c127-4115-85c2-77fe7476945b,0080b934-12d7-4e6c-8771-168c3a6ca1d7,0084c1c0-4183-4e40-b3d9-c9aca18cda6c,00894205-5bde-4fed-ad50-9f5a4ed8a4c6,0089d4e6-fcda-4bf2-87e9-efd84b4172ba,008b1e41-dc1a-4f77-b5d4-42d79fb36df3,008d4be1-ec16-454a-a72a-486f4e29c709,008def59-3b56-46bc-99b3-b81c3aa0cd66,00962520-e883-4f18-8e20-181671062ccc,0097a274-9f89-4762-82c4-6880f45407d3,0098327f-a9ef-495d-9a39-409b38ffd325,009c7d98-861d-43ee-86d0-2881483228b1,00a348cc-105f-4fb0-87c4-351e3c9f56ce,00a5ca31-c5bd-4006-9626-6f1feec55cea,00a776fc-9162-45e9-bbd3-505ffb8308cb,00aa22a0-bdde-477c-bd6a-d00ff01f47d7}'::uuid[]))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=        Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=        Buffers: shared hit=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=  Buffers: shared hit=12
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=Planning Time: 0.039 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_shared_tasks line=Execution Time: 0.061 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=Index Scan using bank_tasks_tutor_idx on bank_tasks  (cost=0.29..201.03 rows=47 width=266) (actual time=0.006..0.047 rows=49.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Index Cond: ((tutor_id = '01000000-0000-0000-0000-000000000000'::uuid) AND (id = ANY ('{000ae922-456a-4aba-95d5-b39f9631411b,001b5e00-c54e-4a58-9408-f8a9c038edd0,001cdd16-7a56-4756-be07-c6c3e3306e55,0026a472-abe3-4fd9-9cf5-732cf41fe83a,0028399d-6da3-4efd-bfbc-3eadac5a8d5e,002e0380-5aa7-456e-8293-71cdf85b8e9c,0035bec8-46e3-44fa-b1bc-e640e00a4a42,0037db55-36ff-44a6-8b27-281210d1fa79,0058f7e0-27b1-49f2-ac2f-b3c678acff98,005b426a-27b8-4875-b4ba-1888c2133a1f,005d0e94-2e34-4a0a-b0e9-8f2da44b8164,00649441-6694-404e-aa16-3d9f28a3181d,00698e4e-288b-420f-b7a5-75174c48e104,0075d700-98d2-4b34-b4a4-c0d106e1c9a1,0082bc02-0ae5-449c-b527-1a57c82d848c,0090ecba-7f46-45de-8327-17708a0d535b,00977056-eaef-40a7-850d-42e306416aa7,009d9d9d-b54a-4568-bcc3-de0ad267c83e,00adc7dc-ba0f-4892-9245-744000dfc687,00b12a4b-7e96-4c83-a263-56e2f478e7d6,00b704f6-a64c-43ee-8d69-da76054edd5d,00cde560-2098-4857-80c0-f2f8b30784dd,00d619cf-2221-46a2-8c37-685875efc7c1,00db6a19-60ca-4f95-8e68-0127b360a674,00ddb560-01fa-49db-b7f1-eb3d6ff441c6,00de096c-72a5-4c09-b9ae-a28b5d2cceff,00e04d6b-5c0e-48c2-9363-5481b276f9ef,00e3074a-b471-4891-ace8-a997a64a35a0,00e89002-1e89-4ea2-ab61-02601ca48abe,00f61f7f-0ada-4119-aba7-22195074ca66,00f8b164-8830-464c-b510-ac2772fde65e,00ff04ac-f79d-4f33-bc63-d7b9438c07e5,010833a2-55d5-4f36-a065-448f70e88266,01093a63-429f-4924-bd3b-5c565897893b,011064c2-16a1-4e48-b07d-60ff36bbac38,011667b3-8a6d-45c3-9e53-0cd969615321,011a0af2-3037-4322-a9fe-5be9dae46fde,011ee228-4b56-4780-8d67-539f7c5f8cf1,01211902-1284-445c-92a2-895a04fef02d,01219c40-574b-4f25-b75d-e59438609077,012365f3-0fc8-4957-b981-4df68d4aa50f,0127c53b-a966-49aa-bf1f-f8b436e17dd5,0128fdad-2da3-4961-9365-360b9159937e,01295d30-55a7-4e39-b59f-4c8b8290061f,01300001-e253-4cbd-96d1-5aecabe97a7d,01324e27-59da-4a44-ad14-0cb8523ab618,01334c40-773a-450a-b483-7358bb2d3718,013f01a3-5530-4ad1-94c2-970991d18630,014415c0-654b-4322-a1ef-61420a8e37ca,01480640-3595-4449-bc9a-2f5e3c527e16}'::uuid[])))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Filter: (deleted_at IS NULL)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Rows Removed by Filter: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Buffers: shared hit=51
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=  Buffers: shared hit=49
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=Planning Time: 0.073 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=basket_own_tasks line=Execution Time: 0.051 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=Limit  (cost=0.71..41.81 rows=570 width=48) (actual time=0.011..0.101 rows=600.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=  Buffers: shared hit=11
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=  ->  Merge Append  (cost=0.71..41.81 rows=570 width=48) (actual time=0.010..0.082 rows=600.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=        Sort Key: shared.id
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=        Buffers: shared hit=11
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=        ->  Limit  (cost=0.41..24.01 rows=380 width=48) (actual time=0.005..0.035 rows=400.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=              Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=              ->  Index Only Scan using shared_tasks_draw_topic_idx on shared_tasks shared  (cost=0.41..24.01 rows=380 width=48) (actual time=0.005..0.022 rows=400.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Index Cond: ((state = 'listed'::text) AND (topic_id = '2f928d73-49a2-485b-b01e-2e9c7e07fc1d'::uuid))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=        ->  Limit  (cost=0.29..12.09 rows=190 width=48) (actual time=0.005..0.021 rows=200.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=              Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=              ->  Index Only Scan using bank_tasks_draw_topic_idx on bank_tasks own  (cost=0.29..12.09 rows=190 width=48) (actual time=0.005..0.015 rows=200.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Index Cond: ((tutor_id = '01000000-0000-0000-0000-000000000000'::uuid) AND (topic_id = '2f928d73-49a2-485b-b01e-2e9c7e07fc1d'::uuid))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=                    Buffers: shared hit=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=  Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=Planning Time: 0.071 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_topic line=Execution Time: 0.117 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=Limit  (cost=0.83..138.71 rows=1425 width=48) (actual time=0.014..0.263 rows=1500.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=  Buffers: shared hit=27
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=  ->  Merge Append  (cost=0.83..138.71 rows=1425 width=48) (actual time=0.014..0.216 rows=1500.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=        Sort Key: shared.id
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=        Buffers: shared hit=27
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=        ->  Limit  (cost=0.41..80.16 rows=950 width=48) (actual time=0.007..0.100 rows=1000.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=              Buffers: shared hit=16
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=              ->  Index Only Scan using shared_tasks_draw_line_idx on shared_tasks shared  (cost=0.41..80.16 rows=950 width=48) (actual time=0.007..0.069 rows=1000.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Index Cond: ((state = 'listed'::text) AND (exam_id = '00000002-2222-4222-a222-000000000002'::uuid) AND (subject_id = '00000001-2222-4222-a222-000000000001'::uuid) AND (line = 7))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Buffers: shared hit=16
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=        ->  Limit  (cost=0.41..44.28 rows=475 width=48) (actual time=0.006..0.056 rows=500.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=              Buffers: shared hit=11
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=              ->  Index Only Scan using bank_tasks_draw_line_idx on bank_tasks own  (cost=0.41..44.28 rows=475 width=48) (actual time=0.006..0.040 rows=500.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Index Cond: ((tutor_id = '01000000-0000-0000-0000-000000000000'::uuid) AND (exam_id = '00000002-2222-4222-a222-000000000002'::uuid) AND (subject_id = '00000001-2222-4222-a222-000000000001'::uuid) AND (line = 7))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Heap Fetches: 0
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=                    Buffers: shared hit=11
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=  Buffers: shared hit=1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=Planning Time: 0.093 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_line line=Execution Time: 0.293 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=Index Scan using bank_exam_structures_pkey on bank_exam_structures  (cost=0.15..8.17 rows=1 width=8) (actual time=0.001..0.001 rows=0.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=  Index Cond: ((exam_id = '00000002-2222-4222-a222-000000000002'::uuid) AND (subject_id = '00000001-2222-4222-a222-000000000001'::uuid))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=  Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=  Buffers: shared hit=2
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=  Buffers: shared hit=50
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=Planning Time: 0.068 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=draw_structure line=Execution Time: 0.004 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=Sort  (cost=260.96..261.23 rows=108 width=70) (actual time=0.117..0.119 rows=96.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=  Sort Key: entry."position"
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=  Sort Method: quicksort  Memory: 30kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=  Buffers: shared hit=112
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=  ->  Merge Right Join  (cost=36.82..257.32 rows=108 width=70) (actual time=0.074..0.110 rows=96.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        Merge Cond: (shared.id = entry.shared_task_id)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        Filter: ((shared.id IS NOT NULL) OR (own.id IS NOT NULL))
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        Rows Removed by Filter: 4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        Buffers: shared hit=112
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        ->  Index Scan using shared_tasks_pkey on shared_tasks shared  (cost=0.29..3934.25 rows=19000 width=32) (actual time=0.003..0.027 rows=48.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Filter: (state = 'listed'::text)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Rows Removed by Filter: 3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Buffers: shared hit=53
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=        ->  Sort  (cost=36.53..36.80 rows=108 width=70) (actual time=0.070..0.073 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Sort Key: entry.shared_task_id
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Sort Method: quicksort  Memory: 30kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              Buffers: shared hit=59
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=              ->  Merge Right Join  (cost=24.40..32.88 rows=108 width=70) (actual time=0.027..0.062 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                    Merge Cond: (own.id = entry.bank_task_id)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                    Buffers: shared hit=59
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                    ->  Index Scan using bank_tasks_tutor_idx on bank_tasks own  (cost=0.29..1538.91 rows=9500 width=50) (actual time=0.003..0.027 rows=50.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Filter: (deleted_at IS NULL)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Rows Removed by Filter: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Buffers: shared hit=52
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                    ->  Sort  (cost=24.11..24.38 rows=108 width=52) (actual time=0.023..0.025 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Sort Key: entry.bank_task_id
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Sort Method: quicksort  Memory: 30kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                          ->  Bitmap Heap Scan on bank_basket_entries entry  (cost=5.11..20.46 rows=108 width=52) (actual time=0.008..0.014 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                Heap Blocks: exact=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.09 rows=108 width=0) (actual time=0.005..0.005 rows=200.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                      Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                      Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=                                      Buffers: shared hit=3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=  Buffers: shared hit=80
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=Planning Time: 0.226 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=export_basket line=Execution Time: 0.134 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=Delete on bank_basket_entries  (cost=31.93..47.67 rows=0 width=0) (actual time=0.080..0.081 rows=0.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=  Buffers: shared hit=114
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=  ->  Hash Semi Join  (cost=31.93..47.67 rows=10 width=46) (actual time=0.051..0.063 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=        Hash Cond: (bank_basket_entries.id = "ANY_subquery".id)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=        Buffers: shared hit=14
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=        ->  Bitmap Heap Scan on bank_basket_entries  (cost=5.11..20.46 rows=108 width=22) (actual time=0.008..0.013 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              Heap Blocks: exact=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.09 rows=108 width=0) (actual time=0.005..0.005 rows=200.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                    Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                    Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                    Buffers: shared hit=3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=        ->  Hash  (cost=25.46..25.46 rows=108 width=56) (actual time=0.041..0.041 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              Buckets: 1024  Batches: 1  Memory Usage: 17kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=              ->  Subquery Scan on "ANY_subquery"  (cost=24.11..25.46 rows=108 width=56) (actual time=0.023..0.035 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                    Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                    ->  Limit  (cost=24.11..24.38 rows=108 width=20) (actual time=0.016..0.021 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                          Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                          ->  Sort  (cost=24.11..24.38 rows=108 width=20) (actual time=0.016..0.018 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                Sort Key: candidate."position"
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                Sort Method: quicksort  Memory: 32kB
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                ->  Bitmap Heap Scan on bank_basket_entries candidate  (cost=5.11..20.46 rows=108 width=20) (actual time=0.005..0.010 rows=100.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                      Recheck Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                      Heap Blocks: exact=4
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                      Buffers: shared hit=7
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                      ->  Bitmap Index Scan on bank_basket_entries_position_key  (cost=0.00..5.09 rows=108 width=0) (actual time=0.003..0.003 rows=200.00 loops=1)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                            Index Cond: (tutor_id = '01000000-0000-0000-0000-000000000000'::uuid)
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                            Index Searches: 1
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=                                            Buffers: shared hit=3
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=Planning:
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=  Buffers: shared hit=6
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=Planning Time: 0.069 ms
    bank_basket_measurement_test.go:218: event=measurement.bank_basket_plan statement=purge_basket_batch line=Execution Time: 0.091 ms
--- PASS: TestBankBasketMeasurement (2.22s)
PASS
ok      ovc/backend/internal/api    2.760s
```
