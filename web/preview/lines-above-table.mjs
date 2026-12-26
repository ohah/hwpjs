import { keepsTextBelow, tableTop } from './below-host-floating-table-flow.mjs';
import { shownRowHeight } from './page-row-extents.mjs';

/**
 * The paragraphs behind a table that floats lower than the text of its own paragraph fill the room
 * above it, as long as their letters end before it begins: 7 of 7 saved places. An own line that
 * shows nothing leaves no such room.
 */
export function withLinesAboveTables(sequence, entries, flows) {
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
