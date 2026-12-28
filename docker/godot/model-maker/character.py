"""Characters made in code: shapes from rings, a drawn pixel texture, a skeleton and animations.

A character script (models/<name>.py) starts with "from character import *" and only describes its own
bones, colours, shapes and moves. build_character.py runs it, then calls finish(), which paints, checks
and writes the .glb. Everything is in metres, Y up, and the front faces +Z. Angles are in degrees.
"""

import json
import math
import struct
import zlib

import numpy as np

__all__ = [
    "math", "np", "bones", "bone_at", "ramp", "color", "noise", "shade", "paint", "ring", "ring_z", "loft", "limb",
    "box", "hoop", "mesh", "stand", "world", "wave", "animate", "poses",
]

FRAMES_PER_SECOND = 24
WIDTH = 512
MOST_ROWS = 1024
GAP = 0.04

_bones, _ramps, _parts, _moves, _stand = [], {}, [], {}, {}


def vector(values):
    return np.array(values, float)


# Skeleton


def bones(*rows):
    """Bones as (name, parent or None, (x, y, z)), parents first. The place is the joint they turn around."""
    for name, parent, place in rows:
        if any(name == other[0] for other in _bones):
            raise ValueError(f'There are two bones called "{name}".')
        if parent is not None and all(parent != other[0] for other in _bones):
            raise ValueError(f'The bone "{name}" hangs from "{parent}", which is not there yet.')
        _bones.append((name, parent, vector(place)))


def number_of(name):
    for i, bone in enumerate(_bones):
        if bone[0] == name:
            return i
    raise ValueError(f'There is no bone called "{name}".')


def bone_at(name):
    """Where a bone's joint is."""
    return _bones[number_of(name)][2]


# Colours


def _rgb(text):
    text = text.lstrip("#")
    return tuple(int(text[i : i + 2], 16) for i in (0, 2, 4))


def ramp(**colors):
    """Named colours, each from dark to light: ramp(skin="1f3a22 2f5529 437233 5c9040 7bad50")."""
    for name, text in colors.items():
        _ramps[name] = [_rgb(c) for c in text.split()]


def color(name, step=2):
    """One colour of a ramp. 0 is the darkest."""
    return _ramps[name][step]


def _dice(*numbers):
    h = 2166136261
    for x in numbers:
        h = ((h ^ (int(x) & 0xFFFFFFFF)) * 16777619) & 0xFFFFFFFF
        h ^= h >> 13
    return (h & 0xFFFF) / 65535


def noise(p, per_metre, seed=0):
    """A random number from -0.5 to 0.5 that stays the same within each little block."""
    return _dice(*(math.floor(c * per_metre + 99) for c in p), seed) - 0.5


def shade(name, p, n, low, high, extra=0, rough=0.9):
    """A colour of the ramp, as a painter would pick it: lighter on top and higher up, with blocky variety.

    low and high are the heights where the part starts and ends. extra makes all of it lighter or darker.
    """
    light = 1.55 + n[1] * 0.75 + (p[1] - low) / (high - low) * 0.9 + extra
    streaks = (p[0], p[1] * 0.35, p[2])
    light += rough * (noise(p, 14) * 0.9 + noise(p, 30, 3) * 0.8 + noise(streaks, 44, 7) * 0.5)
    steps = _ramps[name]
    return steps[int(min(len(steps) - 1, max(0, round(light))))]


def paint(name, low, high, extra=0, rough=0.9):
    """A painter that only shades. Other painters are functions (p, n) that return a colour."""
    return lambda p, n: shade(name, p, n, low, high, extra, rough)


# Shapes


def ring(x, y, z, wide, deep, weights):
    """A level ring, for bodies that stand up. wide and deep are half the size."""
    return ((x, y, z), (wide, 0, 0), (0, 0, deep), weights)


