# Pictures for a forest game with chunky pixels. Every picture is drawn small and saved four times as big.
from picture import *

ramp(wood="2a1812 41271a 5c3a24 7a5233 99704a", iron="1e2028 343944 4f5764 727c8a a0abb6", gold="7a3d10 b5691c e09a2e f6c553 ffe9a0",
     moss="1d2f1c 2f4a28 456a34 639044 8db85a", paper="8f7a55 b39d72 cfbb8f e4d5ae f3e9cc", red="4a1018 7a1d24 ad3030 d65245 f08a6a")
INK = "#15121a"

# A window: a wooden frame around paper, with iron corners. Its middle stretches, its edges don't.
def window():
    p = Picture(40, 40)
    p.material(p.box(1, 1, 38, 38, corner=3, cut=True), "wood", "wood", bulge=2)
    inside = p.box(7, 7, 26, 26)
    p.flat(p.box(6, 6, 28, 28), INK)
    p.material(inside, "paper", "paper", bulge=-1, rough=.8)
    for x in (1, 30):
        for y in (1, 30):
            corner = p.box(x, y, 9, 9, corner=3, cut=True)
            p.material(corner, "iron", "metal", bulge=2, seed=x + y)
            p.flat(p.box(x + 4, y + 4, 1, 1), "#c9d2da")
    p.outline(INK)
    p.save("window", times=4, edges=11)
window()

# A button in three states. Pressed is darker, pushed in and one pixel lower.
def button(name, light, bulge, down=0):
    p = Picture(32, 18)
    face = p.box(1, 1 + down, 30, 14, corner=2, cut=True)
    p.material(p.box(1, 3, 30, 14, corner=2, cut=True), "wood", light=-2, bulge=0)
    p.material(face, "wood", "wood", bulge=bulge, light=light, rough=.7)
    if name == "button-hover":
        p.flat(face & ~p.box(2, 2, 28, 12, corner=1, cut=True), "#f6c553")
    p.outline(INK)
    p.save(name, times=4, edges=6)
button("button", 0, 2)
button("button-hover", .6, 2)
button("button-pressed", -.7, -2, down=1)

# A bar has an empty trough and a filling, which the game cuts to the right length.
p = Picture(64, 12)
p.material(p.box(1, 1, 62, 10, corner=2, cut=True), "iron", "metal", bulge=2)
p.flat(p.box(4, 4, 56, 4), INK)
p.outline(INK)
p.save("bar", times=4, edges=5)
p = Picture(56, 4)
p.material(p.box(), "red", bulge=1)
p.flat(p.box(0, 0, 56, 1), "#ffb59a", .55)
p.save("bar-fill", times=4)

icon("leaf", ["......##", "...####.", "..#####.", ".##+###.", ".#+###..", ".+###...", "+.......", "+......."], {"#": "gold", "+": "#7a3d10"}, times=4)
icon("heart", [".##.##.", "#######", "#######", ".#####.", "..###..", "...#..."], {"#": "red"}, times=4)
