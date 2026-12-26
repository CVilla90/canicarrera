"""Every instrument of the soundtrack, calculated. No recording and no sample: nobody else can own a note of it."""
import numpy as np
from scipy.signal import butter, sosfilt, fftconvolve, lfilter

SR = 44100
R = np.random.default_rng(7)
hz = lambda n: 440 * 2 ** ((n - 69) / 12)
T = lambda s: np.arange(max(1, int(s * SR))) / SR
def filt(y, kind, f, order=2): return sosfilt(butter(order, f, kind, fs=SR, output="sos"), y, axis=0)
low = lambda y, f, o=2: filt(y, "low", min(f, 20000), o)
high = lambda y, f, o=2: filt(y, "high", f, o)
band = lambda y, a, c, o=2: filt(y, "band", (a, min(c, 20000)), o)
noise = lambda s: R.standard_normal(max(1, int(s * SR)))
def env(n, a, r):
    e = np.ones(n); a, r = min(n, max(1, int(a * SR))), min(n, max(1, int(r * SR)))
    e[:a] = np.linspace(0, 1, a) ** .8; e[-r:] *= np.linspace(1, 0, r) ** 1.6; return e
def wide(y, pan=0.): return np.stack([y * np.cos((pan + 1) * np.pi / 4), y * np.sin((pan + 1) * np.pi / 4)], 1) * 1.2
def peak(y): return y / (np.abs(y).max() + 1e-9)

NOTE = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
def midi(name):
    n = NOTE[name[0]]; i = 1
    while name[i] in "#b": n += 1 if name[i] == "#" else -1; i += 1
    return n + 12 * (int(name[i:]) + 1)

# ------------------------------------------------------------------ strings that are plucked or struck
_ks = {}
def string(n, d, bright=.5, damp=.996, pick=.13, stiff=0.):
    """Karplus-Strong with a pick position: a wave running up and down a real length of wire."""
    key = (n, round(d, 2), bright, damp, pick)
    if key in _ks: return _ks[key]
    f = hz(n); period = SR / f; whole = int(period - .5); frac = period - .5 - whole; N = int(d * SR)
    burst = np.zeros(N); x = R.uniform(-1, 1, whole + 1); x = lfilter([1 - (1 - bright) * .92], [1, -(1 - bright) * .92], x)
    p = max(1, int(whole * pick)); x = x - np.roll(x, p); burst[:len(x)] = x[:N] if len(x) > N else x
    g = damp ** (440 / f * .25 + .75); a = np.zeros(whole + 3); s = .5 * (.35 + .65 * (1 - bright * .5))
    # Loop filter: averages neighbours (losing treble) and lands between samples to stay in tune.
    c = np.convolve([1 - s, s], [1 - frac, frac]); a[0] = 1; a[whole:whole + 3] -= c * g
    y = lfilter([1], a, burst); y = peak(high(y, 35)); y *= env(N, .0008, min(.12, d * .3)); _ks[key] = y; return y

def acoustic(n, d, v=1.):
    y = string(n, d + .25, .35 + .4 * v, .9965, .17); body = band(y, 90, 130) * .7 + band(y, 190, 260) * .5
    t = T(d + .25); return (y + body)[:len(t)] * v * .8 + low(noise(d + .25), 900) * np.exp(-t * 90) * .1 * v
def twang(n, d, v=1.):
    y = string(n, d + .5, .85, .9975, .08); t = T(d + .5); y = np.tanh(y[:len(t)] * 1.6) * (1 + .32 * np.sin(2 * np.pi * 5.6 * t) * np.clip(t * 4, 0, 1)); return band(y, 110, 5200) * v * .85
def power(notes, d, v=1., gain=9., dark=4200):
    """Electric guitar: whole chord into the amplifier, then the cabinet."""
    t = T(d + .06); x = sum(string(n, d + .06, .75, .9985, .11)[:len(t)] * (1 if i == 0 else .8) for i, n in enumerate(notes))
    x = high(x, 90) + .15 * band(noise(d + .06), 1800, 5000)[:len(t)] * np.exp(-t * 60); y = np.tanh(x * gain * v); y = np.tanh(high(y, 110) * 1.6)
    y = low(y, dark, 4); y = y + .6 * band(y, 1700, 2700) - .35 * band(y, 380, 620); return y * env(len(t), .002, .05) * .45
