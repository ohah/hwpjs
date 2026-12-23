/** UI 문자열을 반올림 없이 정수 배수로 바꾼다. 단위 선택·허용 범위는 호출자와 기존 validator가 소유한다. */
export function exactParagraphNumber(raw: string, scale: 1 | 100 | 1000): number {
  if (raw.length > 64 || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw)) return Number.NaN;
  const negative = raw.startsWith('-');
  const [whole, fraction = ''] = (negative ? raw.slice(1) : raw).split('.');
  const denominator = 10n ** BigInt(fraction.length);
  const numerator = BigInt((whole || '0') + fraction) * BigInt(scale);
  if (numerator % denominator !== 0n) return Number.NaN;
  const value = Number(numerator / denominator) * (negative ? -1 : 1);
  return Number.isSafeInteger(value) ? value : Number.NaN;
}

/**
 * 문단 값의 단위. 거리는 두 형식 모두 실제 거리(HWPUNIT)의 두 배로 저장되고, 저장값이 홀수면
 * 거리가 아니라 글자 크기에 대한 비율이다(docs/paragraph-measure-units.md).
 */
export type ParagraphMeasure = 'percent' | 'distance';
export function paragraphMeasure(unit: string | null | undefined): ParagraphMeasure | null {
  if (unit === 'percent') return 'percent';
  return unit === 'half-HWPUNIT' || unit === 'character-relative' ? 'distance' : null;
}
/** 창에 적은 %·pt를 저장값으로 바꾼다. */
export const storedParagraphNumber = (raw: string, measure: ParagraphMeasure): number =>
  measure === 'percent' ? exactParagraphNumber(raw, 1) : exactParagraphNumber(raw, 100) * 2;
/** 저장값을 창에 보일 %·pt로 바꾼다. 거리로 나타낼 수 없으면 null이다. */
export const shownParagraphNumber = (value: number, measure: ParagraphMeasure): number | null =>
  measure === 'percent' ? value : value % 2 === 0 ? value / 200 : null;
