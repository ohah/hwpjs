import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { placeFloatingDrawing } from './drawing-placement.mjs';
import { drawingRotatedGeometry } from './drawing-rotated-geometry.mjs';
import { drawingTextTransform } from './drawing-text-transform.mjs';

const equal = (a, b) => Array.isArray(a) && a.length === b.length && b.every((v, i) => a[i] === v);

// An empty paragraph has no ink to transform. Verify the actual stroke path
// against the local rectangle and the composed source matrix independently.
export function emptyTextboxFrame(source, paragraph) {
  const shape = paragraph?.paragraphShape;
  if (
    paragraph?.text !== '' ||
    paragraph.clipped ||
    (shape?.spacingFormat === 'hwp5' ? shape.headingKind !== 0 : shape?.heading?.kind !== 'none') ||
    paragraph.automaticNumbers?.length ||
    paragraph.automaticNumberPrefixes?.length ||
    paragraph.fieldLabels?.length ||
    paragraph.manualFormulaResults?.length ||
    paragraph.equations?.length
  )
    return false;
  const { geometry, rendering, rendering_corners: corners, text } = source;
  if (
    !geometry ||
    geometry.width_relative !== 4 ||
    geometry.height_relative !== 2 ||
    !equal(source.position?.relations, [1, 1, 0, 0]) ||
    source.flow?.text_wrap !== 3 ||
    source.stroke?.style !== 1 ||
    source.caption != null ||
    source.group_context !== null ||
    source.rendering_polygon !== undefined ||
    (source.rectangle_ratio ?? source.round_rate) !== 0 ||
    text?.vertical_alignment !== 1 ||
    rendering?.matrix_error != null ||
    rendering?.rotate_image === true ||
    (!drawingAxisGeometry(source) && !drawingRotatedGeometry(source)) ||
    rendering.flip.some(Boolean) ||
    drawingTextTransform(source, { x: 0, y: 0 }).state !== 'mapped' ||
    !Array.isArray(rendering.matrix) ||
    rendering.matrix.length !== 6 ||
    !Array.from(rendering.matrix).every(Number.isFinite)
  )
    return false;
  const [a, b, tx, c, d, ty] = rendering.matrix;
  const sx = Math.hypot(a, c),
    sy = Math.hypot(b, d);
  const angle = (rendering.angle * Math.PI) / 180;
  // Allow six-decimal rotation coefficients. Exclude shear,
  // reflections and singular transforms even when all corners fit the paper.
  if (
    !(sx > 0 && sy > 0) ||
    Math.abs(a / sx - Math.cos(angle)) > 1e-6 ||
    Math.abs(c / sx - Math.sin(angle)) > 1e-6 ||
    Math.abs(b / sy + Math.sin(angle)) > 1e-6 ||
    Math.abs(d / sy - Math.cos(angle)) > 1e-6
  )
    return false;
  if (
    !source.rectangle.points.every(
      ([x, y], i) =>
        Math.abs(a * x + b * y + tx - corners[i][0]) < 1e-7 &&
        Math.abs(c * x + d * y + ty - corners[i][1]) < 1e-7,
    )
  )
    return false;
  // Integer nominal extents can straddle the rounded extrema. The actual
  // painted corners, including the miter, are checked without this allowance.
  return [geometry.width, geometry.height].every((extent, i) => {
    const axis = corners.map((point) => point[i]);
    return Math.abs(Math.min(...axis)) < 1 && Math.abs(Math.max(...axis) - extent) < 1;
  });
}

export function verifyEmptyTextbox(owner, placement, row, page, host) {
  const { source, anchorUnit } = owner.row;
  if (
    !host ||
    host.kind !== 'text' ||
    host.pageOrdinal !== placement.pageOrdinal ||
    host.pageArea ||
    host.pageClip ||
    host.transform ||
    anchorUnit < host.startUnit ||
    anchorUnit >= host.endUnit ||
    host.text?.[anchorUnit - host.startUnit] !== '\ufffc' ||
    !row ||
    row.kind !== 'text' ||
    row.pageOrdinal !== placement.pageOrdinal ||
    row.text !== '' ||
    row.startUnit !== 0 ||
    row.endUnit !== 0 ||
    row.listNode !== source.text.list_node ||
    row.drawingTextOverflow ||
    row.pageClip ||
    row.boundaries?.length !== 1 ||
    row.boundaries[0].unit !== 0 ||
    row.boundaries[0].x !== 0 ||
    placement.behindTextbox ||
    placement.pageClip ||
    placement.captionRectangle
  )
    return false;
  const result = placeFloatingDrawing(owner.row, page);
  const frame = placement.rectangle;
  if (
    result.state !== 'placed' ||
    !['x', 'y', 'width', 'height'].every((k) => result.rectangle[k] === frame[k])
  )
    return false;
  if (source.rendering.angle === 0) return row.transform == null;
  const expected = drawingTextTransform(source, frame);
  return expected.state === 'mapped' && equal(row.transform, expected.transform);
}
