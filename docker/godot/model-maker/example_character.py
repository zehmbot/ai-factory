# A frog who carries a lantern. Its recipe, <name>.json, is:
# {"character": true, "description": "A frog who keeps the lantern", "size": [1.3, 1.5, 0.95], "budget": 2200,
#  "outline": {"color": "#0d0d10", "width": 0.0105}, "stage": {"toon": true, "pixelate": 2, "sky": "#14788f", "ground": "#3b5423"}}
from character import *

bones(("root", None, (0, 0, 0)), ("hips", "root", (0, .44, 0)), ("spine", "hips", (0, .62, 0)), ("head", "spine", (0, 1.02, .02)))
for s, k in ((1, "L"), (-1, "R")):
    bones(("upperArm" + k, "spine", (s * .25, .9, 0)), ("foreArm" + k, "upperArm" + k, (s * .41, .69, 0)), ("hand" + k, "foreArm" + k, (s * .51, .48, .03)),
          ("thigh" + k, "hips", (s * .15, .42, 0)), ("shin" + k, "thigh" + k, (s * .18, .25, .05)), ("foot" + k, "shin" + k, (s * .18, .09, -.01)))
bones(("lantern", "handR", (-.53, .385, .05)), ("scarf1", "spine", (.1, .99, -.17)), ("scarf2", "scarf1", (.12, .82, -.21)))

# Five steps from dark to light. Dark steps lean to blue, light ones to yellow.
ramp(green="1f3a22 2f5529 437233 5c9040 7bad50", cream="8a7a4c ad9c62 cbbb7c e0d397 eee5b4", teal="12323d 1a4650 235c64 2f757a 429090",
     leather="2b1a14 412819 5b3a22 77502e 94693d", red="4d1220 741a28 9b2430 bf3638 d8574a", metal="23232b 383a45 535763 747a86 9da3ab",
     pants="231f2c 332d3b 453d4b 584f5c 6c6270", cloth="5b4a34 7b6645 9a8359 b79f70 cfb988", amber="9a4d12 c8741a eba02c f8c548 fde58a",
     glow="f08a24 f8ab35 ffc94f ffe27c fff5c0", web="4a5a24 687a30 879a40 a3b554 bccb6e")

H, S, HS, HD = {"hips": 1}, {"spine": 1}, {"hips": .5, "spine": .5}, {"head": 1}

# Tunic: a dark seam in front, stitched buttons and a pale hem, all drawn by height and distance from the middle.
def tunic(p, n):
    if n[1] < -.6: return color("teal", 0)
    if p[1] < .385: return color("cloth", 2 if noise(p, 40) > 0 else 3)
    if n[2] > .25 and abs(p[0]) < .012 and p[1] > .62: return color("teal", 0)
    if n[2] > .25 and abs(p[0]) < .05 and p[1] > .62 and int(p[1] * 100) % 9 < 1.2: return color("cloth", 3)
    return shade("teal", p, n, .36, 1.02)
loft([ring(0, .36, 0, .315, .285, H), ring(0, .47, .01, .295, .265, H), ring(0, .62, .025, .325, .295, HS), ring(0, .8, .01, .30, .25, S),
      ring(0, .94, 0, .235, .19, S), ring(0, 1.02, 0, .15, .13, S)], tunic, 10)
loft([ring(0, .485, .014, .318, .29, H), ring(0, .55, .018, .33, .302, H)], paint("leather", .4, .6, .1), 10)
box((0, .518, .305), (.1, .09, .05), H, lambda p, n: color("leather", 0) if n[2] > .8 and abs(p[0]) < .024 and abs(p[1] - .518) < .02 else shade("amber", p, n, .45, .6, -.2))
box((.215, .47, .235), (.1, .12, .085), H, lambda p, n: color("amber", 3) if n[2] > .7 and abs(p[0] - .215) < .012 and abs(p[1] - .47) < .012
    else color("leather", 0) if abs(p[1] - .488) < .006 else shade("leather", p, n, .4, .55, .3), taper=.9)

