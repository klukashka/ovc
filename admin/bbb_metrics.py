import http.client
import ipaddress
import json
import os
import re
import socket
import ssl
import stat
import struct
import sys
import signal
import time
from pathlib import Path
from xml.parsers import expat

MISSING = 0xFFFFFFFF
LIMITS = (100, 100, 100, 100, 10**9, 10**9, 10**9, 10**9, 100000, 1000000, 1000000)
APP = ("mainCPU", "mainMemory", "mainDisk", "mainOut")
FRAME = struct.Struct("!13I")
ROW = struct.Struct("!16I")
WINDOW = 8640
INTERVAL = 300
PORT = 9444
RUN = Path("/run/ovc-monitor-bbb")
STORE = Path("/var/lib/ovc-monitor-bbb/history.bin")
SOURCE = Path("/run/ovc-monitor/snapshot.json")


def require(ok: bool) -> None:
    if not ok:
        raise ValueError("invalid observation")


def bounded(values: tuple, limits: tuple) -> bool:
    return len(values) == len(limits) and all(
        type(v) is int and (v == MISSING or 0 <= v <= maximum) for v, maximum in zip(values, limits)
    )


def counts(raw: bytes) -> tuple[int, int, int]:
    path = []
    seen = set()
    totals = [0, 0, 0]
    meeting = {}
    text = []
    success = ("response", "returncode")
    meetings = ("response", "meetings")
    room = (*meetings, "meeting")
    fields = ("participantCount", "videoCount")

    def start(name: str, attrs: dict) -> None:
        require(len(path) < 32 and tuple(path) != success and (tuple(path[:-1]) != room or path[-1] not in fields))
        if tuple(path) == meetings:
            require(name == "meeting")
        path.append(name)
        if tuple(path) in (success, meetings):
            require(tuple(path) not in seen)
            seen.add(tuple(path))
        text.clear()

    def data(value: str) -> None:
        if tuple(path) == success or (tuple(path[:-1]) == room and path[-1] in fields):
            require(sum(map(len, text)) + len(value) <= 32)
            text.append(value)
        elif tuple(path) in (meetings, room):
            require(not value.strip())

    def end(name: str) -> None:
        if tuple(path) == success:
            require("".join(text).strip() == "SUCCESS")
        elif tuple(path[:-1]) == room and name in fields:
            value = "".join(text).strip()
            require(name not in meeting and re.fullmatch("[0-9]{1,7}", value) is not None)
            meeting[name] = int(value)
        elif tuple(path) == room:
            require(len(meeting) == 2)
            people = meeting["participantCount"]
            totals[0] += int(people > 0)
            totals[1] += people
            totals[2] += meeting["videoCount"]
            meeting.clear()
        path.pop()

    parser = expat.ParserCreate("UTF-8")
    parser.StartElementHandler = start
    parser.CharacterDataHandler = data
    parser.EndElementHandler = end
    parser.StartDoctypeDeclHandler = lambda *args: require(False)
    parser.Parse(raw, True)
    require(len(seen) == 2 and bounded(tuple(totals), LIMITS[-3:]))
    return tuple(totals)


def event(level: str, name: str) -> None:
    print(json.dumps({"level": level, "event": "monitor.bbb." + name}), file=sys.stderr, flush=True)


def deadline(number: int, frame: object) -> None:
    raise TimeoutError


class Provider(http.client.HTTPConnection):
    def __init__(self, name: str, trust: ssl.SSLContext) -> None:
        super().__init__(name, 443, timeout=2)
        self.trust = trust

    def connect(self) -> None:
        with socket.create_connection(("127.0.0.1", 443), timeout=2) as sock:
            self.sock = self.trust.wrap_socket(sock, server_hostname=self.host)


def meetings(checksum: str, name: str, trust: ssl.SSLContext) -> tuple:
    conn = Provider(name, trust)
    try:
        signal.setitimer(signal.ITIMER_REAL, 2)
        conn.request(
            "POST",
            "/bigbluebutton/api/getMeetings",
            "checksum=" + checksum,
            {"Content-Type": "application/x-www-form-urlencoded"},
        )
        res = conn.getresponse()
        require(res.status == 200)
        body = res.read(1048577)
        require(len(body) <= 1048576)
        return counts(body)
    except (OSError, ValueError, http.client.HTTPException, expat.ExpatError):
        return (MISSING,) * 3
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        conn.close()


