"""Sounds and music made in code, from models of real things: strings, metal, throats, drums, air and rooms.

A script, sounds/<name>.py, starts with "from sound import *" and marks functions with @effect or @song.
build_sounds.py runs it, then calls finish(), which writes, measures and draws every sound. Signals are numpy
arrays of 44100 numbers a second. Times are in seconds and pitches in Hz, or arrays of Hz that change over time.
"""

import math
import os
import subprocess
import zlib

import numpy as np
from scipy.io import wavfile
from scipy.signal import butter, lfilter, sosfilt

__all__ = [
    "np", "math", "RATE", "effect", "song", "time", "noise", "pick", "low", "high", "band", "sweep", "sine", "saw", "square",
    "triangle", "bump", "fade", "full", "mix", "grit", "voice", "metal", "crackle", "echo", "pitch", "pluck", "flute",
    "strings", "bass", "kick", "taiko", "snare", "shaker", "wood", "given",
]

RATE = 44100
TURN = 2 * math.pi
_dice = np.random.default_rng(7)
_effects, _songs = [], []


# Raw material


def time(seconds):
    """All moments of a sound, for writing curves such as np.exp(-time(1) * 9)."""
    return np.arange(int(seconds * RATE)) / RATE


def noise(seconds):
    return _dice.normal(size=int(seconds * RATE))


def pick(lowest, highest, count=None):
    """Random numbers, so that no two versions of a sound are the same."""
    return _dice.uniform(lowest, highest, count)


def _filter(x, kind, hz, steep):
    return sosfilt(butter(steep, hz, kind, fs=RATE, output="sos"), x)


def low(x, hz, steep=2):
    """Keeps what is below hz: darker, further away, heavier."""
    return _filter(x, "low", hz, steep)


def high(x, hz, steep=2):
    """Keeps what is above hz: thinner, sharper."""
    return _filter(x, "high", hz, steep)


def band(x, lowest, highest, steep=2):
    return _filter(x, "band", [lowest, highest], steep)


def sweep(x, hz, narrow):
    """A band that moves along hz, an array as long as x. Turns noise into air, fire, cloth and water."""
    below = middle = 0.0
    out = np.zeros(len(x))
    step = 2 * np.sin(np.pi * np.minimum(hz, RATE / 7) / RATE)
    for i in range(len(x)):
        below += step[i] * middle
        middle += step[i] * (x[i] - below - middle / narrow)
        out[i] = middle
    return out / math.sqrt(narrow)


def _phase(hz, seconds):
    hz = np.full(int(seconds * RATE), float(hz)) if seconds is not None else hz
    return np.cumsum(hz) / RATE


def sine(hz, seconds=None):
    """sine(440, 0.5), or sine(curve) for a pitch that moves. The same goes for saw, square and triangle."""
    return np.sin(TURN * _phase(hz, seconds))


def saw(hz, seconds=None):
    return _phase(hz, seconds) % 1 * 2 - 1


def square(hz, seconds=None):
    return np.sign(_phase(hz, seconds) % 1 - 0.5)


def triangle(hz, seconds=None):
    return 2 * np.abs(2 * (_phase(hz, seconds) % 1) - 1) - 1


def given(file):
    """A sound the person gave, from given/, to use as it is or as one of the layers. .wav, .ogg and .mp3 work."""
    path = os.path.join("..", "given", os.path.basename(file))
    if not path.endswith(".wav"):
        tool = ["oggdec", "-Q", "-o"] if path.endswith(".ogg") else ["mpg123", "-q", "-w"]
        subprocess.run([*tool, "/tmp/given.wav", path], check=True)
        path = "/tmp/given.wav"
    rate, x = wavfile.read(path)
    x = x / np.iinfo(x.dtype).max if x.dtype.kind == "i" else x.astype(float)
    x = x.mean(1) if x.ndim == 2 else x
    return np.interp(np.arange(int(len(x) * RATE / rate)) * rate / RATE, np.arange(len(x)), x)


# Shaping


def bump(seconds, middle, width):
    """A curve that swells to 1 and falls again, for whooshes."""
    return np.exp(-(((time(seconds) - middle) / width) ** 2))


