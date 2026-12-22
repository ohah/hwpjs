import { inlineCellOwner, fitsInlineCell, inlineCellBox } from './inline-cell-placement.mjs';
import { inlineCellReference } from './merged-inline-cell.mjs';

// An OLE alternative in a cell belongs to the cell paragraph. The table's
// body anchor is a separate object and must never become the chart anchor.
export function chartPageHost(content, host, flow, ole, grids) {
  const ref = host.tableCell;
  if (!ref) return flow.host === 'body' && flow.top_level === true ? {} : null;
  const owner = inlineCellOwner(content, host, flow);
  if (
    !owner ||
    ole?.source?.transform_identity !== true ||
    ole.source.geometry?.treat_as_character !== true ||
    ole.source.geometry.horizontal_offset !== 0 ||
    ole.source.geometry.vertical_offset !== 0
  )
    return null;
  const cell = inlineCellReference(ref, owner, grids);
  return cell ? { cell } : null;
}

export function fitsChartCell(ref, row, boxes, rect) {
  return fitsInlineCell(inlineCellBox(ref, row, boxes), rect);
}

/** A chart wider than its line shows only the part inside the cell. */
export function chartCellClip(ref, row, boxes, rect) {
  const box = inlineCellBox(ref, row, boxes);
  if (!box) return null;
  const { x, y, width, height } = box;
  return fitsInlineCell(box, rect) ? {} : { clip: { x, y, width, height } };
}
