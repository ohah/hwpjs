import { supportedInlineCell, fitsInlineCell, inlineCellBox } from './inline-cell-placement.mjs';

// An OLE alternative in a cell is owned by the cell paragraph. The table's
// body anchor is a separate object and must never become the chart anchor.
export function supportedChartHost(content, host, flow, ole) {
  const ref = host.tableCell;
  if (!ref) return flow.host === 'body' && flow.top_level === true;
  return (
    supportedInlineCell(content, host, flow) &&
    ole?.source?.transform_identity === true &&
    ole.source.geometry?.treat_as_character === true &&
    ole.source.geometry.horizontal_offset === 0 &&
    ole.source.geometry.vertical_offset === 0
  );
}

export function fitsChartCell(ref, row, boxes, rect) {
  return fitsInlineCell(inlineCellBox(ref, row, boxes), rect);
}
