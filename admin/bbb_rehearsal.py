import http.client
import socket
import tempfile
from pathlib import Path
from xml.parsers import expat

import bbb_metrics as b


def read_export(headers: bytes, payload: bytes) -> tuple:
    reader, writer = socket.socketpair()
    with reader, writer, http.client.HTTPResponse(reader) as response:
        writer.sendall(b"HTTP/1.1 200 OK\r\n" + headers + b"\r\n\r\n" + payload)
        writer.shutdown(socket.SHUT_WR)
        response.begin()
        return b.sfu_response(response)


def check_sfu() -> None:
    worker = b'mediasoup_workers{pool="shared",workerUID="shared-0"} 1\n'
    base = worker + b"mediasoup_transport_ice_errors 2\nmediasoup_transport_dtls_errors 1\n"
    gauge = b'mediasoup_producers{kind="video",type="simple",transport_type="WebRtcTransport",workerUID="shared-0"} 6\n'
    protocol = b'mediasoup_ice_transport_protocol{protocol="udp"} 9\n'
    bucket = b'mediasoup_rtp_score_bucket{kind="video",type="simple",transport_type="WebRtcTransport",mode="consumer",le="'
    score = bucket + b'5"} 5\n' + bucket + b'+Inf"} 20\n'
    chunked = b"Transfer-Encoding: chunked"
    chunks = b"%x\r\n" % len(base) + base + b"\r\n0\r\n\r\n"
    size = b"Content-Length: %d" % len(base)
    past = read_export(size, base)
    assert past == read_export(chunked, chunks)
    for headers, payload in (
        (b"Content-Length: 999", base),
        (chunked, chunks[:-5]),
        (chunked, chunks[:-2]),
        (chunked, b"-1\r\n" + chunks),
        (chunked, b"20001\r\n" + chunks),
        (size + b"\r\n" + chunked, chunks),
        (size + b"\r\n" + size, base),
    ):
        try:
            read_export(headers, payload)
        except (ValueError, http.client.IncompleteRead):
            continue
        raise AssertionError("accepted incomplete or ambiguous HTTP framing")
    now = b.sfu_totals(base + protocol + gauge + gauge.replace(b"WebRtc", b"Plain") + score)
    sample = b.sfu_values(past, now, 30, True)
    assert sample == (0, 6, 0, 0, 9, 0, 0, 0, b.MISSING, b.MISSING, b.MISSING, 25)
    assert b.sfu_values(past, now, 30, False)[-1] == b.MISSING
    assert b.sfu_values(past, now, 45, True)[4:] == (b.MISSING,) * 8
    assert b.sfu_values(now, past, 30, True)[4:] == (b.MISSING,) * 8
    small = b.sfu_totals(base + score.replace(b"20\n", b"19\n"))
    assert b.sfu_values(past, small, 30, True)[-1] == b.MISSING
    for bad in (
        b"",
        base[len(worker):],
        base.replace(b" 1\n", b" 0\n"),
        base + b"\x0b\n",
        base + bucket + b'+Inf"} 20\n',
        base * 2,
        base + gauge * 2,
        base + score.replace(b"20\n", b"3\n"),
        base + gauge.replace(b" 6", b" NaN"),
        base + b"#" * 131072 + b"\n",
    ):
        try:
            b.sfu_totals(bad)
        except ValueError:
            continue
        raise AssertionError("accepted malformed SFU exposition")
    frame = b.FRAME.pack(305, 300, *([0] * 8), 3, 6, 4)
    extended = b.SFU_TAG + frame + b.SFU_ROW.pack(300, *sample)
    assert b.unpack_sample(frame)[1] is None
    assert b.unpack_sample(extended)[1] == (300, *sample)
    for bad in (extended[:-1], extended + b"x", b"SFU2" + extended[4:], extended[:-1] + b"\x65"):
        try:
            b.unpack_sample(bad)
        except ValueError:
            continue
        raise AssertionError("accepted invalid SFU frame")
    with tempfile.TemporaryDirectory() as folder:
        path = Path(folder) / "sfu-v1.bin"
        history = b.History(300, path, sfu=True)
        history.add(300, 0, sample)
        history.advance(660)
        assert b.History(660, path, sfu=True).rows == [(300, *sample)]
        assert not b.History((b.WINDOW + 2) * 300, path, sfu=True).rows
    print("PASS SFU WebRTC filters, reset, sparse scores, malformed data, compatibility, persistence and expiry")


def check() -> None:
    check_sfu()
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
