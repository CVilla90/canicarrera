"""Marbles rolling, one seamless loop per surface: a rumble, the grain of the ground and thousands of tiny knocks."""
from compose import *
S = 6.0; N = int(S * SR); F = np.fft.rfftfreq(N, 1 / SR)
def shaped(curve): return np.fft.irfft(np.fft.rfft(R.standard_normal(N)) * curve(F), N)
hump = lambda c, w: (lambda f: np.exp(-((np.log2(np.maximum(f, 1) / c)) / w) ** 2))
def knocks(count, partials, decay, spread=.35):
    """Impacts of a hard ball on a material, laid in a circle so the loop has no seam."""
    x = np.zeros(N); np.add.at(x, R.integers(0, N, count), R.exponential(1, count) * R.choice([-1, 1], count)); t = np.arange(int(.2 * SR)) / SR; k = np.zeros(N)
    k[:len(t)] = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * decay * (1 + i * .5)) for i, (f, a) in enumerate(partials)); return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(k), N)
GROUND = {
    "madera": lambda: shaped(hump(150, 1.1)) * 1. + knocks(900, ((310, 1), (640, .6), (1180, .3)), 60) * .6 + shaped(hump(1500, .8)) * .12,
    "piedra": lambda: shaped(hump(120, 1.2)) * 1. + knocks(1500, ((900, .7), (2100, 1), (3900, .6)), 190) * .5 + shaped(hump(2600, 1.)) * .3,
    "arena": lambda: shaped(hump(110, 1.2)) * .9 + shaped(hump(3400, 1.1)) * .55 + knocks(2600, ((2600, 1), (5200, .6)), 420) * .3,
    "hielo": lambda: shaped(hump(170, .9)) * .7 + knocks(700, ((1450, 1), (2900, .7), (4700, .5)), 75) * .45 + shaped(hump(5200, .7)) * .3,
    "asfalto": lambda: shaped(hump(100, 1.3)) * 1. + shaped(hump(850, 1.2)) * .5 + knocks(1800, ((1300, 1), (2500, .5)), 260) * .3,
    "cristal": lambda: shaped(hump(210, .8)) * .7 + knocks(260, ((1980, 1), (3270, .6), (5150, .4)), 26) * .3 + shaped(hump(900, .6)) * .25,
}
for name, make in GROUND.items():
    parts = make(); y = np.fft.irfft(np.fft.rfft(parts) * (F > 45), N); y = y / np.sqrt((y ** 2).mean()) * .13; w = int(PAD * SR); y = np.tanh(np.concatenate([y[-w:], y, y[:w]]))
    with tempfile.TemporaryDirectory() as d:
        f = Path(d) / "x.wav"
        with wave.open(str(f), "wb") as h: h.setnchannels(1); h.setsampwidth(2); h.setframerate(SR); h.writeframes((y * 32700).astype("<i2").tobytes())
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(f), "-c:a", "libmp3lame", "-b:a", "64k", "-map_metadata", "-1", str(OUT / f"rodar.{name}.mp3")], check=True)
    print(name, spectrum(np.stack([y, y], 1)))
