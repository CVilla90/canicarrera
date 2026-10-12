/**
 * User-authored trackside billboard presentation.
 *
 * This deliberately lives outside RaceSpec: it changes pixels, never physics,
 * curation, timing, or the winner. The normalisers are DOM-free so URLs and UI
 * input pass through the same defensive boundary.
 */
export const BILLBOARD_TEXT_MAX_LENGTH = 32;

export const DEFAULT_BILLBOARD = {
  text: 'Rolling Rivals',
  frameColor: '#ffc53d',
  boardColor: '#05090b',
  fontColor: '#ffc53d',
} as const;

export interface BillboardConfig {
  text: string;
  frameColor: string;
  boardColor: string;
  fontColor: string;
}

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

export function limitBillboardText(value: string): string {
  return Array.from(value).slice(0, BILLBOARD_TEXT_MAX_LENGTH).join('');
}

function normaliseText(value: string): string {
  return limitBillboardText(value.trim().replace(/\s+/g, ' '));
}

function normaliseColor(value: string | undefined, fallback: string): string {
  return value && HEX_COLOR.test(value) ? value.toLowerCase() : fallback;
}

export function normaliseBillboard(
  value: Partial<BillboardConfig> | null | undefined,
): BillboardConfig | null {
  if (!value) return null;
  const text = normaliseText(value.text ?? '');
  if (!text) return null;
  return {
    text,
    frameColor: normaliseColor(value.frameColor, DEFAULT_BILLBOARD.frameColor),
    boardColor: normaliseColor(value.boardColor, DEFAULT_BILLBOARD.boardColor),
    fontColor: normaliseColor(value.fontColor, DEFAULT_BILLBOARD.fontColor),
  };
}

export function billboardFromSearchParams(params: URLSearchParams): BillboardConfig | null {
  const text = params.get('billboard');
  if (text === null) return null;
  return normaliseBillboard({
    text,
    frameColor: params.get('billboardFrame') ?? undefined,
    boardColor: params.get('billboardBoard') ?? undefined,
    fontColor: params.get('billboardFont') ?? undefined,
  });
}

export function writeBillboardSearchParams(
  params: URLSearchParams,
  billboard: BillboardConfig | null,
): void {
  if (!billboard) {
    params.delete('billboard');
    params.delete('billboardFrame');
    params.delete('billboardBoard');
    params.delete('billboardFont');
    return;
  }
  params.set('billboard', billboard.text);
  params.set('billboardFrame', billboard.frameColor);
  params.set('billboardBoard', billboard.boardColor);
  params.set('billboardFont', billboard.fontColor);
}
