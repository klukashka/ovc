import tempfile
from pathlib import Path
from xml.parsers import expat

import bbb_metrics as b


def check() -> None:
    start = b"<response><returncode>SUCCESS</returncode><meetings>"
    end = b"</meetings></response>"
    room = (
        b"<meeting><participantCount>3</participantCount><videoCount>2</videoCount>"
        b"<attendees><attendee><userID>discard</userID></attendee></attendees></meeting>"
    )
    assert b.counts(start + end) == (0, 0, 0)
    empty = room.replace(b">3<", b">0<").replace(b">2<", b">0<")
    assert b.counts(start + room * 7 + empty + end) == (7, 21, 14)
    for bad in [
        b"<response/>",
        start + room,
        start + room.replace(b">3<", b">-1<") + end,
        start + room.replace(b">3<", b">1</participantCount><participantCount>3<") + end,
        start + room.replace(b"videoCount", b"other") + end,
        b"<!DOCTYPE response>" + start + end,
        start.replace(b"SUCCESS", b"FAILED") + end,
    ]:
        try:
            b.counts(bad)
        except (ValueError, expat.ExpatError):
            continue
        raise AssertionError("malformed provider data accepted")
    first = ({"cpu": (100, 40), "cpu0": (50, 10)}, (100, 0, 4, 1))
    second = ({"cpu": (200, 80), "cpu0": (100, 15)}, (15100, 30000, 7, 4))
    assert b.rates(first, second, 15) == (60, 90, 8, 16, 3, 3)
    assert b.rates(second, first, 15) == (b.MISSING,) * 6
    assert b.rates(first, second, 31) == (b.MISSING,) * 6
    with tempfile.TemporaryDirectory() as folder:
        store = Path(folder) / "history.bin"
        source = Path(folder) / "snapshot.json"
        t = 300000000
        h = b.History(t, store, source)
        h.add(t, 0, (30, 80))
        h.add(t + 15, 0, (25, 90))
        h.add(t, 8, (0, 0, 0))
        h.add(t - 1, 8, (1, 1, 1))
        source.write_text('{"at":300000000,"mainCPU":47,"mainMemory":50,"mainDisk":43,"mainOut":null}')
        h.app(t)
        h.advance(t + 300)
        h.add(t + 299, 0, (55, 89))
        h.advance(t + 360)
        h.advance(t + 600)
        restored = b.History(t + 600, store, source)
        assert len(restored.rows) == 1
        assert restored.rows[0] == (t, 55, 90, *((b.MISSING,) * 6), 0, 0, 0, 47, 50, 43, b.MISSING)
        restored.advance(t + b.WINDOW * 300)
        assert len(restored.rows) == 1
        restored.advance(t + (b.WINDOW + 1) * 300)
        assert not restored.rows and store.stat().st_size == 0
        store.write_bytes(b"malformed")
        assert not b.History(t, store, source).rows
    print("PASS room totals, malformed XML, counter deltas, reset, peaks, gap, restart, 30-day expiry")


if __name__ == "__main__":
    check()
