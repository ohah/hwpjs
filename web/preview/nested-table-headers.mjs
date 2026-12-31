import { selectRepeatedTableHeader } from './table-repeated-header.mjs';
import { tableCellRowInk } from './table-cell-band.mjs';

const near = 1e-6;

// A table settled inside a single cell will lose its row grid when the
// enclosing table is divided. Keep only the title geometry and its owners.
export function innerTableHeader(entry, projected) {
  const { table, measured } = entry;
  if (
    table.pagination?.repeat_header !== true ||
    table.pagination.page_break !== 'cell' ||
    ![0, 1].includes(table.sourceGeometry?.text_wrap) ||
    projected.boxes.length !== table.cells.length ||
    projected.flowPictures?.length ||
    projected.tableCaptionBounds?.length
  )
    return null;
  const title = selectRepeatedTableHeader(table, measured.grid.rows);
  if (title.state !== 'selected' || title.endRow === table.rows) return null;
  const cells = new Set(title.cells.map((index) => table.cells[index].listNode));
  if (
    cells.size !== title.cells.length ||
    projected.rows.some(
      (row) =>
        cells.has(row.listNode) &&
        (!['text', 'gap'].includes(row.kind) ||
          row.text?.includes('\ufffc') ||
          row.pageClip ||
          row.captionNode !== undefined),
    )
  )
    return null;
  return { tableNode: table.tableNode, height: title.height, cells };
}

// The next line must be the start of a complete row of the same descendant.
// A cell spanning the cut or a cut inside the title cannot replay a full band.
export function nestedHeaderAtCut(item, measured) {
  const inner = measured.flows.get(item.cell.listNode)?.innerTableHeader;
  if (!inner || !Number.isFinite(item.start)) return null;
  const seen = new Set();
  let first,
    body = false;
  for (const line of item.lines) {
    if (line.tableNode !== inner.tableNode) continue;
    if (
      line.pageClip ||
      line.repeatedTableHeader ||
      line.text?.includes('\ufffc') ||
      (line.y < item.start && line.y + line.height > item.start + near)
    )
      return null;
    if (line.kind) continue;
    if (line.y < item.start) {
      if (inner.cells.has(line.listNode)) seen.add(line.listNode);
      else body = true;
    } else {
      if (inner.cells.has(line.listNode)) return null;
      if (line.y === item.start) first ??= line;
    }
  }
  if (!body || !first || seen.size !== inner.cells.size) return null;
  return { ...inner, first: first.listNode };
}

// Inside the first body row being carried, find a common break between
// letters in all columns. The interline space below the letters may straddle it.
export function splitBelowNestedHeader(item, header, limit) {
  const body = item.lines.filter(
    (line) => line.tableNode === header.tableNode && !header.cells.has(line.listNode),
  );
  const text = body.filter((line) => line.kind === 'text').sort((a, b) => b.y - a.y);
  let start = limit - item.insets.bottom;
  for (const line of text) {
    if (line.y < start - near && line.y + tableCellRowInk(line) > start + near) start = line.y;
  }
  if (
    !(start > item.start + near) ||
    !text.some((line) => line.y >= item.start - near && line.y < start - near)
  )
    return null;
  const cells = body.filter(
    (line) => !line.kind && line.y < start - near && line.y + line.height > start + near,
  );
  if (!cells.length || cells.some((box) => box.divides)) return null;
  const owners = new Set(cells.map((box) => box.listNode));
  if (!text.some((line) => line.y >= start - near && owners.has(line.listNode))) return null;
  return { start, cells: new Set(cells), first: cells[0].listNode };
}

// Copy from the canonical page after all physical page and column offsets
// are known. The copies never enter the editable text or the cell index.
export function replayNestedHeaders(measured, projected, maxRows, maxInspections) {
  const rows = [],
    boxes = [];
  const fail = (error) => ({ state: 'unavailable', error });
  let remaining = maxInspections;
  for (const flow of measured.flows.values()) {
    for (const gap of flow.nestedHeaderGaps ?? []) {
      remaining -= projected.rows.length + projected.boxes.length;
      if (remaining < 0) return fail('TablePageProjectionLimit');
      const own = (v) => v.tableNode === gap.tableNode;
      const header = (v) => own(v) && gap.cells.has(v.listNode);
      const cells = projected.boxes.filter(header);
      const matches = projected.boxes.filter(
        (v) => own(v) && v.listNode === gap.first && (!gap.fromSplit || v.continuesBefore),
      );
      if (
        !cells.length ||
        cells.length !== gap.cells.size ||
        new Set(cells.map((cell) => cell.listNode)).size !== cells.length ||
        matches.length !== 1
      )
        return fail('InvalidRepeatedTableHeader');
      const [target] = matches;
      const column = target.referenceBoxes?.column;
      const top = cells.reduce((lo, box) => Math.min(lo, box.y), Infinity);
      const start = target.y - gap.height;
      const dy = start - top;
      const lines = projected.rows.filter(header);
      if (rows.length + lines.length > maxRows) return fail('TablePageProjectionLimit');
      if (
        !column ||
        !(start >= column.y - near) ||
        !(target.y <= column.y + column.height + near) ||
        !Number.isFinite(dy) ||
        !lines.length ||
        projected.boxes.some(
          (v) =>
            own(v) &&
            v.pageOrdinal === target.pageOrdinal &&
            v.y < target.y - near &&
            v.y + v.height > start + near,
        ) ||
        cells.some(
          (v) =>
            v.referenceBoxes?.column?.x !== column.x ||
            v.referenceBoxes.column.width !== column.width,
        ) ||
        ![...cells, ...lines].every(
          (v) =>
            v.section === target.section &&
            v.pageOrdinal === cells[0].pageOrdinal &&
            v.pageOrdinal < target.pageOrdinal &&
            v.columnOrdinal === target.columnOrdinal &&
            !v.pageClip &&
            !v.continuesBefore &&
            !v.continuesAfter &&
            v.y >= top - near &&
            v.y + v.height <= top + gap.height + near,
        )
      )
        return fail('InvalidRepeatedTableHeader');
      const copy = (v) => ({
        ...v,
        y: v.y + dy,
        pageOrdinal: target.pageOrdinal,
        referenceBoxes: target.referenceBoxes,
        repeatedTableHeader: true,
      });
      for (const v of cells) boxes.push(copy(v));
      for (const v of lines) rows.push({ ...copy(v), editable: false, selectable: false });
    }
  }
  return { state: 'placed', rows, boxes };
}
