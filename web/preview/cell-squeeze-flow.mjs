import { layoutContent } from './layout.mjs';
import { squeezeCaptionRow } from './caption-squeeze-row.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlinePictureIndex } from './picture-inline.mjs';
import { boundaryGlyphWidth, textBoundaryExtent } from './text-line-width.mjs';

// Only the current complete cell line can supply a size suggestion. The
// source selector and the native writer still check the insert separately.
export function cellEndPictureSpace(layout, caret) {
  const { selector, unit, expected_text: text } = caret;
  if (!selector?.paragraph || !text || unit !== text.length || !layout?.rows) return;
  const rows = layout.rows.filter(
    (row) => row.section === selector.section && row.paragraph === selector.paragraph - 1,
  );
  const [row] = rows;
  if (
    rows.length !== 1 ||
    row.kind !== 'text' ||
    row.text !== text ||
    row.startUnit !== 0 ||
    row.endUnit !== unit ||
    row.pageClip ||
    row.transform ||
    !Number.isInteger(row.tableNode) ||
    !Number.isInteger(row.listNode) ||
    !Number.isFinite(row.width) ||
    row.width <= 0
  )
    return;
  const extent = textBoundaryExtent(row.boundaries);
  if (!extent || row.boundaries.length < 2) return;
  let widest = 0;
  for (let i = 1; i < row.boundaries.length; i++)
    widest = Math.max(widest, boundaryGlyphWidth(row.boundaries[i - 1], row.boundaries[i]));
  // Keep a positive advance before the final glyph when spacing is tightened.
  const maximum = Math.ceil((row.width - widest) / hwpUnitPixels(1)) - 1;
  const remaining = Math.floor((row.width - extent.right) / hwpUnitPixels(1));
  return Object.freeze({
    tableNode: row.tableNode,
    listNode: row.listNode,
    maximum,
    suggested: remaining > 0 ? Math.min(remaining, maximum) : Math.floor(maximum / 2),
  });
}

// Keep the suffix at its measured width. Moving every boundary together
// would allow a fixed-width image to cover the last glyph.
function withPicture(row, item) {
  const end = row.boundaries.at(-1);
  const start = row.boundaries.at(-2);
  const available = row.width - item.width;
  if (
    start?.unit !== item.picture.anchorUnit ||
    end.unit !== start.unit + 1 ||
    Math.abs(end.x - start.x - item.width) > 1e-7 ||
    available < 0
  )
    return null;
  if (start.unit === 0) return row;
  const prefix = squeezeCaptionRow({
    ...row,
    width: available,
    boundaries: row.boundaries.slice(0, -1),
  });
  if (!prefix) return null;
  const extent = textBoundaryExtent(prefix.boundaries);
  if (!extent || extent.right > available + 1e-7) return null;
  const boundaries = prefix.boundaries.slice();
  const last = boundaries.at(-1);
  if (extent.right > last.x) {
    // The last glyph can have an advance smaller than its ink width.
    boundaries[boundaries.length - 1] = { ...last, x: extent.right };
  }
  return { ...row, boundaries: [...boundaries, { ...end, x: extent.right + item.width }] };
}

/** Plain source cells share the existing glyph-preserving spacing projection. */
export function measureCellSqueezeFlow(
  paragraphs,
  width,
  measure,
  maxRows,
  compactLines,
  pictures = [],
) {
  let item;
  if (pictures.length) {
    const [p] = paragraphs;
    const [pic] = pictures;
    if (
      pictures.length !== 1 ||
      paragraphs.length !== 1 ||
      p.paragraphShape?.spacingFormat !== 'hwpx' ||
      !/^[^\t\r\n\ufffc]*\ufffc$/u.test(p.text) ||
      pic.anchorUnit !== p.text.length - 1 ||
      pic.caption ||
      pic.captionPartial
    )
      return null;
    [item] = inlinePictureIndex({ paragraphs, pictures }).values();
    if (!item) return null;
  } else if (paragraphs.some((p) => /[\t\ufffc]/u.test(p.text))) return null;
  const flow = layoutContent({ paragraphs, limited: false }, width, measure, maxRows, {
    documentBody: true,
    compactLines,
    includeTerminalAfter: false,
    noWrap: true,
  });
  if (item && (flow.rows.length !== 1 || flow.rows[0].text !== paragraphs[0].text))
    return { state: 'unavailable', error: 'UnsupportedTableCellSqueezeWidth' };
  const rows = flow.rows.map(item ? (row) => withPicture(row, item) : squeezeCaptionRow);
  if (rows.some((row) => row === null))
    return { state: 'unavailable', error: 'UnsupportedTableCellSqueezeWidth' };
  return { ...flow, rows };
}