def ring_z(x, y, z, wide, tall, weights):
    """An upright ring facing the front, for heads, snouts and feet."""
    return ((x, y, z), (wide, 0, 0), (0, tall, 0), weights)


def mesh(points, faces, weights, painter, glow=False, outline=None):
    """Any shape. Each point has weights such as {"spine": 1} or {"upper": 0.5, "lower": 0.5}."""
    points = [vector(p) for p in points]
    if len(points) != len(weights):
        raise ValueError(f"A mesh has {len(points)} points but {len(weights)} weights.")
    for weight in weights:
        for name in weight:
            number_of(name)
    _parts.append({"points": np.array(points), "faces": [tuple(f) for f in faces], "weights": weights,
                   "painter": painter, "glow": glow, "outline": outline})


def loft(rings, painter, sides=8, caps=(True, True), turn=None, glow=False, outline=None):
    """Joins rings one after the other, like a paper lantern. Each ring is (middle, side, side, weights)."""
    turn = math.pi / sides if turn is None else turn
    points, weights, faces = [], [], []
    middles = [vector(r[0]) for r in rings]
    for middle, across, along, weight in rings:
        for i in range(sides):
            a = turn + 2 * math.pi * i / sides
            points.append(vector(middle) + vector(across) * math.cos(a) + vector(along) * math.sin(a))
            weights.append(weight)

    def outward(face, inside):
        corners = [points[i] for i in face]
        return face if _normal(corners) @ (np.mean(corners, axis=0) - inside) > 0 else face[::-1]

    for r in range(len(rings) - 1):
        for i in range(sides):
            j = (i + 1) % sides
            face = (r * sides + i, r * sides + j, (r + 1) * sides + j, (r + 1) * sides + i)
            faces.append(outward(face, (middles[r] + middles[r + 1]) / 2))
    for end, wanted in ((0, caps[0]), (len(rings) - 1, caps[1])):
        if not wanted:
            continue
        inside, first = middles[1] if end == 0 else middles[-2], end * sides
        if sides == 4:
            faces.append(outward((first, first + 1, first + 2, first + 3), inside))
            continue
        points.append(middles[end])
        weights.append(rings[end][3])
        for i in range(sides):
            faces.append(outward((len(points) - 1, first + i, first + (i + 1) % sides), inside))
    mesh(points, faces, weights, painter, glow, outline)


def limb(path, radii, weights, painter, sides=7, flat=1.0, caps=(True, True), glow=False, outline=None):
    """A loft along a path, for arms, legs, fingers, tails and horns. flat squashes it to one side."""
    path, rings = [vector(p) for p in path], []
    for i, point in enumerate(path):
        ahead = path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]
        ahead /= np.linalg.norm(ahead)
        across = np.cross(ahead, vector((0, 0, 1) if abs(ahead[2]) < 0.85 else (0, 1, 0)))
        across /= np.linalg.norm(across)
        rings.append((point, across * radii[i], np.cross(across, ahead) * radii[i] * flat, weights[i]))
    loft(rings, painter, sides, caps, None, glow, outline)


def box(middle, size, weights, painter, taper=1.0, glow=False, outline=None):
    """taper makes the top smaller (below 1) or bigger."""
    (x, y, z), (wide, tall, deep) = middle, size
    a, b = wide / math.sqrt(2), deep / math.sqrt(2)
    rings = [ring(x, y - tall / 2, z, a, b, weights), ring(x, y + tall / 2, z, a * taper, b * taper, weights)]
    loft(rings, painter, 4, glow=glow, outline=outline)


def hoop(middle, radius, thick, weights, painter, sides=10, around=6, squash=(1, 1, 1), tilt=0):
    """A level tube in a circle, for scarves, belts, collars and crowns. tilt lowers the front, in metres."""
    points, faces = [], []
    for i in range(sides):
        a = 2 * math.pi * (i + 0.5) / sides
        for j in range(around):
            b = 2 * math.pi * j / around
            r = radius + thick * math.cos(b)
            points.append((middle[0] + r * squash[0] * math.sin(a),
                           middle[1] + thick * squash[1] * math.sin(b) - tilt * math.cos(a),
                           middle[2] + r * squash[2] * math.cos(a)))
            k, m = (i + 1) % sides, (j + 1) % around
            faces.append((i * around + j, k * around + j, k * around + m, i * around + m))
    mesh(points, faces, [weights] * len(points), painter)


