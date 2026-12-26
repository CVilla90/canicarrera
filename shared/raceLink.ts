/** Validated generation/link fields; presentation-only music/billboards stay with their owners. */
import { LEGACY_ARCHETYPE_NAMES, isSplitGenerator, type ArchetypeName, type GeneratorVersion, type PaletteName } from './spec.ts';
import type { PublicGenerateOptions, PublicRaceSpec } from './publicRace.ts';
import { ALL_WORLD_NAMES } from './palette.ts';
import { normaliseSeed } from './rng.ts';

export class RaceInputError extends Error {
  constructor(readonly code: 'generator' | 'incompatible' | 'world' | 'track' | 'seed') {
    super(`Invalid race ${code}. Supported generators are 3 to 9; branches require 5 or 9, Circuit requires 4 or 6 to 8.`);
    this.name='RaceInputError';
  }
}

export function validateGenerationFields(input: {generator?:unknown;archetype?:unknown;palette?:unknown}, defaultVersion:GeneratorVersion=3) {
  const generator=input.generator === undefined ? defaultVersion : input.generator;
  if(generator !== 3 && generator !== 4 && generator !== 6 && generator !== 7 && generator !== 8) throw new RaceInputError('generator');
  if(input.palette !== undefined && !ALL_WORLD_NAMES.includes(input.palette as PaletteName)) throw new RaceInputError('world');
  if(input.archetype !== undefined && ![...LEGACY_ARCHETYPE_NAMES,'circuito'].includes(input.archetype as ArchetypeName)) throw new RaceInputError('track');
  if(generator === 3 && input.archetype === 'circuito') throw new RaceInputError('incompatible');
  return {generator:generator as GeneratorVersion,archetype:input.archetype as ArchetypeName|undefined,palette:input.palette as PaletteName|undefined};
}

/** Unseeded creation is v8; unversioned seeded requests reconstruct pre-plan v3. */
export function raceRequestFields(input: {seed?:unknown;generator?:unknown;archetype?:unknown;palette?:unknown}):PublicGenerateOptions & {seed:string|undefined} {
  if(input.seed !== undefined && typeof input.seed !== 'string') throw new RaceInputError('seed');
  const seed=typeof input.seed === 'string' && input.seed.trim() ? normaliseSeed(input.seed) : undefined;
  if(input.archetype==='bifurcacion') {
    // A seed without a version is an old request, like everywhere else.
    const generator=input.generator===undefined?(seed?5:9):input.generator;
    if(!isSplitGenerator(generator))throw new RaceInputError('incompatible');
    if(input.palette!==undefined&&!ALL_WORLD_NAMES.includes(input.palette as PaletteName))throw new RaceInputError('world');
    return {seed,generator,archetype:'bifurcacion',palette:input.palette as PaletteName|undefined};
  }
  return {seed,...validateGenerationFields(input,seed ? 3 : 8)};
}

export function readRaceLink(params: URLSearchParams) {
  const raw=params.get('g');
  if(raw !== null && raw !== '3' && raw !== '4' && raw !== '5' && raw !== '6' && raw !== '7' && raw !== '8' && raw !== '9') throw new RaceInputError('generator');
  return raceRequestFields({
    seed:params.get('c') ?? undefined,
    generator:raw === null ? undefined : Number(raw),
    palette:params.get('world') ?? undefined,
    archetype:params.get('track') ?? undefined,
  });
}

export function writeRaceLink(params: URLSearchParams, spec:PublicRaceSpec): void {
  params.set('c',spec.seed); params.set('g',String(spec.generator));
  params.set('world',spec.palette); params.set('track',spec.archetype); params.delete('r');
}
