import { translatePicturePlacement } from './picture-placement-translation.mjs';

const same = (values, expected) =>
  Array.isArray(values) &&
  values.length === expected.length &&
  expected.every((v, i) => values[i] === v);

export function cellSquarePicture(position, flow) {
  return (
    flow?.textWrap === 0 &&
    flow.textFlow === 0 &&
    same(flow.outsideMargins, [0, 0, 0, 0]) &&
    // HWP5 has no holdAnchor field. The explicit overlap bit is still required.
    (same(position?.flags, [false, true, false, false]) ||
      same(position?.flags, [false, true, false, null])) &&
    same(position.relations, [2, 3, 0, 0])
  );
}

// Only for a single picture-only paragraph in a cell. Let pictureAnchorOnlyFlow
// include the shifted frames in its normal height and page cut calculations.
export function stackCellSquarePictures(sources, placements, top) {
  if (sources.length !== placements.length || placements[0].rectangle.y < top) return placements;
  const nodes = new Set();
  let left = -Infinity,
    right = Infinity,
    start = -Infinity,
    end = Infinity;
  for (const [i, item] of placements.entries()) {
    const source = sources[i];
    if (
      item.anchorUnit !== i ||
      nodes.has(item.pictureNode) ||
      item.flowRectangle ||
      !cellSquarePicture(source.position, item.flow)
    )
      return placements;
    nodes.add(item.pictureNode);
    // A side-by-side pair or an already separated group has no common intersection.
    const r = item.rectangle;
    left = Math.max(left, r.x);
    right = Math.min(right, r.x + r.width);
    start = Math.max(start, r.y);
    end = Math.min(end, r.y + r.height);
    if (left >= right || start >= end) return placements;
  }
  const stacked = [placements[0]];
  for (let i = 1; i < placements.length; i++) {
    const previous = stacked[i - 1].rectangle;
    const item = placements[i];
    const moved = translatePicturePlacement(
      item,
      0,
      previous.y + previous.height - item.rectangle.y,
    );
    if (moved.state !== 'translated') return placements;
    stacked.push({ ...moved.picture, stackedInCell: true });
  }
  return stacked;
}

// The paragraph mark remains in the first fragment. Only follow it when
// both fragments belong to this same cell and the target is a continuation.
export function stackedCellAnchor(layout, paragraph, placement) {
  if (!placement?.stackedInCell || !paragraph.tableCell || !placement.cell) return null;
  const { tableNode, listNode } = paragraph.tableCell;
  if (placement.cell.tableNode !== tableNode || placement.cell.listNode !== listNode) return null;
  const boxes = layout.boxes?.filter(
    (b) => b.section === paragraph.section && b.tableNode === tableNode && b.listNode === listNode,
  );
  if (
    !boxes?.some(
      (b) =>
        b.pageOrdinal === placement.pageOrdinal &&
        b.columnOrdinal === placement.columnOrdinal &&
        b.continuesBefore === true,
    )
  )
    return null;
  const first = boxes.filter(
    (b) =>
      b.continuesBefore === false &&
      b.continuesAfter === true &&
      b.pageOrdinal < placement.pageOrdinal,
  );
  return first.length === 1 ? first[0] : null;
}
