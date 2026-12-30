import { formatNumber } from './number-format.mjs';
export function automaticNumberSource(paragraph, unit, kind = 'text') {
  if (kind === 'number-prefix') {
    const rows = paragraph?.automaticNumberPrefixes;
    return unit === 0 && rows?.length === 1 ? rows[0].source : null;
  }
  if (kind !== 'text' || paragraph?.text?.[unit] !== '\ufffc') return null;
  const rows = paragraph?.automaticNumbers?.filter((number) => number.unit === unit) ?? [];
  return rows.length === 1 ? rows[0].source : null;
}
const noteReferences = new Set(['note-reference', 'hwp5-note-reference']);
/**
 * The number of a note in the text it belongs to is small and raised, whatever the number in the
 * note itself looks like: with its full size 15 of 69 saved lines break elsewhere, so small 8 do.
 */
export const isNoteReference = (paragraph, unit, kind = 'text') =>
  kind === 'text' &&
  paragraph?.automaticNumbers?.some(
    (number) => number.unit === unit && noteReferences.has(number.kind),
  ) === true;
/** The marks of a line that are drawn as numbers. They are letters of it, not objects. */
export function numberMarks(paragraph, startUnit, endUnit) {
  const marks = paragraph?.automaticNumbers
    ?.map((number) => number.unit)
    .filter((unit) => startUnit <= unit && unit < endUnit);
  return marks?.length ? { numberMarks: marks } : {};
}
/** A HWPX file keeps the number of the page that it was last laid out on. */
export const showsPage = (source) =>
  source?.hwp5PageNumber === true ||
  (source?.values?.type_known === true && source.values.raw?.[1] === 'PAGE');

/** Stored source display, not sequence recomputation. A page number follows its page. */
export function automaticNumberText(paragraph, unit, pageNumber) {
  const source = automaticNumberSource(paragraph, unit);
  if (showsPage(source) && pageNumber !== undefined) {
    if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 0xffffffff) return null;
    // Omitted HWPX autoNumFormat on an inline PAGE uses decimal digits.
    if (source.format === null && source.values?.raw?.[1] === 'PAGE') return String(pageNumber);
    return storedAutomaticNumberText({ ...source, values: { ...source.values, num: pageNumber } });
  }
  return storedAutomaticNumberText(source);
}

export function storedAutomaticNumberText(source) {
  const { values, format } = source ?? {};
  if (
    !values?.type_known ||
    !format?.type_known ||
    !Array.isArray(format.raw) ||
    typeof format.supscript !== 'boolean' ||
    typeof format.raw[2] !== 'string' ||
    typeof format.raw[3] !== 'string'
  )
    return null;
  const text = formatNumber(values.num, format.raw[0], format.raw[1]);
  return text === null ? null : format.raw[2] + text + format.raw[3];
}
