const identity = [1, 0, 0, 0, 1, 0];
const same = (a, b) => Array.isArray(a) && a.length === b.length && b.every((v, i) => v === a[i]);

// The caller has already bound every direct child to a single owner and anchor.
// Use only independent text and outline snapshots agreeing on all four corners.
export function estimateTextboxGroup(format, source, children, rectangles, textFor) {
  const g = source?.geometry,
    t = source?.transform;
  if (
    format !== 'hwpx' ||
    source?.group_context !== null ||
    source.has_caption !== false ||
    g?.treat_as_character !== false ||
    g.width_relative !== null ||
    g.height_relative !== null ||
    ![g.width, g.height].every((v) => Number.isSafeInteger(v) && v > 0 && v <= 0xffffffff) ||
    !Array.isArray(source.children) ||
    !rectangles.length ||
    children.length !== rectangles.length ||
    children.some((c) => c.kind !== 'rectangle') ||
    t?.angle !== 0 ||
    !same(t.flip, [false, false]) ||
    t.reverse !== null ||
    t.unknown_matrix_nodes !== 0 ||
    !Array.isArray(t.matrices) ||
    t.matrices.length !== 3 ||
    !['translation', 'scale', 'rotation'].every(
      (kind, i) => t.matrices[i]?.kind === kind && same(t.matrices[i].values, identity),
    )
  )
    return null;
  let left = Infinity,
    top = Infinity,
    right = 0,
    bottom = 0;
  for (const rect of rectangles) {
    const shape = rect.source,
      text = textFor(rect)?.source;
    const corners = shape?.rendering_corners;
    if (
      !text?.text ||
      !Array.isArray(corners) ||
      corners.length !== 4 ||
      !Array.isArray(text.rendering_corners) ||
      text.rendering_corners.length !== 4
    )
      return null;
    const x = corners[0]?.[0],
      y = corners[0]?.[1],
      endX = corners[2]?.[0],
      endY = corners[2]?.[1];
    if (
      ![x, y, endX, endY].every(Number.isSafeInteger) ||
      x < 0 ||
      y < 0 ||
      x >= endX ||
      y >= endY ||
      endX > g.width ||
      endY > g.height ||
      ![
        [x, y],
        [endX, y],
        [endX, endY],
        [x, endY],
      ].every((point, i) => same(corners[i], point) && same(text.rendering_corners[i], point))
    )
      return null;
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, endX);
    bottom = Math.max(bottom, endY);
  }
  if (left !== 0 || top !== 0 || right !== g.width || bottom !== g.height) return null;
  return { ...source, geometry: { ...g, width_relative: 4, height_relative: 2 } };
}
