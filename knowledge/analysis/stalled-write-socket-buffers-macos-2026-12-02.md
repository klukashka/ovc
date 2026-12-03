# Socket buffers of the stalled-write tests on macOS (2026-12-02)

Status: agent record of the project owner's measurement run of 2026-12-02. It is evidence, not a decision.

Outcome: the owner chose on 2026-12-03 to run the four realtime backpressure tests over `net.Pipe` instead of loopback TCP ([ADR-0009](../../docs/decisions/0009-owner-approved-exceptions-and-visibility.md), item 18). The measurement test named below was never merged; it stays on the unmerged branch `fix/stalled-write-client-buffer` (commit `c6b17093`), because over `net.Pipe` a write to a client that reads nothing blocks at once and there is nothing left to measure.

## Why

Three realtime stalled-write tests in `backend/internal/api/realtime_write_timeout_test.go` time out in the owner's local harness gates on macOS, and pass in Linux CI:

- `TestAStalledWriteClosesWith4429WhenItsTimerFires`;
- `TestAListenerLossDuringAStalledWriteStillSends1012`;
- `TestAStalledSocketClosedByAListenerLossIsDroppedWithoutReading`.

The known-limitations rows of slice 10 record the failures. The last log showed that no server write ever stayed blocked after 240 entity frames, about 22 to 25 KB. This measurement asks how many bytes a server write to a client that reads nothing accepts before it blocks, on that Mac, for each placement of the 4 KiB send buffer.

## Command

The owner ran it from the main checkout's wrapper against the worktree that held commit `72ed2559` of `fix/stalled-write-fixed-send-buffer-r1`:

```bash
/Users/klukashka/Work/ovc/tools/dev-env.sh bash -c 'cd /Users/klukashka/Work/ovc/.claude/worktrees/ci-linux-green-576d32/backend && go test -tags stalled_write_measurement ./internal/api -run "^TestStalledWriteSendBufferMeasurement$" -count=10 -parallel=1 -timeout=30m -v'
```

The test is `TestStalledWriteSendBufferMeasurement` (`backend/internal/api/stalled_write_measurement_test.go`). It works on raw TCP over the loopback:

- The client dials with `SO_RCVBUF` 4096, set before `connect` through the dialer's control function. This is what the stalled-write tests' dialer does.
- The server writes 100-byte frames until one write does not finish within 200 ms.
- It then reads back the server's `SO_SNDBUF` and the client's `SO_RCVBUF` with `getsockopt`.
- The placements of the server's 4 KiB `SO_SNDBUF` are `listener` (the listening socket only, as the tests had it), `connection` (`SetWriteBuffer` on the accepted connection) and `both`.
- Each placement runs idle, then under an in-process load of `GOMAXPROCS` spinning goroutines.

The owner's summary of the output is in the coordinator's session scratch folder, `stalled-write-measurement-2026-12-02.txt`, SHA-256 `820768cac9330df1426bf3f75ef3d3bd1632011e2da93d95b9e911171969a343`. The test ran on the laptop before the harness gate -r9, with no other run active.

## Results

All 10 iterations passed (`ok ovc/backend/internal/api 268.363s`). The values were the same in every iteration, apart from the jitter of the byte counts.

| Placement | Load | Bytes before the write blocked | Server `SO_SNDBUF` read back | Client `SO_RCVBUF` read back | Time to block |
|---|---|---|---|---|---|
| listener | idle | 391,900 | 65,328 | 326,640 | 0.21 to 0.22 s |
| connection | idle | 334,200 to 334,800 | 4,096 | 326,640 | 5.95 to 6.78 s |
| both | idle | 332,700 to 334,700 | 4,096 | 326,640 | 5.86 to 6.57 s |
| listener | loaded | 391,900 | 65,328 | 326,640 | 0.22 to 0.23 s |
| connection | loaded | 333,500 to 335,100 | 4,096 | 326,640 | 6.58 to 7.20 s |
| both | loaded | 333,100 to 334,900 | 4,096 | 326,640 | 6.79 to 7.25 s |

## What it shows

- **The client's receive buffer is the cause.** Its `SO_RCVBUF`, set to 4096 before `connect`, reads back as 326,640 in every placement. A server write therefore blocks only after about 330 to 390 KB, about 3,300 to 3,900 entity frames, whatever the server's send buffer. The tests' 240 frames, or 8 floods of 240, never reach it.
- **The send buffer was autosized too.** On the listening socket only, the server's `SO_SNDBUF` reads back as 65,328, not 4,096. Set on the connection, it stays at 4,096.
- **The connection setting slows the fill.** It makes filling the client's buffer about 30 times slower: 6 to 7 s instead of 0.2 s.
- **Load is not the cause.** Load makes almost no difference. The failures in the harness gates are explained without load. Every local harness gate since the tests got their 4 KiB send buffer has failed them, while Linux CI passes.
- **Linux differs.** There the stalled-write tests pass in every CI run with the same code. That is consistent with Linux's documented behaviour: a `setsockopt(SO_RCVBUF)` or `SO_SNDBUF` value is doubled and fixes the size, with no later autotuning (`socket(7)`).
- **What it does not show:**
  - whether a client `SO_RCVBUF` set after `connect` stays small on macOS;
  - why macOS replaces the value set before `connect`.

  A follow-up measurement answers the first.

## Follow-up measurement: the client's receive buffer

The owner ran the second version of the measurement test on 2026-12-02, on the laptop, with the same command. It ran against the worktree holding commit `1f1b1f2c` of `fix/stalled-write-client-buffer`.

- **Server:** the send buffer is set to 4 KiB on the accepted connection only.
- **Client:** its 4 KiB receive buffer is set in one of three places: before `connect` (as above), after `connect` (`SetReadBuffer`), or both.
- **Recorded per run:** the bytes written before the block, the time until the block (which includes the final 200 ms write window), the server's `SO_SNDBUF`, and the client's `SO_RCVBUF` before the writes and after the block.

The owner's summary is `stalled-write-measurement-2-2026-12-02.txt` in the coordinator's session scratch folder, SHA-256 `a00db1a07bb218d2a26284f96e7d32dffcf86f49bac580e3f59e3e9b0a0acf4b`. All 10 iterations passed (`ok ovc/backend/internal/api 259.123s`, `os=darwin`). The server's `SO_SNDBUF` read back as 4,096 in every run.

| Client receive buffer set | Bytes before the write blocked | Time to block | Client `SO_RCVBUF` before the writes | Client `SO_RCVBUF` after the block |
|---|---|---|---|---|
| before `connect` | 332,700 to 334,500 | 5.86 to 6.37 s | 326,640 | 326,640 |
| after `connect` | 611,600 to 617,500 | 9.61 to 10.23 s | 4,096 | 526,720 |
| both | 535,400 to 537,400 | 9.60 to 10.85 s | 4,096 | 526,720 |

What it shows:

- **No client setting keeps the receive buffer small on macOS.** Set after `connect`, it reads back as 4,096 before the writes, but the kernel grows it to 526,720 while data arrives. The write then blocks later than with no setting after `connect`.
- **A blocked loopback write is out of reach on this Mac.** A TCP write to a client that reads nothing blocks only after 0.33 to 0.62 MB, whatever the tests set. A test that needs a blocked write cannot rely on small TCP buffers there.
