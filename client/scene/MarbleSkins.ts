/**
 * What each rival is made of. A skin answers one question: at this point of the
 * sphere, what colour, how rough, how raised and how lit is it? No seams, no
 * poles, no seed: a rival looks the same in every race, like a person does.
 */
import { Color } from 'three';
import { stream } from '@shared/rng.ts';
import type { RivalName } from '@shared/cast.ts';

export interface Skin {
  /** Colour (linear), relief 0..1 around .5, roughness 0..1 and light of its own. */
  paint(x: number, y: number, z: number, emblem: number, out: Texel): void;
  metalness: number;
  /** Strength of its own light; 0 needs no light map. */
  glow?: number;
  clearcoat?: number;
  /** Mother of pearl. */
  iridescence?: number;
  bump?: number;
  /** Glass or ice: on High the skin is seen inside, bent by the surface. */
  clear?: boolean;
}
export interface Texel { color: Color; relief: number; rough: number; light: Color }

const smooth = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const hex = (value: number): Color => new Color(value);
const hash = (x: number, y: number, z: number): number => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 1274126177) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
/** Value noise, 0..1. */
function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c);
  const row = (q: number, r: number): number => { const p = hash(i, q, r); return p + (hash(i + 1, q, r) - p) * u; };
  const near = row(j, k) + (row(j + 1, k) - row(j, k)) * v, far = row(j, k + 1) + (row(j + 1, k + 1) - row(j, k + 1)) * v; return near + (far - near) * w;
}
const cloud = (x: number, y: number, z: number, scale: number): number => noise(x * scale + 7, y * scale + 3, z * scale + 11) * .58 + noise(x * scale * 2.1 + 31, y * scale * 2.1, z * scale * 2.1 + 5) * .28 + noise(x * scale * 4.3, y * scale * 4.3 + 17, z * scale * 4.3) * .14;
/** Plates on a sphere: which one, and how far to the crack around it. */
class Plates {
  private readonly at: Float32Array; readonly tone: Float32Array; id = 0; edge = 0;
  constructor(name: string, readonly count: number) {
    const rng = stream(name, 'cosmetic:skin:plates'); this.at = new Float32Array(count * 3); this.tone = new Float32Array(count);
    for (let i = 0; i < count; i++) { const y = 1 - 2 * (i + .5) / count, r = Math.sqrt(1 - y * y), a = i * 2.39996 + rng.range(-.55, .55), dy = rng.range(-.09, .09), l = Math.hypot(r, y + dy); this.at.set([Math.cos(a) * r / l, (y + dy) / l, Math.sin(a) * r / l], i * 3); this.tone[i] = rng.next(); }
  }
  find(x: number, y: number, z: number): void {
    let first = -2, second = -2, id = 0; const p = this.at;
    for (let i = 0; i < this.count; i++) { const d = x * p[i * 3] + y * p[i * 3 + 1] + z * p[i * 3 + 2]; if (d > first) { second = first; first = d; id = i; } else if (d > second) second = d; }
    this.id = id; this.edge = Math.acos(Math.min(1, second)) - Math.acos(Math.min(1, first));
  }
}
/** Bright points of a night sky, brighter in the middle. */
class Stars {
  private readonly at: Float32Array;
  constructor(name: string, private readonly count: number) { const rng = stream(name, 'cosmetic:skin:stars'); this.at = new Float32Array(count * 4); for (let i = 0; i < count; i++) { const y = rng.range(-1, 1), a = rng.range(0, 6.28318), r = Math.sqrt(1 - y * y); this.at.set([Math.cos(a) * r, y, Math.sin(a) * r, rng.range(.016, .036) * (i % 9 ? 1 : 1.9)], i * 4); } }
  light(x: number, y: number, z: number): number { let best = 0; const p = this.at; for (let i = 0; i < this.count; i++) { const d = x * p[i * 4] + y * p[i * 4 + 1] + z * p[i * 4 + 2]; if (d < .995) continue; best = Math.max(best, 1 - Math.sqrt(2 - 2 * d) / p[i * 4 + 3]); } return Math.max(0, best); }
}
const BLACK = hex(0), mixed = new Color();

