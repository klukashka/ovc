#!/usr/bin/python3
"""Project the existing host check into the monitor's bounded status file."""

import json
import os
from pathlib import Path
import stat
import tempfile
from typing import Any


SOURCE = Path('/var/lib/ovc-monitor/state.json')
OUTPUT = Path('/run/ovc-monitor-web-health/reading.json')
SOURCE_LIMIT = 4096


def unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    """Reject ambiguous state records with repeated keys."""
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('duplicate state key')
    return result


def reject_constant(_value: str) -> None:
    """Reject non-JSON numbers accepted by the decoder by default."""
    raise ValueError('invalid JSON constant')


def read_state(path: Path) -> dict[str, int | None]:
    """Read one bounded, atomic state record and preserve its observation time."""
    directory = os.open(path.parent, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        fd = os.open(path.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    finally:
        os.close(directory)
    with os.fdopen(fd, 'rb') as source:
        info = os.fstat(source.fileno())
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise ValueError('invalid state file metadata')
        raw = source.read(SOURCE_LIMIT + 1)
        if len(raw) > SOURCE_LIMIT:
            raise ValueError('state file too large')

    state = json.loads(raw, object_pairs_hook=unique_object, parse_constant=reject_constant)
    bad = state.get('bad') if isinstance(state, dict) else None
    if not isinstance(bad, list) or any(not isinstance(check, str) for check in bad):
        raise ValueError('invalid check results')
    return {
        'at': info.st_mtime_ns // 1_000_000_000,
        'web': 2 if 'https' in bad or 'live' in bad else 0,
    }


def publish(path: Path, reading: dict[str, int | None]) -> None:
    """Atomically replace the published result in its protected directory."""
    fd, temporary = tempfile.mkstemp(prefix='.reading-', dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as output:
            json.dump(reading, output, separators=(',', ':'))
            os.fchmod(output.fileno(), 0o640)
        os.replace(temporary, path)
    finally:
        Path(temporary).unlink(missing_ok=True)


def main() -> int:
    try:
        reading = read_state(SOURCE)
    except (OSError, ValueError, RecursionError):
        reading = {'at': 0, 'web': None}
    try:
        publish(OUTPUT, reading)
    except OSError:
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
