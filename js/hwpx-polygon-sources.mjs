import { validGroupContext } from './hwpx-group-context.mjs';
import { validShapeCommonSource } from './hwpx-shape-common-source.mjs';

const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const coordinate = (value) =>
  value === null || (Number.isInteger(value) && value >= -0x80000000 && value <= 0xffffffff);

/** The points that a user moves, with 1 where a curve goes on to the next one. */
export const validAnchors = (value) =>
  value === null ||
  (Array.isArray(value) &&
    value.every(
      (point) =>
        Array.isArray(point) &&
        point.length === 3 &&
        coordinate(point[0]) &&
        coordinate(point[1]) &&
        (point[2] === 0 || point[2] === 1),
    ));

export function decodePolygonSources(bytes) {
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  let remainingPoints = 1000000;
  if (
    !Array.isArray(rows) ||
    rows.length > 100000 ||
    rows.some((row, index) => {
      const owner = row?.owner;
      if (
        row?.sourceOnly !== true ||
        !uint(row.node) ||
        (index > 0 && row.node <= rows[index - 1].node) ||
        !uint(owner?.paragraph) ||
        owner.paragraph < 1 ||
        !uint(owner.anchor_node) ||
        !uint(owner.anchor_unit) ||
        !validShapeCommonSource(row.common) ||
        !validGroupContext(row.common.group_context, row.node) ||
        (row.common.group_context?.root_anchor ?? row.node) !== owner.anchor_node ||
        typeof row.has_owned_content !== 'boolean' ||
        !(
          row.end_cap === null ||
          (typeof row.end_cap === 'string' && row.end_cap.length <= 4096)
        ) ||
        !Array.isArray(row.points) ||
        row.points.length > Math.min(4096, remainingPoints) ||
        !validAnchors(row.anchors ?? null)
      )
        return true;
      remainingPoints -= row.points.length;
      return row.points.some((point) => !coordinate(point?.x) || !coordinate(point?.y));
    })
  )
    throw new Error('InvalidPolygonSources');
  return rows;
}