def counters(interface: str) -> tuple:
    cpus = {}
    for line in Path("/proc/stat").read_text().splitlines():
        key, *values = line.split()
        if not key.startswith("cpu"):
            break
        ticks = list(map(int, values[:8]))
        cpus[key] = (sum(ticks), ticks[3] + ticks[4])
    net = (None,) * 3
    for line in Path("/proc/net/dev").read_text().splitlines()[2:]:
        name, values = line.split(":")
        if name.strip() == interface:
            fields = list(map(int, values.split()))
            net = (fields[0], fields[8], fields[3] + fields[11])
    udp = None
    lines = Path("/proc/net/snmp").read_text().splitlines()
    for key, values in zip(lines, lines[1:]):
        if key.startswith("Udp:"):
            udp = int(values.split()[key.split().index("InErrors")])
            break
    return cpus, (*net, udp)


def rates(before: tuple, after: tuple, seconds: float) -> tuple:
    if not before or not 0 < seconds <= 30:
        return (MISSING,) * 6
    loads = {}
    for name, (total, idle) in after[0].items():
        old, wait = before[0].get(name, (total, idle))
        if 0 <= idle - wait <= total - old and total > old:
            loads[name] = 100 * (total - old - idle + wait) // (total - old)
    overall = loads.pop("cpu", MISSING)
    network = []
    for i, (a, b) in enumerate(zip(before[1], after[1])):
        if None in (a, b) or b < a:
            network.append(MISSING)
        else:
            network.append(int((b - a) * 8 / seconds / 1000) if i < 2 else b - a)
    return overall, max(loads.values(), default=MISSING), *network


SFU_LIMITS = (1000000,) * 8 + (100,) * 4
SFU_ROW = struct.Struct("!13I")
SFU_TAG = b"SFU1"
SFU_STORE = STORE.with_name("sfu-v1.bin")
SFU_NAMES = (
    "mediasoup_producers",
    "mediasoup_consumers",
    "mediasoup_ice_transport_protocol",
    "mediasoup_transport_ice_errors",
    "mediasoup_transport_dtls_errors",
    "mediasoup_rtp_score_bucket",
    "mediasoup_workers",
)
LABEL = re.compile(r'([A-Za-z_]+)="([A-Za-z0-9_.+-]{1,64})"')


def sfu_totals(body: bytes) -> tuple:
    require(0 < len(body) <= 131072 and body.endswith(b"\n") and body.count(b"\n") <= 2048)
    require(re.search(rb"[^\x20-\x7e\n]", body) is None)
    workers = 0
    pairs = {}
    totals = [0] * 16
    seen = set()
    for line in body.decode("ascii").split("\n"):
        name, _, value = line.partition(" ")
        metric, brace, suffix = name.partition("{")
        if metric not in SFU_NAMES:
            continue
        require(re.fullmatch("[0-9]{1,15}", value) is not None and len(name) <= 512)
        labels = {}
        if brace:
            require(suffix.endswith("}"))
            for pair in suffix[:-1].split(","):
                match = LABEL.fullmatch(pair)
                require(match is not None and match[1] not in labels)
                labels[match[1]] = match[2]
        key = (metric, tuple(sorted(labels.items())))
        require(key not in seen)
        seen.add(key)
        index = SFU_NAMES.index(metric)
        if index == 6:
            require(set(labels) == {"pool", "workerUID"})
            workers += int(value)
            continue
        if index in (3, 4):
            require(not labels)
            slot = index + 3
        elif index == 2:
            require(set(labels) == {"protocol"})
            slot = 4 + ("udp", "tcp").index(labels["protocol"])
        else:
            score = index == 5
            expected = {"type", "kind", "transport_type"} | ({"le", "mode"} if score else {"workerUID"})
            require(set(labels) == expected)
            if labels["transport_type"] != "WebRtcTransport":
                continue
            kind = ("audio", "video").index(labels["kind"])
            if score:
                pair = pairs.setdefault((labels["type"], labels["kind"], labels["mode"]), {})
                if labels["le"] not in ("5", "+Inf"):
                    continue
                pair[labels["le"]] = int(value)
                mode = ("producer", "consumer").index(labels["mode"])
                slot = 8 + mode * 2 + kind + (4 if labels["le"] == "+Inf" else 0)
            else:
                slot = index * 2 + kind
        totals[slot] += int(value)
        require(totals[slot] < 2**53)
    require(0 < workers <= 4096)
    require(all((name, ()) in seen for name in SFU_NAMES[3:5]))
    require(all(len(pair) == 2 and pair["5"] <= pair["+Inf"] for pair in pairs.values()))
    return tuple(totals)


