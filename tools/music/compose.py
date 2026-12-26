"""One piece per world, in layers. python compose.py [world ...] writes client/public/music/<world>.<layer>.mp3

Each piece is a loop of 16 bars in three layers that play together:
  base  drums, bass and the texture of the place: always there
  full  harmony and the tune: comes in when the race gets interesting
  fire  heavy drums, brass, counter-tune: the duel and the last stretch
plus `start` (3 s of countdown) and `win` (the podium, cut to its landings in shared/ceremony.ts).
"""
import json, subprocess, sys, tempfile, wave
from pathlib import Path
from instruments import *
import instruments as I

OUT = Path(__file__).resolve().parents[2] / "client/public/music"
BARS, PAD = 16, .25
START, WIN = 3.0, 12.4
THIRD, SECOND, FIRST, CARD = .9, 1.95, 3.1, 8.8

def tune(text):
    """'D5:1 -:.5 F5:.5 | ...' as (beat, midi, beats)."""
    q, out = 0, []
    for word in text.replace("|", " ").split():
        n, d = word.split(":"); d = float(d)
        if n != "-": out.append((q, midi(n), d))
        q += d
    return out
CHORD = {"": (0, 4, 7), "m": (0, 3, 7), "5": (0, 7, 12), "7": (0, 4, 7, 10), "m7": (0, 3, 7, 10), "maj7": (0, 4, 7, 11), "sus": (0, 5, 7), "add9": (0, 4, 7, 14), "m9": (0, 3, 7, 14)}
def chord(name, base=48):
    k = 2 if len(name) > 1 and name[1] in "#b" else 1; root = midi(name[:k] + "0") % 12; n = base + (root - base) % 12
    return n, [n + i for i in CHORD[name[k:]]]

class Piece:
    def __init__(s, name, bpm, seconds=None, wet=.16):
        s.name, s.b, s.loop = name, 60 / bpm, seconds is None; s.L = BARS * 4 * s.b if s.loop else seconds; s.N = int((s.L * (2 if s.loop else 1) + 4) * SR); s.wet = wet
        s.dry = {}; s.send = {}; s.r = np.random.default_rng(sum(map(ord, name)))
    def put(s, layer, beat, y, gain=1., pan=0., wet=None, tight=False):
        if layer not in s.dry: s.dry[layer] = np.zeros((s.N, 2)); s.send[layer] = np.zeros((s.N, 2))
        y = y if y.ndim == 2 else wide(y, pan); late = 0 if tight else s.r.normal(0, .0035); gain *= 1 if tight else 1 + s.r.normal(0, .05)
        for turn in ((0, s.L) if s.loop else (0,)):
            i = max(0, int(round((beat * s.b + turn + late) * SR))); z = y[:s.N - i]; s.dry[layer][i:i + len(z)] += z * gain; s.send[layer][i:i + len(z)] += z * gain * (s.wet if wet is None else wet)
    def sing(s, layer, notes, play, gain=1., pan=0., wet=None, start=0, up=0, long=.94):
        for q, n, d in notes: s.put(layer, start + q, play(n + up, d * s.b * long), gain, pan, wet)
    def beat(s, layer, grid, play, gain=1., pan=0., wet=None, bars=range(BARS), step=.25, swing=0.):
        """'x..o' per step: x hard, o soft, . rest."""
        grid = grid.replace(" ", "")
        for bar in bars:
            for i, c in enumerate(grid):
                if c != ".": s.put(layer, bar * 4 + i * step + (swing * step if i % 2 else 0), play({"X": 1.15, "x": 1., "o": .62, "'": .36}[c]), gain, pan, wet)

def finish(pieces, world, tail=PAD):
    """All layers share one gain, so that together they fill the space and alone they leave it."""
    layers = {}; p0 = pieces[0]
    for p in pieces:
        ir = hall(p.ir if hasattr(p, "ir") else 2.4, getattr(p, "dark", 5200))
        for k in p.dry: y = high(p.dry[k] + room(p.send[k], ir), 28) * getattr(p, "mix", {}).get(k, 1); layers[k] = (y, p)
    whole = sum(layers[k][0] for k in ("base", "full", "fire")); total = glue(whole); ratio = np.abs(total).max(1) / (np.abs(whole).max(1) + 1e-6); ratio = follow(np.minimum(1, ratio), 30)
    top = np.percentile(np.abs(whole * ratio[:, None]), 99.97); OUT.mkdir(parents=True, exist_ok=True); info = {}
    # Same loudness in every world: a map must not sound weaker than the one before it.
    level = np.sqrt(((whole * ratio[:, None])[int(p0.L * SR):int(2 * p0.L * SR)] ** 2).mean()); top = max(level * .86 / 10 ** (-13.2 / 20), top * .82)
    for k, (y, p) in layers.items():
        y = np.tanh(y * (ratio[:len(y), None] if k in ("base", "full", "fire") else 1) * (.86 / top) * (1 if k in ("base", "full", "fire") else getattr(p, "gain", 1))) * .92
        if p.loop: a, z = int(round(p.L * SR)), int(round(2 * p.L * SR)); w = int(PAD * SR); y = y[a - w:z + w]
        else: y = y[:int(p.L * SR)]; y *= env(len(y), .002, .5 if k == "win" else .004)[:, None]
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "x.wav"
            with wave.open(str(f), "wb") as h: h.setnchannels(2); h.setsampwidth(2); h.setframerate(SR); h.writeframes((np.clip(y, -1, 1) * 32700).astype("<i2").tobytes())
            subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-c:a", "libmp3lame", "-b:a", "112k", "-map_metadata", "-1", str(OUT / f"{world}.{k}.mp3")], check=True)
        if p.loop: both = both + y if k != "base" else y.copy()
        if k == "fire": info["all"] = (len(both) / SR, 20 * np.log10(np.sqrt((both ** 2).mean())), spectrum(both) + f"   peak {np.abs(both).max():.2f}")
        info[k] = (len(y) / SR, 20 * np.log10(np.sqrt((y ** 2).mean()) + 1e-9), spectrum(y))
    return info
