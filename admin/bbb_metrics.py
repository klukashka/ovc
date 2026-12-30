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


def send(context: ssl.SSLContext, address: str, interface: str, creds: Path) -> None:
    checksum = (creds / "checksum").read_text().strip()
    name = (creds / "provider-name").read_text().strip()
    require(re.fullmatch(r"[a-zA-Z0-9.-]{1,253}", name) is not None)
    trust = ssl.create_default_context(cafile=str(creds / "provider-ca"))
    signal.signal(signal.SIGALRM, deadline)
    listed = sent = None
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
        if not rooms_at or now - rooms_at >= 30 or now < rooms_at:
            rooms_at = now
            rooms = meetings(checksum, name, trust)
            if listed != (rooms[0] != MISSING):
                listed = rooms[0] != MISSING
                event("INFO" if listed else "WARN", "list.available" if listed else "list.unavailable")
        values = (cpu, core, ram, disk, *network, *rooms)
        delivered = False
        if bounded(values, LIMITS):
            try:
                with socket.create_connection((address, PORT), timeout=2) as sock:
                    with context.wrap_socket(sock, server_hostname=address) as channel:
                        channel.sendall(FRAME.pack(now, rooms_at, *values))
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

    def __init__(self, now: int, store: Path = STORE, source: Path = SOURCE) -> None:
        self.store = store
        self.source = source
        self.pending = None
        self.bucket = now // INTERVAL * INTERVAL
        self.peaks = [MISSING] * 15
        self.rows = []
        try:
            for row in ROW.iter_unpack(read(self.store, WINDOW * ROW.size)):
                require(row[0] % INTERVAL == 0 and (not self.rows or row[0] > self.rows[-1][0]))
                require(bounded(row[1:], LIMITS + (100, 100, 100, 10**9)))
                if self.bucket - WINDOW * INTERVAL <= row[0] < self.bucket:
                    self.rows.append(row)
        except FileNotFoundError:
            pass
        except (ValueError, struct.error):
            event("WARN", "history.invalid")
            self.rows.clear()
        self.save()

    def save(self) -> None:
        publish(self.store, b"".join(ROW.pack(*r) for r in self.rows))

    def advance(self, now: int) -> None:
        bucket = now // INTERVAL * INTERVAL
        if bucket != self.bucket:
            self.pending = (self.bucket, self.peaks) if bucket == self.bucket + INTERVAL else None
            if bucket > self.bucket + INTERVAL and any(v != MISSING for v in self.peaks):
                self.rows.append((self.bucket, *self.peaks))
            self.rows = [r for r in self.rows if bucket - WINDOW * INTERVAL <= r[0] < bucket]
            self.bucket = bucket
            self.peaks = [MISSING] * 15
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
    last = poll = 0
    with socket.create_server((address, PORT), backlog=2) as listener:
        while True:
            now = int(time.time())
            history.advance(now)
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
                        raw = channel.recv(FRAME.size + 1)
                        at, observed, *values = FRAME.unpack(raw)
                        now = int(time.time())
                        require(0 <= now - at < 30 and 0 <= at - observed < 30 and at > last)
                        require(bounded(tuple(values), LIMITS))
                        last = at
                        history.advance(now)
                        history.add(at, 0, values[:8])
                        history.add(observed, 8, values[8:])
                        publish(RUN / "current.bin", raw)
                        channel.sendall(b"1")
            except (OSError, ValueError, KeyError, struct.error):
                continue


def main() -> None:
    mode, address, target = sys.argv[1:]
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
        send(context, address, target, creds)


if __name__ == "__main__":
    try:
        main()
    except Exception:
        event("ERROR", "failure")
        sys.exit(1)
