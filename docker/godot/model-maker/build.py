"""Turns a recipe, models/<name>.json, into models/<name>.glb and two pictures. Runs inside Blender.

Recipes are plain data, already checked by the factory (server/models.ts). They use metres, Y up and
the front facing +Z, like glTF and Godot. Blender has Z up, so everything is turned once, by TO_BLENDER.
Based on the model builder of Kairos, by the same author.
"""

import json
import math
import os
import random
import sys

import bmesh
import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(__file__))
import paint
import voxels

TO_BLENDER = Matrix.Rotation(math.radians(90), 4, "X")
TO_RECIPE = TO_BLENDER.inverted()
BODY = "body"
ROUND = {"cylinder", "cone", "sphere", "egg", "capsule", "torus", "lathe", "tube"}
SHARP_ANGLE = math.radians(40)
TOUCHING = 0.01
MELT_DETAIL = 60
MELT_SMOOTHING = 12
BORDER_SMOOTHING = 12


def matrix_of(spec):
    turn = Euler([math.radians(a) for a in spec.get("rotate", (0, 0, 0))], "XYZ").to_matrix().to_4x4()
    size = Matrix.Diagonal((*spec.get("scale", (1, 1, 1)), 1))
    return Matrix.Translation(spec.get("at", (0, 0, 0))) @ turn @ size


def link(name, mesh, matrix):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.matrix_world = TO_BLENDER @ matrix
    return obj


def apply_modifiers(obj):
    graph = bpy.context.evaluated_depsgraph_get()
    mesh = bpy.data.meshes.new_from_object(obj.evaluated_get(graph))
    obj.modifiers.clear()
    obj.data = mesh


# Materials


def linear(color):
    values = [int(color[i : i + 2], 16) / 255 for i in (1, 3, 5)]
    return [c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4 for c in values]


def make_material(name, spec):
    material = bpy.data.materials.new(name)
    material.use_nodes = True
    surface = next(node for node in material.node_tree.nodes if node.type == "BSDF_PRINCIPLED").inputs
    color = (*linear(spec["color"]), 1)
    surface["Base Color"].default_value = color
    surface["Roughness"].default_value = spec.get("roughness", 0.8)
    surface["Metallic"].default_value = spec.get("metalness", 0)
    if spec.get("glow"):
        surface["Emission Color"].default_value = color
        surface["Emission Strength"].default_value = spec["glow"]
    if spec.get("opacity", 1) < 1:
        surface["Alpha"].default_value = spec["opacity"]
        material.surface_render_method = "BLENDED"
    else:
        material.use_backface_culling = True
    return material


# Shapes


def sides(radius):
    return max(10, min(32, round(2 * math.pi * radius / 0.06)))


def spin(bm, profile, steps, closed=False):
    """Turns a [radius, height] profile around the Y axis."""
    verts = [bm.verts.new((r, y, 0)) for r, y in profile]
    pairs = list(zip(verts, verts[1:])) + ([(verts[-1], verts[0])] if closed else [])
    edges = [bm.edges.new(pair) for pair in pairs]
    bmesh.ops.spin(bm, geom=verts + edges, cent=(0, 0, 0), axis=(0, 1, 0), angle=2 * math.pi, steps=steps, use_merge=True)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)


def arc(radius, middle, start, steps):
    angles = [start + math.pi / 2 * i / steps for i in range(steps + 1)]
    return [(max(0, radius * math.cos(a)), middle + radius * math.sin(a)) for a in angles]


