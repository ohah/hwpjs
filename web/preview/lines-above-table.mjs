import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { tableAnchorHold } from './held-page-table.mjs';
import { keepsTextBelow, tableTop } from './below-host-floating-table-flow.mjs';
import { paragraphLineAdvance, paragraphSpacePixels } from './paragraph-geometry.mjs';
import { paragraphCellOffset } from './paragraph-cell-offset-policy.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { shownRowHeight } from './page-row-extents.mjs';

/**
 * The paragraphs behind a table that floats lower than the text of its own paragraph fill the room
 * above it, as long as their letters end before it begins: 7 of 7 saved places. A marker-only CELL table needs a separate anchor line.
 */
export function withLinesAboveTables(sequence, entries, flows, measure) {
  const turned = new Set(
    flows
      .filter((flow) => flow.page_break === true || flow.column_break === true)
      .map((flow) => flow.paragraph),
  );
  const result = [...sequence];
  for (let at = 0; at < result.length; at++) {
    const entry = entries[result[at].tableIndex];
    if (!entry || !keepsTextBelow(entry) || entry.table.parentTableNode !== null) continue;
    const top = tableTop(entry.table),
      host = entry.table.hostParagraph;
    if (!(top > 0)) continue;
    let first = at;
    while (first > 0 && plain(result[first - 1]) && result[first - 1].paragraph === host) first--;
    if (first === at && measure) {
      const count = placeAboveCellTable(result, at, entry, turned, measure);
      at += count;
      continue;
    }
    const own = result.slice(first, at);
    if (!own.some((row) => row.kind === 'text' && row.height > 0)) continue;
    let used = own.reduce((sum, row) => sum + row.height, 0);
    for (let next = at + 1; next < result.length; next = at + 1) {
      const row = result[next];
      if (
        !plain(row) ||
        row.paragraph === host ||
        turned.has(row.paragraph) ||
        used + shownRowHeight(row) > top
      )
        break;
      // Only the space below a line gives way to the table.
      const height = Math.min(row.height, top - used);
      result.splice(at, 2, height === row.height ? row : { ...row, height }, result[at]);
      used += height;
      at++;
    }
  }
  return result;
}

const plain = (row) =>
  row !== undefined &&
  (row.kind === 'text' || row.kind === 'gap') &&
  row.tableIndex === undefined &&
  row.inlineTableIndices === undefined &&
  !row.sourceObjectAnchor;

// A positive paragraph offset includes the line containing the table mark.
// Keep that paragraph as the origin for the CELL planner. Only move a complete
// plain paragraph that fits above the table without crossing a forced break.
function placeAboveCellTable(rows, at, entry, turned, measure) {
  const { table, host } = entry;
  const top = paragraphCellOffset(table);
  const shape = host?.paragraphShape;
  const next = rows[at + 1];
  if (
    !(top > 0) ||
    !usesDocumentFontMetrics(shape?.spacingFormat) ||
    tableAnchorHold(table) !== false ||
    table.sourceCaption ||
    table.anchorUnit !== 0 ||
    host?.text !== '\ufffc' ||
    host.paragraph !== table.hostParagraph ||
    host.section !== table.section ||
    turned.has(table.hostParagraph) ||
    !plain(next) ||
    next.startUnit !== 0 ||
    next.paragraph <= table.hostParagraph ||
    turned.has(next.paragraph)
  )
    return 0;
  const { height, spacingBasisHeight } = textMeasurement(measure('', host, 0, 'text'));
  const advance =
    paragraphSpacePixels(shape.before) +
    paragraphLineAdvance(shape, height, height, { spacingBasisHeight }) +
    paragraphSpacePixels(shape.after);
  if (!(advance > 0 && advance < top)) return 0;
  let room = top - advance;
  for (let i = at + 1; i < rows.length; i++) {
    const line = rows[i];
    if (
      !plain(line) ||
      line.kind !== 'text' ||
      line.section !== table.section ||
      line.paragraph !== next.paragraph ||
      line.positionedFragments ||
      line.numberPrefix ||
      !line.text ||
      line.text.includes('\ufffc') ||
      !(line.height > 0 && shownRowHeight(line) <= room)
    )
      return 0;
    if (line.lastLine) {
      if (line.height > room) rows[i] = { ...line, height: room };
      const band = rows[at];
      rows[at] = {
        kind: 'gap',
        section: table.section,
        paragraph: table.hostParagraph,
        height: advance,
      };
      rows.splice(i + 1, 0, band);
      return i + 1 - at;
    }
    room -= line.height;
  }
  return 0;
}