def spectrum(x):
    f = np.abs(np.fft.rfft(x.sum(1))) ** 2; k = np.fft.rfftfreq(len(x), 1 / SR); t = f.sum() + 1e-12
    return " ".join(f"{10 * np.log10(f[(k >= a) & (k < z)].sum() / t + 1e-9):4.0f}" for a, z in ((20, 80), (80, 250), (250, 800), (800, 2500), (2500, 7000), (7000, 16000)))

# ------------------------------------------------------------------ shared phrases
def countdown(world, tonic, voice, roll, pulse):
    """Five lights, one every half second, over a roll that grows; the loop lands on the third second."""
    p = Piece("start" + world, 120, START); p.gain = 1.05
    p.put("start", 0, riser(3.0, 180, 9000), .34, tight=True); p.put("start", 0, pad([tonic - 24, tonic - 12, tonic - 5], 2.7, 1, 700, 1.2), .5, tight=True)
    for i in range(36): v = .12 + .75 * (i / 36) ** 1.7; p.put("start", i / 6, roll(v), .5, (-.25, .25)[i % 2])
    for i in range(1, 6): p.put("start", i, pulse(.6 + .1 * i), .75, tight=True); p.put("start", i, voice(tonic - 12 + (0, 0, 7, 7, 12)[i - 1], .34), .5, .15, .4)
    p.put("start", 5.0, back(crash(1., .5)), .5, tight=True); return p

def podium(world, tonic, voice, harmony, hits, spark, crowd=1.):
    """Third, second, first: two chords that ask and one that answers, a fanfare, and a last chord under the brand card."""
    p = Piece("win" + world, 60, WIN, .3); p.gain = 1.0; t = tonic; q = (CARD - FIRST) / 12
    for i in range(int(FIRST * 14)): p.put("win", i / 14, snare(.08 + .5 * (i / 14 / FIRST) ** 2), .38, (-.2, .2)[i % 2])
    for at, ch in ((THIRD, (t - 7, t, t + 5)), (SECOND, (t - 5, t + 2, t + 7)), (FIRST, (t - 12, t, t + 4, t + 7))):
        p.put("win", at, harmony(ch, .9 if at < FIRST else 1.7), .8, tight=True); p.put("win", at, boom(1.2 if at < FIRST else 2.6), .55, tight=True); hits(p, at, .8 if at < FIRST else 1.1)
    p.put("win", FIRST, crash(1.1), .5, tight=True); p.put("win", 2.2, riser(.9, 500, 9000), .4, tight=True)
    fan = [(0, 0, 1), (1, 7, .5), (1.5, 7, .5), (2, 12, 1.5), (3.5, 11, .5), (4, 9, 1), (5, 7, 1), (6, 5, .5), (6.5, 7, .5), (7, 9, .5), (7.5, 11, .5), (8, 12, 1), (9, 14, 1), (10, 16, 1), (11, 14, 1)]
    for a, n, d in fan: p.put("win", FIRST + a * q, voice(t + n, d * q * .95), .75, -.1)
    for i, ch in enumerate(((0, 4, 7), (5, 9, 12), (7, 11, 14))):
        p.put("win", FIRST + i * 4 * q, harmony([t - 12 + ch[0] - (12 if i else 0), *(t + c - 12 for c in ch)], 3.7 * q), .5 if i == 0 else .62)
        for k in range(4): p.put("win", FIRST + (i * 4 + k) * q, kick(1.), .55, tight=True); k % 2 and p.put("win", FIRST + (i * 4 + k) * q, snare(.9), .5); p.put("win", FIRST + (i * 4 + k + .5) * q, hat(.8), .4, .3)
        hits(p, FIRST + i * 4 * q, .8)
    for i, n in enumerate((12, 16, 19, 24, 28)): p.put("win", FIRST + .75 + i * .08, spark(t + n, 2.2), .4, -.4 + .2 * i, .6)
    p.put("win", CARD, harmony([t - 24, t - 12, t, t + 4, t + 7], 2.6), 1., wet=.5, tight=True); p.put("win", CARD, boom(3.2), .7, tight=True); p.put("win", CARD, crash(1.1, 3.2), .5, tight=True); hits(p, CARD, 1.1)
    for i, n in enumerate((0, 7, 12, 16, 19, 24)): p.put("win", CARD + i * .11, spark(t + n, 2.4), .34, -.5 + .2 * i, .6)
    return p
