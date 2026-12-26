/**
 * The optional "pick your marble" introduction: off until somebody asks for it.
 *
 * Like the billboard it lives outside RaceSpec. It adds pictures before the
 * countdown and can never change a race. A link that carries `intro=1` shows it
 * to whoever opens it; otherwise the last choice made on this device holds.
 */
const STORAGE_KEY = 'canicarrera.intro';

export function loadIntro(params: URLSearchParams): boolean {
  const asked = params.get('intro');
  if (asked !== null) return asked === '1';
  try { return localStorage.getItem(STORAGE_KEY) === 'true'; } catch { return false; }
}

export function saveIntro(wanted: boolean): void {
  try { localStorage.setItem(STORAGE_KEY, String(wanted)); } catch { /* private mode: the choice lasts for this visit */ }
}

export function writeIntroSearchParam(params: URLSearchParams, wanted: boolean): void {
  if (wanted) params.set('intro', '1'); else params.delete('intro');
}
