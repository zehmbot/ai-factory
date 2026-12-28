"""Small pictures for the screens of a game: frames, buttons, bars and icons, drawn pixel by pixel.

A script, ui/<name>.py, starts with "from picture import *". Shapes are masks: arrays that are true where the shape
is, so they can be joined with |, cut with & ~, and moved. x goes right and y goes down.
"""

import os
import struct
import zlib

import numpy as np

__all__ = ["np", "ramp", "Picture", "icon"]

_ramps, _made = {}, []
_dice = np.random.default_rng(5)


def _rgb(text):
    text = text.lstrip("#")
    return np.array([int(text[i : i + 2], 16) for i in (0, 2, 4)], float)


def ramp(**colors):
    """Named colours, each from dark to light: ramp(wood="2b1a14 412819 5b3a22 77502e 94693d")."""
    for name, text in colors.items():
        _ramps[name] = np.array([_rgb(c) for c in text.split()])


def _blocks(shape, across, down, seed):
    """Random numbers from -0.5 to 0.5 in little rectangles."""
    dice = np.random.default_rng(seed)
    rows, columns = shape
    small = dice.random((rows // down + 2, columns // across + 2)) - 0.5
    return np.kron(small, np.ones((down, across)))[:rows, :columns]


def _grain(kind, shape, seed):
    y, x = np.mgrid[: shape[0], : shape[1]]
    fine = _blocks(shape, 1, 1, seed)
    if kind == "wood":
        boards = (y // 8) % 2 * 0.35
        return _blocks(shape, 9, 1, seed) * 1.5 + fine * 0.4 + boards - (y % 8 == 0) * 1.2
    if kind == "stone":
        return _blocks(shape, 5, 4, seed) * 1.4 + _blocks(shape, 2, 2, seed + 1) * 0.9 + fine * 0.4
    if kind == "metal":
        return np.sin((x + y) * 0.22) * 0.7 + _blocks(shape, 12, 1, seed) * 0.5
    if kind == "paper":
        return _blocks(shape, 7, 5, seed) * 0.6 + fine * 0.5
    if kind == "cloth":
        return ((x + y) % 2) * 0.35 + _blocks(shape, 4, 4, seed) * 0.7
    if kind == "leather":
        return _blocks(shape, 3, 2, seed) * 1.0 + fine * 0.3
    if kind == "glass":
        return ((x + y) % 24 < 5) * 0.9 - y / shape[0]
    if kind == "plain":
        return np.zeros(shape)
    raise ValueError(f'There is no grain called "{kind}".')


def _depth(mask, most):
    """How many steps every pixel is from the edge of its shape, up to `most`."""
    inside, depth = np.pad(mask, 1), np.zeros(mask.shape)
    for _ in range(most):
        depth += inside[1:-1, 1:-1]
        inside = np.pad(inside[1:-1, 1:-1] & inside[:-2, 1:-1] & inside[2:, 1:-1] & inside[1:-1, :-2] & inside[1:-1, 2:], 1)
    return depth


class Picture:
    def __init__(self, wide, tall):
        self.wide, self.tall = wide, tall
        self.pixels = np.zeros((tall, wide, 4))
        self._y, self._x = np.mgrid[:tall, :wide]

    # Shapes

    def box(self, x=0, y=0, wide=None, tall=None, corner=0, cut=False):
        """corner rounds the corners by so many pixels. With cut they are slanted instead."""
        wide, tall = self.wide - x if wide is None else wide, self.tall - y if tall is None else tall
        mask = (self._x >= x) & (self._x < x + wide) & (self._y >= y) & (self._y < y + tall)
        if corner:
            a = np.maximum(np.maximum(x + corner - self._x - 0.5, self._x + 0.5 - (x + wide - corner)), 0)
            b = np.maximum(np.maximum(y + corner - self._y - 0.5, self._y + 0.5 - (y + tall - corner)), 0)
            mask &= (a + b <= corner) if cut else (a * a + b * b <= corner * corner)
        return mask

    def oval(self, x, y, wide, tall):
        a = (self._x + 0.5 - x - wide / 2) / (wide / 2)
        b = (self._y + 0.5 - y - tall / 2) / (tall / 2)
        return a * a + b * b <= 1

    def polygon(self, *corners):
        """Corners as (x, y), in order."""
        inside = np.zeros((self.tall, self.wide), bool)
        px, py = self._x + 0.5, self._y + 0.5
        for (ax, ay), (bx, by) in zip(corners, corners[1:] + corners[:1]):
            if ay == by:
                continue
            crosses = (ay > py) != (by > py)
            inside ^= crosses & (px < (bx - ax) * (py - ay) / (by - ay) + ax)
        return inside

    def art(self, rows, letter="#", x=0, y=0):
        """Every place where this letter is in rows of text, such as ["..#..", ".###."]."""
        mask = np.zeros((self.tall, self.wide), bool)
        for r, row in enumerate(rows):
            for c, char in enumerate(row):
                if char == letter and 0 <= y + r < self.tall and 0 <= x + c < self.wide:
                    mask[y + r, x + c] = True
        return mask

    # Colours

    def flat(self, mask, color, strength=1.0):
        """One colour, such as "#ffcc55", over what is there. strength below 1 lets it shine through."""
        self.pixels[mask, :3] = self.pixels[mask, :3] * (1 - strength) + _rgb(color) * strength
        self.pixels[mask, 3] = np.maximum(self.pixels[mask, 3], 255 * strength)

    def material(self, mask, name, grain="plain", bulge=2, light=0.0, rough=1.0, seed=1):
        """Fills a shape with a ramp, lit from the top left.

        grain: plain, wood, stone, metal, paper, cloth, leather or glass. bulge is how wide the slanted edge is: positive
        stands out, negative is pressed in, 0 is flat. light makes all of it lighter or darker, in steps.
        """
        steps = _ramps[name]
        value = (len(steps) - 1) / 2 + light + _grain(grain, mask.shape, seed) * rough
        if bulge:
            wide = abs(bulge)
            depth = np.pad(_depth(mask, wide + 1), 1)
            down, right = depth[2:, 1:-1] - depth[:-2, 1:-1], depth[1:-1, 2:] - depth[1:-1, :-2]
            slope = np.clip((down + right) / 2, -1, 1) * (depth[1:-1, 1:-1] <= wide)
            value = value + slope * 1.5 * np.sign(bulge)
        chosen = steps[np.clip(np.rint(value), 0, len(steps) - 1).astype(int)]
        self.pixels[mask, :3] = chosen[mask]
        self.pixels[mask, 3] = 255

    def outline(self, color="#15121a", width=1):
        """A line around everything drawn so far. Leave room for it."""
        for _ in range(width):
            solid = np.pad(self.pixels[..., 3] > 0, 1)
            near = solid[:-2, 1:-1] | solid[2:, 1:-1] | solid[1:-1, :-2] | solid[1:-1, 2:]
            self.flat(near & ~solid[1:-1, 1:-1], color)

    def shadow(self, right=1, down=2, color="#000000", strength=0.45):
        """A hard shadow behind everything drawn so far."""
        solid = self.pixels[..., 3] > 0
        moved = np.zeros_like(solid)
        moved[down:, right:] = solid[: self.tall - down, : self.wide - right]
        self.flat(moved & ~solid, color, strength)

    def save(self, name, times=1, edges=None):
        """Writes ui/<name>.png, every pixel times as big. edges is how much of a frame's border must not stretch,
        in pixels of this picture: use edges × times as texture margins of a StyleBoxTexture."""
        pixels = np.kron(self.pixels, np.ones((times, times, 1))).round().clip(0, 255).astype(np.uint8)
        with open(f"{name}.png", "wb") as file:
            file.write(png(pixels))
        _made.append((name, pixels, edges * times if edges else None))


def icon(name, rows, colors, outline="#15121a", times=1, bulge=1):
    """A small picture from text: icon("coin", [".##.", "####", ".##."], {"#": "gold"}). Values are ramps or "#rrggbb"."""
    room = 1 if outline else 0
    picture = Picture(max(map(len, rows)) + 2 * room, len(rows) + 2 * room)
    for letter, color in colors.items():
        mask = picture.art(rows, letter, room, room)
        if color.startswith("#"):
            picture.flat(mask, color)
        else:
            picture.material(mask, color, bulge=bulge)
    if outline:
        picture.outline(outline)
    picture.save(name, times)


def png(pixels):
    rows, columns, channels = pixels.shape
    lines = b"".join(b"\0" + pixels[r].tobytes() for r in range(rows))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">IIBBBBB", columns, rows, 8, 6 if channels == 4 else 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(lines, 9)) + chunk(b"IEND", b"")


def finish(name):
    """A sheet with everything the script made, enlarged on grey squares, and a report."""
    if not _made:
        raise ValueError("Nothing was saved. End every picture with save().")
    rows, row, used = [], [], 0
    for _, pixels, _ in _made:
        times = max(1, min(6, 220 // max(pixels.shape[:2])))
        big = np.kron(pixels, np.ones((times, times, 1), np.uint8))[:400, :900]
        if used + big.shape[1] + 12 > 920 and row:
            rows.append(row)
            row, used = [], 0
        row.append(big)
        used += big.shape[1] + 12
    rows.append(row)
    lines = []
    for row in rows:
        line = np.zeros((max(p.shape[0] for p in row) + 12, 932, 3))
        y, x = np.mgrid[: line.shape[0], : line.shape[1]]
        line[:] = np.where(((x // 8 + y // 8) % 2)[..., None], 92, 112)
        at = 12
        for picture in row:
            tall, wide = picture.shape[:2]
            share = picture[..., 3:] / 255
            line[6 : 6 + tall, at : at + wide] = line[6 : 6 + tall, at : at + wide] * (1 - share) + picture[..., :3] * share
            at += wide + 12
        lines.append(line)
    sheet = np.concatenate(lines).astype(np.uint8)
    os.makedirs("pictures", exist_ok=True)
    open("pictures/.gdignore", "w").close()
    with open(f"pictures/{name}.png", "wb") as file:
        file.write(png(sheet))
    return [{"name": n, "wide": p.shape[1], "tall": p.shape[0], "edges": e} for n, p, e in _made]