def fade(x, start=0.0, end=0.05):
    """Without a short fade at the end, a sound stops with a click."""
    t = np.arange(len(x)) / RATE
    x = x * np.minimum(1, (len(x) / RATE - t) / end)
    return x * np.minimum(1, t / start) if start else x


def full(x, peak=0.89):
    """As loud as peak."""
    return x / np.abs(x).max() * peak


def mix(seconds, *layers):
    """Layers as (when it starts, signal). What runs past the end is cut."""
    out = np.zeros(int(seconds * RATE))
    for start, x in layers:
        i = int(start * RATE)
        count = min(len(x), len(out) - i)
        out[i : i + count] += x[:count]
    return out


def grit(x, bits=11):
    """The rough, warm sound of an old console. Fewer bits are rougher."""
    x = low(x, 9500, 4)
    held = np.repeat(x[::2], 2)[: len(x)]
    steps = 2 ** (bits - 1)
    return low(np.round(held * steps) / steps, 12000)


# Things that sound


def voice(seconds, start, end, rattle, mouth=((430, 1), (950, 0.7), (2100, 0.3)), open_up=0.35):
    """A creature's throat: croaks, grunts, growls and squeals.

    The pitch goes from start to end. rattle is how often a second the throat flaps: 20 growls, 40 croaks, 0 is
    clean. mouth lists what its shape lets through, as (Hz, how much). Big animals have low numbers.
    """
    t = time(seconds)
    u = t / seconds
    source = saw(start + (end - start) * u**1.5) * (0.35 + 0.65 * (0.5 + 0.5 * np.cos(TURN * rattle * t)) ** 2)
    out = sum(much * sweep(source, np.full(len(t), hz) * (1 + open_up * u), 6) for hz, much in mouth)
    return full(out * np.minimum(1, t / 0.008) * np.minimum(1, (seconds - t) / 0.05), 1)


METAL = ((1, 0.8, 9), (1.483, 1, 11), (2.09, 0.7, 14), (2.76, 0.6, 17), (3.41, 0.5, 22), (4.52, 0.35, 30), (5.83, 0.25, 42))


def metal(seconds, hz, ring=1.0, partials=METAL):
    """Struck metal: many pitches that don't fit together, the high ones dying first. hz 200 is an anvil, 1500 a chain.

    With other partials, as (times hz, how much, how fast it dies), it becomes glass, stone, wood or a bell.
    """
    t = time(seconds)
    tones = sum(much * np.sin(TURN * hz * times * t + i) * np.exp(-t * dies / ring) for i, (times, much, dies) in enumerate(partials))
    return np.clip((seconds - t) / (seconds * 0.4), 0, 1) * tones


def crackle(seconds, first, last, count, grain=55):
    """Tiny snaps that thin out: embers, gravel, splinters, breaking stone. A bigger grain gives bigger bits."""
    out = np.zeros(int(seconds * RATE))
    for start in pick(first, last, count):
        i = int(start * RATE)
        length = min(round(grain * 5.46), len(out) - i)
        out[i : i + length] += _dice.normal(size=length) * np.exp(-np.arange(length) / grain) * pick(0.2, 1) * max(0, 1 - start)
    return out


def _room(seconds, dies):
    return band(noise(seconds), 250, 5000) * np.exp(-time(seconds) * dies)


def echo(x, much=0.25, seconds=0.6):
    """Puts a sound in a room: 0.3 is a small room, 1.5 a hall or a cave. The result is longer than x."""
    room = _room(seconds, 6.3 / seconds)
    room /= math.sqrt((room**2).sum())
    size = len(x) + len(room)
    wet = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(room, size), size)
    return np.concatenate((x, np.zeros(len(room)))) + wet * much


# Instruments. All take a pitch in Hz and a length, and are about equally loud.


NOTES = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}


def pitch(note):
    """Hz of a note such as "A4", "C#5" or "Bb2"."""
    step = NOTES[note[0]] + ("#" in note) - ("b" in note) + 12 * (int(note[-1]) + 1)
    return 440 * 2 ** ((step - 69) / 12)


_plucked = {}


