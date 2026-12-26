"""The seven pieces. Every tune here was written for this game."""
from compose import *

def progression(p, layer, names, play, gain, bars=1, base=48, wet=None):
    for i, name in enumerate(names.split()): p.put(layer, i * 4 * bars, play(chord(name, base)[1], 4 * bars * p.b * .97), gain, wet=wet)
def each(names):
    for i, name in enumerate(names.split()): yield i * 4, chord(name, 36)[0], chord(name, 60)[1]

def jungla():
    """Clover's home: wooden bars, skins and a pan flute, walking pace of an explorer who has found something."""
    p = Piece("jungla", 124); p.dark = 4300; C = "Dm7 Dm7 G G Dm7 C G Dm7 Bb C Dm7 Dm7 Bb C A7 A7"
    p.beat("base", "x..o ..x. o.x. ..o.", lambda v: conga(196, v), .55, -.35); p.beat("base", "..x. .o.x ..x. .x.o", lambda v: conga(292, v, .2), .5, .35); p.beat("base", "x.oo x.oo x.oo x.oo", shaker, .8, .5, .05); p.beat("base", ".... x... .... x..o", lambda v: wood(1750, v), .4, -.55)
    p.beat("base", "x... ..x. ..x. ....", lambda v: kick(v, 52, .3), .62); p.beat("base", "x..x ..x. x..x ..x.", lambda v: logdrum(147, v), .4, .1)
    for a, r, ch in each(C):
        for q, n, d in ((0, r, 1.4), (1.5, r + 7, .5), (2.5, r + 12, .4), (3, r + 7, .45), (3.5, r + 10 if a % 8 else r + 12, .45)): p.put("base", a + q, bass(n, d * p.b), .62)
        for i, k in enumerate((0, 2, 1, 3, 2, 1, 0, 2, 0, 2, 1, 3, 2, 3, 1, 2)): p.put("base", a + i / 4, marimba(ch[k % len(ch)] + (12 if k == 3 else 0), .5, (.95, .5, .7, .5)[i % 4]), .34, -.25 + .5 * (i % 2), .14)
        for q in (.5, 1.5, 2, 3.5): p.put("full", a + q, acoustic(ch[int(q * 2) % len(ch)], .3, .8), .4, .45); p.put("full", a + q, acoustic(ch[(int(q * 2) + 1) % len(ch)], .3, .7), .34, .45)
    M = tune("D5:.75 F5:.25 G5:.5 A5:1.5 G5:.5 F5:.5 | G5:.5 F5:.5 D5:1 C5:.5 D5:1.5 | B4:.75 D5:.25 G5:.5 B5:1.5 A5:.5 G5:.5 | A5:.5 G5:.5 D5:2 -:1 | D5:.75 F5:.25 G5:.5 A5:1.5 C6:.5 D6:.5 | C6:.5 A5:.5 G5:1 E5:.5 G5:1.5 | B5:.75 A5:.25 G5:.5 D5:1.5 E5:.5 G5:.5 | F5:.5 E5:.5 D5:2 -:1"
             "| D6:1.5 C6:.5 Bb5:1 F5:1 | E5:.5 G5:.5 C6:1.5 Bb5:.5 G5:1 | A5:1.5 F5:.5 D5:1 A5:1 | A5:.5 C6:.5 D6:2 -:1 | D6:1.5 C6:.5 Bb5:1 D6:1 | C6:.5 Bb5:.5 G5:1.5 E5:.5 G5:1 | A5:1 C#6:1 E6:1.5 D6:.5 | C#6:.5 Bb5:.5 A5:2 -:1")
    p.sing("full", M, panflute, .85, -.12, .34); p.sing("full", M[len(M) // 2:], lambda n, d: marimba(n - 12, d + .3), .42, .3)
    progression(p, "full", C, lambda n, d: strings(n[:3], d, .8, .3, 2200), .34, base=55)
    p.beat("fire", "X..x ..x. x.x. ..xo", lambda v: taiko(v, 74), .62, -.1, .2); p.beat("fire", ".... x... .... x.oo", snare, .5, .1); p.beat("fire", "..x. x..x ..x. xx.x", lambda v: tom(128, v), .45, .45); p.beat("fire", "x.x. x.x. x.x. x.x.", hat, .42, .5, .04)
    for a, r, ch in each(C):
        for q in (0, .75, 1.5, 2.5, 3.25): p.put("fire", a + q, spiccato(ch[int(q * 4) % 3] + 12, .85), .42, -.3)
        for q, d in ((0, .4), (1.5, .3), (3, .7)): p.put("fire", a + q, brass([n - 12 for n in ch[:3]], d * p.b, .85), .42, wet=.24)
    p.sing("fire", tune("-:2 A4:.5 D5:.5 F5:.5 A5:.5 | " * 7 + "-:4 |" + "D5:2 F5:2 | E5:2 G5:2 | F5:2 A5:2 | D5:4 | D5:2 F5:2 | E5:2 G5:2 | C#5:2 E5:2 | A5:4"), lambda n, d: brass([n], d, .8), .4, .25, .26)
    return [p, countdown("jungla", 62, lambda n, d: marimba(n + 12, .8), lambda v: conga(200 + 90 * v, v), lambda v: taiko(v, 80)), podium("jungla", 62, panflute_brass, lambda n, d: brass(n, d, .95), lambda p, a, v: (p.put("win", a, taiko(v, 72), .6), [p.put("win", a + i * .12, conga(210 + 60 * (i % 2), .8), .4, .4) for i in range(1, 4)]), marimba)]
def panflute_brass(n, d, v=1.): a, b = wide(panflute(n + 12, d)), brass([n], d, .85) * .7; k = min(len(a), len(b)); return a[:k] + b[:k]

def desierto():
    """Aurum's home: a gallop, a wire guitar and a lone whistle. A king without a kingdom rides in."""
    p = Piece("desierto", 132); p.ir = 2.9; C = "E E F E Am G F E Am Am G G F F E E"
    p.beat("base", "x.xx x.xx x.xx x.xx", lambda v: tom(96, v * .75), .42, -.2, .1); p.beat("base", "x... .... x... ....", lambda v: kick(v, 50, .3), .62); p.beat("base", ".... x... .... x...", lambda v: snare(v * .6, 170, 1.2), .4); p.beat("base", "o.x. o.x. o.x. o.x.", shaker, .7, .5, .05); p.beat("base", "..x. .... ..x. ...x", lambda v: wood(2350, v), .34, .6, .3)
    for a, r, ch in each(C):
        for q, n in ((0, r), (1, r + 7), (2, r), (2.75, r), (3, r + 7), (3.5, r + 5 if a % 8 else r + 4)): p.put("base", a + q, bass(n, .5 * p.b), .6)
        for i in range(8): p.put("base", a + i / 2, acoustic((ch[0], ch[2], ch[1] + 12, ch[2], ch[0] + 12, ch[2], ch[1] + 12, ch[2])[i] - 12, .5, .9 if i % 4 == 0 else .62), .44, .4)
        for q in (.5, 1.5, 2.5, 3.5): [p.put("full", a + q + i * .018, acoustic(n, .16, .8), .3, -.5) for i, n in enumerate(ch)]
    M = tune("-:1 B4:.5 E5:.5 G#5:1 B5:1 | A5:.5 G#5:.5 F5:.5 G#5:.5 E5:2 | -:1 C5:.5 F5:.5 A5:1 C6:1 | B5:.5 A5:.5 G#5:.5 F5:.5 E5:2 | E5:1.5 A5:.5 C6:1.5 B5:.5 | B5:.5 A5:.5 G5:1 D5:1 G5:1 | A5:.75 G5:.25 F5:1 C5:1 F5:1 | G#5:.5 F5:.5 E5:3"
             "| A5:1 E6:2 D6:.5 C6:.5 | D6:.5 C6:.5 A5:3 | G5:1 D6:2 C6:.5 B5:.5 | C6:.5 B5:.5 G5:3 | F5:1 C6:1.5 B5:.5 A5:1 | A5:.5 G#5:.5 A5:.5 C6:.5 B5:1 A5:1 | G#5:1 B5:1 E6:2 | D6:.33 C6:.33 B5:.34 A5:.5 G#5:.5 E5:2")
    p.sing("full", M, whistle, .74, .1, .5, up=12); p.sing("full", M, twang, .5, -.28, .3, up=-12)
    progression(p, "full", C, lambda n, d: strings(n, d, .8, .5, 2000), .3, base=52)
    p.beat("fire", "X..x x..x X.x. xxxx", lambda v: taiko(v, 66), .56, 0, .24); p.beat("fire", ".... X... .... X..x", snare, .62, 0, .22); p.beat("fire", "x... .... .... ....", crash, .3, .3, bars=(0, 8)); p.beat("fire", "x.o. x.o. x.o. x.o.", hat, .42, -.4, .04)
    for a, r, ch in each(C):
        for q, d in ((0, 1.2), (1.5, .3), (2, .3), (2.5, .3), (3, .8)): p.put("fire", a + q, brass([ch[0], ch[1], ch[2]], d * p.b, .92), .42, wet=.3)
        for i in range(16): p.put("fire", a + i / 4, spiccato(ch[(0, 1, 2, 1)[i % 4]] + (12 if i % 8 > 3 else 0), .8 if i % 4 == 0 else .55), .3, .35)
    p.sing("fire", tune("E4:3 F4:1 | G#4:4 | F4:3 E4:1 | E4:4 | A4:3 C5:1 | B4:4 | A4:3 F4:1 | E4:4 | A4:4 | C5:4 | B4:4 | D5:4 | C5:4 | A4:4 | G#4:4 | B4:2 E5:2"), lambda n, d: choir([n, n + 12], d, 1., "a", .12), .8, wet=.5)
    return [p, countdown("desierto", 64, lambda n, d: twang(n, 1.), lambda v: snare(v * .7, 170), lambda v: taiko(v, 70)), podium("desierto", 64, lambda n, d: brass([n, n + 12], d, .95), lambda n, d: brass(n, d, .9), lambda p, a, v: (p.put("win", a, taiko(v, 66), .6), [p.put("win", a + i * .016, acoustic(n, 1.2, 1.), .3, .3) for i, n in enumerate((52, 59, 64, 68, 71, 76))]), lambda n, d: twang(n, d))]

def glaciar():
    """Frost's home: small bells, a sleigh and strings that skate. Cold, clean, never sad."""
    p = Piece("glaciar", 126, wet=.24); p.mix = dict(full=1.5); p.ir = 3.4; p.dark = 7500; C = "Am F C G Am F C E F G Em Am Dm F E E"
    p.beat("base", "x.o. x.o. x.o. x.o.", sleigh, .6, .3, .12); p.beat("base", "x... ..x. x... ....", lambda v: kick(v, 48, .25), .58); p.beat("base", ".... x... .... x...", clap, .3, .1); p.beat("base", "..'. ..o. ..'. ..o'", hat, .4, -.4, .05)
    for a, r, ch in each(C):
        up = [ch[0], ch[1], ch[2], ch[0] + 12, ch[1] + 12, ch[0] + 12, ch[2], ch[1]]
        for i in range(16): p.put("base", a + i / 4, celesta(up[i % 8] + 12, .9, (.9, .5, .66, .5)[i % 4]), .4, -.5 + (i % 8) / 7, .3)
        for q, n, d in ((0, r, 1.4), (1.5, r, .4), (2, r + 7, .9), (3, r + 12, .45), (3.5, r + 7, .45)): p.put("base", a + q, bass(n, d * p.b), .55)
        for i in range(8): p.put("full", a + i / 2, spiccato(ch[(0, 1, 2, 1, 0, 2, 1, 2)[i]], .85 if i % 2 == 0 else .55), .42, .3)
    M = tune("E5:1.5 D5:.5 C5:1 A4:1 | C5:1.5 D5:.5 F5:2 | E5:1.5 F5:.5 G5:1 C6:1 | B5:2 G5:1 D5:1 | E5:1.5 D5:.5 C5:1 E5:1 | A5:2 F5:1 C5:1 | G5:1.5 E5:.5 C5:1 G5:1 | G#5:3 B5:1"
             "| C6:1.5 A5:.5 F5:1 A5:1 | B5:1.5 G5:.5 D5:1 G5:1 | G5:1.5 E5:.5 B4:1 E5:1 | A5:3 B5:1 | D6:1.5 C6:.5 A5:1 F5:1 | A5:1.5 C6:.5 F6:2 | E6:2 D6:1 B5:1 | G#5:1 B5:1 E5:2")
    p.sing("full", M, lambda n, d: strings([n, n - 12], d, 1.05, .07, 5200), .62, -.1, .36); p.sing("full", M, lambda n, d: celesta(n + 12, d + .8), .34, .35, .4)
    progression(p, "full", C, lambda n, d: choir(n[:3], d, .8, "u", .5), .6, base=57, wet=.55)
    p.beat("fire", "X... x..x ..x. x...", lambda v: taiko(v, 70), .52, 0, .25); p.beat("fire", ".... X... .... X.oo", snare, .5, 0, .24); p.beat("fire", "x.xx x.xx x.xx x.xx", hat, .4, .4, .05)
    for a, r, ch in each(C):
        for i in range(16): p.put("fire", a + i / 4, spiccato(ch[(0, 2, 1, 2)[i % 4]] + 12, .9 if i % 4 == 0 else .6), .32, -.35)
        for q, d in ((0, 1.6), (2.5, .3), (3, .8)): p.put("fire", a + q, brass([n - 12 for n in ch], d * p.b, .8), .42, wet=.32)
    p.sing("fire", tune("A4:4 | A4:4 | G4:4 | G4:2 B4:2 | A4:4 | C5:4 | C5:4 | B4:4 | A4:4 | B4:4 | B4:4 | C5:4 | D5:4 | F5:4 | E5:4 | E5:4"), lambda n, d: brass([n], d, .85, .12), .42, .2, .36)
    return [p, countdown("glaciar", 57, lambda n, d: celesta(n + 24, 1.4), lambda v: taiko(v * .8, 90), lambda v: taiko(v, 72)), podium("glaciar", 60, lambda n, d: brass([n], d, .9), lambda n, d: brass(n, d, .85), lambda p, a, v: (p.put("win", a, taiko(v, 70), .6), [p.put("win", a + i * .1, sleigh(1.), .5, .3) for i in range(4)]), lambda n, d: celesta(n + 12, d))]

def magma():
    """Blaze's home: iron, low strings of steel and a choir from under the ground."""
    p = Piece("magma", 142); p.mix = dict(base=.85, full=1.15); p.ir = 2.2; C = "D5 D5 Eb5 D5 D5 F5 Eb5 C5 D5 D5 Bb5 C5 D5 F5 Eb5 A5"
    riff = {"D5": (38, 38, 50, 38, 39, 38, 41, 39), "Eb5": (39, 39, 51, 39, 41, 39, 43, 41), "F5": (41, 41, 53, 41, 43, 41, 46, 43), "C5": (36, 36, 48, 36, 38, 36, 41, 38), "Bb5": (34, 34, 46, 34, 36, 34, 41, 38), "A5": (33, 33, 45, 33, 34, 33, 37, 40)}
    p.beat("base", "X... ..x. x... ..xx", lambda v: kick(v, 46, .5), .66); p.beat("base", "x..o x..o x.o. x.oo", lambda v: tom(82, v), .5, -.25, .14); p.beat("base", ".... X... .... X...", lambda v: snare(v * .85, 160, .8), .5, 0, .16); p.beat("base", "..x. ..x. ..x. ..x.", hat, .42, .45, .04); p.beat("base", ".... .... .... ..x.", anvil, .3, .55, .4)
    for i, name in enumerate(C.split()):
        a = i * 4
        for j, n in enumerate(riff[name]): p.put("base", a + j / 2, growl(n, .44 * p.b, 1. if j in (0, 3, 6) else .7), .55)
        for j, n in enumerate(riff[name]): p.put("full", a + j / 2, power([n + 12, n + 19] if j in (0, 3, 6) else [n + 12], (.46 if j in (0, 3, 6) else .2) * p.b, .8, 11), .44, -.5); p.put("full", a + j / 2, power([n + 12, n + 19] if j in (0, 3, 6) else [n + 12], (.44 if j in (0, 3, 6) else .2) * p.b, .8, 8, 3600), .44, .5)
    M = tune("D4:1.5 A4:.5 D5:2 | C5:.5 Bb4:.5 A4:3 | Bb4:1.5 G4:.5 Eb5:2 | D5:.5 C5:.5 D5:3 | D4:1.5 A4:.5 D5:1.5 E5:.5 | F5:2 C5:1 A4:1 | G4:1 Bb4:1 Eb5:1.5 D5:.5 | C5:2 G4:2"
             "| D5:1.5 E5:.5 F5:2 | E5:.5 D5:.5 A4:3 | F5:1.5 D5:.5 Bb4:2 | E5:1.5 C5:.5 G5:2 | A5:2 F5:1 D5:1 | C5:1 F5:1 A5:2 | G5:1.5 Eb5:.5 Bb4:1 G5:1 | E5:1 C#5:1 A4:2")
    p.sing("full", M, lambda n, d: brass([n, n - 12], d, 1.0, .045), .56, 0, .3)
    p.beat("fire", "X.xx x.X. X.xx x.xX", lambda v: taiko(v, 58), .62, .15, .24); p.beat("fire", "X... .... .... ....", lambda v: boom(1.8, 34, v), .5, bars=range(0, 16, 2)); p.beat("fire", "x... x... x... x...", anvil, .26, -.55, .3); p.beat("fire", "x... .... .... ....", crash, .34, .3, bars=(0, 4, 8, 12)); p.beat("fire", ".... X... .... X.xx", snare, .52)
    for i, name in enumerate(C.split()):
        r, ch = chord(name, 50); p.put("fire", i * 4, choir([r, r + 7, r + 12, r + 15 if name[0] == "D" else r + 16], 3.6 * p.b, 1.2, "a", .06), .95, wet=.45)
        for j in range(16): p.put("fire", i * 4 + j / 4, spiccato(r + (12, 12, 19, 12, 24, 12, 19, 12)[j % 8], .95 if j % 4 == 0 else .65), .34, (-.4, .4)[j % 2])
    return [p, countdown("magma", 50, lambda n, d: power([n], .5, .7), lambda v: taiko(v, 62), lambda v: taiko(v * 1.1, 56)), podium("magma", 62, lambda n, d: brass([n, n - 12], d, 1.05), lambda n, d: brass(n, d, 1.0), lambda p, a, v: (p.put("win", a, taiko(v, 58), .7), p.put("win", a, power([38, 45, 50], .9, .9), .4), p.put("win", a, anvil(v), .3, .4)), lambda n, d: bell(n, d))]

def grandprix():
    """Bolt's home: a rock band flat out on the main straight."""
    p = Piece("grandprix", 156, wet=.12); p.ir = 1.8; C = "Em C G D Em C G B C D Em G C D B B"
    p.beat("base", "X... ..x. X.x. ....", lambda v: kick(v, 54, .8), .72); p.beat("base", ".... X... .... X..'", snare, .66, 0, .14); p.beat("base", "x.o. x.o. x.o. x.o.", hat, .56, .4, .04); p.beat("base", "x... .... .... ....", crash, .3, .3, bars=(0, 8)); p.beat("base", ".... .... x.xx xxXX", lambda v: tom(150, v), .5, -.2, bars=(7, 15))
    for a, r, ch in each(C):
        for i in range(8): p.put("base", a + i / 2, bass(r + (0, 0, 0, 0, 0, 0, 7, 12)[i], .45 * p.b, 1. if i % 2 == 0 else .8), .66)
        for side, g in ((-.65, 9), (.65, 12)):
            for q, d in ((0, 1.4), (1.5, .45), (2, .9), (3, .45), (3.5, .45)): p.put("full", a + q, power([r + 12, r + 19, r + 24], d * p.b, .85, g), .46, side)
        for i in range(8): p.put("base", a + i / 2, power([r + 12], .2 * p.b, .55, 5, 2600), .3, (-.3, .3)[i % 2])
    M = tune("E5:1.5 G5:.5 B5:1.5 A5:.5 | G5:1 E5:1 C5:1 E5:1 | D5:1.5 G5:.5 B5:1.5 D6:.5 | A5:3 -:1 | E5:1.5 G5:.5 B5:1.5 D6:.5 | E6:1 D6:.5 C6:.5 G5:2 | B5:1.5 A5:.5 G5:1 D5:1 | F#5:2 D#5:1 B4:1"
             "| E6:1.5 D6:.5 C6:1 G5:1 | F#5:.5 A5:.5 D6:2 C6:1 | B5:1.5 G5:.5 E5:1 B5:1 | D6:3 B5:1 | C6:1.5 B5:.5 G5:1 E5:1 | D5:.5 F#5:.5 A5:1 D6:2 | D#6:1.5 B5:.5 F#5:1 B5:1 | F#6:2 D#6:1 B5:1")
    p.sing("full", M, lead, .62, .08, .3)
    p.beat("fire", "x.x. x.x. x.x. x.xx", lambda v: tom(112, v), .46, -.4); p.beat("fire", "X.X. ..X. X.X. ..XX", lambda v: kick(v, 50, .8), .4); p.beat("fire", "x.x. x.x. x.x. x.x.", ride, .5, -.45, .06); p.beat("fire", ".... X... .... X...", clap, .5, 0, .2); p.beat("fire", "x... .... .... ....", crash, .32, -.4, bars=(0, 4, 8, 12))
    for a, r, ch in each(C):
        for i in range(16): p.put("fire", a + i / 4, synth(ch[(0, 1, 2, 1)[i % 4]] + 12, .2 * p.b, .8 if i % 4 == 0 else .55, 4200), .3, .45)
        for q, d in ((0, .4), (1.5, .4), (2.5, .4), (3.5, .4)): p.put("fire", a + q, brass(ch, d * p.b, 1.), .36, wet=.18)
    p.sing("fire", M, lambda n, d: lead(n - 5 if (n - 5) % 12 in (4, 6, 7, 9, 11, 0, 2) else n - 4, d, .8), .4, -.35, .3)
    return [p, countdown("grandprix", 64, lambda n, d: power([n - 12, n - 5], .4, .8), lambda v: snare(v * .8), lambda v: kick(1., 50)), podium("grandprix", 64, lambda n, d: wide(lead(n + 12, d), 0) * 1.1, lambda n, d: wide(power(sorted(n)[:3], d, .9), -.3) + wide(power(sorted(n)[:3], d, .9, 7), .3), lambda p, a, v: (p.put("win", a, kick(1.), .7), p.put("win", a, snare(1.), .6), p.put("win", a, crash(.8), .4, .3)), lambda n, d: synth(n, .5))]

def space():
    """Nova's home: slow stars above a fast engine."""
    p = Piece("space", 120, wet=.26); p.mix = dict(full=1.4); p.ir = 3.8; p.dark = 7000; C = "Am Am F F C C G G Dm Dm F F Am G E E"
    p.beat("base", "x... x... x... x...", lambda v: kick(v, 46, .4), .7); p.beat("base", ".... x... .... x...", clap, .44, 0, .3); p.beat("base", "..x. ..x. ..x. ..xo", hat, .5, .35, .06)
    for a, r, ch in each(C):
        for i in range(8): p.put("base", a + i / 2, growl(r + (0, 0, 12, 0, 0, 12, 0, 7)[i], .4 * p.b, .5 if i % 2 == 0 else .85), .52)
        notes = [ch[0], ch[2], ch[0] + 12, ch[1] + 12, ch[2], ch[0] + 12, ch[1] + 12, ch[2] + 12]
        for i in range(16): p.put("base", a + i / 4, arp(notes[(i * 3) % 8], .2, .9 if i % 4 == 0 else .62, 2200 + 1500 * np.sin(a * .1 + i * .2)), .4, .6 * np.sin(i * 1.1), .4)
        p.put("full", a, pad([n for n in ch] + [ch[0] - 12], 3.9 * p.b, 1., 1900, .25), .5, wet=.5)
    M = tune("E5:3 D5:.5 C5:.5 | D5:1.5 C5:.5 A4:2 | C5:3 A4:.5 C5:.5 | F5:1.5 E5:.5 C5:2 | G5:3 E5:.5 G5:.5 | C6:1.5 B5:.5 G5:2 | B5:3 A5:.5 G5:.5 | D5:2 G5:2 | A5:3 F5:.5 A5:.5 | D6:1.5 C6:.5 A5:2 | C6:3 A5:.5 F5:.5 | A5:2 C6:2 | E6:3 D6:.5 C6:.5 | B5:1.5 D6:.5 G5:2 | G#5:2 B5:2 | E6:2 B5:2")
    p.sing("full", M, lambda n, d: synth(n, d, 1., 3000), .6, 0, .5); p.sing("full", M[::2], lambda n, d: bell(n + 12, 2.5), .22, .4, .7)
    p.beat("fire", "X..x ..x. X..x x.xx", lambda v: tom(90, v), .55, -.2, .3); p.beat("fire", ".... X... .... X..x", snare, .6, 0, .34); p.beat("fire", "x.xx x.xx x.xx x.xx", hat, .44, -.4, .06); p.beat("fire", "x... .... .... ....", crash, .32, .2, bars=(0, 8))
    for a, r, ch in each(C):
        p.put("fire", a, choir([n for n in ch], 3.7 * p.b, 1., "a", .2), .85, wet=.6)
        for i in range(16): p.put("fire", a + i / 4, spiccato(ch[(0, 2, 1, 2)[i % 4]] + 12, .85 if i % 4 == 0 else .55), .3, (.4, -.4)[i % 2])
        for q, d in ((0, 1.3), (1.5, 1.3), (3, .9)): p.put("fire", a + q, brass([r + 12, r + 19], d * p.b, .85), .4, wet=.3)
    return [p, countdown("space", 57, lambda n, d: synth(n, .4), lambda v: tom(140, v), lambda v: kick(1., 46)), podium("space", 60, lambda n, d: synth(n + 12, d, 1.1, 5200), lambda n, d: brass(n, d, .85) * .8, lambda p, a, v: (p.put("win", a, kick(1.), .7), p.put("win", a, clap(1.), .5)), bell)]

def selvaoscura():
    """Shadow's home: hollow logs, a clay flute and something breathing between the trees."""
    p = Piece("selvaoscura", 112, wet=.3); p.mix = dict(full=.74); p.ir = 3.6; p.dark = 3400; C = "Dm Dm Dm Bb Gm Gm A7 A7 Dm F Bb A7 Gm Dm A7 A7"
    p.beat("base", "x..o ..x. .o.. x.o.", lambda v: logdrum(110, v), .62, -.3, .3); p.beat("base", "..x. .x.. x..o ..x.", lambda v: logdrum(165, v), .46, .35, .3); p.beat("base", "x... .... ..x. ....", lambda v: taiko(v * .8, 54), .6, 0, .3); p.beat("base", "..o. ..o. ..o. .oo.", shaker, .7, -.5, .1); p.beat("base", ".... .... .... x...", lambda v: wood(880, v), .4, .6, .6)
    for a, r, ch in each(C):
        for q, n, d in ((0, r, 1.6), (2, r, .7), (2.75, r + 1 if a % 16 == 12 else r + 7, .5), (3.25, r, .6)): p.put("base", a + q, bass(n, d * p.b), .55)
        for i, k in enumerate((0, 2, 1, 2, 0, 1, 2, 1)): p.put("base", a + i / 2, kalimba(ch[k] + (0 if i % 4 else -12), 1.2, .85 if i % 4 == 0 else .55), .42, -.4 + .8 * (i % 3) / 2, .4)
        p.put("base", a, pad([r + 12, r + 19], 3.9 * p.b, .8, 420, .8), .4)
    M = tune("-:1 A4:1 D5:1.5 E5:.5 | F5:1.5 E5:.5 D5:2 | -:1 D5:.5 F5:.5 A5:1.5 G5:.5 | F5:1 D5:1 Bb4:2 | -:1 G4:.5 Bb4:.5 D5:2 | G5:1.5 F5:.5 D5:2 | C#5:1.5 E5:.5 G5:1 Bb5:1 | A5:4 | A5:1.5 F5:.5 D5:2 | C5:1.5 F5:.5 A5:2 | Bb5:1.5 A5:.5 F5:1 D5:1 | E5:2 C#5:2 | D5:1.5 Bb4:.5 G5:2 | F5:1.5 E5:.5 D5:2 | C#5:1 E5:1 A5:1 G5:1 | E5:2 C#5:2")
    p.sing("full", M, ocarina, .9, .12, .6); p.sing("full", M, lambda n, d: strings([n - 12], d, .9, .15, 2400), .42, -.25, .5)
    progression(p, "full", C, lambda n, d: choir(n[:3], d, .9, "o", .5), .72, base=50, wet=.6)
    p.beat("fire", "X..x x.x. X..x x.xx", lambda v: taiko(v, 60), .62, .1, .3); p.beat("fire", "..x. x..x ..x. xxx.", lambda v: tom(104, v), .5, -.45, .25); p.beat("fire", ".... X... .... X...", lambda v: snare(v * .7, 150, .5), .5, 0, .35)
    for a, r, ch in each(C):
        for i in range(8): p.put("fire", a + i / 2, spiccato(r + 12 + (0, 0, 1, 0, 3, 0, 1, -1)[i], .9 if i % 4 == 0 else .7, .3), .5, (-.3, .3)[i % 2], .24)
        p.put("fire", a, brass([r, r + 12], 1.8 * p.b, .9, .08), .5, wet=.34); p.put("fire", a + 2.5, brass([r + 1 if a % 8 else r + 7], 1.2 * p.b, .85), .4, wet=.34)
    return [p, countdown("selvaoscura", 50, lambda n, d: kalimba(n + 12, 1.4), lambda v: logdrum(110 + 80 * v, v), lambda v: taiko(v, 54)), podium("selvaoscura", 62, lambda n, d: brass([n], d, .9), lambda n, d: brass(n, d, .85), lambda p, a, v: (p.put("win", a, taiko(v, 58), .7), [p.put("win", a + i * .12, logdrum(130 + 50 * i, .9), .4, .3) for i in range(3)]), kalimba)]

WORLDS = dict(jungla=jungla, desierto=desierto, glaciar=glaciar, magma=magma, grandprix=grandprix, space=space, selvaoscura=selvaoscura)
if __name__ == "__main__":
    import time
    for name in sys.argv[1:] or WORLDS:
        s = time.time(); I.R = I.R.__class__(np.random.PCG64(11)); pieces = WORLDS[name](); info = finish(pieces, name)
        print(f"{name}  loop {pieces[0].L:.4f} s, {60 / pieces[0].b:.0f} bpm, {time.time() - s:.0f} s"); [print(f"   {k:6s} {a:6.2f} s {b:6.1f} dB | {c}") for k, (a, b, c) in info.items()]
