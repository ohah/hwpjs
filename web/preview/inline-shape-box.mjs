import { hwpUnitPixels } from './hwp-units.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { rowItemBox } from './row-geometry.mjs';
import { LINE_ASCENT } from './row-baseline.mjs';

/**
 * The place a shape takes in a line of text, with the space around it. A level or upright line is a
 * single unit thick there. Null for a shape beside, behind or in front of the text.
 */
export function inlineShapeBox(source) {
  const { geometry, flow } = source ?? {};
  const margins = flow?.outside_margins;
  if (
    geometry?.treat_as_character !== true ||
    geometry.width_relative !== 4 ||
    geometry.height_relative !== 2 ||
    ![geometry.width, geometry.height].every(
      (value) => Number.isSafeInteger(value) && value >= 0,
    ) ||
    !(geometry.width || geometry.height) ||
    margins?.length !== 4 ||
    !margins.every((value) => Number.isSafeInteger(value) && value >= 0)
  )
    return null;
  const [left, right, top, bottom] = margins.map(hwpUnitPixels);
  const inner = {
    width: hwpUnitPixels(geometry.width || 1),
    height: hwpUnitPixels(geometry.height || 1),
  };
  return {
    left,
    top,
    inner,
    width: inner.width + left + right,
    height: inner.height + top + bottom,
  };
}

// Keep the shape on the text baseline within its own slot. A mixed line can
// already have placed this item at the correct height.
export function inlineShapeBaselineOffset(row, unit, height) {
  return Math.max(0, rowItemBox(row, unit).height - height) * LINE_ASCENT;
}

/** Where the shape itself begins in the laid out line that holds its mark. */
export function placeInlineShape({ section, hostParagraph: paragraph, anchorUnit }, box, rows) {
  const hosts = rows.filter(
    (row) =>
      row.kind === 'text' &&
      row.section === section &&
      row.paragraph === paragraph &&
      row.startUnit <= anchorUnit &&
      anchorUnit < row.endUnit,
  );
  if (hosts.length !== 1) return { state: 'unavailable', error: 'AmbiguousInlineShapeHost' };
  const placed = inlinePictureRowPlacement(
    { picture: { section, paragraph, anchorUnit }, width: box.width, height: box.height },
    hosts[0],
    rows.indexOf(hosts[0]),
  );
  if (placed.state !== 'placed') return placed;
  const { x, y } = placed.rectangle;
  const offset = inlineShapeBaselineOffset(hosts[0], anchorUnit, box.height);
  return {
    ...placed,
    rectangle: { x: x + box.left, y: y + offset + box.top, ...box.inner },
  };
}