def sfu_chunks(res: http.client.HTTPResponse) -> bytes:
    body = bytearray()
    for _ in range(129):
        line = res.fp.readline(9)
        require(re.fullmatch(rb"[0-9a-fA-F]{1,6}\r\n", line) is not None)
        size = int(line, 16)
        require(size <= 131072 - len(body))
        chunk = res.fp.read(size)
        require(len(chunk) == size and res.fp.read(2) == b"\r\n")
        if size == 0:
            return bytes(body)
        body.extend(chunk)
    raise ValueError("too many chunks")


def sfu_response(res: http.client.HTTPResponse) -> tuple:
    require(res.status == 200 and res.getheader("Content-Encoding") is None)
    length = res.getheader("Content-Length")
    encoding = res.getheader("Transfer-Encoding")
    if encoding is None:
        require(length is not None and re.fullmatch("[0-9]{1,6}", length) is not None)
        require(0 < int(length) <= 131072)
    else:
        require(length is None and encoding.lower() == "chunked" and res.chunked)
        return sfu_totals(sfu_chunks(res))
    body = res.read(131073)
    require(len(body) == int(length))
    return sfu_totals(body)


def scrape_sfu() -> tuple:
    conn = http.client.HTTPConnection("127.0.0.1", 3014, timeout=1)
    try:
        signal.setitimer(signal.ITIMER_REAL, 1)
        conn.request("GET", "/metrics", headers={"Connection": "close"})
        with conn.getresponse() as res:
            return sfu_response(res)
    except (OSError, ValueError, http.client.HTTPException):
        return ()
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        conn.close()


def sfu_values(old: tuple, new: tuple, seconds: int, crowded: bool) -> tuple:
    if not new or max(new[:4]) > 1000000:
        return (MISSING,) * 12
    delta = [b - a for a, b in zip(old[4:], new[4:])]
    if not delta or not 25 <= seconds <= 35 or min(delta) < 0 or max(delta) > 1000000:
        return new[:4] + (MISSING,) * 8
    scores = tuple(
        low * 100 // total if crowded and total >= 20 and low <= total else MISSING
        for low, total in zip(delta[4:8], delta[8:12])
    )
    return (*new[:4], *delta[:4], *scores)


def unpack_sample(raw: bytes) -> tuple:
    if len(raw) == FRAME.size:
        return FRAME.unpack(raw), None
    require(raw.startswith(SFU_TAG) and len(raw) == 4 + FRAME.size + SFU_ROW.size)
    base = FRAME.unpack_from(raw, 4)
    at, *quality = SFU_ROW.unpack_from(raw, 4 + FRAME.size)
    require(at == base[1] and bounded(tuple(quality), SFU_LIMITS))
    return base, (at, *quality)


