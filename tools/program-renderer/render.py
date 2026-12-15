"""Render one document to a length-prefixed sequence of PNG pages inside the job container."""

import os
import pathlib
import re
import struct
import subprocess
import sys
import tempfile

MAX_INPUT = 100 * 1024 * 1024
MAX_PAGES = 80
MAX_OUTPUT = 48 * 1024 * 1024


def render(directory, extension):
    source = directory / ("lesson." + extension)
    with source.open("xb") as stream:
        total = 0
        while chunk := sys.stdin.buffer.read(65536):
            total += len(chunk)
            if total > MAX_INPUT:
                raise ValueError("input limit")
            stream.write(chunk)
    if extension != "pdf":
        subprocess.run(
            ["soffice", "-env:UserInstallation=" + (directory / "profile").as_uri(),
             "--headless", "--convert-to", "pdf", "--outdir", str(directory), str(source)],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=True,
        )
    pdf = directory / "lesson.pdf"
    info = subprocess.check_output(["pdfinfo", str(pdf)], stderr=subprocess.DEVNULL)
    pages = re.search(rb"^Pages:\s+(\d+)$", info, re.MULTILINE)
    if not pages or not 1 <= int(pages[1]) <= MAX_PAGES:
        raise ValueError("page limit")
    count = int(pages[1])
    sys.stdout.buffer.write(struct.pack(">I", count))
    output_size = 0
    for page in range(1, count + 1):
        prefix = directory / "page"
        subprocess.run(["pdftoppm", "-png", "-singlefile", "-scale-to", "1440", "-f", str(page),
                        "-l", str(page), str(pdf), str(prefix)], check=True,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        image = prefix.with_suffix(".png")
        size = image.stat().st_size
        output_size += size
        if not 0 < size <= 8 * 1024 * 1024 or output_size > MAX_OUTPUT:
            raise ValueError("output limit")
        sys.stdout.buffer.write(struct.pack(">I", size))
        sys.stdout.buffer.write(image.read_bytes())
        image.unlink()


if __name__ == "__main__":
    extension = os.environ.get("OVC_PREVIEW_FORMAT")
    if extension not in ("pdf", "pptx", "odp"):
        sys.exit(2)
    with tempfile.TemporaryDirectory() as job:
        render(pathlib.Path(job), extension)
