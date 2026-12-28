# Sounds and music for a frog who fights with a lantern.
from sound import *

# Each effect is two to five layers, and each layer is something real: air, body, metal, fire, cloth.

@effect("swing", loud=.7, versions=3)
def swing():
    # Hits its peak at 0.17 s, where the arm is fastest. Start the sound when the swing starts.
    d = .42
    t, fast = time(d), bump(d, .17, .075)
    air = sweep(noise(d), 350 + 2300 * fast, 2.2) * fast
    flame = low(noise(d), 520) * fast * (.6 + .4 * np.sin(2 * np.pi * 31 * t))
    body = sine(110 + 130 * fast) * fast
    chain = mix(d, *[(at, metal(.2, hz, .5) * much) for at, hz, much in ((.03, 1500, .5), (.075, 1830, .4), (.27, 1640, .35), (.33, 1390, .25))])
    return fade(full(air + flame * 3 + body * .25 + chain * .09))

@effect("hit", loud=.89, versions=3)
def hit():
    # A strong hit: a click tells the moment, a falling thump the weight, metal the material, embers the rest.
    d = .95
    t = time(d)
    thump = sine(48 + 150 * np.exp(-t * 32)) * np.exp(-t * 13)
    click = high(noise(d), 2500) * np.exp(-t * 95)
    clang = metal(d, 540, .9)
    fire = sweep(noise(d), 250 + 1500 * np.exp(-t * 7), 1.1) * np.minimum(1, t / .02) * np.exp(-t * 6)
    embers = high(crackle(d, .06, .7, 26), 1500)
    # tanh presses the layers together, so they sound like one thing and louder.
    return fade(full(np.tanh(thump * 1.2 + click * .35 + clang * .5 + fire * .85 + embers * .3)), end=.1)

@effect("jump", loud=.75, versions=2)
def jump():
    d = .42
    t = time(d)
    rise = np.minimum(1, t / .24) ** .8
    spring = (sine(170 + 430 * rise + 12 * np.sin(2 * np.pi * 22 * t)) + .3 * sine(2 * (170 + 430 * rise))) * np.exp(-t * 11) * np.minimum(1, t / .006)
    move = bump(d, .09, .07)
    cloth = sweep(noise(d), 500 + 1400 * move, 1.4) * move
    return fade(full(mix(d, (0, voice(.21, 95, 235, 38) * .85), (0, spring * .55), (0, cloth * .45))))

@effect("land", loud=.65, versions=3)
def land():
    d = .32
    t = time(d)
    thud = sine(55 + 95 * np.exp(-t * 40)) * np.exp(-t * 20)
    slap = sweep(noise(d), 500 + 1700 * np.exp(-t * 30), 1.5) * np.exp(-t * 32)
    # The second slap comes a little later: two feet, not one.
    return fade(full(mix(d, (0, thud), (0, slap * .8), (.014, slap * .5), (.05, metal(.12, 1450, .4) * .05))))


# Music: 40 bars that loop in 75 seconds. Intro, melody, higher melody, a calm part that builds up, and the melody again.
CHORDS = {name: notes.split() for name, notes in dict(Dm="D3 A3 D4 F4 A4", C="C3 G3 C4 E4 G4", Bb="Bb2 F3 Bb3 D4 F4", Gm="G2 D3 G3 Bb3 D4", A="A2 E3 A3 C#4 E4", F="F2 C3 F3 A3 C4").items()}
MAIN = "Dm C Bb C Dm C Gm A".split()
BARS = MAIN + MAIN + "F C Gm Dm Bb F Gm A".split() + "Dm Dm Bb Bb Gm Gm A A".split() + MAIN
MELODY = "D5 3 E5 1 F5 2 A5 2 G5 3 E5 1 C5 4 D5 3 F5 1 Bb5 2 A5 2 G5 4 E5 2 G5 2 A5 3 G5 1 F5 2 D5 2 E5 3 F5 1 G5 2 E5 2 D5 2 Bb4 2 G4 2 Bb4 2 "
HIGHER = "A5 4 C6 2 A5 2 G5 3 A5 1 G5 2 E5 2 Bb5 4 A5 2 G5 2 A5 6 F5 2 D5 2 F5 2 Bb5 4 A5 3 G5 1 F5 2 C5 2 D5 2 G5 2 Bb5 2 G5 2 A5 4 E5 4"

