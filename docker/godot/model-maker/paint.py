"""Paints one texture for a whole model. Used by build.py, inside Blender.

Blender measures the model once per pixel of the texture: where it is, which way it faces, what it is
made of, and how hidden or exposed it is. The painting itself is plain arithmetic on those numbers, in
the model's own directions, so patterns run on across the borders between flattened pieces.
"""

import math

import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector

SHADOW = np.array((0.42, 0.40, 0.52))
LIGHT = np.array((1.0, 0.95, 0.80))
SMALLEST_FEATURE = 1e-4
BANDS = 7


def srgb(color):
    return np.array([int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)])


# Noise. The same recipe always gives the same picture.


def dice(cells, seed):
    """A random number from 0 to 1 for every whole-numbered cell."""
    x, y, z = (cells[..., i].astype(np.int64).astype(np.uint32) for i in range(3))
    h = x * np.uint32(374761393) + y * np.uint32(668265263) + z * np.uint32(2147483647) + np.uint32(seed * 974711 % 2**32)
    h = (h ^ (h >> np.uint32(13))) * np.uint32(1274126177)
    return ((h ^ (h >> np.uint32(16))) & np.uint32(0xFFFFFF)) / 0xFFFFFF


def soft_noise(p, seed):
    low = np.floor(p)
    t = p - low
    t = t * t * (3 - 2 * t)
    total = 0
    for corner in np.ndindex(2, 2, 2):
        weight = np.prod(np.where(corner, t, 1 - t), axis=-1)
        total = total + weight * dice(low + corner, seed)
    return total


def layered(p, seed):
    return (soft_noise(p, seed) * 4 + soft_noise(p * 2.1, seed + 1) * 2 + soft_noise(p * 4.3, seed + 2)) / 7


def nearest_stones(p, seed):
    """Distance to the border between irregular cells, and a random number for each cell."""
    base = np.floor(p)
    first = np.full(p.shape[:-1], 9.0)
    second = first.copy()
    owner = np.zeros(p.shape[:-1])
    for step in np.ndindex(3, 3, 3):
        cell = base + step - 1
        middle = cell + np.stack([dice(cell, seed + i) for i in range(3)], axis=-1)
        far = np.linalg.norm(p - middle, axis=-1)
        closer = far < first
        second = np.where(closer, first, np.minimum(second, far))
        owner = np.where(closer, dice(cell, seed + 5), owner)
        first = np.where(closer, far, first)
    return second - first, owner


# Patterns. Each gives how light every spot is (-1 to 1), and how much of the second colour it has (0 to 1).


def flat_plane(p, n):
    """Positions along the surface: sideways and up on walls, both directions on floors."""
    side, up, front = (np.abs(n[..., i]) for i in range(3))
    across = np.where(side > front, p[..., 2], p[..., 0])
    along = np.where(up > np.maximum(side, front), np.where(side > front, p[..., 0], p[..., 2]), p[..., 1])
    return across, along


def patches(p, n, seed):
    big, small = dice(np.floor(p), seed), dice(np.floor(p * 2.3), seed + 1)
    return (big * 0.6 + small * 0.4) * 2 - 1, big > 0.8


def spots(p, n, seed):
    border, owner = nearest_stones(p, seed)
    return layered(p, seed) - 0.5, (border > 0.35) & (owner > 0.45)


def fur(p, n, seed):
    strands = soft_noise(p * (3.2, 0.7, 3.2), seed)
    clumps = layered(p * (1, 0.5, 1) * 0.6, seed + 3)
    return (strands * 0.65 + clumps * 0.35) * 2 - 1, clumps > 0.62


def skin(p, n, seed):
    tone = layered(p, seed)
    return (tone - 0.5) * 1.1, np.clip((tone - 0.58) * 5, 0, 1) * 0.5


def cloth(p, n, seed):
    folds = soft_noise(p * (1.6, 0.22, 1.6), seed)
    weave = dice(np.floor(p * 5), seed + 2)
    return (folds * 0.85 + weave * 0.15) * 2 - 1, folds > 0.72


def wood(p, n, seed):
    across, along = flat_plane(p, n)
    place = np.stack((across * 2.6, along * 0.35, np.zeros_like(across)), axis=-1)
    grain = soft_noise(place, seed)
    rings = np.abs(np.sin((grain * 3 + across * 0.7) * math.pi))
    return grain * 1.2 - 0.6 - (rings < 0.25) * 0.5, grain > 0.7


