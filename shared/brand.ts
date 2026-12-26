/**
 * The public name, credit and address. THE one place to change them.
 *
 * Everything a person can read takes the name from here: page title, logo, corner
 * mark, finish banner, sign, end card, file names. Two things keep the old word on
 * purpose, because they are keys and not text: the settings a browser has stored
 * (`canicarrera.*`) and the seed prefix in `rng.ts`. Renaming that prefix would
 * change the result of every race ever shared.
 */
export const BRAND = {
  /** As written in a sentence or a title. */
  name: 'Canicarrera',
  /** The logo in two parts: the second one takes the leader's colour. */
  logo: ['CANICA', 'RRERA'],
  /** Start of the name of a downloaded video. */
  file: 'canicarrera',
  credit: 'Rolling Rivals',
  url: 'canicarrera.replit.app',
} as const;
