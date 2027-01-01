import { inlinePictureBox } from './inline-picture-box.mjs';
import { automaticNumberSource } from './automatic-number-text.mjs';
import { equationPaintAt } from './equation-render-content.mjs';
import { floatingEquationFrame } from './floating-equation.mjs';
import { picturePositionKey } from './picture-inline.mjs';
import { endMarkHeight } from './paragraph-end-mark.mjs';
import { controlHeight } from './control-line-height.mjs';
import { dutmalAt, dutmalLine } from './dutmal-paint.mjs';
import { compositionAt } from './character-composition-content.mjs';

// Hancom stores a line's baseline at 85% of its height for text, pictures,
// tables and shapes. An equation brings its own ascent.
export const LINE_ASCENT = 0.85;
const EPSILON = 1e-6;

const finite = (value) => Number.isFinite(value) && value >= 0;

/**
 * Give each item of a mixed line the distance from the line's text top at which
 * it shares one baseline. The line height and the page flow stay as measured.
 * `describe(paragraph, unit)` returns { height, ascent?, fixed?, text? } or null for an
 * anchor without advance; `text` is the text size at an object. Fixed items were already placed at the line's top.
 */
export function attachRowBaselines(layout, paragraphs, describe) {
  const owners = new Map(paragraphs.map((p) => [`${p.section}:${p.paragraph}`, p]));
  for (const row of layout.rows) {
    if (row.lineItems !== undefined) delete row.lineItems;
    if (row.kind !== 'text' || !(row.boundaries?.length > 1) || !finite(row.textHeight)) continue;
    const paragraph = owners.get(`${row.section}:${row.paragraph}`);
    if (!paragraph) continue;
    const mark = describe.endMark?.(paragraph, row) ?? 0,
      font = describe.fontAscent?.(paragraph, row) ?? 0;
    if (!mark && !font && !needsItemMeasurement(row, paragraph)) continue;
    const items = [];
    if (row.numberPrefix) {
      const { height } = row.numberPrefix;
      if (finite(height)) items.push({ unit: 'prefix', height, ascent: height * LINE_ASCENT });
    }
    for (const { unit } of row.boundaries.slice(0, -1)) {
      const item = describe(paragraph, unit, row);
      if (!item) continue;
      const ascent = item.ascent ?? item.height * LINE_ASCENT;
      if (!finite(item.height) || !finite(ascent)) {
        items.length = 0;
        break;
      }
      const text = finite(item.text) ? item.text : 0;
      items.push({ unit, height: item.height, ascent, text, fixed: item.fixed === true });
    }
    // The text size where an object stands keeps its place in the line without a letter to show it.
    const baseline = Math.max(
      mark * LINE_ASCENT,
      font,
      ...items.map(({ ascent, text = 0 }) => Math.max(ascent, text * LINE_ASCENT)),
    );
    const limit = Math.max(
      row.textHeight,
      ...items.map(({ height, text = 0 }) => Math.max(height, text)),
    );
    const placed = {};
    let moved = false;
    for (const { unit, height, ascent, fixed } of items) {
      // An item never leaves the measured line, even if ascents and descents
      // of different equations would need a taller one.
      const top = fixed ? 0 : Math.max(0, Math.min(baseline - ascent, limit - height));
      placed[unit] = { top, height };
      if (top > EPSILON) moved = true;
    }
    if (moved) row.lineItems = placed;
  }
  return layout;
}

function needsItemMeasurement(row, paragraph) {
  // The line height already includes the prefix. A matching height can hide smaller text.
  if (row.numberPrefix || row.text.includes('\ufffc')) return true;
  const ranges = paragraph.characterRanges;
  return (
    ranges?.length > 1 &&
    !ranges.some((range) => range.start <= row.startUnit && row.endUnit <= range.end)
  );
}

/** Read the current size of each item from the same projections that paint it. */
export function lineItemDescriber({
  fontAt,
  pictures,
  forms,
  checkBoxes,
  charts,
  drawings = [],
  textlessShapes = new Map(),
}) {
  // A drawing in a header has a place on each of its pages.
  const shapes = Map.groupBy(drawings, (d) =>
    picturePositionKey(d.section, d.hostParagraph, d.anchorUnit),
  );
  const describe = (paragraph, unit, row) => {
    if (row.text[unit - row.startUnit] !== '\ufffc')
      return { height: fontAt.fontHeight(paragraph, unit) };
    const table = [
      row.inlineTableAnchor,
      ...(row.inlineTableAnchors ?? []).map((entry) => entry.anchor),
    ].find((anchor) => anchor?.unit === unit);
    // Its own y counts from the top of the paragraph. The page puts it at the top of the line.
    if (table) return { height: table.height, fixed: true };
    const equation = equationPaintAt(paragraph, unit);
    if (equation) {
      if (floatingEquationFrame(paragraph, equation)) return null;
      const { ascent, descent } = equation.layout.box;
      return { height: ascent + descent, ascent, text: fontAt.fontHeight(paragraph, unit) };
    }
    const ruby = dutmalLine(dutmalAt(paragraph, unit), fontAt.fontHeight(paragraph, unit));
    if (ruby) return { height: ruby.height, ascent: ruby.above + ruby.main * LINE_ASCENT };
    // Letters in a frame take the room of one letter.
    if (compositionAt(paragraph, unit)) return { height: fontAt.fontHeight(paragraph, unit) };
    const key = picturePositionKey(row.section, row.paragraph, unit);
    const item = pictures.get(key) ?? forms.get(key) ?? checkBoxes.get(key) ?? charts.get(key);
    if (item)
      return { height: inlinePictureBox(item).height, text: fontAt.fontHeight(paragraph, unit) };
    const textless = textlessShapes.get(key);
    if (textless)
      return {
        height: textless.height,
        fixed: textless.fixed === true,
        text: fontAt.fontHeight(paragraph, unit),
      };
    // A page or note number is text that the page fills in.
    if (automaticNumberSource(paragraph, unit))
      return { height: fontAt.fontHeight(paragraph, unit) };
    // Shapes keep the frame that the page flow gave them.
    const places = shapes.get(key);
    const shape = (places?.find((d) => d.pageOrdinal === row.pageOrdinal) ?? places?.at(-1))
      ?.rectangle;
    const at = row.boundaries.findIndex((boundary) => boundary.unit === unit);
    const advance = row.boundaries[at + 1]?.x - row.boundaries[at]?.x;
    return shape && advance > 0 && advance + EPSILON >= shape.width
      ? { height: shape.y + shape.height - row.y, fixed: true }
      : null;
  };
  describe.endMark = (paragraph, row) =>
    fontAt.documentMetrics
      ? Math.max(
          endMarkHeight(fontAt.fontHeight, paragraph, row.endUnit),
          controlHeight(fontAt.fontHeight, paragraph, row.startUnit, row.endUnit),
        )
      : 0;
  describe.fontAscent = (paragraph, row) =>
    paragraph.paragraphShape?.fontLineHeight === true
      ? Math.max(
          0,
          ...row.boundaries
            .slice(0, -1)
            .map(({ unit }) => fontAt.fontLine?.(paragraph, unit)?.ascent ?? 0),
        )
      : 0;
  return describe;
}
