#!/usr/bin/env python3
"""Rewrite a packed .sb3 as a deterministic zip.

fractch writes real zip timestamps, so two builds of identical sources differ
whenever they cross a two-second boundary (the DOS time resolution). This
normalises the archive: entries sorted by name, every entry stamped
1980-01-01 00:00, fixed creation system and mode, deflate level 9. The payload
bytes (project.json and the costumes) are copied unchanged.
"""
import os
import sys
import zipfile

FIXED_TIME = (1980, 1, 1, 0, 0, 0)


def normalise(path):
    with zipfile.ZipFile(path) as src:
        entries = sorted(
            ((info.filename, src.read(info.filename)) for info in src.infolist()),
            key=lambda item: item[0],
        )

    tmp = path + ".tmp"
    with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as out:
        for name, data in entries:
            info = zipfile.ZipInfo(name, date_time=FIXED_TIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.create_system = 3
            info.external_attr = 0o644 << 16
            out.writestr(info, data)

    os.replace(tmp, path)
    return len(entries)


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit("usage: sb3norm.py FILE.sb3")
    count = normalise(sys.argv[1])
    print(f"normalised {sys.argv[1]}: {count} entries")