def lead(n, d, v=1., slide=0.):
    """Electric guitar singing one note, with a finger's vibrato."""
    t = T(d + .12); f = hz(n) * 2 ** ((slide * np.exp(-t * 26) + .28 * np.sin(2 * np.pi * 5.7 * t) * np.clip((t - .16) * 4, 0, 1)) / 12); p = np.cumsum(f) / SR
    x = sum(np.sin(2 * np.pi * p * k + .3 * k) / k ** 1.05 for k in range(1, 14)); y = np.tanh(x * 5 * (.75 + .25 * np.exp(-t * 2.2))); y = np.tanh(high(y, 180) * 1.5); y = low(y, 4300, 4) + .5 * band(y, 1500, 2600); return y * env(len(t), .006, .1) * .33 * v
def bass(n, d, v=1.):
    y = string(n, d + .05, .42, .9988, .22); t = T(d + .05); y = y[:len(t)] + .45 * np.sin(2 * np.pi * hz(n) * t) * np.exp(-t * 1.8); return np.tanh(low(y, 1500) * 1.7) * env(len(t), .003, .05) * v * .8
def growl(n, d, v=1.):
    t = T(d); y = sum(((hz(n) * 2 ** (c / 1200) * t + q) % 1) * 2 - 1 for c, q in ((-9, .1), (0, .45), (8, .8))) / 3; w = 260 + 1700 * np.exp(-t * 7) * v; a, b = low(y, 300), low(y, 1900); k = np.clip((w - 260) / 1700, 0, 1)
    y = a * (1 - k) + b * k + .7 * np.sin(2 * np.pi * hz(n) * t); return np.tanh(y * 1.8) * env(len(t), .006, .05) * v * .62

# ------------------------------------------------------------------ bars, bells, breath
def modal(n, d, parts, v=1., knock=.0, cut=6000):
    t = T(d); f = hz(n); y = sum(a * np.sin(2 * np.pi * f * r * t) * np.exp(-t * q) for r, a, q in parts if f * r < 17000); return (y + band(noise(d), 500, cut) * np.exp(-t * 130) * knock) * env(len(t), .001, min(.08, d * .3)) * v
marimba = lambda n, d=1.1, v=1.: modal(n, d, ((1, 1, 4.2), (3.93, .32 * v, 11), (9.2, .1 * v, 26)), v, .35, 2600) * .8
kalimba = lambda n, d=1.6, v=1.: modal(n, d, ((1, 1, 3.1), (2.02, .12, 5), (5.4, .2 * v, 13), (8.9, .09, 22)), v, .3, 5200) * .7
celesta = lambda n, d=1.9, v=1.: modal(n, d, ((1, 1, 2.6), (2.0, .3, 3.6), (4.02, .22, 6), (6.1, .08, 10)), v, .12) * .6
bell = lambda n, d=3.2, v=1.: modal(n, d, ((.5, .35, 1.1), (1, 1, 1.4), (1.19, .4, 1.9), (2, .45, 2.4), (2.74, .22, 3.5), (3.98, .16, 5), (5.4, .08, 8)), v, .06) * .5
def breath(n, d, v=1., air=.32, bend=-.6, tone=((1, 1), (2, .16), (3, .1), (4, .03))):
    t = T(d + .08); f = hz(n) * 2 ** ((bend * np.exp(-t * 17) + .2 * np.sin(2 * np.pi * 5.1 * t + n) * np.clip((t - .14) * 3.5, 0, 1)) / 12); p = np.cumsum(f) / SR
    y = sum(a * np.sin(2 * np.pi * p * k) for k, a in tone); w = noise(d + .08)[:len(t)]; return (y + band(w, hz(n) * .85, hz(n) * 1.3) * air * 1.4 + band(w, 2200, 6500) * air * .22 * (.5 + np.exp(-t * 20)) ) * env(len(t), .045, .1) * v * .45