function blaze(): Skin {
  const plates = new Plates('Blaze', 30), crust = hex(0x2a0705), warm = hex(0x9c1408), fire = hex(0xff4a0c), core = hex(0xffc23c);
  return { metalness: .05, glow: 1.9, clearcoat: .35, bump: 3, paint: (x, y, z, emblem, o) => {
    const n = cloud(x, y, z, 3.1), wobble = (noise(x * 9, y * 9, z * 9) - .5) * .06; plates.find(x + wobble, y - wobble, z + wobble); const wide = .035 + .15 * smooth(.42, .72, n), crack = 1 - smooth(wide * .35, wide, plates.edge), heat = 1 - smooth(wide, wide + .2, plates.edge);
    o.color.copy(crust).lerp(warm, .16 + .62 * heat + .25 * plates.tone[plates.id] * n).lerp(fire, crack); o.light.copy(BLACK).lerp(warm, heat * .22).lerp(fire, crack).lerp(core, crack * smooth(.5, 1, 1 - plates.edge / wide));
    o.relief = .74 - .5 * crack - .12 * heat + .2 * (noise(x * 17, y * 17, z * 17) - .5); o.rough = .78 - .4 * crack; if (emblem) { o.color.lerp(core, emblem); o.light.lerp(mixed.copy(fire).lerp(core, .45), emblem); o.relief += (.6 - o.relief) * emblem; }
  } };
}
function ember(): Skin {
  const paper = hex(0xff7d10), deep = hex(0xb93604), light = hex(0xffbe48), bronze = hex(0x5a2a12), turns = 10;
  return { metalness: .1, glow: .85, clearcoat: .9, bump: 2.2, paint: (x, y, z, emblem, o) => {
    const lat = Math.asin(Math.max(-1, Math.min(1, y))), rib = Math.abs(((lat * turns / Math.PI) % 1 + 1) % 1 - .5) * 2, line = smooth(.86, .97, rib), cap = smooth(.86, .885, Math.abs(y)), flame = 1 - Math.abs(y), n = cloud(x, y, z, 2.4);
    o.color.copy(deep).lerp(paper, .35 + .65 * flame).lerp(light, .3 * n * flame).lerp(bronze, Math.max(line * .7, cap)); o.light.copy(paper).lerp(light, .5 * flame).multiplyScalar((.18 + .6 * flame * flame) * (1 - Math.max(line * .8, cap))); o.relief = .5 + .22 * (1 - rib) - .22 * line + .2 * cap; o.rough = .4 + .2 * n;
    if (emblem) { o.color.lerp(bronze, emblem); o.light.multiplyScalar(1 - emblem); }
  } };
}
function aurum(): Skin {
  const gold = hex(0xd99a22), pale = hex(0xffdf8a), dark = hex(0x6a3f0a), lapis = hex(0x0b2f8c), blue = hex(0x1f57c8);
  return { metalness: .92, clearcoat: .7, bump: 3.2, paint: (x, y, z, emblem, o) => {
    const lat = Math.abs(y), band = smooth(.5, .512, lat) * (1 - smooth(.72, .732, lat)), a = Math.atan2(z, x), stripe = smooth(-.1, .1, Math.sin(a * 16 + .7)), rim = Math.max(1 - smooth(.012, .022, Math.abs(lat - .506)), 1 - smooth(.012, .022, Math.abs(lat - .726))), worn = smooth(.62, .8, cloud(x, y, z, 4.2)), scratch = smooth(.985, 1, Math.abs(Math.sin(x * 31 + y * 17 + 3 * noise(x * 3, y * 3, z * 3)))) * smooth(.45, .7, noise(x * 5, y * 5 + 9, z * 5));
    o.color.copy(gold).lerp(pale, .35 * noise(x * 2.2, y * 2.2, z * 2.2)).lerp(dark, .5 * worn * (1 - band) + .45 * scratch); if (band) o.color.lerp(stripe > .5 ? mixed.copy(lapis).lerp(blue, .4 * worn) : gold, band * (1 - rim)); o.color.lerp(pale, rim * .7); o.relief = .5 + .18 * rim - .1 * band * stripe - .16 * scratch - .06 * worn; o.rough = .22 + .3 * worn + .12 * band; o.light.copy(BLACK);
    if (emblem) { o.color.lerp(lapis, emblem); o.relief -= .3 * emblem; o.rough += (.3 - o.rough) * emblem; }
  } };
}
function bolt(): Skin {
  const yellow = hex(0xffc800), black = hex(0x0d0e12), white = hex(0xfdfcf4);
  return { metalness: .06, clearcoat: 1, bump: .8, paint: (x, y, z, emblem, o) => {
    const axis = .94 * y + .34 * x, s = Math.abs(axis), stripe = smooth(.1, .108, s) * (1 - smooth(.225, .233, s)), front = Math.max(Math.abs(x), Math.abs(z)), disc = smooth(.862, .868, front), ring = smooth(.835, .841, front), cap = smooth(.9, .905, s);
    o.color.copy(yellow).lerp(black, Math.max(stripe, cap)).lerp(black, ring).lerp(white, disc); o.relief = .5; o.rough = .3; o.light.copy(BLACK); if (emblem) o.color.lerp(black, emblem * disc);
  } };
}
function frost(): Skin {
  const plates = new Plates('Frost', 15), deep = hex(0x3f9fe6), pale = hex(0xb9e6ff), white = hex(0xf6fdff), abyss = hex(0x0e5cad);
  return { metalness: .04, clear: true, glow: .3, clearcoat: 1, bump: 1.8, paint: (x, y, z, emblem, o) => {
    plates.find(x, y, z); const n = cloud(x, y, z, 2.6), crack = 1 - smooth(.008, .05, plates.edge), rime = smooth(.5, .72, noise(x * 6 + 4, y * 6, z * 6) * .6 + n * .4), needles = Math.pow(Math.abs(Math.sin(x * 23 + y * 9 + 5 * n) * Math.sin(z * 21 - y * 13)), 7);
    o.color.copy(deep).lerp(abyss, .5 * plates.tone[plates.id]).lerp(pale, .75 * rime + .3 * needles).lerp(white, .85 * crack); o.light.copy(abyss).multiplyScalar(.5 * (1 - rime)).lerp(pale, .4 * crack); o.relief = .5 + .16 * (plates.tone[plates.id] - .5) - .2 * crack + .06 * rime; o.rough = .12 + .45 * rime; if (emblem) { o.color.lerp(white, emblem); o.light.lerp(pale, emblem * .7); o.relief += .16 * emblem; }
  } };
}
function clover(): Skin {
  const deep = hex(0x07451c), green = hex(0x1f9c36), lime = hex(0x9be84a), gold = hex(0xe8bb45), plates = new Plates('Clover', 26);
  return { metalness: .12, clear: true, clearcoat: 1, bump: .7, paint: (x, y, z, emblem, o) => {
    plates.find(x, y, z); const n = cloud(x, y, z, 1.9), vein = Math.pow(.5 + .5 * Math.sin((x * .8 - y * 1.3 + z) * 6 + 5 * n), 5), leaf = smooth(.05, .09, plates.edge), ring = 1 - smooth(.016, .026, Math.abs(Math.abs(y * .97 + x * .2) - .8));
    o.color.copy(deep).lerp(green, .4 + .6 * leaf * (.5 + .5 * plates.tone[plates.id])).lerp(lime, .3 * vein + .16 * leaf * plates.tone[plates.id]).lerp(gold, ring); o.light.copy(BLACK); o.relief = .42 + .14 * leaf + .16 * ring; o.rough = .3 - .1 * vein; if (emblem) { o.color.lerp(lime, emblem); o.relief += .2 * emblem; }
  } };
}
function shadow(): Skin {
  const night = hex(0x08080d), mist = hex(0x35304f), eye = hex(0xffc53a);
  return { metalness: .15, glow: 1.7, clearcoat: .12, bump: 1.6, paint: (x, y, z, emblem, o) => {
    const n = cloud(x, y, z, 2.2), wisp = Math.pow(.5 + .5 * Math.sin(x * 4 + y * 7 + 8 * n), 6) * smooth(.35, .7, noise(x * 2 + 9, y * 2, z * 2));
    o.color.copy(night).lerp(mist, wisp * .85); o.light.copy(mist).multiplyScalar(wisp * .1); o.relief = .5 + .1 * wisp + .08 * (noise(x * 21, y * 21, z * 21) - .5); o.rough = .82 - .25 * wisp; if (emblem) { o.color.lerp(eye, emblem); o.light.lerp(eye, emblem); }
  } };
}
function nova(): Skin {
  const stars = new Stars('Nova', 150), space = hex(0x0a0730), violet = hex(0x5a2bd0), pink = hex(0xff5ac8), cyan = hex(0x46d8ff), white = hex(0xffffff);
  return { metalness: .1, clear: true, glow: 1.15, clearcoat: 1, bump: .7, paint: (x, y, z, emblem, o) => {
    const n = cloud(x, y, z, 1.7), m = cloud(x + 3, y - 2, z + 1, 2.6), arm = Math.pow(1 - Math.min(1, Math.abs(y * .8 + x * .5 + .7 * (n - .5)) * 1.9), 1.6), star = stars.light(x, y, z);
    o.color.copy(space).lerp(violet, arm * .9).lerp(pink, arm * smooth(.5, .7, m) * .9).lerp(cyan, arm * smooth(.5, .7, 1 - m) * .8).lerp(white, star); o.light.copy(o.color).multiplyScalar(.12 + .6 * arm).lerp(white, star); o.relief = .5; o.rough = .22; if (emblem) { o.color.lerp(white, emblem); o.light.lerp(mixed.copy(white).lerp(cyan, .3), emblem * .8); }
  } };
}
function violet(): Skin {
  const plates = new Plates('Violet', 44), deep = hex(0x360a86), mid = hex(0x8c34f0), light = hex(0xe3b8ff);
  return { metalness: .3, glow: .22, clearcoat: 1, bump: 3.4, paint: (x, y, z, emblem, o) => {
    plates.find(x, y, z); const t = plates.tone[plates.id], edge = 1 - smooth(.012, .04, plates.edge); o.color.copy(deep).lerp(mid, smooth(.1, .8, t)).lerp(light, .75 * smooth(.8, 1, t) + .6 * edge); o.light.copy(mid).multiplyScalar(.7 * t); o.relief = .3 + .4 * smooth(0, .26, plates.edge) * (.6 + .4 * t); o.rough = .1 + .18 * t; if (emblem) { o.color.lerp(light, emblem); o.light.lerp(light, .5 * emblem); }
  } };
}
function surge(): Skin {
  const abyss = hex(0x04495e), sea = hex(0x0a9aa6), shallow = hex(0x4fe3d2), foam = hex(0xf4fffd);
  return { metalness: .08, clearcoat: 1, bump: 2.4, paint: (x, y, z, emblem, o) => {
    const a = Math.atan2(z, x), roll = y * 3.2 + .32 * Math.sin(a * 3) + .13 * Math.sin(a * 7 + y * 5), k = ((roll % 1) + 1) % 1, lace = noise(x * 13, y * 13, z * 13), crest = smooth(.72 + .12 * lace, .93, k) * (1 - smooth(.985, 1, k));
    o.color.copy(abyss).lerp(sea, smooth(0, .6, k)).lerp(shallow, smooth(.5, .85, k)).lerp(foam, crest); o.light.copy(BLACK); o.relief = .3 + .42 * k * (1 - smooth(.98, 1, k)); o.rough = .14 + .5 * crest; if (emblem) { o.color.lerp(foam, emblem); o.relief += (.7 - o.relief) * emblem; }
  } };
}
function pinkie(): Skin {
  const pink = hex(0xff4fa3), rose = hex(0xff93c9), cream = hex(0xfff3f8), hot = hex(0xd3126e);
  return { metalness: .02, clearcoat: 1, bump: 1.4, paint: (x, y, z, emblem, o) => {
    const a = Math.atan2(z, x), swirl = Math.sin(a * 5 + Math.asin(Math.max(-1, Math.min(1, y))) * 4.2), white = smooth(-.08, .08, swirl), face = smooth(.852, .862, Math.max(Math.abs(x), Math.abs(z)));
    o.color.copy(pink).lerp(rose, .5 + .5 * Math.sin(a * 10 + y * 9)).lerp(cream, white).lerp(cream, face); o.light.copy(BLACK); o.relief = .5 + .1 * white; o.rough = .24; if (emblem) { o.color.lerp(hot, emblem); o.relief += .16 * emblem; }
  } };
}
function pearl(): Skin {
  const nacre = hex(0xf6efe8), blush = hex(0xffd3d8), mint = hex(0xcfeee4), gold = hex(0xd9a441);
  return { metalness: .22, clearcoat: 1, iridescence: 1, bump: 1.4, paint: (x, y, z, emblem, o) => {
    const n = cloud(x, y, z, 1.5), lap = .5 + .5 * Math.sin((y + .5 * x) * 7 + 6 * n), ring = 1 - smooth(.02, .03, Math.abs(Math.abs(y) - .74)); o.color.copy(nacre).lerp(blush, .55 * smooth(.5, 1, lap)).lerp(mint, .5 * smooth(.5, 1, 1 - lap)).lerp(gold, ring); o.light.copy(BLACK); o.relief = .5 + .2 * ring; o.rough = .2 + .1 * ring; if (emblem) { o.color.lerp(gold, emblem); o.relief += .15 * emblem; }
  } };
}
const MAKE: Record<RivalName, () => Skin> = { Blaze: blaze, Frost: frost, Clover: clover, Shadow: shadow, Bolt: bolt, Violet: violet, Ember: ember, Surge: surge, Pinkie: pinkie, Pearl: pearl, Aurum: aurum, Nova: nova };
const made = new Map<RivalName, Skin>();
export function skinOf(name: RivalName): Skin { let skin = made.get(name); if (!skin) made.set(name, skin = MAKE[name]()); return skin; }
export const texel = (): Texel => ({ color: new Color(), relief: .5, rough: .3, light: new Color() });