def planks(p, n, seed):
    across, along = flat_plane(p, n)
    board = np.floor(across)
    inside = across - board
    tone = dice(np.stack((board, np.floor(along / 5 + dice(np.stack((board,) * 3, -1), seed)), board * 0), -1), seed + 1)
    light, second = wood(p + board[..., None] * 7.7, n, seed)
    gap = (inside < 0.07) | (inside > 0.95)
    return np.where(gap, -1.4, light * 0.5 + tone - 0.5), second & ~gap


def stone(p, n, seed):
    border, owner = nearest_stones(p, seed)
    rough = layered(p * 2.5, seed + 9)
    return np.where(border < 0.07, -1.1, owner * 0.9 - 0.45 + (rough - 0.5) * 0.9), rough > 0.66


def bricks(p, n, seed):
    across, along = flat_plane(p, n)
    row = np.floor(along)
    place = across / 2 + (row % 2) / 2
    column = np.floor(place)
    gap = (along - row < 0.12) | (place - column < 0.06)
    tone = dice(np.stack((column, row, column * 0), -1), seed)
    rough = layered(p * 2, seed + 4)
    return np.where(gap, -1.3, tone * 1.1 - 0.55 + (rough - 0.5) * 0.7), (rough > 0.62) & ~gap


def leaves(p, n, seed):
    border, owner = nearest_stones(p, seed)
    return np.where(border < 0.12, -1, owner * 1.7 - 0.7), owner > 0.78


def metal(p, n, seed):
    brushed = soft_noise(p * (0.5, 6, 0.5), seed)
    wear = layered(p, seed + 2)
    return (brushed - 0.5) * 0.5 + (wear - 0.5) * 0.8, wear > 0.66


def plain(p, n, seed):
    return np.zeros(p.shape[:-1]), np.zeros(p.shape[:-1], dtype=bool)


PATTERNS = {f.__name__: f for f in (plain, patches, spots, fur, skin, cloth, wood, planks, stone, bricks, leaves, metal)}


# Measuring


def flatten_out(pieces, pixels):
    """Gives every triangle its own place in one shared picture."""
    bpy.ops.object.select_all(action="DESELECT")
    for piece in pieces:
        if not piece.data.uv_layers:
            piece.data.uv_layers.new(name="paint")
        piece.select_set(True)
    bpy.context.view_layer.objects.active = pieces[0]
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    gap = 3 / pixels
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=gap)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(margin_method="FRACTION", margin=gap, rotate=True)
    bpy.ops.object.mode_set(mode="OBJECT")


def glowing(name, build):
    """A material that shows a number as light, so it can be written down."""
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    tree = material.node_tree
    tree.nodes.clear()
    light = tree.nodes.new("ShaderNodeEmission")
    output = tree.nodes.new("ShaderNodeOutputMaterial")
    tree.links.new(light.outputs[0], output.inputs["Surface"])
    build(tree, light.inputs["Color"])
    return material


def add(tree, kind, **settings):
    node = tree.nodes.new(kind)
    for name, value in settings.items():
        setattr(node, name, value)
    return node


def show_place(low, high):
    def build(tree, target):
        place = add(tree, "ShaderNodeNewGeometry").outputs["Position"]
        fit = add(tree, "ShaderNodeMapRange", data_type="FLOAT_VECTOR", clamp=False)
        named = {socket.identifier: socket for socket in fit.inputs}
        tree.links.new(place, named["Vector"])
        named["From_Min_FLOAT3"].default_value = low
        named["From_Max_FLOAT3"].default_value = high
        tree.links.new(next(s for s in fit.outputs if s.identifier == "Vector"), target)

    return build


def show_direction(tree, target):
    direction = add(tree, "ShaderNodeNewGeometry").outputs["Normal"]
    fit = add(tree, "ShaderNodeVectorMath", operation="MULTIPLY_ADD")
    fit.inputs[1].default_value = fit.inputs[2].default_value = (0.5, 0.5, 0.5)
    tree.links.new(direction, fit.inputs[0])
    tree.links.new(fit.outputs[0], target)


def show_exposure(span):
    """Red: how open to the air. Green: how thick right here, which is little along sharp edges."""

    def build(tree, target):
        both = add(tree, "ShaderNodeCombineColor")
        for channel, inside, reach in (("Red", False, 0.22), ("Green", True, 0.035)):
            hidden = add(tree, "ShaderNodeAmbientOcclusion", samples=8, inside=inside)
            hidden.inputs["Distance"].default_value = span * reach
            tree.links.new(hidden.outputs["AO"], both.inputs[channel])
        tree.links.new(both.outputs[0], target)

    return build


