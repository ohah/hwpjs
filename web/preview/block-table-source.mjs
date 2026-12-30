import { statedHeight } from './stated-table-height.mjs';

// Use the same eligibility test for the table compositor and the owner of picture groups.
export const standsBeside = (table) =>
  table.parentTableNode == null &&
  ([0, 4].includes(table.sourceGeometry?.text_wrap) ||
    table.sourceGeometry?.flow_with_text === false) &&
  table.sourceGeometry.geometry?.treat_as_character === false;

// When an unconfined object becomes a block we would split a single
// cell at its frame height and send an empty tail to the next page.
// Use the intact frame as the minimum. Content still grows the grid.
function fitsFrame(table, source) {
  const { geometry } = source;
  const [cell] = table.cells ?? [];
  return (
    table.rows === 1 &&
    table.columns === 1 &&
    table.cells?.length === 1 &&
    table.pagination?.page_break === 'cell' &&
    source.text_wrap === 1 &&
    source.flow_with_text === false &&
    geometry?.treat_as_character === false &&
    geometry.vertical_offset === 0 &&
    geometry.height > 0 &&
    cell?.height > geometry.height &&
    cell.height < 0x80000000 &&
    statedHeight(table) !== null
  );
}

/**
 * The same table, taking the place of a whole line at its paragraph instead of standing beside
 * the text or at a fixed spot of the page.
 */
export function blockTable(table) {
  const source = table.sourceGeometry,
    anchored = source.vertical_relative === 2 && source.vertical_alignment === 0;
  return {
    ...table,
    ...(anchored && fitsFrame(table, source)
      ? { cells: [{ ...table.cells[0], height: source.geometry.height }] }
      : {}),
    sourceGeometry: {
      ...source,
      text_wrap: 1,
      text_flow: 0,
      flow_with_text: true,
      ...(anchored
        ? {}
        : {
            vertical_relative: 2,
            vertical_alignment: 0,
            geometry: { ...source.geometry, vertical_offset: 0 },
          }),
    },
  };
}