def pluck(hz, seconds, bright=0.5, hold=0.996):
    """A plucked string: lute, harp, guitar. bright goes from 0.2 (soft thumb) to 0.9 (hard pick)."""
    key = round(hz, 2), round(seconds, 3), bright, hold
    if key not in _plucked:
        around = RATE / hz - 0.5
        n = int(around)
        part = around - n
        snap = lfilter([bright], [1, bright - 1], _dice.uniform(-1, 1, n))
        struck = np.zeros(int(seconds * RATE))
        struck[:n] = (snap - snap.mean())[: len(struck)]
        loop = np.zeros(n + 3)
        loop[0] = 1
        loop[n : n + 3] -= np.convolve([1 - part, part], [0.5, 0.5]) * hold
        x = lfilter([1], loop, struck)
        _plucked[key] = full(x * np.minimum(1, (seconds - time(seconds)[: len(x)]) / 0.03), 1)
    return _plucked[key]


def flute(hz, seconds):
    """Breath, a small bend into each note, and vibrato that comes in late."""
    whole = seconds + 0.09
    t = time(whole)
    vibrato = 1 + 0.006 * np.sin(TURN * 5.3 * t) * np.clip((t - 0.15) / 0.2, 0, 1)
    phase = TURN * np.cumsum(hz * vibrato * (1 - 0.03 * np.exp(-t * 60))) / RATE
    tone = np.sin(phase) + 0.38 * np.sin(2 * phase) + 0.2 * np.sin(3 * phase) + 0.07 * np.sin(4 * phase)
    breath = band(noise(whole), hz * 0.9, min(9000, hz * 2.6))
    shape = np.minimum(1, t / 0.022) * np.clip((whole - t) / 0.09, 0, 1) * (0.8 + 0.2 * np.exp(-t * 5))
    return (tone * 0.6 + breath * (0.12 + 0.5 * np.exp(-t * 35))) * shape


def strings(hz, seconds):
    """Three slightly different bows that swell in and out. For soft chords behind the rest."""
    whole = seconds + 0.35
    t = time(whole)
    bows = sum(((hz * off * t + start) % 1) * 2 - 1 for off, start in ((0.996, 0.1), (1, 0.5), (1.0045, 0.8)))
    return low(bows / 3, 1300) * np.minimum(1, t / 0.18) * np.clip((whole - t) / 0.35, 0, 1)


def bass(hz, seconds):
    t = time(seconds)
    around = (hz * t) % 1
    tone = low((2 * np.abs(2 * around - 1) - 1) + 0.3 * np.sign(around - 0.5), 900)
    return tone * np.minimum(1, t / 0.004) * np.exp(-t * 2.2) * np.clip((seconds - t) / 0.02, 0, 1)


def kick():
    t = time(0.4)
    return sine(46 + 140 * np.exp(-t * 38)) * np.exp(-t * 11) + 0.2 * high(noise(0.4), 2000) * np.exp(-t * 220)


def taiko():
    t = time(0.7)
    return sine(68 + 55 * np.exp(-t * 18)) * np.exp(-t * 6.5) + 0.3 * low(noise(0.7), 900) * np.exp(-t * 30)


def snare():
    t = time(0.25)
    return 0.5 * sine(185 + 90 * np.exp(-t * 50)) * np.exp(-t * 24) + 0.6 * band(noise(0.25), 1100, 7500) * np.exp(-t * 20)


def shaker():
    t = time(0.09)
    return high(noise(0.09), 5500) * np.minimum(1, t / 0.012) * np.exp(-t * 50)


def wood():
    t = time(0.1)
    return (np.sin(TURN * 820 * t) + 0.6 * np.sin(TURN * 1290 * t)) * np.exp(-t * 60)


# What a script makes


def effect(name, loud=0.8, versions=1, old=11):
    """Marks a function that returns one sound. It is made again for every version, with other random numbers.

    loud is its peak, from 0 to 1. old is the bits of an old console, and None leaves the sound clean.
    """

    def keep(make):
        _effects.append((name, make, loud, versions, old))
        return make

    return keep


def song(name, bpm, bars, loud=0.6, beats=4, levels=None, room=None, layers=None, old=13):
    """Marks a function that gets a Song and fills it. It loops without a seam.

    levels says how loud each track is, and room how much of it goes into the echo. layers, such as
    {"calm": ["lute"], "battle": ["drums", "flute"]}, writes files that a game plays together and fades in and out.
    """

    def keep(make):
        _songs.append((name, make, bpm, bars, beats, loud, levels or {}, room or {}, layers, old))
        return make

    return keep


