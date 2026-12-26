const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];

/**
 * The corners of a rectangle on the page. `quad` is null while it stands upright. A turned or
 * mirrored one also has its corners, which its fill has to follow.
 */
export function pageQuad(points) {
  const [a, b, c, d] = points;
  if (
    a[1] === b[1] &&
    b[0] === c[0] &&
    c[1] === d[1] &&
    d[0] === a[0] &&
    b[0] > a[0] &&
    d[1] > a[1]
  )
    return {
      quad: null,
      rectangle: { x: a[0], y: a[1], width: b[0] - a[0], height: d[1] - a[1] },
    };
  if (!points.flat().every(Number.isFinite) || Math.abs(cross(minus(b, a), minus(d, a))) < 1e-6)
    return null;
  const xs = points.map((point) => point[0]),
    ys = points.map((point) => point[1]);
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return {
    quad: points,
    rectangle: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y },
  };
}

/** The corners in the order that text needs, as a mirrored box does not mirror its letters. */
export function readableCorners(corners, flip = []) {
  let [a, b, c, d] = corners;
  if (flip[0]) [a, b, c, d] = [b, a, d, c];
  if (flip[1]) [a, b, c, d] = [d, c, b, a];
  if (cross(minus(b, a), minus(d, a)) < 0) [a, b, c, d] = [b, a, d, c];
  return [a, b, c, d];
}