function singleInlineLine(entry) {
  const flow = entry?.inlineFlow;
  if (
    !entry?.inline ||
    entry.splitMode !== 'whole' ||
    entry.table.parentTableNode !== null ||
    flow?.state !== 'measured' ||
    flow.rows?.length !== 1 ||
    flow.anchors?.length !== 1
  )
    return null;
  const [anchor] = flow.anchors,
    [line] = flow.rows;
  if (
    line?.kind !== 'text' ||
    anchor?.rowIndex !== 0 ||
    anchor.unit !== entry.table.anchorUnit ||
    anchor.tableNode !== entry.table.tableNode ||
    line.section !== entry.table.section ||
    line.paragraph !== entry.table.hostParagraph ||
    !Number.isFinite(line.height) ||
    !(line.height > 0) ||
    !(anchor.height > 0) ||
    !(anchor.y >= 0)
  )
    return null;
  const ink = Math.max(shownRowHeight(line), anchor.y + anchor.height);
  return ink <= line.height ? { line, ink } : null;
}

// A paragraph can start with a floating table mark and end with a table on
// its line. A second inline table in the next paragraph may still fit above
// the floating one. Its outside margins count even when the text is shorter.
export function fitFollowingInlineTable(sequence, entries, flows) {
  let result = sequence,
    measured = entries;
  let turned;
  for (let i = 1; i + 1 < result.length; i++) {
    const first = result[i - 1].inlineTableIndices;
    if (first?.length !== 1) continue;
    const host = entries[first[0]],
      floating = entries[result[i].tableIndex];
    const index = result[i + 1].tableIndex,
      next = entries[index];
    if (!host?.inline || !next?.inline) continue;
    turned ??= new Set(flows.filter((f) => f.page_break || f.column_break).map((f) => f.paragraph));
    if (
      !floating ||
      !keepsTextBelow(floating) ||
      floating.splitMode !== 'whole' ||
      floating.table.parentTableNode !== null ||
      floating.table.anchorUnit !== 0 ||
      floating.table.section !== host.table.section ||
      floating.table.hostParagraph !== host.table.hostParagraph ||
      next.table.section !== host.table.section ||
      next.table.hostParagraph <= host.table.hostParagraph ||
      next.table.anchorUnit !== 0 ||
      turned.has(next.table.hostParagraph) ||
      next.host?.paragraphShape?.breakSettings?.page_break_before ||
      host.table.anchorUnit !== host.host?.text?.length - 1 ||
      !/^\ufffc *\ufffc$/u.test(host.host?.text) ||
      !/^\ufffc *$/u.test(next.host?.text)
    )
      continue;
    const above = singleInlineLine(host),
      following = singleInlineLine(next);
    if (!above || !following) continue;
    const room = tableTop(floating.table) - above.line.height;
    if (!(following.ink <= room)) continue;
    if (result === sequence) result = [...sequence];
    [result[i], result[i + 1]] = [result[i + 1], result[i]];
    if (following.line.height > room) {
      if (measured === entries) measured = [...entries];
      const line = { ...following.line, height: room };
      measured[index] = { ...next, inlineFlow: { ...next.inlineFlow, rows: [line] } };
    }
    i++;
  }
  return { sequence: result, entries: measured };
}
