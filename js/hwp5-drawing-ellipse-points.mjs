/** @typedef {[number, number]} Point */
/** @typedef {[Point, Point, Point]} EllipsePoints */
/**
 * @typedef {{
 *   owner_node: number,
 *   component_node: number,
 *   ellipse_node: number,
 *   raw_points: EllipsePoints,
 *   points: EllipsePoints,
 * }} Hwp5DrawingEllipsePoints
 */

const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;
const int = (value) => Number.isInteger(value) && value >= -2147483648 && value <= 2147483647;
const triplet = (value, valid) =>
  Array.isArray(value) &&
  value.length === 3 &&
  Array.from(value).every(
    (point) => Array.isArray(point) && point.length === 2 && Array.from(point).every(valid),
  );

/** @returns {Hwp5DrawingEllipsePoints[]} */
export function decodeHwp5DrawingEllipsePoints(bytes) {
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  const fail = () => {
    throw new Error('InvalidHwp5DrawingEllipsePoints');
  };
  if (!Array.isArray(rows)) fail();
  const owners = new Set(),
    nodes = new Set();
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Object.keys(row).length !== 5) fail();
    const { owner_node: owner, component_node: component, ellipse_node: ellipse } = row;
    if (
      ![owner, component, ellipse].every(uint) ||
      owner >= component ||
      component >= ellipse ||
      !triplet(row.raw_points, int) ||
      !triplet(row.points, Number.isFinite)
    )
      fail();
    if (nodes.has(owner)) fail();
    owners.add(owner);
    for (const node of [component, ellipse]) {
      if (nodes.has(node) || owners.has(node)) fail();
      nodes.add(node);
    }
  }
  return rows;
}
