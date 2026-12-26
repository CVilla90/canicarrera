/**
 * The rivals: who they are, where they come from and how they drive.
 *
 * Names, looks and stories are free to change at any time. The driving in `drive`
 * is part of the simulation from version 5 on (6 for the split course): change a
 * number there and shared links of those versions change their result.
 */
import type { PaletteName } from './spec.ts';
import { stream } from './rng.ts';

/** In the order the first races drew them from. Never reorder: old links count on it. */
export const RIVAL_NAMES = ['Blaze', 'Frost', 'Clover', 'Shadow', 'Bolt', 'Violet', 'Ember', 'Surge', 'Pinkie', 'Pearl', 'Aurum', 'Nova'] as const;
export type RivalName = typeof RIVAL_NAMES[number];

/** Slight leanings, all around zero: a rival is known by its manner, never by winning more. */
export interface Drive {
  /** More speed in the first third of the race, paid back in the last. Negative: saves itself and strikes late. */
  early: number;
  /** Better on straights, worse in bends; negative the other way round. */
  straight: number;
  /** Holds one line (negative) or wanders over the road (positive). */
  wander: number;
  /** How soon and how hard it goes for a gap. */
  daring: number;
  /** Harder (positive) or easier to push aside. */
  weight: number;
  /** Swing of its luck: good days and bad days. */
  luck: number;
  /** Evens the field, m/s^2: some manners simply pay better. Fitted over thousands of races. */
  even: number;
}
export interface RivalStory {
  /** The world it comes from, and where it always races at home. */
  home?: PaletteName;
  title: { es: string; en: string };
  story: { es: string; en: string };
  drive: Drive;
}
const drive = (early: number, straight: number, wander: number, daring: number, weight: number, luck: number, even = 0): Drive => ({ early, straight, wander, daring, weight, luck, even });