@song("theme", bpm=128, bars=40, loud=.6, levels=dict(lute=.95, lead=.62, bass=.72, pad=1, drum=.8, fx=1.5),
      room=dict(lute=.35, lead=.4, pad=.3, drum=.13, fx=.5, bass=0), layers=dict(calm=["lute", "bass", "pad", "fx"], battle=["drum", "lead"]))
def theme(s):
    boom, big, snap, shake, knock = kick(), taiko(), snare(), shaker(), wood()
    deep, bright, bell = voice(.17, 82, 120, 34) * .9, voice(.12, 120, 190, 42) * .9, metal(1.6, 792, 3) * .5
    s.tune("lead", 8, MELODY + "A4 2 C#5 2 E5 4", flute, .5, .12)
    s.tune("lead", 16, HIGHER, flute, .52, .12)
    # The last time the melody ends on D, which leads back to the start.
    s.tune("lead", 32, MELODY + "A4 2 C#5 1 E5 1 D5 4", flute, .54, .12)
    for b, chord in enumerate(BARS):
        part, notes, q = b // 8, CHORDS[chord], b * 8
        for i, note in enumerate((0, 2, 3, 4, 1, 3, 2, 4)):
            if part == 3 and i % 2 and b < 30: continue
            # Every second note comes a hair late, and some are stronger. That is what makes it feel played by hand.
            s.put("lute", q + i + (.04 if i % 2 else 0), pluck(pitch(notes[note]), .9), .42 if i in (0, 3, 6) else .29, -.35)
            if part in (2, 4) and i in (0, 3, 6):
                for n in notes[2:]: s.put("lute", q + i, pluck(pitch(n) * 2, .5, .7), .13, .45)
        root = pitch(notes[0]) / (2 if pitch(notes[0]) > 90 else 1)
        if part != 3:
            for i, up in ((0, 1), (3, 1), (4, 2), (6, 1), (7, 1.5)):
                s.put("bass", q + i, bass(root * up, s.half * (1.7 if i in (0, 4) else .9)), .55 if i == 0 else .42)
        else: s.put("bass", q, bass(root, s.half * 7), .5)
        if part:
            for n, side in zip(notes[1:4], (-.5, 0, .5)): s.put("pad", q, strings(pitch(n), 8 * s.half), .19 if part == 3 else .13, side)
        if part == 3:
            s.put("drum", q, big, .8); s.put("drum", q + 5, big, .4); s.put("fx", q + (2 if b % 2 else 6), bell, .09, .5)
            s.put("fx", q + 3, deep, .3, -.5); s.put("fx", q + 4, bright, .24, .5)
            if b >= 30:
                for i in range(16): s.put("drum", q + i / 2, snap, .05 + .2 * ((b - 30) * 16 + i) / 32)
            continue
        for i in (0, 3, 4, 6.5) if part == 2 else (0, 3, 4): s.put("drum", q + i, boom, .85)
        for i in (2, 6): s.put("drum", q + i, snap, .36 if part else .2, .05)
        if b % 8 == 7:
            for i, much in ((6.5, .2), (7, .28), (7.5, .36)): s.put("drum", q + i, snap, much)
            s.put("drum", q + 7, big, .5)
        for i in range(16 if part in (2, 4) else 8): s.put("drum", q + i / (2 if part in (2, 4) else 1), shake, .16 if i % 2 else .09, .35)
        if part: s.put("drum", q + 1, knock, .1, -.4); s.put("drum", q + 4.5, knock, .08, -.4)
        s.put("fx", q + 7, deep if b % 4 != 3 else bright, .2, -.3 if b % 2 else .3)
