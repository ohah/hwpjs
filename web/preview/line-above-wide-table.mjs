import { structuralAnchorUnits } from './structural-anchor-units.mjs';
import { validateHwp5PageControlSources } from '../../js/hwp5-page-control-sources.mjs';
import { paragraphLineAdvance, paragraphLineGeometry } from './paragraph-geometry.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// HWPX reports its leading control on the table placement. HWP5 keeps
// the controls as display units. Only a complete prefix of known marks
// can leave a line above a single table. Keep the caret units in place.
export function leadingTableUnit(paragraph) {
  if (paragraph?.afterControlUnit !== undefined) return paragraph.afterControlUnit;
  if (
    paragraph?.paragraphShape?.spacingFormat !== 'hwp5' ||
    paragraph.tableCell ||
    paragraph.drawingText ||
    paragraph.textStartUnit ||
    typeof paragraph.text !== 'string' ||
    paragraph.text.length < 2 ||
    paragraph.text.at(-1) !== '\ufffc'
  )
    return undefined;
  const unit = paragraph.text.length - 1;
  if ((paragraph.structuralAnchors?.length ?? 0) + (paragraph.pageControls?.length ?? 0) !== unit)
    return undefined;
  try {
    const units = structuralAnchorUnits(paragraph);
    const nodes = new Set((paragraph.structuralAnchors ?? []).map((a) => a.control_node));
    let leading = (paragraph.structuralAnchors ?? []).some(
      (a) => a.kind === 'header' || a.kind === 'footer',
    );
    for (const mark of validateHwp5PageControlSources(paragraph.pageControls ?? [])) {
      if (
        mark.section !== paragraph.section ||
        mark.paragraph !== paragraph.paragraph ||
        !Number.isSafeInteger(mark.unit) ||
        mark.unit < 0 ||
        mark.unit >= unit ||
        paragraph.text[mark.unit] !== '\ufffc' ||
        units.has(mark.unit) ||
        nodes.has(mark.control_node)
      )
        return undefined;
      units.add(mark.unit);
      if (mark.kind === 'position' || mark.kind === 'hide') leading = true;
    }
    if (leading && !units.has(unit) && units.size === unit) return unit;
  } catch {
    return undefined;
  }
}

export function tableOuterWidth({ sourceGeometry }) {
  const [left = 0, right = 0] = sourceGeometry.out_margin ?? [];
  return hwpUnitPixels(sourceGeometry.geometry.width + left + right);
}

// The prefix already took the first line. Fit and place the table with the
// same hanging offset without changing the paragraph used by the editor.
export function hostBelowControlLine(host) {
  const shape = host.paragraphShape;
  if (!Number.isInteger(shape?.indent) || shape.indent >= 0) return host;
  return { ...host, paragraphShape: { ...shape, indent: -shape.indent } };
}

/**
 * A table wider than the line stays on it only when nothing stands before it. After a header, a
 * footer, a page number or an object beside the text it goes below, and leaves a line without text:
 * 11 of 11 saved paragraphs, where the 27 with the settings of the section alone keep it.
 */
export function lineAboveWideTable(paragraph, unit, tableWidth, width, measure) {
  if (unit === undefined || leadingTableUnit(paragraph) !== unit) return null;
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