class Song:
    """Places are counted in half beats from the start, so bar 2 of a song in 4 starts at 8 * 2."""

    def __init__(self, bpm, bars, beats):
        self.half = 60 / bpm / 2
        self.bar = beats * 2
        self.length = int(round(bars * self.bar * self.half * RATE))
        self.tracks = {}

    def put(self, track, place, x, much=1.0, side=0.0):
        """side goes from -1, left, to 1, right. Whatever rings past the end comes back at the start."""
        out = self.tracks.setdefault(track, np.zeros((2, self.length)))
        angle = (side + 1) * math.pi / 4
        both = np.stack((x * much * math.cos(angle), x * much * math.sin(angle))) * 1.414
        at = int(round(place * self.half * RATE)) % self.length
        while both.shape[1]:
            count = min(both.shape[1], self.length - at)
            out[:, at : at + count] += both[:, :count]
            both, at = both[:, count:], 0

    def tune(self, track, bar, notes, instrument, much=0.5, side=0.0, tied=0.93):
        """A melody as notes with their length in half beats: "D5 3 E5 1 - 2 A5 2". "-" is a rest."""
        words, place = notes.split(), bar * self.bar
        for note, length in zip(words[::2], words[1::2]):
            if note != "-":
                self.put(track, place, instrument(pitch(note), float(length) * self.half * tied), much, side)
            place += float(length)
        return place


# Finishing


def _bounce(song, levels, room, names):
    """The tracks together, in their room. The echo wraps around, so the loop has no seam."""
    echoes = np.stack([_room(1.5, 4.2) for _ in range(2)])
    echoes /= np.sqrt((echoes**2).sum(1, keepdims=True))
    chosen = {name: song.tracks[name] for name in names}
    sent = sum((x * room.get(name, 0.3) for name, x in chosen.items()), np.zeros((2, song.length)))
    wet = np.fft.irfft(np.fft.rfft(sent) * np.fft.rfft(echoes, song.length), song.length)
    return sum(x * levels.get(name, 0.8) for name, x in chosen.items()) + wet * 0.5


def _polish(x, old, push):
    # One second before the start lets the filters settle, so the loop point stays silent.
    longer = np.concatenate([x[:, -RATE:], x], 1)
    longer = np.stack([high(side, 32) for side in longer])
    if old:
        longer = np.stack([grit(side, old) for side in longer])
    return np.tanh(longer[:, RATE:] * push)


def _write(name, x):
    x = np.clip(x, -1, 1)
    wavfile.write(f"{name}.wav", RATE, ((x.T if x.ndim == 2 else x) * 32767).astype(np.int16))


def _start_dice(name, version=0):
    """Every sound has dice of its own, so changing one never changes another."""
    global _dice
    _dice = np.random.default_rng((zlib.crc32(name.encode()), version))
    _plucked.clear()


def _measure(name, x, is_song):
    """What can be known about a sound without hearing it."""
    whole = np.abs(x).max(0) if x.ndim == 2 else np.abs(x)
    single = x.mean(0) if x.ndim == 2 else x
    window = min(len(whole), int(0.4 * RATE))
    summed = np.concatenate(([0], np.cumsum(single**2)))
    power = (summed[window:] - summed[:-window]).max() / window
    strength = np.abs(np.fft.rfft(single[: RATE * 20])) ** 2
    pitches = np.fft.rfftfreq(len(single[: RATE * 20]), 1 / RATE)
    share = lambda a, b: float(strength[(pitches >= a) & (pitches < b)].sum() / max(strength.sum(), 1e-12))
    first = int(np.argmax(whole > 0.03 * whole.max()))
    report = {
        "name": name, "seconds": round(len(whole) / RATE, 2), "loudness": round(float(10 * np.log10(max(power, 1e-12))), 1),
        "peakAt": round(float(np.argmax(whole)) / RATE, 3),
        "deep": round(share(0, 200), 2), "middle": round(share(200, 2000), 2), "bright": round(share(2000, 20000), 2), "problems": [],
    }
    if whole.max() < 0.05:
        report["problems"].append("It is almost silent.")
    if not is_song and first > 0.05 * RATE:
        report["problems"].append(f"It starts with {first / RATE:.2f} s of silence, so it will feel late.")
    if not is_song and whole[-20:].max() > 0.02:
        report["problems"].append("It stops suddenly, with a click. End with fade().")
    if report["deep"] > 0.9:
        report["problems"].append("Nearly all of it is below 200 Hz, which small speakers can't play. Add something higher.")
    if is_song:
        jump = np.abs(x[:, 0] - x[:, -1]).max()
        if jump > 4 * np.abs(np.diff(x)).max(1).mean():
            report["problems"].append("You can hear a click where it loops.")
    return report