# Head: the mouth is a curve, y = 1.112 + 0.42 x². Below it is cream, and above it green with a few dark spots.
SPOTS = ((.24, 1.33, -.06, .055), (-.1, 1.42, -.05, .06), (-.3, 1.3, -.1, .05), (.05, 1.38, -.17, .06), (.02, 1.35, .16, .035), (-.26, 1.25, .17, .03), (.31, 1.25, .1, .032))
def head(p, n):
    x, y, z = p
    mouth = 1.112 + .42 * x * x
    if z > -.05 and abs(y - mouth) < .0085: return color("green", 0)
    if z > .3 and y > 1.17 and abs(abs(x) - .05) < .013 and abs(y - 1.192) < .011: return color("green", 0)
    if y < mouth - (0 if z > -.05 else .03): return shade("cream", p, n, 1.0, 1.2, .55)
    if any((x - a) ** 2 + (y - b) ** 2 + (z - c) ** 2 < r * r for a, b, c, r in SPOTS): return color("green", 1)
    return shade("green", p, n, 1.08, 1.42, .35)
loft([ring_z(0, 1.2, -.25, .15, .11, HD), ring_z(0, 1.21, -.17, .30, .19, HD), ring_z(0, 1.215, 0, .385, .215, HD), ring_z(0, 1.195, .14, .385, .20, HD),
      ring_z(0, 1.165, .27, .31, .155, HD), ring_z(0, 1.145, .355, .20, .10, HD), ring_z(0, 1.135, .385, .11, .05, HD)], head, 12)

# Eyes: painted on a ball. a is how much a spot faces forward, h how far it is to the side. Painters run only
# after the whole script, so anything from a loop must be a default argument, like c=c here.
for s in (1, -1):
    c, r = np.array((s * .2, 1.405, .085)), .122
    f = np.array((s * .3, 0, .95)); f /= np.linalg.norm(f)
    side = np.cross((0, 1, 0), f)
    def eye(p, n, c=c, f=f, side=side, s=s):
        d = (p - c) / .234
        a, h = d @ f, d @ side
        lid = .3 + .25 * h * s
        if a > .3 and d[1] <= lid + .13:
            if d[1] > lid: return color("green", 0)
            if d[1] > -.58:
                if abs(d[1] + .13) < .15 and abs(h) < .36: return (16, 14, 20)
                if .08 < h < .27 and 0 < d[1] < .12: return (255, 250, 225)
                return color("amber", 3 if d[1] < -.2 else 2)
        return shade("green", p, n, 1.3 if a > .3 and d[1] > lid else 1.28, 1.55, .2)
    loft([(c + (0, k * r, 0), (r * q, 0, 0), (0, 0, r * q), HD) for k, q in ((-1, .3), (-.6, .8), (0, 1.04), (.6, .8), (.95, .32))], eye, 10)

# Arms: one limb from shoulder to wrist. The joint rings belong to both bones, so elbows bend smoothly.
for s, k in ((1, "L"), (-1, "R")):
    U, F, G = {"upperArm" + k: 1}, {"foreArm" + k: 1}, {"hand" + k: 1}
    def arm(p, n):
        t = (.9 - p[1]) / .42
        if t < .42: return shade("teal", p, n, .6, 1.0, .2)
        if t < .50: return color("cloth", 3 if noise(p, 40) > 0 else 2)
        if t < .70: return shade("green", p, n, .45, .75, .4)
        return color("leather", 0) if int(t * 100) % 9 < 1.5 else shade("leather", p, n, .45, .65, .5)
    limb([(s * .20, .94, 0), (s * .28, .87, 0), (s * .36, .755, 0), (s * .41, .69, 0), (s * .455, .60, .012), (s * .51, .48, .03)], [.07, .098, .095, .075, .08, .068],
         [{"spine": .6, "upperArm" + k: .4}, U, U, {"upperArm" + k: .5, "foreArm" + k: .5}, F, {"foreArm" + k: .6, "hand" + k: .4}], arm, 8)
    skin = paint("green", .25, .52, .5)
    limb([(s * .505, .50, .03), (s * .535, .43, .035), (s * .55, .37, .04)], [.06, .088, .07], [G] * 3, skin, 7)
    for z, long in ((-.045, .095), (.03, .115), (.1, .085)):
        limb([(s * .545, .40, .035 + z * .6), (s * .565, .34, .04 + z), (s * .55, .355 - long, .045 + z * 1.1)], [.034, .031, .043], [G] * 3,
             lambda p, n, long=long: shade("web", p, n, .25, .42, 1.1) if p[1] < .415 - long else skin(p, n), 6)

