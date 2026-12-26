"""Packs an .apk again with a stronger (and slower) deflate, so it is smaller to download.

    python3 tools/repack.py in.apk out.apk [folder]      (needs the "deflate" package)

Files in `folder` go in place of the ones with the same path. What was stored stays stored.
The old signature is left out: run zipalign and apksigner on the result.
"""

import pathlib
import struct
import sys
import zipfile
import zlib

import deflate

source, out = sys.argv[1:3]
folder = pathlib.Path(sys.argv[3]) if len(sys.argv) > 3 else None
DATE = struct.pack("<HH", 0, (2026 - 1980) << 9 | 1 << 5 | 1)

with zipfile.ZipFile(source) as z, open(out, "wb") as f:
    listing = b""
    count = 0
    for info in z.infolist():
        name = info.filename
        if name.startswith("META-INF/") and name.endswith((".SF", ".RSA", ".DSA", "MANIFEST.MF")):
            continue
        data = z.read(name)
        if folder and (folder / name).is_file():
            data = (folder / name).read_bytes()
        packed, how = data, 0
        if info.compress_type == zipfile.ZIP_DEFLATED:
            small = deflate.deflate_compress(data, 12)
            if len(small) < len(data):
                packed, how = bytes(small), 8
        head = struct.pack("<HHH", 20, 0x800, how) + DATE
        head += struct.pack("<IIIHH", zlib.crc32(data), len(packed), len(data), len(name.encode()), 0)
        at = f.tell()
        f.write(b"PK\3\4" + head + name.encode() + packed)
        listing += b"PK\1\2" + struct.pack("<H", 20) + head
        listing += struct.pack("<HHHII", 0, 0, 0, 0, at) + name.encode()
        count += 1
    at = f.tell()
    f.write(listing + b"PK\5\6" + struct.pack("<HHHHIIH", 0, 0, count, count, len(listing), at, 0))