panflute = lambda n, d, v=1.: breath(n, d, v, .55, -1.1, ((1, 1), (3, .16), (5, .04)))
whistle = lambda n, d, v=1.: breath(n, d, v, .1, -.9, ((1, 1), (2, .05)))
ocarina = lambda n, d, v=1.: breath(n, d, v, .28, -.4, ((1, 1), (2, .08), (3, .05)))

# ------------------------------------------------------------------ orchestra
def saws(f, d, voices, spread, vib=0.):
    t = T(d); y = np.zeros((len(t), 2))
    for i in range(voices):
        u = (i / max(1, voices - 1)) * 2 - 1; w = 1 + vib * .0035 * np.sin(2 * np.pi * (5 + .7 * R.random()) * t + 6.28 * R.random()) * np.clip(t * 3, 0, 1); p = np.cumsum(f * 2 ** ((u * spread + R.normal(0, 1.5)) / 1200) * w) / SR + R.random()
        x = 2 * (p % 1) - 1; k = u * .75; y += x[:, None] * [np.cos((k + 1) * np.pi / 4), np.sin((k + 1) * np.pi / 4)]
    return y / voices ** .75
def body(y): return y + .5 * band(y, 260, 340) + .35 * band(y, 430, 560) + .3 * band(y, 2300, 3300)
def strings(notes, d, v=1., attack=.16, top=3600):
    y = sum(saws(hz(n), d + .35, 7, 13, 1.) for n in notes) / len(notes) ** .6; rasp = band(noise(d + .35), 2500, 7000)[:, None] * .025; return low(body(y) + rasp, top)[:, :] * env(len(y), attack, .35)[:, None] * v * .42
def spiccato(n, v=1., d=.24):
    y = saws(hz(n), d, 6, 12); t = T(d); y = body(low(y, 1500 + 4200 * v)) + (band(noise(d), 1500, 5200) * np.exp(-t * 45) * .3)[:, None]; return y * (np.exp(-t * 9) * env(len(t), .005, .05))[:, None] * v * .62
def brass(notes, d, v=1., attack=.05):
    out = 0
    for n in notes:
        t = T(d + .14); f = hz(n) * (1 - .012 * np.exp(-t * 28)); e = np.clip(t / attack, 0, 1) ** .7 * (.72 + .28 * np.exp(-t * 2.6)) * np.where(t > d, np.clip(1 - (t - d) / .14, 0, 1), 1); y = np.zeros((len(t), 2))
        for i in range(4):
            p = np.cumsum(f * 2 ** (R.normal(0, 5) / 1200) * (1 + .002 * np.sin(2 * np.pi * 5.2 * t + i) * np.clip(t * 2 - .4, 0, 1))) / SR; x = 0
            # Louder brass is brighter brass: that is most of what makes it brass.
            for h in range(1, int(min(26, 9000 / hz(n))) + 1): x = x + np.sin(2 * np.pi * p * h + h * .4) * np.exp(-(h - 1) / (1.6 + 7.5 * v * e)) * e
            k = (i / 1.5 - 1) * .6; y += x[:, None] * [np.cos((k + 1) * np.pi / 4), np.sin((k + 1) * np.pi / 4)]
        out = out + y
    return np.tanh(out / len(notes) ** .6 * .3) * v * .95
VOWEL = {"a": ((740, 120, 1), (1180, 170, .55), (2700, 300, .3)), "o": ((430, 100, 1), (820, 130, .45), (2600, 300, .16)), "u": ((330, 80, 1), (680, 110, .25), (2500, 300, .08))}
def choir(notes, d, v=1., vowel="a", attack=.35):
    t = T(d + .4); y = np.zeros((len(t), 2))
    for n in notes:
        for k in range(5):
            f = hz(n) * 2 ** (R.normal(0, 7) / 1200); w = np.cumsum(1 + .007 * np.sin(2 * np.pi * (4.7 + R.random()) * t + R.random() * 6) * np.clip(t / .7, 0, 1)) / SR; x = 0
            for h in range(1, int(5000 / f) + 1): x = x + np.sin(2 * np.pi * f * h * w + R.random() * 6) * (sum(a * np.exp(-((f * h - c) / b) ** 2 / 2) for c, b, a in VOWEL[vowel]) + .16 / h) / h ** .3
            p = R.uniform(-.85, .85); y += (x + band(noise(d + .4), 1200, 5200)[:len(t)] * .03)[:, None] * [np.cos((p + 1) * np.pi / 4), np.sin((p + 1) * np.pi / 4)]
    return y * env(len(t), attack, min(.6, d / 2))[:, None] * v * .13 / len(notes) ** .5
