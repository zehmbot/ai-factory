"""Runs sounds/<name>.py, writes its sounds beside it, and reports what was made."""

import json
import os
import struct
import sys
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path[:0] = [HERE, os.path.join(HERE, "lib")]
import sound  # noqa: E402


def png(picture):
    rows, columns = picture.shape[:2]
    lines = b"".join(b"\0" + picture[r].tobytes() for r in range(rows))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">IIBBBBB", columns, rows, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(lines, 6)) + chunk(b"IEND", b"")


name = sys.argv[1]
with open(f"{name}.py", encoding="utf-8") as file:
    code = compile(file.read(), f"{name}.py", "exec")
exec(code, {"__name__": "sounds"})
reports, drawn = sound.finish(name)
os.makedirs("pictures", exist_ok=True)
# Godot skips folders with this file, so the pictures stay out of the game.
open("pictures/.gdignore", "w").close()
with open(f"pictures/{name}.png", "wb") as file:
    file.write(png(sound.draw(drawn)))
print(json.dumps(reports))