def tube(bm, spec):
    """A tube with round ends along a path. It can get thinner or thicker from start to end."""
    path = [Vector(p) for p in spec["path"]]
    radius = spec["radius"]
    start, end = radius if isinstance(radius, list) else (radius, radius)
    if len(path) > 2 and spec.get("curved", True):
        path = curve_through(path)
    around = spec.get("segments") or max(8, sides(max(start, end)))
    angles = [2 * math.pi * k / around for k in range(around)]
    last = len(path) - 1
    rings, side = [], None
    for i, point in enumerate(path):
        ahead = (path[min(i + 1, last)] - path[max(i - 1, 0)]).normalized()
        # Carrying the previous direction along keeps the tube from twisting.
        side = (side - ahead * side.dot(ahead) if side else ahead.orthogonal()).normalized()
        other = ahead.cross(side)
        thick = start + (end - start) * i / last
        cap = [math.radians(a) for a in (85, 60, 30)]
        slices = [(-math.sin(a), math.cos(a)) for a in cap] if i == 0 else []
        slices += [(0, 1)]
        slices += [(math.sin(a), math.cos(a)) for a in reversed(cap)] if i == last else []
        for along, wide in slices:
            middle = point + ahead * along * thick
            spokes = [(side * math.cos(a) + other * math.sin(a)) * thick * wide for a in angles]
            rings.append([bm.verts.new(middle + spoke) for spoke in spokes])
    for a, b in zip(rings, rings[1:]):
        for k in range(around):
            bm.faces.new((a[k], a[(k + 1) % around], b[(k + 1) % around], b[k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)


def curve_through(points, steps=5):
    """A smooth curve that passes through every point (Catmull-Rom)."""
    padded = [points[0] * 2 - points[1], *points, points[-1] * 2 - points[-2]]
    curve = []
    for a, b, c, d in zip(padded, padded[1:], padded[2:], padded[3:]):
        for i in range(steps):
            t = i / steps
            curve.append(((b * 2) + (c - a) * t + (a * 2 - b * 5 + c * 4 - d) * t**2 + (b * 3 - a - c * 3 + d) * t**3) / 2)
    return [*curve, points[-1]]


def make_mesh(spec, name):
    shape = spec["shape"]
    bm = bmesh.new()
    upright = Matrix.Rotation(-math.pi / 2, 4, "X")
    radius = spec.get("radius", 0)
    if shape == "box":
        bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Diagonal((*spec["size"], 1)))
    elif shape in ("cylinder", "cone"):
        top = radius if shape == "cylinder" else spec.get("top", 0)
        steps = spec.get("segments") or sides(max(radius, top))
        bmesh.ops.create_cone(bm, cap_ends=True, segments=steps, radius1=radius, radius2=top, depth=spec["height"], matrix=upright)
    elif shape in ("sphere", "egg"):
        size = Vector(spec["size"]) / 2 if "size" in spec else Vector((radius,) * 3)
        steps = spec.get("segments") or sides(max(size))
        bmesh.ops.create_uvsphere(bm, u_segments=steps, v_segments=max(4, steps // 2), radius=1, matrix=upright)
        bmesh.ops.scale(bm, vec=size, verts=bm.verts)
    elif shape == "capsule":
        steps = spec.get("segments") or sides(radius)
        half = max(0, spec["height"] / 2 - radius)
        ends = max(3, steps // 4)
        spin(bm, arc(radius, -half, -math.pi / 2, ends) + arc(radius, half, 0, ends), steps)
    elif shape == "torus":
        steps = spec.get("segments") or sides(radius)
        around = max(6, steps // 2)
        thick = spec["thickness"] / 2
        angles = [2 * math.pi * i / around for i in range(around)]
        spin(bm, [(radius + thick * math.cos(a), thick * math.sin(a)) for a in angles], steps, closed=True)
    elif shape == "lathe":
        spin(bm, spec["profile"], spec.get("segments") or sides(max(r for r, _ in spec["profile"])))
    elif shape == "extrude":
        depth = spec["depth"]
        face = bm.faces.new([bm.verts.new((x, y, -depth / 2)) for x, y in spec["outline"]])
        moved = [v for v in bmesh.ops.extrude_face_region(bm, geom=[face])["geom"] if isinstance(v, bmesh.types.BMVert)]
        bmesh.ops.translate(bm, vec=(0, 0, depth), verts=moved)
    else:
        tube(bm, spec)
    if spec.get("lumpy"):
        make_lumpy(bm, spec["lumpy"], name)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def make_lumpy(bm, amount, name):
    """Pushes every corner in or out a little, for rocks and leaves. The same recipe gives the same lumps."""
    dice = random.Random(name)
    for vert in bm.verts:
        vert.co *= 1 + dice.uniform(-amount, amount)


def shade(mesh, spec):
    if spec.get("smooth", spec["shape"] in ROUND and not spec.get("lumpy")):
        mesh.shade_smooth()
        mesh.set_sharp_from_angle(angle=SHARP_ANGLE)
    else:
        mesh.shade_flat()


# Parts


def make_part(spec, name, materials):
    mesh = make_mesh(spec, name)
    shade(mesh, spec)
    mesh.materials.append(materials[spec["material"]])
    obj = link(name, mesh, matrix_of(spec))
    cutters = [link("cut", make_mesh(cut, "cut"), matrix_of(cut)) for cut in spec.get("cut", ())]
    for cutter in cutters:
        hole = obj.modifiers.new("cut", "BOOLEAN")
        hole.object = cutter
        hole.solver = "EXACT"
    if spec.get("bevel"):
        bevel = obj.modifiers.new("bevel", "BEVEL")
        bevel.width = spec["bevel"]
        bevel.segments = 2
        bevel.harden_normals = True
    if obj.modifiers:
        apply_modifiers(obj)
    for cutter in cutters:
        bpy.data.objects.remove(cutter)
    return obj


def copies_of(spec):
    """Where the copies go that "repeat" and "mirror" ask for, starting with the part itself."""
    repeat = spec.get("repeat", {"count": 1})
    step = Vector(repeat.get("step", (0, 0, 0)))
    turn = [math.radians(a) for a in repeat.get("turn", (0, 0, 0))]
    places = [
        Matrix.Translation(step * i) @ Euler([a * i for a in turn], "XYZ").to_matrix().to_4x4()
        for i in range(repeat["count"])
    ]
    for axis in spec.get("mirror", ()):
        flip = Matrix.Scale(-1, 4, [axis == a for a in "xyz"])
        places += [flip @ place for place in places]
    return places


def keep_outside_out(obj):
    """Mirroring turns a surface inside out, and games don't draw the inside. This turns it back."""
    if obj.matrix_world.determinant() < 0:
        obj.data.transform(obj.matrix_world)
        obj.data.flip_normals()
        obj.matrix_world = Matrix.Identity(4)


def join(objects, name, pivot=(0, 0, 0)):
    target = link(name, bpy.data.meshes.new(name), Matrix.Translation(pivot))
    # Only moved, never turned, so the piece keeps the model's own directions.
    target.matrix_world = Matrix.Translation(TO_BLENDER @ Vector(pivot))
    chosen = [target, *objects]
    with bpy.context.temp_override(active_object=target, object=target, selected_objects=chosen, selected_editable_objects=chosen):
        bpy.ops.object.join()
    target.name = target.data.name = name
    return target


def melt(objects, name, budget, faceted):
    """Fuses parts into one skin. Each spot keeps the material of the part it came from."""
    skin = join(objects, name)
    source = skin.data.copy()
    tree = BVHTree.FromPolygons([v.co for v in source.vertices], [p.vertices for p in source.polygons])
    fuse = skin.modifiers.new("fuse", "REMESH")
    fuse.mode = "VOXEL"
    fuse.voxel_size = max(skin.dimensions) / MELT_DETAIL
    soften = skin.modifiers.new("soften", "SMOOTH")
    soften.iterations = MELT_SMOOTHING
    apply_modifiers(skin)
    faces = sum(len(p.vertices) - 2 for p in skin.data.polygons)
    if faces > budget:
        fewer = skin.modifiers.new("fewer", "DECIMATE")
        fewer.ratio = budget / faces
        apply_modifiers(skin)
    mesh = skin.data
    mesh.materials.clear()
    for material in source.materials:
        mesh.materials.append(material)
    for face in mesh.polygons:
        nearest = tree.find_nearest(face.center)[2]
        face.material_index = source.polygons[nearest].material_index
    straighten_borders(mesh)
    if faceted:
        mesh.shade_flat()
    else:
        mesh.shade_smooth()
    return skin


def straighten_borders(mesh):
    """Where two colours meet, the triangles leave a jagged line. This pulls it smooth along the skin."""
    bm = bmesh.new()
    bm.from_mesh(mesh)
    skin = BVHTree.FromBMesh(bm)
    borders = [e for e in bm.edges if len({f.material_index for f in e.link_faces}) > 1]
    beside = {}
    for edge in borders:
        a, b = edge.verts
        beside.setdefault(a, []).append(b)
        beside.setdefault(b, []).append(a)
    for _ in range(BORDER_SMOOTHING):
        moved = {v: (v.co + sum((n.co for n in near), Vector()) / len(near)) / 2 for v, near in beside.items()}
        for vert, place in moved.items():
            vert.co = skin.find_nearest(place)[0]
    bm.to_mesh(mesh)
    bm.free()


def make_copies(spec, name, materials):
    """The part itself, and the copies "repeat" and "mirror" ask for."""
    first = make_part(spec, name, materials)
    place = first.matrix_world.copy()
    objects = []
    for n, move in enumerate(copies_of(spec)):
        obj = first
        if n > 0:
            obj = first.copy()
            obj.data = first.data.copy()
            bpy.context.scene.collection.objects.link(obj)
            obj.matrix_world = TO_BLENDER @ move @ TO_RECIPE @ place
        keep_outside_out(obj)
        objects.append(obj)
    return objects


def make_cubes(name, group, specs, materials, nudge):
    """One group of voxels. Its shapes are written as if it stood straight, then it is turned and moved.

    `nudge` makes groups differ in size by a hair, because sides in exactly the same place flicker.
    """
    size, keys = group["size"], list(materials)
    shapes = []
    for spec in specs:
        for obj in make_copies(spec, name, materials):
            corners = [TO_RECIPE @ obj.matrix_world @ v.co for v in obj.data.vertices]
            shapes.append((corners, [list(p.vertices) for p in obj.data.polygons], spec["material"]))
            bpy.data.objects.remove(obj)
    cells = voxels.fill(shapes, size)
    if not cells:
        raise ValueError(f'The voxel group "{name}" is empty. Its cubes may be too big for its shapes.')
    if group.get("rough"):
        voxels.roughen(cells, group["rough"], name)
    mesh = voxels.make_mesh(cells, size * nudge, name, {key: i for i, key in enumerate(keys)}, name)
    for key in keys:
        mesh.materials.append(materials[key])
    objects = [(group.get("piece", BODY), link(name, mesh, matrix_of({k: group[k] for k in ("at", "rotate") if k in group})))]
    if group.get("mirror"):
        other = link(name, mesh.copy(), Matrix.Identity(4))
        other.matrix_world = TO_BLENDER @ Matrix.Scale(-1, 4, (1, 0, 0)) @ TO_RECIPE @ objects[0][1].matrix_world
        keep_outside_out(other)
        objects.append((group.get("mirrorPiece", group.get("piece", BODY)), other))
    return objects


def run_script(name, materials, take):
    """Runs the artist's own models/<name>.py. Whatever it adds is checked and painted like any part."""

    def add(corners, faces, material, piece=BODY, smooth=False):
        """A shape from its corners [[x, y, z], ...] and faces [[0, 1, 2], ...], in the recipe's directions."""
        mesh = bpy.data.meshes.new("script")
        mesh.from_pydata([Vector(c) for c in corners], [], faces)
        mesh.validate()
        return add_object(link("script", mesh, Matrix.Identity(4)), material, piece, smooth)

    def add_object(obj, material, piece=BODY, smooth=False):
        """A mesh object made with bpy, in Blender's own directions: Z up, front along -Y."""
        bpy.context.view_layer.update()
        apply_modifiers(obj)
        obj.data.materials.clear()
        obj.data.materials.append(materials[material])
        if smooth:
            obj.data.shade_smooth()
        else:
            obj.data.shade_flat()
        keep_outside_out(obj)
        take(piece, obj)
        return obj

    file = os.path.abspath(f"{name}.py")
    with open(file, encoding="utf-8") as source:
        code = compile(source.read(), file, "exec")
    exec(code, {"__name__": "model", "__file__": file, "bpy": bpy, "bmesh": bmesh, "math": math, "add": add, "add_object": add_object})


def build(recipe, model_name):
    """Makes every part, and returns the finished pieces with what the checks need."""
    materials = {name: make_material(name, spec) for name, spec in recipe["materials"].items()}
    parts, melts, pieces, faceted, cubes = [], {}, {}, set(), {}
    for i, spec in enumerate(recipe["parts"]):
        name = spec.get("name", f"part {i + 1}")
        if spec.get("voxel"):
            cubes.setdefault(spec["voxel"], []).append(spec)
            continue
        for obj in make_copies(spec, name, materials):
            parts.append((name, *bounds([obj])))
            piece = spec.get("piece", BODY)
            if spec.get("melt"):
                melts.setdefault((piece, spec["melt"]), []).append(obj)
                if spec.get("smooth") is False:
                    faceted.add(spec["melt"])
            else:
                pieces.setdefault(piece, []).append(obj)
    for (piece, name), objects in melts.items():
        share = round(recipe["budget"] * 0.7 / len(melts))
        pieces.setdefault(piece, []).append(melt(objects, name, share, name in faceted))
    for i, (name, specs) in enumerate(cubes.items()):
        for piece, obj in make_cubes(name, recipe["voxels"][name], specs, materials, 1 + i % 6 * 0.003):
            parts.append((name, *bounds([obj])))
            pieces.setdefault(piece, []).append(obj)
    pivots = recipe.get("pieces", {})
    if recipe.get("script"):

        def take(piece, obj):
            if piece != BODY and piece not in pivots:
                raise ValueError(f'Give "{piece}" a pivot in pieces.')
            parts.append(("script", *bounds([obj])))
            pieces.setdefault(piece, []).append(obj)

        run_script(model_name, materials, take)
    if not pieces:
        raise ValueError("The model is empty.")
    joined = [join(objects, name, pivots.get(name, (0, 0, 0))) for name, objects in pieces.items()]
    return parts, joined, materials


# Checks


def bounds(objects):
    """The corners of the box around everything, with bones in the pose they are in now."""
    graph = bpy.context.evaluated_depsgraph_get()
    points = []
    for obj in objects:
        shown = obj.evaluated_get(graph) if obj.find_armature() else obj
        points += [TO_RECIPE @ obj.matrix_world @ v.co for v in shown.data.vertices]
    return Vector(map(min, zip(*points))), Vector(map(max, zip(*points)))


def touch(a, b):
    return all(a[1][i] <= b[2][i] + TOUCHING and b[1][i] <= a[2][i] + TOUCHING for i in range(3))


def loose_parts(parts, lowest):
    """Parts that nothing connects to the ground."""
    held = [part for part in parts if part[1].y <= lowest + TOUCHING]
    loose = [part for part in parts if part not in held]
    for part in held:
        joined = [other for other in loose if touch(part, other)]
        held.extend(joined)
        loose = [other for other in loose if other not in joined]
    return sorted({name for name, _, _ in loose})


def find_problems(recipe, parts, low, high, triangles):
    problems = []
    for got, wanted, word in zip(high - low, recipe["size"], ("wide", "tall", "deep")):
        if abs(got - wanted) > max(0.02, wanted * 0.08):
            problems.append(f"It is {got:.2f} m {word}, but its size says {wanted:.2f} m.")
    if triangles > recipe["budget"]:
        problems.append(f"It has {triangles} triangles, over its budget of {recipe['budget']}.")
    if recipe.get("stands", True):
        if abs(low.y) > 0.02:
            problems.append(f"Its lowest point is at y = {low.y:.2f}. It should stand on y = 0.")
        problems += [f'"{name}" floats: nothing connects it to the ground.' for name in loose_parts(parts, low.y)]
    return problems


# Pictures


MARGIN = 1.1
PICTURE = 640
VIEW = 400


def aim_camera(low, high, direction, flat):
    """Points a camera at the box between two corners, just far enough away to see all of it."""
    lens = bpy.data.cameras.new("camera")
    camera = bpy.data.objects.new("camera", lens)
    bpy.context.scene.collection.objects.link(camera)
    lens.type = "ORTHO" if flat else "PERSP"
    lens.lens = 60
    lens.clip_end = 10_000
    toward = TO_BLENDER @ Vector(direction).normalized()
    camera.rotation_euler = (-toward).to_track_quat("-Z", "Y").to_euler()
    bpy.context.view_layer.update()
    middle, half = (low + high) / 2, (high - low) / 2 * MARGIN
    corners = [middle + Vector((half.x * x, half.y * y, half.z * z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]
    seen = [value for corner in corners for value in TO_BLENDER @ corner]
    place, scale = camera.camera_fit_coords(bpy.context.evaluated_depsgraph_get(), seen)
    camera.location = place
    if flat:
        lens.ortho_scale = scale
        camera.location += toward * half.length * 4
    bpy.context.scene.camera = camera


def light_up(span):
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("sky")
    scene.world.use_nodes = True
    sky = next(node for node in scene.world.node_tree.nodes if node.type == "BACKGROUND")
    sky.inputs["Color"].default_value = (*linear("#e9e2d8"), 1)
    sky.inputs["Strength"].default_value = 0.6
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 2
    sun.data.angle = 0.2
    sun.data.color = (1, 0.96, 0.9)
    sun.rotation_euler = Euler((math.radians(42), 0, math.radians(35)))
    scene.collection.objects.link(sun)
    ground = make_material("ground", {"color": "#d9cfc1", "roughness": 1})
    mesh = make_mesh({"shape": "box", "size": [span * 400, 0.01, span * 400]}, "ground")
    mesh.materials.append(ground)
    return mesh


def set_up_camera():
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 4
    # Cameras frame what they see for square pictures.
    scene.render.resolution_x = scene.render.resolution_y = PICTURE
    scene.render.image_settings.file_format = "JPEG"
    scene.render.image_settings.quality = 88
    scene.view_settings.view_transform = "Standard"


def render(path, size):
    scene = bpy.context.scene
    scene.render.resolution_x = scene.render.resolution_y = size
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)


def add_person(low, high):
    """A plain person of 1.8 m next to the model, to judge its size."""
    grey = make_material("person", {"color": "#8b8f96", "roughness": 1})
    x, z = low.x - 0.5, (low.z + high.z) / 2
    for shape, y, side in (
        ({"shape": "capsule", "radius": 0.08, "height": 0.9}, 0.45, -0.1),
        ({"shape": "capsule", "radius": 0.08, "height": 0.9}, 0.45, 0.1),
        ({"shape": "capsule", "radius": 0.2, "height": 0.75}, 1.15, 0),
        ({"shape": "sphere", "radius": 0.13}, 1.67, 0),
    ):
        mesh = make_mesh(shape, "person")
        mesh.materials.append(grey)
        mesh.shade_smooth()
        link("person", mesh, Matrix.Translation((x + side, y, z)))
    return Vector((x - 0.25, min(low.y, 0), low.z)), Vector((high.x, max(high.y, 1.8), high.z))


def tile(paths, target, size):
    """Puts four square pictures together into one."""
    import numpy

    sheet = numpy.ones((size * 2, size * 2, 4), dtype=numpy.float32)
    # Rows go from the bottom up.
    for path, (row, column) in zip(paths, ((1, 0), (1, 1), (0, 0), (0, 1))):
        image = bpy.data.images.load(path)
        pixels = numpy.empty(size * size * 4, dtype=numpy.float32)
        image.pixels.foreach_get(pixels)
        sheet[row * size : (row + 1) * size, column * size : (column + 1) * size] = pixels.reshape(size, size, 4)
        os.remove(path)
    image = bpy.data.images.new("sheet", size * 2, size * 2)
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = target
    image.file_format = "JPEG"
    image.save()


def take_pictures(low, high, picture, sheet):
    set_up_camera()
    span = (high - low).length
    ground = link("ground", light_up(span), Matrix.Translation((0, min(low.y, 0) - 0.006, 0)))
    corner = (0.7, 0.6, 1)
    aim_camera(low, high, corner, flat=False)
    render(picture, PICTURE)
    if max(high - low) >= 0.5:
        low, high = add_person(low, high)
    views = [((0, 0.0001, 1), True), ((1, 0.0001, 0), True), (corner, False), ((-0.7, 0.6, -1), False)]
    paths = [f"/tmp/view-{i}.jpg" for i in range(len(views))]
    for path, (direction, flat) in zip(paths, views):
        ground.hide_render = flat
        aim_camera(low, high, direction, flat)
        render(path, VIEW)
    tile(paths, sheet, VIEW)


def make(name):
    with open(f"{name}.json", encoding="utf-8") as file:
        recipe = json.load(file)
    recipe.setdefault("budget", 8000)
    recipe.setdefault("materials", {})
    parts, pieces, materials = build(recipe, name)
    triangles = sum(len(p.vertices) - 2 for obj in pieces for p in obj.data.polygons)
    look = recipe.get("texture", {}).get("look")
    if look == "facets":
        paint.paint_facets(pieces, recipe, materials, name)
    elif look:
        paint.paint(pieces, recipe, materials, name)
    line = recipe.get("outline")
    low, high = bounds(pieces)
    ink = paint.outline(pieces, line["color"], line["width"]) if line else None
    for obj in bpy.context.scene.objects:
        obj.select_set(obj in pieces)
    bpy.ops.export_scene.gltf(filepath=f"{name}.glb", export_format="GLB", use_selection=True, export_animations=False)
    if ink:
        paint.hide_near_side(ink)
    take_pictures(low, high, f"pictures/{name}.jpg", f"pictures/{name}-views.jpg")
    return {
        "size": [round(v, 2) for v in high - low],
        "triangles": triangles,
        "pieces": [obj.name for obj in pieces if obj.name != BODY],
        "problems": find_problems(recipe, parts, low, high, triangles),
    }


def look(file):
    """Shows a model somebody else made."""
    meshes = bring_in(f"../given/{file}")
    low, high = bounds(meshes)
    name = f"given-{file.removesuffix('.glb')}"
    take_pictures(low, high, f"pictures/{name}.jpg", f"pictures/{name}-views.jpg")
    return {
        "size": [round(v, 2) for v in high - low],
        "triangles": sum(len(p.vertices) - 2 for obj in meshes for p in obj.data.polygons),
        "pieces": [obj.name for obj in meshes][:40],
        "animations": [action.name for action in bpy.data.actions][:40],
        "problems": [],
    }


COMPARED = 700


def fit_square(picture, size):
    """Scales a picture into a white square."""
    import numpy

    height, width = picture.shape[:2]
    scale = size / max(height, width)
    tall, wide = max(1, round(height * scale)), max(1, round(width * scale))
    rows = (numpy.arange(tall) / scale).astype(int).clip(0, height - 1)
    columns = (numpy.arange(wide) / scale).astype(int).clip(0, width - 1)
    square = numpy.ones((size, size, 4), dtype=numpy.float32)
    top, left = (size - tall) // 2, (size - wide) // 2
    small = picture[rows][:, columns]
    square[top : top + tall, left : left + wide, :3] = small[..., :3] * small[..., 3:] + 1 - small[..., 3:]
    return square


def pixels_of(path):
    import numpy

    image = bpy.data.images.load(os.path.abspath(path))
    width, height = image.size
    values = numpy.empty(width * height * 4, dtype=numpy.float32)
    image.pixels.foreach_get(values)
    return values.reshape(height, width, 4)


def bring_in(path):
    """Opens a .glb as a game shows it. Returns its meshes."""
    bpy.ops.import_scene.gltf(filepath=path)
    # Blender draws bones with a little ball, which is not part of the model.
    for obj in [o for o in bpy.data.objects if o.type == "ARMATURE"]:
        for bone in obj.pose.bones:
            bone.custom_shape = None
    known = {o.name for o in bpy.context.scene.objects if o.parent or o.type != "MESH" or not o.name.startswith("Icosphere")}
    for obj in [o for o in bpy.data.objects if o.name not in known]:
        bpy.data.objects.remove(obj)
    for material in bpy.data.materials:
        # Outlines are inside-out shells, whoever made them. Drawn from both sides they would hide the model.
        if material.use_backface_culling and "outline" in material.name.lower():
            paint.hide_near_side(material)
    bpy.context.view_layer.update()
    return [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.data.polygons]


def show_move(action, moment):
    """Puts the skeleton where it is at a moment of an animation, from 0 to 1."""
    for obj in (o for o in bpy.context.scene.objects if o.type == "ARMATURE"):
        data = obj.animation_data_create()
        for track in data.nla_tracks:
            track.mute = True
        data.action = action
        if getattr(action, "slots", None):
            data.action_slot = action.slots[0]
    start, end = action.frame_range
    frame = start + (end - start) * moment
    bpy.context.scene.frame_set(int(frame), subframe=frame % 1)
    bpy.context.view_layer.update()


MOMENTS = 5
MOVE_SIZE = 200


def picture_moves(name, wanted):
    """One row for each animation, from its start to its end."""
    import numpy

    meshes = [obj for obj in bpy.context.scene.objects if obj.type == "MESH" and obj.data.polygons and obj.find_armature()]
    actions = [next(a for a in bpy.data.actions if a.name.split("_")[0] == move) for move in wanted]
    rows = []
    bpy.context.scene.cycles.samples = 6
    bpy.context.scene.render.use_persistent_data = True
    for action in actions:
        boxes = []
        for i in range(MOMENTS):
            show_move(action, i / (MOMENTS - 1))
            boxes.append(bounds(meshes))
        low = Vector(min(b[0][k] for b in boxes) for k in range(3))
        high = Vector(max(b[1][k] for b in boxes) for k in range(3))
        aim_camera(low, high, (0.8, 0.35, 1), flat=False)
        row = []
        for i in range(MOMENTS):
            show_move(action, i / (MOMENTS - 1))
            render("/tmp/move.jpg", MOVE_SIZE)
            row.append(pixels_of("/tmp/move.jpg"))
        rows.append(numpy.concatenate(row, axis=1))
    # Rows go from the bottom up.
    sheet = numpy.concatenate(rows[::-1], axis=0)
    image = bpy.data.images.new("moves", sheet.shape[1], sheet.shape[0])
    image.pixels.foreach_set(sheet.ravel())
    image.filepath_raw = f"pictures/{name}-moves.jpg"
    image.file_format = "JPEG"
    image.save()


def picture_character(name):
    """Pictures of a character that build_character.py has just written."""
    with open("/tmp/model-report.json", encoding="utf-8") as file:
        report = json.load(file)
    meshes = bring_in(f"{name}.glb")
    moves = report["animations"]
    if moves:
        show_move(next(a for a in bpy.data.actions if a.name.split("_")[0] == moves[0]), 0)
    take_pictures(*bounds(meshes), f"pictures/{name}.jpg", f"pictures/{name}-views.jpg")
    if moves:
        for obj in [o for o in bpy.context.scene.objects if o.name.startswith("person")]:
            bpy.data.objects.remove(obj)
        picture_moves(name, moves)
    return report


def compare(name, picture, left, top, right, bottom, turn, tilt):
    """Puts a part of the user's picture beside the model, seen from the same side."""
    import numpy

    low, high = bounds(bring_in(f"{name}.glb"))
    set_up_camera()
    bpy.data.meshes.remove(light_up((high - low).length))
    sky = next(node for node in bpy.context.scene.world.node_tree.nodes if node.type == "BACKGROUND")
    sky.inputs["Color"].default_value = (1, 1, 1, 1)
    sky.inputs["Strength"].default_value = 0.8
    side, up = math.radians(turn), math.radians(tilt)
    # Never exactly level, because a camera can't look along its own up direction either.
    direction = (math.sin(side) * math.cos(up), math.sin(up) + 0.0001, math.cos(side) * math.cos(up))
    aim_camera(low, high, direction, flat=False)
    # Without a sky behind it the model gets the same white background as most sheets.
    bpy.context.scene.render.film_transparent = True
    bpy.context.scene.render.image_settings.file_format = "PNG"
    bpy.context.scene.render.image_settings.color_mode = "RGBA"
    render("/tmp/compared.png", COMPARED)

    # Rows go from the bottom up.
    whole = pixels_of(f"../given/{picture}")
    height, width = whole.shape[:2]
    part = whole[int((1 - bottom) * height) : math.ceil((1 - top) * height), int(left * width) : math.ceil(right * width)]
    both = numpy.concatenate([fit_square(part, COMPARED), fit_square(pixels_of("/tmp/compared.png"), COMPARED)], axis=1)
    image = bpy.data.images.new("compared", COMPARED * 2, COMPARED)
    image.pixels.foreach_set(both.ravel())
    image.filepath_raw = f"pictures/{name}-compared.jpg"
    image.file_format = "JPEG"
    image.save()
    return {}


def main():
    words = sys.argv[sys.argv.index("--") + 1 :]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    os.makedirs("pictures", exist_ok=True)
    # Godot skips folders with this file, so the pictures stay out of the game.
    open("pictures/.gdignore", "w").close()
    if words[0] == "look":
        report = look(words[1])
    elif words[0] == "character":
        report = picture_character(words[1])
    elif words[0] == "compare":
        report = compare(words[1], words[2], *map(float, words[3:]))
    else:
        report = make(words[0])
    with open("/tmp/model-report.json", "w", encoding="utf-8") as file:
        json.dump(report, file)


main()