def pad(notes, d, v=1., top=1400, attack=.6):
    y = sum(saws(hz(n), d + .5, 7, 16) for n in notes) / len(notes) ** .6; t = T(d + .5); y = low(y, top) * (.85 + .15 * np.sin(2 * np.pi * .23 * t))[:, None]; return y * env(len(t), attack, .5)[:, None] * v * .4
def synth(n, d, v=1., top=3400, res=0.):
    t = T(d + .1); y = saws(hz(n), d + .1, 5, 18); y = y + saws(hz(n - 12), d + .1, 3, 8) * .5; k = np.exp(-t * 6)[:, None]; return np.tanh((low(y, 900) * (1 - k) + low(y, top) * k + low(y, top * .7) * .5) * 1.3) * env(len(t), .004, .1)[:, None] * v * .42
def arp(n, d=.22, v=1., top=3000):
    t = T(d + .12); f = hz(n); y = ((f * t) % 1 < .32) * 1. - .32 + (((f * 1.004 * t) % 1) * 2 - 1) * .5; k = np.exp(-t * 14); return (low(y, 500) * (1 - k) + low(y, top) * k) * env(len(t), .002, .1) * np.exp(-t * 5) * v * .5

# ------------------------------------------------------------------ skins, wood, metal
def drum(f, d, v=1., bend=1.4, skin=.5, hard=60, modes=((1, 1, 1), (1.59, .45, 1.6), (2.14, .28, 2.1), (2.65, .16, 2.8))):
    t = T(d * 3); w = f * (1 + bend * .25 * v * np.exp(-t * 30)); p = np.cumsum(w) / SR; y = sum(a * np.sin(2 * np.pi * p * r) * np.exp(-t / d * 3.2 * q) for r, a, q in modes)
    return (y + band(noise(d * 3), 250, 3800)[:len(t)] * np.exp(-t * hard) * skin * v) * env(len(t), .0006, .05) * v
taiko = lambda v=1., f=68: np.tanh(drum(f, .75, v, 2.2, .75, 40) * 1.5) * .85
tom = lambda f=110, v=1.: drum(f, .42, v, 1.8, .55, 55) * .85
conga = lambda f=210, v=1., d=.26: drum(f, d, v, .6, .7, 90) * .8
slap = lambda v=1.: (drum(330, .1, v, .5, 1.2, 60) + band(noise(.3), 1200, 5200) * np.exp(-T(.3) * 70) * v) * .7
logdrum = lambda f=180, v=1.: modal(69 + 12 * np.log2(f / 440), .5, ((1, 1, 11), (2.42, .4, 19), (4.1, .16, 33)), v, .6, 1900) * .95
def kick(v=1., f=48, click=.6):
    t = T(.42); y = np.sin(2 * np.pi * np.cumsum(f + 115 * np.exp(-t * 38) + 260 * np.exp(-t * 220)) / SR) * np.exp(-t * 8.5); return np.tanh((y + band(noise(.42), 1500, 6000) * np.exp(-t * 260) * click) * 1.9) * env(len(t), .0004, .08) * v * .92
def snare(v=1., tone=188, wires=1.):
    t = T(.34); y = (np.sin(2 * np.pi * np.cumsum(tone * (1 + .35 * np.exp(-t * 60))) / SR) + .6 * np.sin(2 * np.pi * tone * 1.72 * t)) * np.exp(-t * 24); w = band(noise(.34), 900, 9000) * (np.exp(-t * 19) + .5 * np.exp(-t * 90)); return np.tanh((y * .8 + w * .85 * wires) * 1.5) * env(len(t), .0005, .06) * v * .7
