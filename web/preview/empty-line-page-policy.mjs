import { shownRowHeight } from './page-row-extents.mjs';

// A continued table has already advanced into the last column. An empty
// paragraph between that fragment and a forced page break belongs below
// the fragment. Keep its caret without opening a page just for the break.
export function endsContinuedTableColumn(row, flow, previous, page, column, cursor) {
  return (
    flow.column_break === true &&
    flow.page_break === false &&
    flow.empty_line_eligible === true &&
    row.kind === 'text' &&
    row.text === '' &&
    row.startUnit === 0 &&
    row.endUnit === 0 &&
    !row.numberPrefix &&
    !row.sourceObjectAnchor &&
    !row.paragraphSource?.text &&
    !row.positionedFragments &&
    !row.keepNextHeight &&
    !row.tableVerticalSource &&
    column > 0 &&
    column === page.columns.length - 1 &&
    previous?.kind === 'gap' &&
    previous.continuingColumnCell === true &&
    previous.bandOrdinal > 0 &&
    previous.tableIndex !== undefined &&
    previous.section === row.section &&
    previous.pageOrdinal === page.ordinal &&
    previous.columnOrdinal === column &&
    Math.abs(previous.y + previous.height - cursor) < 1e-6 &&
    cursor + row.height <= page.columns[column].y + page.columns[column].height
  );
}

// Empty paragraphs can share the end of a column with a fitting inline
// table. Hide neither a table that actually overflows nor the next column.
function afterColumnTable(context) {
  const row = context.previousRow;
  return (
    (row?.hiddenEmptyLine === true ||
      (row?.kind === 'gap' &&
        row.inlineTableFit &&
        row.tableIndex !== undefined &&
        row.pageFitHeight > 0 &&
        row.pageFitHeight <= row.height)) &&
    followsFittingRow(context)
  );
}

function followsPaperContainedInlineTable(context) {
  const row = context.previousRow,
    paper = context.paper;
  const atomic =
    Number.isSafeInteger(row?.atomicInlineTable) &&
    row.atomicInlineTable >= 0 &&
    row.pageFitHeight === context.bottom - context.top;
  const inline =
    row?.inlineTables?.length === 1 &&
    Number.isSafeInteger(row.inlineTables[0]?.tableNode) &&
    row.inlineTables[0].tableNode >= 0 &&
    row.inlineTables[0].unit === 0 &&
    Number.isFinite(row.pageFitHeight) &&
    row.pageFitHeight > 0 &&
    row.pageFitHeight <= context.bottom - context.top;
  return (
    context.allowAtomicOverflow === true &&
    (atomic || inline) &&
    row.kind === 'text' &&
    row.text === '\ufffc' &&
    row.startUnit === 0 &&
    row.endUnit === 1 &&
    row.pageOrdinal === context.pageOrdinal &&
    row.columnOrdinal === 0 &&
    row.y === context.top &&
    Number.isFinite(row.height) &&
    row.height > row.pageFitHeight &&
    row.y + row.height === context.cursor &&
    context.cursor > context.bottom &&
    Number.isFinite(paper?.y) &&
    Number.isFinite(paper?.height) &&
    paper.height > 0 &&
    context.cursor <= paper.y + paper.height
  );
}

// The last line fits by its letters. The space below it may already run past the page.
const followsFittingRow = ({ previousRow: row, bottom, cursor, pageOrdinal, columnOrdinal = 0 }) =>
  row !== undefined &&
  row.pageOrdinal === pageOrdinal &&
  (row.columnOrdinal ?? 0) === columnOrdinal &&
  Math.abs(row.y + row.height - cursor) < 1e-6 &&
  (row.hiddenEmptyLine === true || row.y + shownRowHeight(row) <= bottom + 1e-6);

export function canHideOverflowEmptyLine(row, flow, setting, context) {
  return (
    setting.hide_first_empty_line === true &&
    flow.empty_line_eligible === true &&
    flow.page_break !== true &&
    flow.column_break !== true &&
    (context.singleColumn || afterColumnTable(context)) &&
    context.hasContent &&
    context.hiddenCount < 2 &&
    context.fits &&
    context.cursor >= context.top &&
    (context.cursor <= context.bottom ||
      followsFittingRow(context) ||
      followsPaperContainedInlineTable(context)) &&
    context.cursor + row.height > context.bottom &&
    row.kind === 'text' &&
    row.text === '' &&
    row.startUnit === 0 &&
    row.endUnit === 0 &&
    row.height > 0 &&
    !row.numberPrefix &&
    !row.sourceObjectAnchor &&
    (row.keepNextHeight ?? 0) === 0 &&
    row.tableNode === undefined &&
    row.splitInlineTableNode === undefined &&
    row.tableVerticalSource === undefined &&
    row.positionedFragments === undefined &&
    row.pageFitHeight === undefined &&
    (row.paragraphSource === undefined || row.paragraphSource.text === '')
  );
}