export const CAST: Record<RivalName, RivalStory> = {
  Blaze: { home: 'magma', title: { es: 'La que sale ardiendo', en: 'First off the line' }, story: { es: 'Nació de la última chispa de un volcán. Sale antes que nadie y casi siempre se apaga antes de la meta. Está aprendiendo a durar.', en: 'Born from the last spark of a volcano. First off the line, and nearly always burnt out before the finish. Learning to last.' }, drive: drive(1, .1, .2, .9, .1, .3, .066) },
  Frost: { home: 'glaciar', title: { es: 'La línea perfecta', en: 'The perfect line' }, story: { es: 'Pasó mil inviernos dentro de un glaciar, pensando en una sola curva. Nunca se enoja. Nunca se equivoca. Casi nunca.', en: 'Spent a thousand winters inside a glacier, thinking about one single bend. Never gets angry. Never gets it wrong. Almost never.' }, drive: drive(0, -.6, -1, -.5, .1, -.7, .02) },
  Clover: { home: 'jungla', title: { es: 'La que «solo tiene suerte»', en: '“Just lucky”' }, story: { es: 'Todos dicen que gana por suerte. Lleva cien carreras entrenando de noche para que alguien diga otra cosa.', en: 'Everyone says it only wins by luck. It has trained at night for a hundred races, waiting for someone to say anything else.' }, drive: drive(-.1, -.2, .1, .1, -.3, 1, -.009) },
  Shadow: { home: 'selvaoscura', title: { es: 'La que viene detrás', en: 'The one behind you' }, story: { es: 'Nadie la vio llegar al bosque. Rueda sin ruido detrás de todos, y espera a que apagues la luz.', en: 'Nobody saw it arrive in the forest. It rolls behind everyone without a sound, and waits for the light to go out.' }, drive: drive(-1, 0, -.5, .7, 0, 0, -.039) },
  Bolt: { home: 'grandprix', title: { es: 'A fondo en la recta', en: 'Flat out on the straight' }, story: { es: 'Campeona de tres circuitos, con número y contrato. Las curvas le parecen una pérdida de tiempo, y se nota.', en: 'Champion of three circuits, with a number and a contract. Thinks bends are a waste of time, and it shows.' }, drive: drive(.2, 1, -.1, .4, 0, -.2, .006) },
  Aurum: { home: 'desierto', title: { es: 'El trono perdido', en: 'The lost throne' }, story: { es: 'Fue la joya de un rey que el desierto se tragó. Perdió el reino, no los modales: a nadie le cede el paso.', en: 'Once the jewel of a king the desert swallowed. It lost the kingdom, not its manners: it gives way to no one.' }, drive: drive(-.2, .2, -.4, -.2, 1, -.3, -.007) },
  Nova: { home: 'space', title: { es: 'La soñadora', en: 'The dreamer' }, story: { es: 'Cayó del cielo mirando para otro lado. Se distrae con todo; cuando no se distrae, no la alcanza ni la luz.', en: 'Fell from the sky while looking the other way. Everything distracts it; when nothing does, not even light can keep up.' }, drive: drive(0, .1, 1, -.1, -.3, .8, -.014) },
  Violet: { title: { es: 'La de mil caras', en: 'A thousand faces' }, story: { es: 'Creció en silencio dentro de una cueva. Cada golpe le talla una cara nueva.', en: 'Grew in silence inside a cave. Every knock cuts it a new face.' }, drive: drive(-.3, -.5, -.1, .2, .4, 0, -.008) },
  Ember: { title: { es: 'La que no se apaga', en: 'The one that stays lit' }, story: { es: 'Hermana menor de Blaze. Arde poco, pero toda la noche.', en: 'Blaze’s younger sibling. Burns low, but all night long.' }, drive: drive(-.5, 0, -.2, 0, 0, -.5, -.022) },
  Surge: { title: { es: 'La que va y viene', en: 'In and out like the tide' }, story: { es: 'Sube y baja como la marea. Nadie sabe en cuál de las dos anda.', en: 'Rises and falls like the tide. Nobody knows which of the two it is on.' }, drive: drive(.1, -.3, .7, .2, .2, .4, .006) },
  Pinkie: { title: { es: 'Dulce, hasta que arranca', en: 'Sweet until the lights go out' }, story: { es: 'Premio de feria que nadie quiso devolver. Sonríe, saluda y se mete por dentro.', en: 'A fairground prize nobody would give back. Smiles, waves, and dives down the inside.' }, drive: drive(.5, -.2, .3, .8, -.4, .1, .026) },
  Pearl: { title: { es: 'La paciencia', en: 'Patience' }, story: { es: 'Tardó años en hacerse, capa por capa. No tiene prisa por ganarte.', en: 'Took years to make, layer by layer. In no hurry to beat you.' }, drive: drive(-.4, .1, -.6, -.6, .3, -.2, -.025) },
};

/** How much each leaning weighs. Part of simulation versions 5 and 6. */
export const DRIVE = {
  /** m/s^2 at the start and, turned round, at the end. */
  early: .16,
  /** m/s^2 on the straightest and the most bent road, measured against the course's own average. */
  straight: .14,
  /** Shares: line that wanders, gap it accepts, distance it looks ahead, mass and luck. */
  wander: .45, daring: .13, reach: .25, weight: .16, luck: .22,
} as const;

/** From version 10 (11 on the split course): the rival of the world always races at home. */
export function castFor(seed: string, world: PaletteName, count: number): RivalName[] {
  const all = drawCast(seed), local = RIVAL_NAMES.find((name) => CAST[name].home === world), at = local ? all.indexOf(local) : -1;
  if (at >= count) { const place = stream(seed, 'cast:home').int(count); [all[place], all[at]] = [all[at], all[place]]; }
  return all.slice(0, count);
}

/** The cast of a race: a draw from all twelve rivals. */
export function drawCast(seed: string): RivalName[] { return stream(seed, 'cosmetic:rolling-rivals:cast').shuffle([...RIVAL_NAMES]); }
