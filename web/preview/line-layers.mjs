import { placeFloatingPicture } from './picture-placement.mjs';
import { rowLeft, rowTop, rowHeight, TEXT_TOP, TEXT_LEFT } from './row-geometry.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { linePaintPoints } from './line-paint.mjs';
import { decoratedLineBounds } from './decorated-line-bounds.mjs';
import { placeGroupedLine } from './grouped-line-placement.mjs';
import { inlineShapeBox, placeInlineShape } from './inline-shape-box.mjs';
import { eachPageInstance } from './repeated-shapes.mjs';
import { lineShapeSource } from './textless-shape-anchors.mjs';
import { underTextTableOrder } from './cell-object-layer.mjs';

export function previewLineLayers(content, layout, columnWidth) {
  const result = { behind: [], front: [], unavailable: [], height: layout.height };
  for (const [line, view] of eachPageInstance(content.lines ?? [], layout)) {
    const reject = (error) =>
      result.unavailable.push({ section: line.section, lineNode: line.lineNode, error });
    if (!['located', 'reference_located'].includes(line.state) || !line.placement) {
      reject(line.error ?? line.placementError ?? 'MissingLinePlacement');
      continue;
    }
    const paragraph = content.paragraphs.find(
      (p) => p.section === line.section && p.paragraph === line.paragraph,
    );
    const grouped =
      line.groupContext || (content.format === 'hwpx' && line.anchorNode !== line.lineNode);
    const inline = grouped ? null : inlineShapeBox(lineShapeSource(line.placement));
    if (!paragraph || paragraph.clipped || paragraph.text?.[line.anchorUnit] !== '\ufffc') {
      reject('UnsupportedLineHost');
      continue;
    }
    const rows = view.rows
      .map((row, index) => ({ row, index }))
      .filter(
        ({ row }) =>
          row.kind === 'text' && row.section === line.section && row.paragraph === line.paragraph,
      );
    const anchorRow = rows.find(
      ({ row }) => row.startUnit <= line.anchorUnit && line.anchorUnit < row.endUnit,
    );
    if (!anchorRow) {
      reject('MissingLineAnchorRow');
      continue;
    }
    const first = rows[0],
      last = rows.at(-1);
    const boxes = {
      ...layout.referenceBoxes?.[line.section],
      column: { x: TEXT_LEFT, y: 0, width: columnWidth, height: layout.height },
      ...anchorRow.row.referenceBoxes,
      paragraph: {
        x: rowLeft(first.row),
        y: rowTop(first.row, first.index) + TEXT_TOP,
        width: first.row.width,
        height: rowTop(last.row, last.index) + rowHeight(last.row) - rowTop(first.row, first.index),
      },
    };
    // The column of a line in a cell is the cell, which its paragraph fills.
    if (paragraph.tableCell) boxes.column = boxes.paragraph;
    const { geometry, position, flow } = line.placement;
    const zOrder = signedInt32(flow.zOrder);
    // Text goes around this one, and its place is known already.
    const kept = layout.placedLines?.find(
      (item) => item.section === line.section && item.node === line.lineNode,
    );
    if (zOrder === null || (!kept && !grouped && !inline && ![2, 3].includes(flow.textWrap))) {
      reject('UnsupportedLineFlow');
      continue;
    }
    const placed = kept
      ? { state: 'placed', rectangle: kept.rectangle }
      : grouped
        ? placeGroupedLine(line, content.containers, boxes, anchorRow.row)
        : inline
          ? placeInlineShape({ ...line, hostParagraph: line.paragraph }, inline, view.rows)
          : // A level or upright line takes the place of one that is a single unit thick.
            placeFloatingPicture(
              {
                geometry: {
                  ...geometry,
                  width: geometry.width || Number(geometry.height > 0),
                  height: geometry.height || Number(geometry.width > 0),
                },
                position,
                flow,
              },
              boxes,
            );
    if (placed.state !== 'placed') {
      reject(placed.error ?? placed.state);
      continue;
    }
    const flowLayer =
      grouped && !kept ? placed.paintLayer : !inline && flow.textWrap === 2 ? 'behind' : 'front';
    const tableOrder = inline ? underTextTableOrder(anchorRow.row) : null;
    const layer = tableOrder === null ? flowLayer : 'behind';
    if (layer == null) {
      reject('UnsupportedLineFlow');
      continue;
    }
    const referenceBounds =
      line.state === 'reference_located' ? decoratedLineBounds(line.referencePlan) : null;
    if (line.state === 'reference_located') {
      if (!referenceBounds) {
        reject('UnsupportedLineStroke');
        continue;
      }
    } else if (!linePaintPoints(line, placed.rectangle)) {
      reject('UnsupportedLineStroke');
      continue;
    }
    result[layer].push({
      line,
      zOrder: tableOrder ?? zOrder,
      ...(tableOrder === null ? {} : { inTable: true }),
      origin: placed.rectangle,
      pageOrdinal: kept?.pageOrdinal ?? anchorRow.row.pageOrdinal,
    });
    const halfWidth =
      line.state === 'reference_located'
        ? line.referencePlan.strokeWidth / 2
        : hwpUnitPixels(line.stroke.width / 2);
    result.height = Math.max(
      result.height,
      ...line.endpoints.map((point) => placed.rectangle.y + hwpUnitPixels(point[1]) + halfWidth),
    );
    if (referenceBounds)
      result.height = Math.max(result.height, placed.rectangle.y + referenceBounds.bottom);
  }
  for (const list of [result.behind, result.front]) list.sort((a, b) => a.zOrder - b.zOrder);
  return result;
}