def send(context: ssl.SSLContext, address: str, interface: str, creds: Path, enabled: bool) -> None:
    checksum = (creds / "checksum").read_text().strip()
    name = (creds / "provider-name").read_text().strip()
    require(re.fullmatch(r"[a-zA-Z0-9.-]{1,253}", name) is not None)
    trust = ssl.create_default_context(cafile=str(creds / "provider-ca"))
    signal.signal(signal.SIGALRM, deadline)
    listed = sent = available = None
    prior, prior_time, crowded = (), 0, False
    require(re.fullmatch("[0-9a-f]{64}", checksum) is not None)
    previous, last = (), 0
    disk_at = rooms_at = 0
    while True:
        start = time.monotonic()
        now = int(time.time())
        sample = counters(interface)
        cpu, core, *network = rates(previous, sample, start - last)
        previous, last = sample, start
        mem = {
            k: int(v.split()[0])
            for k, v in (line.split(":") for line in Path("/proc/meminfo").read_text().splitlines())
        }
        ram = 100 * (mem["MemTotal"] - mem["MemAvailable"]) // mem["MemTotal"]
        if not disk_at or start - disk_at >= INTERVAL:
            fs = os.statvfs("/")
            disk = 100 * (fs.f_blocks - fs.f_bfree) // fs.f_blocks
            disk_at = start
        extra = b""
        if not rooms_at or now - rooms_at >= 30 or now < rooms_at:
            rooms_at = now
            rooms = meetings(checksum, name, trust)
            if enabled:
                current = scrape_sfu()
                enough = MISSING not in rooms and rooms[0] >= 2 and rooms[1] >= 5
                quality = sfu_values(prior, current, now - prior_time, crowded and enough)
                prior, prior_time, crowded = current, now, enough
                if available != bool(current):
                    available = bool(current)
                    event("INFO" if available else "WARN", "sfu.available" if available else "sfu.unavailable")
                extra = SFU_ROW.pack(now, *quality)
            if listed != (rooms[0] != MISSING):
                listed = rooms[0] != MISSING
                event("INFO" if listed else "WARN", "list.available" if listed else "list.unavailable")
        values = (cpu, core, ram, disk, *network, *rooms)
        delivered = False
        if bounded(values, LIMITS):
            try:
                with socket.create_connection((address, PORT), timeout=2) as sock:
                    with context.wrap_socket(sock, server_hostname=address) as channel:
                        raw = FRAME.pack(now, rooms_at, *values)
                        channel.sendall(SFU_TAG + raw + extra if extra else raw)
                        delivered = channel.recv(1) == b"1"
            except OSError:
                pass
        if sent != delivered:
            sent = delivered
            event("INFO" if sent else "WARN", "channel.available" if sent else "channel.unavailable")
        time.sleep(max(0, 15 - (time.monotonic() - start)))


def publish(path: Path, data: bytes) -> None:
    pending = path.with_suffix(".pending")
    pending.unlink(missing_ok=True)
    try:
        with pending.open("xb") as tmp:
            tmp.write(data)
            tmp.flush()
            os.fchmod(tmp.fileno(), 0o640)
        os.replace(pending, path)
    finally:
        pending.unlink(missing_ok=True)


def read(path: Path, size: int) -> bytes:
    with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK), "rb") as file:
        require(stat.S_ISREG(os.fstat(file.fileno()).st_mode))
        raw = file.read(size + 1)
        require(len(raw) <= size)
        return raw