def clap(v=1.): t = T(.3); return band(noise(.3), 800, 4800) * (sum(np.exp(-np.clip(t - q, 0, 9) * 190) * (t >= q) for q in (0, .011, .023)) * .5 + np.exp(-t * 17) * .5) * v * .75
METAL = (2.0, 3.0, 4.16, 5.43, 6.79, 8.21)
def cymbal(d, v=1., f=395, lo=6500): t = T(d); y = sum(np.sign(np.sin(2 * np.pi * f * m * t + m)) for m in METAL) * .16 + noise(d) * .55; return high(y, lo, 4) * np.exp(-t * 4.6 / d) * env(len(t), .0006, .03) * v
hat = lambda v=1., d=.07: cymbal(d, v, 420, 7400) * .55
ride = lambda v=1.: cymbal(.9, v, 330, 5200) * .3 + modal(93, .9, ((1, .3, 6), (1.7, .2, 8)), v) * .25
def crash(v=1., d=2.6): t = T(d); y = high(noise(d), 2600) * .5 + cymbal(d, 1, 270, 3200) * .8; return y * np.exp(-t * 1.5) * env(len(t), .001, .5) * v * .55
shaker = lambda v=1.: high(noise(.09), 5200) * np.sin(np.pi * T(.09) / .09) ** 1.4 * v * .32
def sleigh(v=1.): t = T(.22); return high(sum(np.sin(2 * np.pi * f * t + f) for f in (5230, 6120, 7010, 8260, 9480)) * .12 + noise(.22) * .25, 4600) * np.exp(-t * 20) * v * .5
def anvil(v=1.): return modal(76, 1.3, ((1, .5, 5), (1.51, .6, 6), (2.37, .7, 7), (3.61, .5, 9), (5.2, .4, 13), (7.1, .25, 19)), v, 1., 8000) * .4
wood = lambda f=1900, v=1.: modal(69 + 12 * np.log2(f / 440), .14, ((1, 1, 45), (1.52, .5, 60)), v, .5) * .6
def boom(d=2.6, f=32, v=1.): t = T(d); y = np.sin(2 * np.pi * np.cumsum(f + 66 * np.exp(-t * 11)) / SR) * np.exp(-t * 1.7) + low(noise(d), 240) * np.exp(-t * 6) * 1.3; return np.tanh(y * 1.6) * env(len(t), .001, .4) * v * .8
def braam(n, d=2.4, v=1.): return np.tanh((brass([n, n + 12], d, 1.15, .1) * 1.5 + saws(hz(n), d + .14, 7, 14)[:len(T(d + .14))] * np.exp(-T(d + .14) * 1.4)[:, None] * .5) * 1.5) * v * .7
def riser(d, a=300, z=9000, v=1.):
    y = noise(d); n = len(y); out = np.zeros(n); size = 2048; w = np.hanning(size); f = np.fft.rfftfreq(size, 1 / SR)
    for i in range(0, n - size, size // 2): c = a * (z / a) ** (i / n); out[i:i + size] += np.fft.irfft(np.fft.rfft(y[i:i + size] * w) * np.exp(-((f - c) / (c * .4)) ** 2), size)
    return out * (np.arange(n) / n) ** 2.2 * 1.5 * v
back = lambda y: y[::-1]

def hall(seconds=2.4, dark=5200, seed=3):
    r = np.random.default_rng(seed); L = int(seconds * SR); t = np.arange(L) / SR; y = np.stack([low(high(r.standard_normal(L), 170), dark) for _ in (0, 1)], 1) * np.exp(-t * 6.2 / seconds)[:, None]
    y[:int(.014 * SR)] = 0
    for q, g in ((.013, .8), (.021, .6), (.034, .5), (.047, .4)): y[int(q * SR), R.integers(2)] += g * 12
    return y / np.sqrt((y ** 2).sum(0))
def room(x, ir): return np.stack([fftconvolve(x[:, c], ir[:, c])[:len(x)] for c in (0, 1)], 1)
def follow(x, ms): k = max(1, int(ms * SR / 1000)); return np.convolve(x, np.ones(k) / k, "same")
def glue(x, at=.35, how=.4, ms=50): return x / np.maximum(1, (follow(np.abs(x).max(1), ms) / at) ** how)[:, None]