# Legs and wide webbed feet.
for s, k in ((1, "L"), (-1, "R")):
    T, N, F = {"thigh" + k: 1}, {"shin" + k: 1}, {"foot" + k: 1}
    def leg(p, n):
        if p[1] < .165: return shade("green", p, n, .05, .2, .3)
        return color("pants", 0) if p[1] < .195 else shade("pants", p, n, .18, .45, .35)
    limb([(s * .13, .47, 0), (s * .16, .36, .015), (s * .18, .25, .045), (s * .182, .16, .012), (s * .18, .07, -.01)], [.115, .135, .115, .088, .06],
         [{"hips": .5, "thigh" + k: .5}, T, {"thigh" + k: .5, "shin" + k: .5}, N, {"shin" + k: .4, "foot" + k: .6}], leg, 8)
    x, out, toe = s * .185, s * .03, paint("green", -.02, .13, .5)
    loft([ring_z(x, .05, -.1, .05, .045, F), ring_z(x, .056, -.02, .082, .055, F), ring_z(x + out * .5, .043, .09, .1, .042, F), ring_z(x + out, .026, .2, .135, .024, F)],
         lambda p, n: shade("web", p, n, -.02, .12, .6) if p[2] > .11 else toe(p, n), 8)
    for a in (-.1, 0, .1):
        limb([(x + a * .45, .055, .07), (x + out + a, .04, .2), (x + out + a * 1.3, .034, .27 - abs(a) * .3)], [.028, .029, .038], [F] * 3, toe, 6)

# Scarf with stripes that go around, and a tail on its own two bones so it can fly behind him.
hoop((0, 1.0, .01), .2, .068, S, lambda p, n: color("red", 1) if int((math.atan2(p[0], p[2]) + 4) * 9) % 5 == 0 else shade("red", p, n, .93, 1.08, .2),
     squash=(1.08, .853, .97), tilt=.02)
def tail(p, n):
    if p[1] < .665 and int(p[0] * 90) % 2 == 0: return color("red", 0)
    return color("cloth", 3) if .69 < p[1] < .715 else shade("red", p, n, .6, 1.05, .2)
loft([ring(.1, 1.0, -.19, .05, .025, S), ring(.105, .93, -.225, .07, .026, {"scarf1": 1}), ring(.115, .82, -.30, .085, .026, {"scarf1": .5, "scarf2": .5}),
      ring(.13, .65, -.345, .1, .022, {"scarf2": 1})], tail, 4)

# Backpack with a bedroll.
def pack(p, n):
    if abs(p[1] - .76) < .008: return color("leather", 0)
    if n[2] < -.7 and abs(abs(p[0] + .03) - .075) < .014: return color("cloth", 1)
    return shade("leather", p, n, .55, .9, .35)
box((-.03, .72, -.285), (.32, .28, .15), S, pack, taper=.88)
def roll(p, n):
    if abs(n[0]) > .8: return color("cloth", 0 if int(math.hypot(p[1] - .905, p[2] + .285) * 95) % 3 == 0 else 3)
    return color("leather", 1) if abs(abs(p[0] + .03) - .12) < .016 else shade("cloth", p, n, .83, 1.0, .1)
limb([(-.27, .905, -.285), (.21, .905, -.285)], [.075, .075], [S, S], roll, 8)

