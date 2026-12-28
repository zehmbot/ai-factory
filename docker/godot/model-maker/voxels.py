"""Turns simple shapes into even cubes, for voxel art. Used by build.py, inside Blender."""

import random

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree

# Any slanted direction works. Straight ones would run along the sides of boxes.
THROUGH = Vector((0.1234, 0.8765, 0.4652)).normalized()
SIDES = (
    ((1, 0, 0), ((1, 0, 0), (1, 1, 0), (1, 1, 1), (1, 0, 1))),
    ((-1, 0, 0), ((0, 0, 0), (0, 0, 1), (0, 1, 1), (0, 1, 0))),
    ((0, 1, 0), ((0, 1, 0), (0, 1, 1), (1, 1, 1), (1, 1, 0))),
    ((0, -1, 0), ((0, 0, 0), (1, 0, 0), (1, 0, 1), (0, 0, 1))),
    ((0, 0, 1), ((0, 0, 1), (1, 0, 1), (1, 1, 1), (0, 1, 1))),
    ((0, 0, -1), ((0, 0, 0), (0, 1, 0), (1, 1, 0), (1, 0, 0))),
)
MOST_CELLS = 400_000


def beside(cell, step):
    return cell[0] + step[0], cell[1] + step[1], cell[2] + step[2]


def is_inside(solid, point):
    """A point is inside if a line from it leaves the shape an odd number of times."""
    crossings = 0
    while crossings < 64:
        hit, _, _, _ = solid.ray_cast(point, THROUGH)
        if hit is None:
            break
        crossings += 1
        point = hit + THROUGH * 1e-5
    return crossings % 2 == 1


def fill(shapes, size):
    """Which cubes the shapes fill. Shapes are (corners, faces, material), and later ones paint over earlier ones."""
    cells = {}
    for corners, faces, material in shapes:
        solid = BVHTree.FromPolygons(corners, faces)
        low = [int(min(c[i] for c in corners) // size) for i in range(3)]
        high = [int(max(c[i] for c in corners) // size) + 1 for i in range(3)]
        if (high[0] - low[0]) * (high[1] - low[1]) * (high[2] - low[2]) > MOST_CELLS:
            raise ValueError("The cubes are too small for this shape. Make them bigger.")
        for x in range(low[0], high[0]):
            for y in range(low[1], high[1]):
                for z in range(low[2], high[2]):
                    middle = Vector((x + 0.5, y + 0.5, z + 0.5)) * size
                    # A side that runs right through a cube's middle takes the whole cube with it.
                    if solid.find_nearest(middle, size * 0.02)[0] is not None or is_inside(solid, middle):
                        cells[x, y, z] = material
    return cells


def roughen(cells, amount, seed):
    """Lets single cubes stick out or go missing, for leaves, fur and rubble."""
    dice = random.Random(seed)
    steps = [step for step, _ in SIDES]
    outside = {}
    for cell, material in cells.items():
        for step in steps:
            near = beside(cell, step)
            if near not in cells:
                outside.setdefault(near, material)
    surface = [cell for cell in cells if any(beside(cell, step) not in cells for step in steps)]
    for cell in sorted(surface):
        if dice.random() < amount * 0.2:
            del cells[cell]
    for cell in sorted(outside):
        if dice.random() < amount * 0.35:
            cells[cell] = outside[cell]


def make_mesh(cells, size, name, slots, seed):
    """Only the sides somebody can see. Every side remembers which cube it belongs to."""
    corners, faces, materials, cubes = {}, [], [], []
    dice = random.Random(seed)
    numbers = {cell: dice.randrange(1, 2**30) for cell in sorted(cells)}
    for cell, material in cells.items():
        for step, square in SIDES:
            if beside(cell, step) in cells:
                continue
            faces.append([corners.setdefault(beside(cell, corner), len(corners)) for corner in square])
            materials.append(slots[material])
            cubes.append(numbers[cell])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([Vector(corner) * size for corner in corners], [], faces)
    mesh.polygons.foreach_set("material_index", materials)
    mesh.attributes.new("cube", "INT", "FACE").data.foreach_set("value", cubes)
    mesh.shade_flat()
    return mesh