def show_number(number):
    return lambda tree, target: setattr(target, "default_value", (number, number, number, 1))


def measure(pieces, pixels, samples, material_for):
    """Writes down what `material_for` shows of every spot of the model."""
    picture = bpy.data.images.new("measured", pixels, pixels, alpha=True, float_buffer=True, is_data=True)
    before = [list(piece.data.materials) for piece in pieces]
    scene = bpy.context.scene
    scene.cycles.samples = samples
    for i, piece in enumerate(pieces):
        for slot, original in enumerate(before[i]):
            shown = material_for(original)
            target = shown.node_tree.nodes.get("target") or add(shown.node_tree, "ShaderNodeTexImage", name="target")
            target.image = picture
            shown.node_tree.nodes.active = target
            piece.data.materials[slot] = shown
        bpy.ops.object.select_all(action="DESELECT")
        piece.select_set(True)
        bpy.context.view_layer.objects.active = piece
        bpy.ops.object.bake(type="EMIT", margin=0, use_clear=i == 0)
    for piece, materials in zip(pieces, before):
        for slot, original in enumerate(materials):
            piece.data.materials[slot] = original
    values = np.empty(pixels * pixels * 4, dtype=np.float32)
    picture.pixels.foreach_get(values)
    bpy.data.images.remove(picture)
    return values.reshape(pixels, pixels, 4)[..., :3].astype(np.float64)


# Painting


def in_mark(mark, p, seed):
    """Which spots lie inside a mark, a soft or boxy shape somewhere in the model."""
    turn = Euler([math.radians(a) for a in mark.get("rotate", (0, 0, 0))], "XYZ").to_matrix()
    half = np.array(mark["size"]) / 2
    sides = [1, -1] if mark.get("mirror") else [1]
    inside = np.zeros(p.shape[:-1], dtype=bool)
    ragged = mark.get("ragged", 0) * (layered(p * 5 / max(half), seed) - 0.5) * 3
    for side in sides:
        local = (p * (side, 1, 1) - np.array(mark["at"])) @ np.array(turn) / half
        far = np.abs(local).max(-1) if mark.get("shape") == "box" else np.linalg.norm(local, axis=-1)
        inside |= far + ragged < 1
    return inside


def tone(color, light):
    """Darker spots turn cooler and lighter spots warmer, as painters do it."""
    dark = np.clip(-light, 0, 1)[..., None]
    bright = np.clip(light, 0, 1)[..., None]
    shaded = color * (1 - dark + dark * SHADOW)
    return shaded + (LIGHT - shaded) * bright * 0.45


def spread(picture, painted):
    """Carries colours over the empty space around each patch, so no seams show from far away."""
    for _ in range(8):
        total = np.zeros_like(picture)
        count = np.zeros(painted.shape)
        for axis, step in ((0, 1), (0, -1), (1, 1), (1, -1)):
            near = np.roll(painted, step, axis)
            total += np.roll(picture, step, axis) * near[..., None]
            count += near
        fresh = ~painted & (count > 0)
        picture[fresh] = total[fresh] / count[fresh][..., None]
        painted = painted | fresh
    rest = ~painted
    if painted.any():
        picture[rest] = picture[painted].mean(0)
    return picture


def new_picture(name, values, is_data=False):
    pixels = values.shape[0]
    picture = bpy.data.images.new(name, pixels, pixels, alpha=False, is_data=is_data)
    full = np.ones((pixels, pixels, 4), dtype=np.float32)
    full[..., :3] = np.clip(values, 0, 1)
    picture.pixels.foreach_set(full.ravel())
    picture.pack()
    return picture


def finished(name, pictures, crisp, strongest_glow):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    material.use_backface_culling = True
    tree = material.node_tree
    surface = next(node for node in tree.nodes if node.type == "BSDF_PRINCIPLED")

    def show(picture):
        node = add(tree, "ShaderNodeTexImage", interpolation="Closest" if crisp else "Linear")
        node.image = picture
        return node.outputs["Color"]

    tree.links.new(show(pictures["color"]), surface.inputs["Base Color"])
    split = add(tree, "ShaderNodeSeparateColor")
    tree.links.new(show(pictures["surface"]), split.inputs[0])
    tree.links.new(split.outputs["Green"], surface.inputs["Roughness"])
    tree.links.new(split.outputs["Blue"], surface.inputs["Metallic"])
    if strongest_glow:
        tree.links.new(show(pictures["glow"]), surface.inputs["Emission Color"])
        surface.inputs["Emission Strength"].default_value = strongest_glow
    return material