# Lantern. Its glass glows by itself, and a thinner outline suits small things.
L, (x, y, z), thin = {"lantern": 1}, bone_at("lantern"), .006
iron = paint("metal", y - .42, y, .1)
limb([(x, y - .14, z - .075), (x, y - .05, z - .07), (x, y, z - .03), (x, y, z + .03), (x, y - .05, z + .07), (x, y - .14, z + .075)], [.012] * 6, [L] * 6, iron, 4, outline=thin)
loft([ring(x, y - .17, z, .115, .115, L), ring(x, y - .125, z, .06, .06, L), ring(x, y - .10, z, .035, .035, L)], iron, 6, outline=thin)
loft([ring(x, y - .355, z, .11, .11, L), ring(x, y - .32, z, .1, .1, L)], iron, 6, outline=thin)
def glass(p, n):
    d = abs(p[1] - (y - .25))
    return color("glow", 4 if d < .025 else 3 if d < .045 else 2 if d < .062 else 1)
loft([ring(x, y - .32, z, .078, .078, L), ring(x, y - .17, z, .078, .078, L)], glass, 6, (False, False), glow=True)
for i in range(6):
    a = 2 * math.pi * (i + .5) / 6 + math.pi / 6
    b, d = x + .086 * math.cos(a), z + .086 * math.sin(a)
    limb([(b, y - .33, d), (b, y - .16, d)], [.011, .011], [L, L], iron, 4, caps=(False, False), outline=thin)

# Moves. A negative x angle swings an arm or leg forward. world() keeps the lantern hanging down.
stand(upperArmR=(-38, 0, -4), foreArmR=(-48, 0, 0), upperArmL=(6, 0, 6), foreArmL=(-22, 0, 0), handR=(20, 0, 0), lantern=world())

def idle(t):
    b = wave(t)
    return dict(spine=(2 + 1.6 * b, 0, 0), head=(-2 - 2 * wave(t, -.12), 3 * wave(t, .1), 0), upperArmL=(6, 0, 8 + 2.5 * b), upperArmR=(-38 + 2 * b, 0, -6 - 2 * b),
                scarf1=(6 + 4 * wave(t, .3), 0, 0), scarf2=(6 * wave(t, .15), 0, 0), lantern=world(5 * wave(t, .2), 0, 3 * wave(t)))
animate("Idle", 2.0, idle, loop=True)

def run(t):
    pose = dict(hips=(0, 9 * wave(t), 2 * wave(t, .25)), spine=(15, -16 * wave(t), 0), head=(-11, 7 * wave(t), 0))
    for k, late in (("L", 0), ("R", .5)):
        swing, lift = wave(t, late), max(0, wave(t, late - .27))
        pose["thigh" + k], pose["shin" + k], pose["foot" + k] = (-12 - 46 * swing, 0, 0), (18 + 70 * lift, 0, 0), (-6 + 10 * swing + 22 * lift, 0, 0)
    pose.update(upperArmL=(48 * wave(t), 0, 14), foreArmL=(-70, 0, 0), upperArmR=(-50 - 14 * wave(t), 0, -14), foreArmR=(-50, 0, 0),
                scarf1=(62 + 8 * wave(2 * t), 6 * wave(t), 0), scarf2=(10 + 16 * wave(2 * t, -.2), 0, 0), lantern=world(24 + 14 * wave(2 * t), 0, 8 * wave(t)))
    return pose, .055 * max(0, wave(2 * t, .12))
animate("Run", .62, run, loop=True)

def both(thigh, shin, foot):
    return dict(thighL=(thigh, 0, 6), thighR=(thigh, 0, -6), shinL=(shin, 0, 0), shinR=(shin, 0, 0), footL=(foot, 0, 0), footR=(foot, 0, 0))
crouch = dict(both(-62, 100, -38), spine=(26, 0, 0), head=(-20, 0, 0), upperArmL=(45, 0, 16), scarf1=(8, 0, 0))
# The game moves the body up. The animation only shows it: crouch, stretch, tuck in, fall, land.
animate("Jump", 1.1, poses((0, {}), (.16, dict(crouch, lantern=world(10))),
    (.3, dict(both(18, 8, 40), spine=(-4, 0, 0), head=(-8, 0, 0), upperArmL=(-150, 0, 22), upperArmR=(-105, 0, -18), foreArmR=(-20, 0, 0), scarf1=(-10, 0, 0), lantern=world(-22))),
    (.5, dict(both(-48, 80, 10), spine=(12, 0, 0), upperArmL=(-80, 0, 50), upperArmR=(-75, 0, -30), scarf1=(50, 0, 0), scarf2=(10, 0, 0))),
    (.72, dict(both(-22, 30, 8), spine=(4, 0, 0), head=(10, 0, 0), upperArmL=(-110, 0, 60), upperArmR=(-95, 0, -25), scarf1=(125, 0, 0), scarf2=(20, 0, 0), lantern=world(18))),
    (.84, dict(crouch, lantern=world(-14))), (1, {})))