def _normal(corners):
    """Points away from the side where the corners run counterclockwise. Its length is twice the area."""
    n = np.cross(corners[1] - corners[0], corners[2] - corners[0])
    if len(corners) == 4:
        n = n + np.cross(corners[2] - corners[0], corners[3] - corners[0])
    return n


# Moves


class world(tuple):
    """An angle that ignores the parents, for a lantern or bag that keeps hanging down."""

    def __new__(cls, x=0, y=0, z=0):
        return super().__new__(cls, (x, y, z))


def stand(**angles):
    """The usual pose. Every move starts from it, and it is the pose the model is measured in."""
    for name in angles:
        number_of(name)
    _stand.update(angles)


def wave(t, late=0):
    """Goes smoothly from 0 to 1, 0, -1 and back to 0 while t goes from 0 to 1."""
    return math.sin(2 * math.pi * (t + late))


def animate(name, seconds, pose_at, loop=False, grounded=True):
    """pose_at(t), with t from 0 to 1, returns angles by bone, or (angles, lift). lift raises the hips in metres.

    With grounded, the lowest point of the body touches the floor in every frame before lift is added.
    """
    _moves[name] = (seconds, pose_at, loop, grounded)


def poses(*keys):
    """Blends between key poses: poses((0, {}), (0.3, {...}), (1, {})). A third value is the lift."""
    times = [key[0] for key in keys]
    names = {name for key in keys for name in key[1]}

    def pose_at(t):
        i = max(0, min(len(times) - 2, int(np.searchsorted(times, t, "right")) - 1))
        u = min(1, max(0, (t - times[i]) / (times[i + 1] - times[i])))
        u = u * u * (3 - 2 * u)

        def blend(name):
            a, b = (key[1].get(name, _stand.get(name, (0, 0, 0))) for key in (keys[i], keys[i + 1]))
            kind = world if isinstance(a, world) or isinstance(b, world) else lambda *v: v
            return kind(*(x * (1 - u) + y * u for x, y in zip(a, b)))

        lifts = [key[2] if len(key) > 2 else 0 for key in (keys[i], keys[i + 1])]
        return {name: blend(name) for name in names}, lifts[0] * (1 - u) + lifts[1] * u

    return pose_at


def _turn(x=0, y=0, z=0):
    (cx, cy, cz), (sx, sy, sz) = np.cos(np.radians((x, y, z))), np.sin(np.radians((x, y, z)))
    return (np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]]) @ np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
            @ np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]]))