def paint(pieces, recipe, materials, name):
    """Replaces the solid materials with one painted one. See-through ones stay as they are."""
    wanted = recipe["texture"]
    pixels = wanted.get("pixels", 256)
    crisp = wanted.get("look", "pixel") == "pixel"
    solid = [key for key, spec in recipe["materials"].items() if spec.get("opacity", 1) == 1]
    numbers = {materials[key].name: i + 1 for i, key in enumerate(solid)}

    flatten_out(pieces, pixels)
    corners = np.array([piece.matrix_world @ v.co for piece in pieces for v in piece.data.vertices])
    low, high = corners.min(0) - 0.01, corners.max(0) + 0.01
    span = float(np.linalg.norm(high - low))

    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.use_denoising = False
    same = lambda material: lambda _: material
    tags = {key: glowing(key, show_number(number / 64)) for key, number in numbers.items()}
    empty = glowing("empty", show_number(0))
    owner = np.rint(measure(pieces, pixels, 1, lambda m: tags.get(m.name, empty) if m else empty)[..., 0] * 64).astype(int)
    place = low + measure(pieces, pixels, 1, same(glowing("place", show_place(low, high)))) * (high - low)
    direction = measure(pieces, pixels, 1, same(glowing("direction", show_direction))) * 2 - 1
    exposure = measure(pieces, pixels, 24, same(glowing("exposure", show_exposure(span))))

    # From Blender's directions to the recipe's: Y up, front along +Z.
    p = np.stack((place[..., 0], place[..., 2], -place[..., 1]), axis=-1)
    n = np.stack((direction[..., 0], direction[..., 2], -direction[..., 1]), axis=-1)
    painted = owner > 0

    seed = wanted.get("seed", 1)
    color, light = np.zeros_like(p), np.zeros(painted.shape)
    surface, glow = np.zeros_like(p), np.zeros_like(p)
    strongest = max((recipe["materials"][key].get("glow", 0) for key in solid), default=0)
    for i, key in enumerate(solid):
        spec, here = recipe["materials"][key], owner == i + 1
        if not here.any():
            continue
        feature = max(spec.get("grain", span / 14), SMALLEST_FEATURE)
        pattern = PATTERNS[spec.get("pattern", "plain")]
        lightness, second = pattern(p[here] / feature, n[here], seed + i * 17)
        base = srgb(spec["color"])
        other = srgb(spec["second"]) if "second" in spec else base
        share = np.asarray(second, dtype=float)[..., None]
        color[here] = base * (1 - share) + other * share
        light[here] = lightness * spec.get("contrast", 0.5) * 0.6
        surface[here] = (0, spec.get("roughness", 0.8), spec.get("metalness", 0))
        glow[here] = base * (spec.get("glow", 0) / strongest if strongest else 0)

    for i, mark in enumerate(recipe.get("marks", ())):
        spec = recipe["materials"][mark["material"]]
        here = in_mark(mark, p, seed + 100 + i) & painted
        if mark.get("on"):
            here &= owner == solid.index(mark["on"]) + 1 if mark["on"] in solid else False
        color[here] = srgb(spec["color"])
        light[here] *= 0.5
        surface[here] = (0, spec.get("roughness", 0.8), spec.get("metalness", 0))
        glow[here] = srgb(spec["color"]) * (spec.get("glow", 0) / strongest if strongest else 0)

    shade = wanted.get("shading", 0.6)
    edges = np.clip((1 - exposure[..., 1]) * 1.6 - 0.35, 0, 1)
    light += shade * (n[..., 1] * 0.28 - (1 - exposure[..., 0]) * 1.1 + edges * wanted.get("edges", 0.5) * 0.7)
    if crisp:
        light = np.rint(light * BANDS) / BANDS
    else:
        light += (layered(p / span * 22, seed + 60) - 0.5) * 0.22 * shade
    # Light that shines out of something isn't shaded by what is around it.
    light = np.where(glow.max(-1) > 0, light * 0.2, light)

    finish = finished(
        f"{name}-paint",
        {
            "color": new_picture(f"{name}-color", spread(tone(color, light), painted)),
            "surface": new_picture(f"{name}-surface", spread(surface, painted), is_data=True),
            "glow": new_picture(f"{name}-glow", spread(glow, painted)) if strongest else None,
        },
        crisp,
        strongest,
    )
    for piece in pieces:
        for slot, material in enumerate(piece.data.materials):
            if material and material.name in numbers:
                piece.data.materials[slot] = finish