# Attack: wind up slowly, strike fast, then swing past and come back.
stance = dict(thighL=(-34, 0, 6), shinL=(34, 0, 0), thighR=(26, 0, -6), shinR=(22, 0, 0), footL=(0, 0, 0), footR=(-48, 0, 0))
animate("Attack", .85, poses((0, {}),
    (.24, dict(stance, hips=(0, -14, 0), spine=(-10, -34, 0), head=(4, 38, 0), upperArmR=(55, 0, -55), foreArmR=(-35, 0, 0), upperArmL=(-50, 0, 20), scarf1=(12, 0, 0), lantern=world(75, 0, -40))),
    (.36, dict(stance, spine=(-2, -10, 0), head=(0, 8, 0), upperArmR=(-150, 0, -25), foreArmR=(-25, 0, 0), upperArmL=(-20, 0, 25), scarf1=(40, 0, 0), lantern=world(-160, 0, -10))),
    (.48, dict(stance, hips=(0, 16, 0), spine=(30, 34, 0), head=(-18, -34, 0), upperArmR=(-78, 0, 4), foreArmR=(-6, 0, 0), upperArmL=(55, 0, 25), scarf1=(70, 0, 0), scarf2=(20, 0, 0), lantern=world(-80))),
    (.62, dict(stance, hips=(0, 18, 0), spine=(36, 40, 0), head=(-22, -38, 0), upperArmR=(-38, 0, 12), foreArmR=(-6, 0, 0), upperArmL=(60, 0, 25), scarf1=(20, 0, 0), lantern=world(-12, 0, 15))),
    (1, {})))
animate("Hurt", .6, poses((0, {}),
    (.25, dict(spine=(-26, 14, 0), head=(-20, -10, 8), upperArmL=(-70, 0, 50), upperArmR=(-85, 0, -45), foreArmL=(-50, 0, 0), thighL=(-32, 0, 4), shinL=(20, 0, 0), thighR=(12, 0, -4),
               shinR=(8, 0, 0), footR=(-20, 0, 0), footL=(12, 0, 0), scarf1=(-6, 0, 0), lantern=world(-45, 0, -15))),
    (.55, dict(spine=(10, 4, 0), head=(12, 0, -4), upperArmL=(-20, 0, 20), lantern=world(22, 0, 8))), (1, {})))

# Death: knees give way, he falls on his back, bounces a little, and stays there.
lie = dict(hips=(-88, 0, 0), spine=(-3, 0, 0), head=(8, 14, 0), upperArmL=(-6, 0, 62), foreArmL=(-8, 0, 15), upperArmR=(-4, 0, -62), foreArmR=(-6, 0, -12), handR=(0, 0, 0),
           thighL=(-8, 0, 16), thighR=(-26, 0, -12), shinL=(12, 0, 0), shinR=(40, 0, 0), footL=(14, 0, 14), footR=(10, 0, -14), scarf1=(4, 0, 20), lantern=world(-88, 0, -88))
animate("Death", 1.6, poses((0, {}),
    (.18, dict(spine=(-24, 10, 0), head=(-22, 0, 0), upperArmL=(-80, 0, 55), upperArmR=(-90, 0, -45), lantern=world(-40))),
    (.34, dict(both(-45, 80, -30), hips=(-10, 0, 0), spine=(10, 0, 0), head=(18, 0, 6), upperArmL=(-20, 0, 25), lantern=world(15))),
    (.6, dict(lie, head=(-6, 0, 0), lantern=world(-88, 0, -75))), (.68, dict(lie, hips=(-80, 0, 0), head=(20, 6, 0), lantern=world(-88, 0, -80))), (.78, lie), (1, lie)))
