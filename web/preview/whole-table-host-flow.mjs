import { tableDeferral } from './own-line-below-table.mjs';
import { keepsTextBelow, tableTop } from './below-host-floating-table-flow.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { inlineTableHostAnchors } from './inline-table-host-anchors.mjs';
import { layoutContent } from './layout.mjs';
import { shownRowHeight } from './page-row-extents.mjs';
import { paragraphSpacePixels } from './paragraph-geometry.mjs';
import { textMeasurement } from './text-measurement.mjs';

/**
 * A table that keeps the text above and below it stands at the height it names, wherever in the text
 * its mark is, and the mark does not break the line. The lines that end above the table stay there
 * and the others go on below it: 13 of 13 saved paragraphs with letters before the mark. Null for
 * any other paragraph.
 */
export function measureWholeTableHost(paragraph, entries, width, measure, maxRows, anchors) {
  const [{ table, tableIndex }] = entries,
    unit = table.anchorUnit;
  if (
    entries.length !== 1 ||
    !usesDocumentFontMetrics(paragraph.paragraphShape?.spacingFormat) ||
    !keepsTextBelow({ table }) ||
    table.sourceGeometry.vertical_alignment !== 0 ||
    !/[^\ufffc]/.test(paragraph.text.slice(0, unit))
  )
    return null;
  const { overlays = [], textAnchors = [] } = anchors;
  const place = {
    section: table.section,
    paragraph: table.hostParagraph,
    anchorUnit: unit,
    node: table.tableNode,
  };
  const owned = inlineTableHostAnchors(paragraph, [place], overlays, textAnchors);
  if (owned.state !== 'resolved') return null;
  const zeroWidth = new Set([...owned.zeroWidthUnits, unit]);
  const measured = layoutContent(
    { paragraphs: [paragraph], limited: false },
    width,
    (text, current, at, kind) =>
      kind === 'text' && text !== '' && zeroWidth.has(at)
        ? { width: 0, height: textMeasurement(measure('', paragraph, at, kind)).height }
        : measure(text, paragraph, at, kind),
    maxRows,
    { documentBody: true },
  );
  if (measured.limited || measured.state === 'unavailable') return null;
  const space = paragraphSpacePixels(paragraph.paragraphShape.before),
    top = Math.max(0, tableTop(table) ?? 0);
  const above = [],
    below = [];
  let y = 0;
  for (const row of measured.rows) {
    const marked =
      row.kind === 'text' && row.startUnit <= unit && unit < row.endUnit
        ? { ...row, floatingTableUnits: [unit] }
        : row;
    const lead = row.kind === 'gap' && y === 0 && space > 0;
    if (!below.length && (lead || y + shownRowHeight(row) <= top)) above.push(marked);
    else below.push(marked);
    y += row.height;
  }
  // Only the space below the last line above the table gives way to it.
  const last = above.at(-1);
  if (last?.kind === 'text') {
    const start = above.slice(0, -1).reduce((sum, row) => sum + row.height, 0);
    above[above.length - 1] = { ...last, height: Math.min(last.height, top - start) };
  }
  // A mark after the letters can belong to a line below the table.
  // Keep the intervening text in this column when the whole table must wait.
  const deferral =
    last?.kind === 'text' &&
    table.sourceGeometry.allow_overlap === true &&
    below.some((row) => row.floatingTableUnits?.includes(unit)) &&
    tableDeferral(paragraph, table, measure);
  return {
    state: 'measured',
    ...(deferral && {
      deferral: { ...deferral, restoreSpacing: last.height - above.at(-1).height },
    }),
    sequence: [
      ...above,
      { tableIndex },
      ...below.filter((row) => below[0].kind !== 'gap' || row !== below[0]),
    ],
    rowCount: measured.rows.length,
  };
}