# One flat colour for every face, or for every cube of voxel art


RAYS = [
    Vector((math.cos(turn) * math.sin(lean), math.sin(turn) * math.sin(lean), math.cos(lean)))
    for lean in (0.35, 0.8, 1.2)
    for turn in (0.4, 1.5, 2.5, 3.5, 4.6, 5.6)
]
TONES = 18


def how_hidden(places, directions, solid, reach):
    """How much of the view from every face is blocked by the model itself, from 0 to 1."""
    hidden = np.zeros(len(places))
    for i, (place, away) in enumerate(zip(places, directions)):
        away = Vector(away)
        turn = away.to_track_quat("Z", "Y")
        start = Vector(place) + away * reach * 0.01
        hidden[i] = sum(solid.ray_cast(start, turn @ ray, reach)[0] is not None for ray in RAYS) / len(RAYS)
    return hidden


def paint_facets(pieces, recipe, materials, name):
    """Every face points at one pixel of a small palette, so colours stay flat and edges razor sharp."""
    from mathutils.bvhtree import BVHTree

    wanted, specs = recipe["texture"], recipe["materials"]
    seed, shade = wanted.get("seed", 1), wanted.get("shading", 0.6)
    keys = {materials[key].name: key for key, spec in specs.items() if spec.get("opacity", 1) == 1}
    corners, faces, middles, directions, owners, cubes = [], [], [], [], [], []
    for piece in pieces:
        first = len(corners)
        corners += [piece.matrix_world @ v.co for v in piece.data.vertices]
        turn = piece.matrix_world.to_3x3()
        numbers = piece.data.attributes.get("cube")
        for face in piece.data.polygons:
            faces.append([first + v for v in face.vertices])
            middles.append(piece.matrix_world @ face.center)
            directions.append((turn @ face.normal).normalized())
            material = piece.data.materials[face.material_index]
            owners.append(keys.get(material.name) if material else None)
            number = numbers.data[face.index].value if numbers else 0
            # Faces that belong to no cube count as one each.
            cubes.append(number or -len(faces))
    middles, directions = np.array(middles), np.array(directions)
    span = float(np.linalg.norm(np.ptp(np.array(corners), axis=0)))
    hidden = how_hidden(middles, directions, BVHTree.FromPolygons(corners, faces), span * 0.1)
    p = np.stack((middles[:, 0], middles[:, 2], -middles[:, 1]), axis=-1)
    n = np.stack((directions[:, 0], directions[:, 2], -directions[:, 1]), axis=-1)
    # A little inside, so marks and patterns see the cube and not its side.
    inner = p - n * min((group["size"] for group in recipe.get("voxels", {}).values()), default=0) / 2
    owners, cubes = np.array(owners, dtype=object), np.array(cubes)
    chance = dice(np.stack((cubes, cubes // 7919, cubes * 0), -1), seed)
    painted = np.array([owner is not None for owner in owners])

    color, light = np.zeros_like(p), np.zeros(len(p))
    surface, glow = np.zeros_like(p), np.zeros_like(p)
    used = {key for key in keys.values()}
    strongest = max((specs[key].get("glow", 0) for key in used), default=0)
    for i, key in enumerate(specs):
        here = owners == key
        if not here.any():
            continue
        spec = specs[key]
        lightness, second = PATTERNS[spec.get("pattern", "plain")](inner[here] / max(spec.get("grain", span / 14), SMALLEST_FEATURE), n[here], seed + i * 17)
        color[here] = srgb(spec["color"])
        if "second" in spec:
            share = np.asarray(second, dtype=float) if spec.get("pattern", "plain") != "plain" else (dice(np.stack((cubes[here], cubes[here] * 0 + 3, cubes[here] // 104729), -1), seed) > 0.7) * 1.0
            color[here] += (srgb(spec["second"]) - color[here]) * share[..., None]
        light[here] = lightness * spec.get("contrast", 0.5) * 0.6
        surface[here] = (0, spec.get("roughness", 0.8), spec.get("metalness", 0))
        glow[here] = srgb(spec["color"]) * (spec.get("glow", 0) / strongest if strongest else 0)
    for i, mark in enumerate(recipe.get("marks", ())):
        spec = specs[mark["material"]]
        here = in_mark(mark, inner, seed + 100 + i) & painted
        if mark.get("on"):
            here &= owners == mark["on"]
        color[here] = srgb(spec["color"])
        light[here] = 0
        surface[here] = (0, spec.get("roughness", 0.8), spec.get("metalness", 0))
        glow[here] = srgb(spec["color"]) * (spec.get("glow", 0) / strongest if strongest else 0)

    variety = (chance - 0.5) * wanted.get("variety", 0.4)
    light += variety + shade * (n[:, 1] * 0.12 - hidden * 0.75)
    light = np.where(glow.max(-1) > 0, variety, light)
    color = tone(color, np.rint(light * TONES) / TONES)

    colors = np.rint(np.concatenate((color, surface, glow), axis=-1).clip(0, 1) * 255).astype(np.uint8)
    palette, chosen = np.unique(colors[painted], axis=0, return_inverse=True)
    side = 2 ** max(2, math.ceil(math.log2(max(1, len(palette))) / 2))
    pixels = np.zeros((side * side, 9))
    pixels[: len(palette)] = palette / 255
    pixels = pixels.reshape(side, side, 9)
    finish = finished(
        f"{name}-paint",
        {
            "color": new_picture(f"{name}-color", pixels[..., :3]),
            "surface": new_picture(f"{name}-surface", pixels[..., 3:6], is_data=True),
            "glow": new_picture(f"{name}-glow", pixels[..., 6:]) if glow.any() else None,
        },
        True,
        strongest if glow.any() else 0,
    )
    spots = np.zeros(len(p), dtype=int)
    spots[painted] = chosen.ravel()
    at = 0
    for piece in pieces:
        mesh = piece.data
        layer = mesh.uv_layers.get("paint") or mesh.uv_layers.new(name="paint")
        for face in mesh.polygons:
            place = ((spots[at] % side + 0.5) / side, (spots[at] // side + 0.5) / side)
            for loop in face.loop_indices:
                layer.uv[loop].vector = place
            at += 1
        for slot, material in enumerate(mesh.materials):
            if material and material.name in keys:
                mesh.materials[slot] = finish


# Outlines


def outline(pieces, color, width):
    """A slightly bigger, inside-out copy around each piece. Games only draw its far side."""
    ink = bpy.data.materials.new("outline")
    ink.use_nodes = True
    ink.use_backface_culling = True
    surface = next(node for node in ink.node_tree.nodes if node.type == "BSDF_PRINCIPLED").inputs
    surface["Base Color"].default_value = (*(srgb(color) ** 2.2), 1)
    surface["Roughness"].default_value = 1
    surface["Specular IOR Level"].default_value = 0
    for piece in pieces:
        shell = piece.copy()
        shell.data = piece.data.copy()
        bpy.context.scene.collection.objects.link(shell)
        grow(shell.data, width)
        shell.data.materials.clear()
        shell.data.materials.append(ink)
        chosen = [piece, shell]
        with bpy.context.temp_override(active_object=piece, object=piece, selected_objects=chosen, selected_editable_objects=chosen):
            bpy.ops.object.join()
    return ink


def grow(mesh, width):
    import bmesh

    bm = bmesh.new()
    bm.from_mesh(mesh)
    # Corners that share a place must move together, or the line tears open.
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    bm.normal_update()
    for vert, away in [(v, v.normal.copy()) for v in bm.verts]:
        vert.co += away * width
    for face in bm.faces:
        face.material_index = 0
        face.smooth = True
    bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()


def hide_near_side(ink):
    """Pictures from Blender draw both sides, so only the far side may show, and it must let light in."""
    tree = ink.node_tree
    output = next(node for node in tree.nodes if node.type == "OUTPUT_MATERIAL")
    drawn = output.inputs["Surface"].links[0].from_socket
    choose = add(tree, "ShaderNodeMixShader")
    far_side = add(tree, "ShaderNodeMath", operation="SUBTRACT", use_clamp=True)
    tree.links.new(add(tree, "ShaderNodeLightPath").outputs["Is Camera Ray"], far_side.inputs[0])
    tree.links.new(add(tree, "ShaderNodeNewGeometry").outputs["Backfacing"], far_side.inputs[1])
    tree.links.new(far_side.outputs[0], choose.inputs[0])
    tree.links.new(add(tree, "ShaderNodeBsdfTransparent").outputs[0], choose.inputs[1])
    tree.links.new(drawn, choose.inputs[2])
    tree.links.new(choose.outputs[0], output.inputs["Surface"])
