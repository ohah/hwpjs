import { paragraphLineAdvance, paragraphLineGeometry } from './paragraph-geometry.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

export function tableOuterWidth({ sourceGeometry }) {
  const [left = 0, right = 0] = sourceGeometry.out_margin ?? [];
  return hwpUnitPixels(sourceGeometry.geometry.width + left + right);
}

/**
 * A table wider than the line stays on it only when nothing stands before it. After a header, a
 * footer, a page number or an object beside the text it goes below, and leaves a line without text:
 * 11 of 11 saved paragraphs, where the 27 with the settings of the section alone keep it.
 */
export function lineAboveWideTable(paragraph, unit, tableWidth, width, measure) {
  if (paragraph?.afterControlUnit === undefined || paragraph.afterControlUnit !== unit) return null;
  // Hancom Office counts the width of a line in whole steps of four units.
  const line = paragraphLineGeometry(paragraph.paragraphShape, width, 0, true).width;
  if (!(tableWidth > hwpUnitPixels(Math.floor((line * 75) / 4 + 1e-6) * 4) + 1e-6)) return null;
  // The leading mark may use a different run from the table. Measure a
  // separate view so that edits and the table retain their own style.
  const id = paragraph.leadingTableControlStyle;
  const prefix =
    unit === 0 && Number.isSafeInteger(id) && id >= 0 && id <= 0xffffffff
      ? { ...paragraph, characterRanges: [{ start: 0, end: 1, charShapeId: id }] }
      : paragraph;
  const { height } = textMeasurement(measure('', prefix, 0, 'text'));
  return {
    kind: 'gap',
    text: '',
    section: paragraph.section,
    paragraph: paragraph.paragraph,
    height: paragraphLineAdvance(paragraph.paragraphShape, height, height),
  };
}