def _quaternion(m):
    trace = np.trace(m)
    if trace > 0:
        s = math.sqrt(trace + 1) * 2
        q = vector(((m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4))
    else:
        i = int(np.argmax(np.diag(m)))
        j, k = (i + 1) % 3, (i + 2) % 3
        s = math.sqrt(max(1e-12, 1 + m[i, i] - m[j, j] - m[k, k])) * 2
        q = np.zeros(4)
        q[i], q[3], q[j], q[k] = s / 4, (m[k, j] - m[j, k]) / s, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s
    return q / np.linalg.norm(q)


class Body:
    """All points with their bones, to see where they end up in a pose."""

    def __init__(self, points, joints, weights):
        self.points, self.joints, self.weights = map(np.array, (points, joints, weights))
        self.parents = [number_of(parent) if parent else -1 for _, parent, _ in _bones]
        self.hips = next((i for i, parent in enumerate(self.parents) if parent == 0), 0)

    def place(self, turns, lift=0):
        whole, places = [], []
        for i, (_, _, at) in enumerate(_bones):
            parent = self.parents[i]
            offset = at - _bones[parent][2] if parent >= 0 else at
            if i == self.hips:
                offset = offset + vector((0, lift, 0))
            whole.append(turns[i] if parent < 0 else whole[parent] @ turns[i])
            places.append(offset if parent < 0 else places[parent] + whole[parent] @ offset)
        return whole, places

    def posed(self, turns, lift=0):
        whole, places = self.place(turns, lift)
        result = np.zeros((len(self.points), 3))
        for i, (_, _, at) in enumerate(_bones):
            share = (self.weights * (self.joints == i)).sum(1)
            result += share[:, None] * ((self.points - at) @ whole[i].T + places[i])
        return result

    def solve(self, angles, lift=0, grounded=True):
        for name in angles:
            number_of(name)
        angles = {**_stand, **angles}
        turns = [np.eye(3)] * len(_bones)
        for i, (name, _, _) in enumerate(_bones):
            turns[i] = _turn(*angles.get(name, (0, 0, 0)))
            if isinstance(angles.get(name), world) and self.parents[i] >= 0:
                turns[i] = self.place(turns)[0][self.parents[i]].T @ turns[i]
        # Things that hang from a hand may dip below the feet, so they don't lift the body.
        hanging = [i for i, (name, _, _) in enumerate(_bones) if isinstance(angles.get(name), world)]
        if grounded:
            lift = lift - self.posed(turns)[~np.isin(self.joints[:, 0], hanging), 1].min()
        return turns, lift


# Finishing


def _measure(corners):
    size = lambda a, b: float(np.linalg.norm(corners[a] - corners[b]))
    if len(corners) == 4:
        return max(size(1, 0), size(2, 3)), max(size(3, 0), size(2, 1))
    return size(2, 1), float(np.linalg.norm(corners[0] - (corners[1] + corners[2]) / 2))


def _lay_out(pixels_per_metre):
    """Gives every face its own little rectangle in the picture, the tallest first."""
    wanted = []
    for i, part in enumerate(_parts):
        for k, face in enumerate(part["faces"]):
            wide, tall = _measure(part["points"][list(face)])
            wanted.append((max(1, round(wide * pixels_per_metre)), max(1, round(tall * pixels_per_metre)), i, k))
    wanted.sort(key=lambda r: (-r[1], -r[0]))
    x = y = row = 0
    places = {}
    for wide, tall, i, k in wanted:
        if wide > WIDTH:
            raise ValueError("A face is too big for the texture. Use a lower detail.")
        if x + wide > WIDTH:
            x, y, row = 0, y + row, 0
        places[i, k] = (x, y, wide, tall)
        x, row = x + wide, max(row, tall)
    rows = 64
    while rows < y + row:
        rows *= 2
    if rows > MOST_ROWS:
        raise ValueError(f"The texture is too big. Lower the detail, which is {pixels_per_metre} pixels per metre.")
    return places, rows


def _across(count, s, t):
    """How much each corner counts at a spot of a face. s and t go from 0 to 1."""
    corners = [(0, 0), (1, 0), (1, 1), (0, 1)] if count == 4 else [(0.5, 1), (0, 0), (1, 0)]
    best = None
    for triangle in [(0, 1, 2), (0, 2, 3)] if count == 4 else [(0, 1, 2)]:
        (ax, ay), (bx, by), (cx, cy) = (corners[k] for k in triangle)
        area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
        a = ((by - cy) * (s - cx) + (cx - bx) * (t - cy)) / area
        b = ((cy - ay) * (s - cx) + (ax - cx) * (t - cy)) / area
        shares = np.array((a, b, 1 - a - b))
        if best is None or shares.min() > best[0].min():
            best = shares, triangle
    shares = best[0].clip(0, 1)
    return shares / shares.sum(), best[1]


def _paint_all(places, rows):
    picture = np.zeros((rows, WIDTH, 3), np.uint8)
    for i, part in enumerate(_parts):
        for k, face in enumerate(part["faces"]):
            corners = part["points"][list(face)]
            n = _normal(corners)
            length = np.linalg.norm(n)
            n = n / length if length > 1e-12 else vector((0, 1, 0))
            x, y, wide, tall = places[i, k]
            for row in range(tall):
                for column in range(wide):
                    shares, triangle = _across(len(face), (column + 0.5) / wide, (row + 0.5) / tall)
                    picture[y + row, x + column] = part["painter"](shares @ corners[list(triangle)], n)
    return picture


def _png(picture):
    rows, columns = picture.shape[:2]
    lines = b"".join(b"\0" + picture[r].tobytes() for r in range(rows))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    head = struct.pack(">IIBBBBB", columns, rows, 8, 2, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", head) + chunk(b"IDAT", zlib.compress(lines, 9)) + chunk(b"IEND", b"")


def _strongest(weights):
    """The four bones that count most, and by how much."""
    chosen = sorted(weights.items(), key=lambda item: -item[1])[:4]
    chosen += [(None, 0)] * (4 - len(chosen))
    total = sum(w for _, w in chosen)
    return [number_of(name) if name else 0 for name, _ in chosen], [w / total for _, w in chosen]


KINDS = ("paint", "glow", "outline")


def _surfaces(places, rows, outline):
    surfaces = {kind: {"p": [], "n": [], "uv": [], "j": [], "w": [], "i": []} for kind in KINDS}
    for i, part in enumerate(_parts):
        surface, points = surfaces["glow" if part["glow"] else "paint"], part["points"]
        away = np.zeros_like(points)
        for k, face in enumerate(part["faces"]):
            corners = points[list(face)]
            n = _normal(corners)
            for a in face:
                away[a] += n
            length = np.linalg.norm(n)
            n = n / length if length > 1e-12 else vector((0, 1, 0))
            x, y, wide, tall = places[i, k]
            spots = [(0, 0), (1, 0), (1, 1), (0, 1)] if len(face) == 4 else [(0.5, 1), (0, 0), (1, 0)]
            first = len(surface["p"])
            for a, (s, t) in zip(face, spots):
                joints, weights = _strongest(part["weights"][a])
                surface["p"].append(points[a])
                surface["n"].append(n)
                surface["uv"].append(((x + GAP + s * (wide - 2 * GAP)) / WIDTH, (y + GAP + t * (tall - 2 * GAP)) / rows))
                surface["j"].append(joints)
                surface["w"].append(weights)
            surface["i"] += [first + a for a in ((0, 1, 2, 0, 2, 3) if len(face) == 4 else (0, 1, 2))]
        width = part["outline"] if part["outline"] is not None else outline
        if part["glow"] or not width:
            continue
        # A slightly bigger copy, turned inside out. Only its far side is drawn, as a line around the body.
        shell, first = surfaces["outline"], len(surfaces["outline"]["p"])
        away /= np.maximum(np.linalg.norm(away, axis=1, keepdims=True), 1e-9)
        for a, point in enumerate(points):
            joints, weights = _strongest(part["weights"][a])
            shell["p"].append(point + away[a] * width)
            shell["n"].append(-away[a])
            shell["uv"].append((0, 0))
            shell["j"].append(joints)
            shell["w"].append(weights)
        for face in part["faces"]:
            shell["i"] += [first + face[a] for a in ((0, 2, 1, 0, 3, 2) if len(face) == 4 else (0, 2, 1))]
    return {kind: surface for kind, surface in surfaces.items() if surface["i"]}


class File:
    """Collects the numbers of a .glb file."""

    FLOAT, SHORT, BYTE = 5126, 5123, 5121
    TYPES = {5126: np.float32, 5123: np.uint16, 5121: np.uint8}

    def __init__(self):
        self.data, self.views, self.lists = bytearray(), [], []

    def add(self, data, target=None):
        self.data += b"\0" * (-len(self.data) % 4)
        view = {"buffer": 0, "byteOffset": len(self.data), "byteLength": len(data)}
        self.views.append({**view, "target": target} if target else view)
        self.data += data
        return len(self.views) - 1

    def numbers(self, values, kind, shape, target=None, limits=False):
        values = np.array(values, self.TYPES[kind])
        entry = {"bufferView": self.add(values.tobytes(), target), "componentType": kind, "count": len(values), "type": shape}
        if limits:
            entry["min"] = np.atleast_1d(values.min(0)).tolist()
            entry["max"] = np.atleast_1d(values.max(0)).tolist()
        self.lists.append(entry)
        return len(self.lists) - 1

    def write(self, path, rest):
        self.data += b"\0" * (-len(self.data) % 4)
        rest = {**rest, "accessors": self.lists, "bufferViews": self.views, "buffers": [{"byteLength": len(self.data)}]}
        text = json.dumps(rest, separators=(",", ":")).encode()
        text += b" " * (-len(text) % 4)
        with open(path, "wb") as file:
            file.write(struct.pack("<III", 0x46546C67, 2, 28 + len(text) + len(self.data)))
            file.write(struct.pack("<II", len(text), 0x4E4F534A) + text)
            file.write(struct.pack("<II", len(self.data), 0x004E4942) + bytes(self.data))


def _record(name, body, file):
    """One animation, with every bone in every frame."""
    seconds, pose_at, _, grounded = _moves[name]
    count = int(round(seconds * FRAMES_PER_SECOND)) + 1
    turns, lifts = [], []
    for t in np.linspace(0, 1, count):
        pose = pose_at(float(t))
        angles, lift = pose if isinstance(pose, tuple) else (pose, 0)
        solved, height = body.solve(angles, lift, grounded)
        turns.append([_quaternion(m) for m in solved])
        lifts.append(height)
    turns = np.array(turns)
    for f in range(1, count):
        turns[f][(turns[f] * turns[f - 1]).sum(1) < 0] *= -1
    times = file.numbers(np.linspace(0, seconds, count), File.FLOAT, "SCALAR", limits=True)
    samplers, channels = [], []

    def channel(bone, path, values, shape):
        samplers.append({"input": times, "output": file.numbers(values, File.FLOAT, shape), "interpolation": "LINEAR"})
        channels.append({"sampler": len(samplers) - 1, "target": {"node": bone, "path": path}})

    for i in range(len(_bones)):
        channel(i, "rotation", turns[:, i], "VEC4")
    parent = body.parents[body.hips]
    offset = _bones[body.hips][2] - (_bones[parent][2] if parent >= 0 else 0)
    channel(body.hips, "translation", [offset + vector((0, lift, 0)) for lift in lifts], "VEC3")
    jump = np.abs(turns[0] - turns[-1]).max()
    return {"name": name, "samplers": samplers, "channels": channels}, jump


def finish(name, recipe):
    """Paints, checks and writes <name>.glb. Returns the report for the worker."""
    if not _bones or not _parts:
        raise ValueError("A character needs bones and at least one shape.")
    line = recipe.get("outline")
    places, rows = _lay_out(recipe.get("detail", 88))
    picture = _paint_all(places, rows)
    surfaces = _surfaces(places, rows, line["width"] if line else 0)
    solid = [surfaces[kind] for kind in ("paint", "glow") if kind in surfaces]
    body = Body(*(sum((s[key] for s in solid), []) for key in ("p", "j", "w")))

    file, primitives, materials = File(), [], []
    painted = {"baseColorTexture": {"index": 0}, "metallicFactor": 0, "roughnessFactor": 1}
    flat = {"KHR_materials_unlit": {}}
    for kind, surface in surfaces.items():
        attributes = {
            "POSITION": file.numbers(surface["p"], File.FLOAT, "VEC3", 34962, True),
            "NORMAL": file.numbers(surface["n"], File.FLOAT, "VEC3", 34962),
            "JOINTS_0": file.numbers(surface["j"], File.BYTE, "VEC4", 34962),
            "WEIGHTS_0": file.numbers(surface["w"], File.FLOAT, "VEC4", 34962),
        }
        if kind != "outline":
            attributes["TEXCOORD_0"] = file.numbers(surface["uv"], File.FLOAT, "VEC2", 34962)
        if len(surface["p"]) > 65535:
            raise ValueError("The character has too many points.")
        primitives.append({"attributes": attributes, "indices": file.numbers(surface["i"], File.SHORT, "SCALAR", 34963), "material": len(materials)})
        if kind == "outline":
            ink = [(c / 255) ** 2.2 for c in _rgb(line["color"])]
            materials.append({"name": kind, "pbrMetallicRoughness": {"baseColorFactor": [*ink, 1], "metallicFactor": 0, "roughnessFactor": 1}, "extensions": flat})
        else:
            materials.append({"name": kind, "pbrMetallicRoughness": painted, **({"extensions": flat} if kind == "glow" else {})})

    usual, lift = body.solve({})
    nodes = []
    for i, (bone, _, at) in enumerate(_bones):
        parent = body.parents[i]
        offset = at - (_bones[parent][2] if parent >= 0 else 0) + (vector((0, lift, 0)) if i == body.hips else 0)
        node = {"name": bone, "translation": [float(c) for c in offset], "rotation": [float(c) for c in _quaternion(usual[i])]}
        children = [j for j, other in enumerate(body.parents) if other == i]
        nodes.append({**node, "children": children} if children else node)
    nodes.append({"name": name, "mesh": 0, "skin": 0})
    inverse = []
    for _, _, at in _bones:
        matrix = np.eye(4)
        matrix[3, :3] = -at
        inverse.append(matrix.flatten())
    skin = {"joints": list(range(len(_bones))), "inverseBindMatrices": file.numbers(inverse, File.FLOAT, "MAT4"), "skeleton": 0}

    problems, animations = [], []
    for move in _moves:
        animation, jump = _record(move, body, file)
        animations.append(animation)
        if _moves[move][2] and jump > 0.02:
            problems.append(f'"{move}" loops, but its last pose differs from its first, so it will jerk.')
    image = {"bufferView": file.add(_png(picture)), "mimeType": "image/png"}
    # Crisp pixels: no smoothing, and no smaller copies for far away.
    crisp = {"magFilter": 9728, "minFilter": 9728, "wrapS": 33071, "wrapT": 33071}
    file.write(f"{name}.glb", {
        "asset": {"version": "2.0", "generator": "ai-factory character"}, "extensionsUsed": ["KHR_materials_unlit"],
        "scene": 0, "scenes": [{"nodes": [0, len(_bones)]}], "nodes": nodes,
        "meshes": [{"name": name, "primitives": primitives}], "skins": [skin], "materials": materials,
        "textures": [{"sampler": 0, "source": 0}], "samplers": [crisp], "images": [image], "animations": animations,
    })

    standing = body.posed(usual, lift)
    size = np.ptp(standing, axis=0)
    triangles = sum(len(s["i"]) // 3 for s in solid)
    for got, wanted, word in zip(size, recipe["size"], ("wide", "tall", "deep")):
        if abs(got - wanted) > max(0.05, wanted * 0.12):
            problems.append(f"It stands {got:.2f} m {word}, but its size says {wanted:.2f} m.")
    if triangles > recipe.get("budget", 3000):
        problems.append(f"It has {triangles} triangles, over its budget of {recipe.get('budget', 3000)}.")
    if not _moves:
        problems.append("It has no animations.")
    return {"size": [round(float(v), 2) for v in size], "triangles": triangles, "pieces": [], "animations": list(_moves), "problems": problems}
