import { chartCellClip } from './chart-cell-placement.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { rowTextHeight } from './row-geometry.mjs';
const tolerance = 1e-7;

function inside(outer, [left, right, top, bottom]) {
  return {
    x: outer.x + left,
    y: outer.y + top,
    width: outer.width - left - right,
    height: outer.height - top - bottom,
  };
}

function reservation(chart, row, rectangle) {
  return {
    section: chart.section,
    oleNode: chart.node,
    wrapper: chart.wrapper,
    paragraph: chart.paragraph,
    anchorUnit: chart.anchorUnit,
    pageOrdinal: row.pageOrdinal,
    columnOrdinal: row.columnOrdinal,
    rectangle,
    inline: true,
    paintable: true,
  };
}

// Final measured UTF-16 anchor geometry, shared with inline Canvas placement.
export function reserveInlineChartPages(charts, content, body) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (!Array.isArray(charts) || !Array.isArray(body?.rows))
    return fail('IncompleteInlineChartMeasurement');
  const reservations = [];
  for (const chart of charts) {
    const item = chart?.inlineItem;
    if (!item) return fail('UnsupportedInlineChartPage');
    const competing = [
      ...(content.pictures ?? []),
      ...(content.tables ?? []),
      ...(content.drawings ?? []),
    ];
    if (
      competing.some(
        (other) =>
          other.section === chart.section &&
          (other.hostParagraph ?? other.paragraph) === chart.paragraph &&
          other.anchorUnit === chart.anchorUnit,
      )
    )
      return fail('AmbiguousInlineChartAnchor');
    const hosts = body.rows
      .map((row, index) => ({ row, index }))
      .filter(
        ({ row }) =>
          row.kind === 'text' &&
          row.section === chart.section &&
          row.paragraph === chart.paragraph &&
          row.startUnit <= chart.anchorUnit &&
          row.endUnit > chart.anchorUnit,
      );
    // A header shows its chart on every page. A turned box shows none.
    if (chart.apart) {
      for (const { row, index } of hosts) {
        const placement =
          row.transform === undefined && inlinePictureRowPlacement(item, row, index);
        if (placement && placement.state === 'placed')
          reservations.push(reservation(chart, row, inside(placement.rectangle, item.margins)));
      }
      continue;
    }
    if (hosts.length !== 1) return fail('AmbiguousInlineChartAnchor');
    const { row, index } = hosts[0];
    if (
      row.transform !== undefined ||
      !Number.isSafeInteger(row.pageOrdinal) ||
      row.pageOrdinal < 0
    )
      return fail('UnsupportedInlineChartTransform');
    const placement = inlinePictureRowPlacement(item, row, index);
    if (placement.state !== 'placed') return placement;
    const boundaries = row.boundaries,
      at = boundaries.findIndex((boundary) => boundary.unit === chart.anchorUnit);
    const advance = boundaries[at + 1]?.x - boundaries[at]?.x;
    const textHeight = rowTextHeight(row);
    if (
      !Number.isFinite(advance) ||
      Math.abs(advance - item.width) > tolerance ||
      !Number.isFinite(textHeight) ||
      textHeight < item.height
    )
      return fail('IncompleteInlineChartMeasurement');
    const box = row.referenceBoxes?.column ?? row.referenceBoxes?.page;
    if (
      !box ||
      ![box.x, box.y, box.width, box.height].every(Number.isFinite) ||
      box.width <= 0 ||
      box.height <= 0
    )
      return fail('IncompleteInlineChartMeasurement');
    const r = inside(placement.rectangle, item.margins);
    // A chart that is too large stays where it is. Only a printout refuses it.
    const beyondPage =
      r.x < box.x - tolerance ||
      r.y < box.y - tolerance ||
      r.x + r.width > box.x + box.width + tolerance ||
      r.y + r.height > box.y + box.height + tolerance;
    const cut = chart.cell ? chartCellClip(chart.cell, row, body.boxes, r) : {};
    if (!cut) return fail('InlineChartCellOverflow');
    reservations.push({
      ...(chart.cell ? { tableNode: chart.cell.tableNode, listNode: chart.cell.listNode } : {}),
      ...reservation(chart, row, r),
      ...cut,
      ...(beyondPage ? { overflow: 'InlineChartPageOverflow' } : {}),
      ...(cut.clip ? { overflow: 'InlineChartCellOverflow' } : {}),
    });
  }
  return { state: 'reserved', reservations };
}