class History:

    def __init__(self, now: int, store: Path = STORE, source: Path = SOURCE, *, sfu: bool = False) -> None:
        self.store = store
        self.source = source
        self.row = SFU_ROW if sfu else ROW
        self.limits = SFU_LIMITS if sfu else LIMITS + (100, 100, 100, 10**9)
        self.pending = None
        self.bucket = now // INTERVAL * INTERVAL
        self.peaks = [MISSING] * len(self.limits)
        self.rows = []
        try:
            for row in self.row.iter_unpack(read(self.store, WINDOW * self.row.size)):
                require(row[0] % INTERVAL == 0 and (not self.rows or row[0] > self.rows[-1][0]))
                require(bounded(row[1:], self.limits))
                if self.bucket - WINDOW * INTERVAL <= row[0] < self.bucket:
                    self.rows.append(row)
        except FileNotFoundError:
            pass
        except (ValueError, struct.error):
            event("WARN", "history.invalid")
            self.rows.clear()
        self.save()

    def save(self) -> None:
        publish(self.store, b"".join(self.row.pack(*r) for r in self.rows))

    def advance(self, now: int) -> None:
        bucket = now // INTERVAL * INTERVAL
        if bucket != self.bucket:
            self.pending = (self.bucket, self.peaks) if bucket == self.bucket + INTERVAL else None
            if bucket > self.bucket + INTERVAL and any(v != MISSING for v in self.peaks):
                self.rows.append((self.bucket, *self.peaks))
            self.rows = [r for r in self.rows if bucket - WINDOW * INTERVAL <= r[0] < bucket]
            self.bucket = bucket
            self.peaks = [MISSING] * len(self.limits)
            self.save()
        if self.pending and now >= bucket + 60:
            at, peaks = self.pending
            if any(v != MISSING for v in peaks):
                self.rows.append((at, *peaks))
                self.save()
            self.pending = None

    def add(self, at: int, offset: int, values: tuple) -> None:
        peaks = self.peaks
        if not self.bucket <= at < self.bucket + INTERVAL:
            if not self.pending or at // INTERVAL * INTERVAL != self.pending[0]:
                return
            peaks = self.pending[1]
        for i, value in enumerate(values, offset):
            if value != MISSING and (peaks[i] == MISSING or value > peaks[i]):
                peaks[i] = value

    def app(self, now: int) -> None:
        try:
            obj = json.loads(read(self.source, 4096))
            values = tuple(MISSING if obj[k] is None else obj[k] for k in APP)
            if type(obj["at"]) is int and 0 <= now - obj["at"] < 30 and bounded(values, (100, 100, 100, 10**9)):
                self.add(obj["at"], 11, values)
        except (OSError, ValueError, TypeError, KeyError, RecursionError):
            pass


def receive(context: ssl.SSLContext, address: str, peer: str) -> None:
    history = History(int(time.time()))
    sfu = History(int(time.time()), SFU_STORE, sfu=True)
    last = poll = 0
    with socket.create_server((address, PORT), backlog=2) as listener:
        while True:
            now = int(time.time())
            history.advance(now)
            sfu.advance(now)
            if time.monotonic() >= poll:
                history.app(now)
                poll = time.monotonic() + 5
            try:
                listener.settimeout(max(0.01, min(2, poll - time.monotonic())))
                sock, remote = listener.accept()
                with sock:
                    if remote[0] != peer:
                        continue
                    sock.settimeout(2)
                    with context.wrap_socket(sock, server_side=True) as channel:
                        require(("IP Address", peer) in channel.getpeercert()["subjectAltName"])
                        raw = channel.recv(4 + FRAME.size + SFU_ROW.size + 1)
                        base, quality = unpack_sample(raw)
                        at, observed, *values = base
                        now = int(time.time())
                        require(0 <= now - at < 30 and 0 <= at - observed < 30 and at > last)
                        require(bounded(tuple(values), LIMITS))
                        last = at
                        history.advance(now)
                        history.add(at, 0, values[:8])
                        history.add(observed, 8, values[8:])
                        publish(RUN / "current.bin", FRAME.pack(*base))
                        if quality is not None:
                            sfu.advance(now)
                            sfu.add(observed, 0, quality[1:])
                            publish(RUN / "sfu-v1.bin", SFU_ROW.pack(*quality))
                        channel.sendall(b"1")
            except (OSError, ValueError, KeyError, struct.error):
                continue


def main() -> None:
    mode, address, target, *options = sys.argv[1:]
    require(not options or (mode == "send" and options == ["--sfu"]))
    creds = Path(os.environ["CREDENTIALS_DIRECTORY"])
    server = mode == "receive"
    require(mode in ("send", "receive"))
    for item in (address, target) if server else (address,):
        ip = ipaddress.IPv4Address(item)
        require(
            any(ip in ipaddress.ip_network(n) for n in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8"))
        )
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER if server else ssl.PROTOCOL_TLS_CLIENT)
    context.minimum_version = ssl.TLSVersion.TLSv1_3
    context.verify_mode = ssl.CERT_REQUIRED
    context.load_verify_locations(cafile=str(creds / "peer-ca"))
    context.load_cert_chain(creds / "cert", creds / "key")
    event("INFO", mode + ".started")
    if server:
        receive(context, address, target)
    else:
        send(context, address, target, creds, bool(options))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        event("ERROR", "failure")
        sys.exit(1)