def finish(name):
    """Writes everything the script described. Returns the reports and what is needed for the picture."""
    if not _effects and not _songs:
        raise ValueError("Mark at least one function with @effect or @song.")
    reports, drawn = [], []

    def keep(title, file, x, is_song=False):
        _write(file, x)
        ending = "ogg" if is_song else "wav"
        reports.append({**_measure(file, x, is_song), "of": title, "file": f"{file}.{ending}"})
        drawn.append((file, x.mean(0) if x.ndim == 2 else x))

    for title, make, loud, versions, old in _effects:
        for version in range(versions):
            _start_dice(title, version)
            x = np.asarray(make(), float)
            if x.ndim != 1 or not len(x) or not np.isfinite(x).all():
                raise ValueError(f'"{title}" must return one row of ordinary numbers.')
            keep(title, f"{title}-{version + 1}" if versions > 1 else title, full(grit(x, old) if old else x, loud))
    for title, make, bpm, bars, beats, loud, levels, room, layers, old in _songs:
        _start_dice(title)
        written = Song(bpm, bars, beats)
        make(written)
        for track in {t for tracks in (layers or {}).values() for t in tracks} - set(written.tracks):
            raise ValueError(f'The song "{title}" has no track called "{track}".')
        together = _bounce(written, levels, room, list(written.tracks))
        push = 0.187 / math.sqrt((together**2).mean())
        height = loud / np.abs(_polish(together, old, push)).max()
        parts = {f"{title}-{layer}": _bounce(written, levels, room, tracks) for layer, tracks in layers.items()} if layers else {title: together}
        for file, x in parts.items():
            keep(title, file, _polish(x, old, push) * height, True)
            # Music is long, so it is packed. The .wav goes away again.
            subprocess.run(["oggenc", "-Q", "-q", "6", f"{file}.wav", "-o", f"{file}.ogg"], check=True)
            subprocess.run(["rm", f"{file}.wav"], check=True)
    return reports, drawn


# Pictures


def draw(drawn, columns=900, tall=96):
    """One strip for each sound: its waveform, and below it which pitches it has, from 40 Hz up to 16 kHz."""
    strips = []
    edges = np.geomspace(40, 16000, tall + 1)
    for _, x in drawn:
        blocks = np.array_split(x, columns) if len(x) > columns else [x]
        wave = np.zeros((40, columns, 3))
        for c, block in enumerate(blocks):
            top = int(np.abs(block).max() * 19) if len(block) else 0
            wave[20 - top : 21 + top, c] = (0.85, 0.45, 0.25)
        size = 2048
        padded = np.pad(x, size // 2)
        starts = np.linspace(0, len(padded) - size, columns).astype(int)
        window = np.hanning(size)
        found = np.abs(np.fft.rfft(np.stack([padded[s : s + size] * window for s in starts]), axis=1))
        pitches = np.fft.rfftfreq(size, 1 / RATE)
        rows = np.stack([found[:, max(1, np.searchsorted(pitches, a)) : max(2, np.searchsorted(pitches, b)) + 1].max(1) for a, b in zip(edges, edges[1:])])
        heat = np.clip(1 + np.log10(rows / rows.max() + 1e-9) / 3.2, 0, 1)[::-1]
        colors = np.stack((np.clip(heat * 1.8, 0, 1), np.clip(heat * 1.6 - 0.5, 0, 1), np.clip(heat * 2.5 - 1.6, 0, 1) + 0.12 * (heat > 0)), -1)
        for line in (100, 1000, 10000):
            colors[tall - 1 - int(np.searchsorted(edges, line)), ::6] = 0.5
        strips += [wave, colors.clip(0, 1), np.full((6, columns, 3), 0.35)]
    return (np.concatenate(strips) * 255).astype(np.uint8)
