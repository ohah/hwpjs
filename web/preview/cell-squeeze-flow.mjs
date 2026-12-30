import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { inlinePictureBox } from './inline-picture-box.mjs';
import { trailingCellPictures } from '../../js/picture-cell-members.mjs';
import { layoutContent } from './layout.mjs';
import { squeezeCaptionRow } from './caption-squeeze-row.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlinePictureIndex, picturePositionKey } from './picture-inline.mjs';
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
  const start = trailingCellPictures(text);
  if (start < 0 && text.includes('\ufffc')) return;
  let widest = 0;
  let reserved = 0;
  let pictures = 0;
  for (let i = 1; i < row.boundaries.length; i++) {
    const left = row.boundaries[i - 1];
    const right = row.boundaries[i];
    const width = boundaryGlyphWidth(left, right);
    if (start >= 0 && left.unit >= start) {
      if (
        left.unit !== start + pictures ||
        right.unit !== left.unit + 1 ||
        !(width > 0) ||
        Math.abs(right.x - left.x - width) > 1e-7
      )
        return;
      reserved += width;
      pictures++;
    } else widest = Math.max(widest, width);
  }
  if (start >= 0 && pictures !== text.length - start) return;
  // Existing pictures never participate in glyph spacing. Keep a positive
  // advance before the last glyph if the row has a text prefix.
  // Invert the scale once. Dividing 26 px by the rounded width of one
  // HWPUNIT would otherwise lose one unit when taking the floor.
  const unitsPerPixel = 1 / hwpUnitPixels(1);
  const maximum =
    start === 0
      ? Math.round((row.width - reserved) * unitsPerPixel)
      : Math.ceil((row.width - reserved - widest) * unitsPerPixel) - 1;
  const remaining = Math.floor((row.width - extent.right) * unitsPerPixel);
  return Object.freeze({
    tableNode: row.tableNode,
    listNode: row.listNode,
    maximum,
    suggested: remaining > 0 ? Math.min(remaining, maximum) : Math.floor(maximum / 2),
  });
}

// Keep the suffix at its measured width. Moving every boundary together
// would allow a fixed-width image to cover the last glyph.
function withPictures(row, items) {
  const split = row.boundaries.length - items.length - 1;
  if (split < 0) return null;
  let reserved = 0;
  for (const [i, item] of items.entries()) {
    const start = row.boundaries[split + i];
    const end = row.boundaries[split + i + 1];
    if (
      start.unit !== item.picture.anchorUnit ||
      end.unit !== start.unit + 1 ||
      Math.abs(end.x - start.x - inlinePictureBox(item).width) > 1e-7
    )
      return null;
    reserved += inlinePictureBox(item).width;
  }
  const available = row.width - reserved;
  if (available < -1e-7) return null;
  if (!split) return row;
  const prefix = squeezeCaptionRow({
    ...row,
    width: available,
    boundaries: row.boundaries.slice(0, split + 1),
  });
  if (!prefix) return null;
  const extent = textBoundaryExtent(prefix.boundaries);
  if (!extent || extent.right > available + 1e-7) return null;
  const boundaries = prefix.boundaries.slice();
  const last = boundaries.at(-1);
  // Advance past the last glyph's ink before placing the first picture.
  if (extent.right > last.x) boundaries[split] = { ...last, x: extent.right };
  let x = extent.right;
  for (const [i, item] of items.entries()) {
    x += inlinePictureBox(item).width;
    boundaries.push({ ...row.boundaries[split + i + 1], x });
  }
  return { ...row, boundaries };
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
  let items;
  if (pictures.length) {
    const [p] = paragraphs;
    const first = trailingCellPictures(p?.text);
    if (
      paragraphs.length !== 1 ||
      !usesDocumentFontMetrics(p.paragraphShape?.spacingFormat) ||
      first < 0 ||
      p.text.length - first !== pictures.length
    )
      return null;
    const index = inlinePictureIndex({ paragraphs, pictures });
    items = [];
    for (let i = 0; i < pictures.length; i++) {
      const item = index.get(picturePositionKey(p.section, p.paragraph, first + i));
      if (!item || item.picture.caption || item.picture.captionPartial) return null;
      items.push(item);
    }
  } else {
    for (const p of paragraphs) {
      // A leading column definition has no glyph. Keep its source unit
      // and let the text use the same spacing as a cell without the mark.
      const column = p.structuralAnchors?.[0];
      const start =
        p.text.startsWith('\ufffc') &&
        p.structuralAnchors?.length === 1 &&
        column?.kind === 'column' &&
        column.paragraph === p.paragraph &&
        column.unit === 0
          ? 1
          : 0;
      if (p.text.includes('\t') || p.text.includes('\ufffc', start)) return null;
    }
  }
  const flow = layoutContent({ paragraphs, limited: false }, width, measure, maxRows, {
    documentBody: true,
    compactLines,
    includeTerminalAfter: false,
    noWrap: true,
  });
  if (items && (flow.rows.length !== 1 || flow.rows[0].text !== paragraphs[0].text))
    return { state: 'unavailable', error: 'UnsupportedTableCellSqueezeWidth' };
  const rows = flow.rows.map(items ? (row) => withPictures(row, items) : squeezeCaptionRow);
  if (rows.some((row) => row === null))
    return { state: 'unavailable', error: 'UnsupportedTableCellSqueezeWidth' };
  return { ...flow, rows };
}
