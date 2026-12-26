import {
  decodeSourceTableCellSplitCapability,
  sourceTableCellSplitProfile,
} from '../../js/source-table-cell-split-capability.mjs';

/** The engine divides one cell of an HWP table in an edit. This divides several, one by one. */
const several = (editor) =>
  editor.sourceTableCellSplitProfile() === 'single-source-cell-with-spans' &&
  editor.supportsSourceTableCellMerge?.() === true &&
  typeof editor.tableBindings === 'function';

export const hwp5CellSplitProfile = (editor) =>
  several(editor)
    ? sourceTableCellSplitProfile('hwp5Cells').sourceProfile
    : editor.sourceTableCellSplitProfile();

export function hwp5CellSplitCapabilities(editor) {
  const own = editor.sourceTableCellSplitCapabilities();
  return several(editor)
    ? decodeSourceTableCellSplitCapability({
        ...sourceTableCellSplitProfile('hwp5Cells'),
        binding: own.binding,
      })
    : own;
}

/** The cells of a table in the order of the file, which is by rows. */
function cellsOf(editor, { section, tableNode }) {
  const cells = new Map();
  for (const cell of editor.tableBindings(section))
    if (cell.tableNode === tableNode) cells.set(`${cell.row}:${cell.column}`, cell);
  return [...cells.values()].toSorted((a, b) => a.row - b.row || a.column - b.column);
}
const coordinates = 'section tableNode expectedRows expectedColumns top left bottom right'.split(
  ' ',
);
const requestFor = (request, cell, binding) => ({
  section: request.section,
  tableNode: request.tableNode,
  expectedRows: cell.rows,
  expectedColumns: cell.columns,
  top: cell.row,
  left: cell.column,
  bottom: cell.row + cell.rowSpan,
  right: cell.column + cell.columnSpan,
  selectedCells: 1,
  splitRows: request.splitRows,
  splitColumns: request.splitColumns,
  mode: 'each',
  equalizeRows: request.equalizeRows,
  binding,
});

/**
 * Divides the chosen cells, or one that they become first. Undo takes it all back at once:
 * `join(from, to)` links two revisions of the history. A refusal leaves the table as it was.
 */
export function splitHwp5Cells(editor, request, join) {
  if (request.selectedCells === 1 || !several(editor)) return editor.splitSourceTableCells(request);
  let steps = 0;
  const edit = (perform) => {
    const before = editor.historyRevision();
    const outcome = perform();
    if (outcome.application === 'unknown') return outcome;
    if (outcome.error || outcome.cleanupError) throw Error(outcome.error || outcome.cleanupError);
    const after = editor.historyRevision();
    if (after !== before && steps++) join(before, after);
    return null;
  };
  try {
    // Cells that come out of a division stand behind it, so the place of those before it holds.
    let order = cellsOf(editor, request).flatMap((cell, index) =>
      cell.row >= request.top &&
      cell.column >= request.left &&
      cell.row + cell.rowSpan <= request.bottom &&
      cell.column + cell.columnSpan <= request.right
        ? [index]
        : [],
    );
    if (order.length !== request.selectedCells) throw Error('InvalidSourceTableCellBlock');
    let binding = request.binding;
    if (request.mode === 'merge-then-split') {
      const merge = Object.fromEntries(coordinates.map((name) => [name, request[name]]));
      const unknown = edit(() => editor.mergeSourceTableCells({ ...merge, binding }));
      if (unknown) return unknown;
      order = order.slice(0, 1);
      binding = null;
    }
    for (const index of order.reverse()) {
      const cell = cellsOf(editor, request)[index];
      const own = requestFor(request, cell, binding ?? editor.sourceTableCellSplitBinding());
      const unknown = edit(() => editor.splitSourceTableCells(own));
      if (unknown) return unknown;
      binding = null;
    }
  } catch (error) {
    while (steps > 0 && editor.undo()) steps--;
    throw error;
  }
  return steps
    ? { nativeCode: 1, application: 'applied', changed: true }
    : { nativeCode: 2, application: 'unapplied', changed: false };
}
