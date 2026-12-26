const UNITS = 75;

/**
 * The points of a polygon or a curve that is selected, with 1 where a curve goes on to the next one.
 * Null for other objects and for those that turned or became their mirror image.
 */
export function pointsOf(content, target) {
  if (target?.kind !== 'drawing') return null;
  const row = [...(content?.polygons ?? []), ...(content?.rectangles ?? [])].find(
    (item) => item.section === target.section && item.drawingNode === target.drawingNode,
  );
  const { anchors, rendering, group_context: group, size_protected: guarded } = row?.source ?? {};
  if (!Array.isArray(anchors) || anchors.length < 2 || group || guarded === true) return null;
  const [a, b, c, d, e, f] = rendering?.matrix ?? [];
  if (rendering?.angle % 360 !== 0 || rendering.flip?.some(Boolean) || b !== 0 || d !== 0)
    return null;
  const [first, last] = [anchors[0], anchors.at(-1)];
  const line = row.source.rendering_polygon;
  return {
    section: target.section,
    node: target.drawingNode,
    curved: row.source.curved === true,
    closed: anchors.length > 3 && first[0] === last[0] && first[1] === last[1],
    /** HWPUNIT from the upper left corner of the object. */
    points: anchors.map(([x, y]) => [a * x + c, e * y + f]),
    modes: anchors.map(([, , smooth]) => smooth),
    // The painted box goes around the line, which can go past the points of a curve.
    lead: [0, 1].map((axis) => Math.min(...line.map((point) => point[axis]))),
  };
}
/** The points in pixels of the document. */
export const pagePoints = ({ points, lead }, box) =>
  points.map(([x, y]) => [box.x + (x - lead[0]) / UNITS, box.y + (y - lead[1]) / UNITS]);

/** The part of the line that is nearest to a place, by the number of its first point. */
export function nearestEdge(points, [x, y]) {
  let found = 0,
    least = Infinity;
  for (let index = 0; index + 1 < points.length; index++) {
    const [from, to] = [points[index], points[index + 1]];
    const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
    const length = dx * dx + dy * dy;
    const at = length
      ? Math.max(0, Math.min(1, ((x - from[0]) * dx + (y - from[1]) * dy) / length))
      : 0;
    const distance = Math.hypot(from[0] + dx * at - x, from[1] + dy * at - y);
    if (distance < least) [found, least] = [index, distance];
  }
  return found;
}

/** The box around points in HWPUNIT and the points in it. Null when they have no room in one. */
export function boxedPoints(points) {
  // A place just before zero must not become a negative one.
  const whole = points.map((point) => point.map((value) => Math.round(value) + 0));
  const [x, y] = [0, 1].map((axis) => Math.min(...whole.map((point) => point[axis])));
  const [width, height] = [0, 1].map(
    (axis) => Math.max(...whole.map((point) => point[axis])) - [x, y][axis],
  );
  return points.length > 1 && width > 0 && height > 0
    ? { x, y, width, height, points: whole.map((point) => [point[0] - x, point[1] - y]) }
    : null;
}
/** The edit that gives an object these points, in pixels of the document. */
export function editedPoints(own, box, points, modes = own.modes) {
  if (points.length < 3) return null;
  const { lead } = own;
  const boxed = boxedPoints(
    points.map(([x, y]) => [(x - box.x) * UNITS + lead[0], (y - box.y) * UNITS + lead[1]]),
  );
  if (!boxed) return null;
  return {
    action: 'rewrite',
    change: 'points',
    section: own.section,
    node: own.node,
    ...boxed,
    points: boxed.points.map(([x, y], index) => [x, y, own.curved ? (modes[index] ?? 1) : 0]),
  };
}
