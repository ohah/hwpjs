import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { floatingEquationSource } from './floating-equation.mjs';
import { chartMovePlacement, chartResizeBasis } from './chart-resize-geometry.mjs';
import { pictureResizeBasis } from './picture-resize-geometry.mjs';

// Only the offsets and what they are measured from decide a move. A width given
// as a share of the page still moves the same way.
const placementOf = (geometry, position) =>
  geometry
    ? chartMovePlacement({
        geometry: { ...geometry, widthRelative: 4, heightRelative: 2 },
        position,
      })
    : null;
const componentPlacement = (owner) =>
  owner?.geometry
    ? placementOf(
        {
          treatAsCharacter: owner.geometry.treat_as_character,
          horizontalOffset: owner.geometry.horizontal_offset,
          verticalOffset: owner.geometry.vertical_offset,
        },
        owner.position,
      )
    : null;

/** Stored offsets and alignments of a floating picture or shape in the current source. */
export function objectMovePlacement(content, target) {
  if (target?.kind === 'picture') {
    const rows = (content.pictures ?? []).filter(
      (row) => row.section === target.section && row.pictureNode === target.pictureNode,
    );
    return rows.length === 1 ? placementOf(rows[0].geometry, rows[0].position) : null;
  }
  if (target?.kind === 'equation')
    return componentPlacement(floatingEquationSource(content, target));
  if (target?.kind !== 'drawing') return null;
  const source = createDrawingSelectionObservationQuery(content).get(
    target.section,
    target.drawingNode,
  )?.row?.source;
  // Lines carry a prepared placement, ellipses their common part, other shapes the values.
  return source?.placement !== undefined
    ? placementOf(source.placement?.geometry, source.placement?.position)
    : componentPlacement(source?.common ?? source);
}

/** Upright box around a painted picture, which may itself be rotated. */
export function pictureMoveRectangle(item) {
  const basis = pictureResizeBasis(item, { width: 1, height: 1 }, { allowPartialHandles: true });
  if (!basis) return null;
  const { origin, x, y, corner } = basis;
  const points = [
    origin,
    [origin[0] + x[0], origin[1] + x[1]],
    [origin[0] + y[0], origin[1] + y[1]],
    corner,
  ];
  const left = Math.min(...points.map((point) => point[0])),
    top = Math.min(...points.map((point) => point[1]));
  return {
    x: left,
    y: top,
    width: Math.max(...points.map((point) => point[0])) - left,
    height: Math.max(...points.map((point) => point[1])) - top,
    ...(item.pageClip !== undefined && { pageClip: item.pageClip }),
  };
}

/**
 * Null unless the painted object still shows the offsets the edit would start from.
 * A straight line has no height of its own, so its painted box stands in for it.
 */
export function objectMoveBasis(rectangle, frame, placement) {
  if (
    !placement ||
    frame.treatAsCharacter !== false ||
    placement.horizontalOffset !== frame.horizontalOffset ||
    placement.verticalOffset !== frame.verticalOffset
  )
    return null;
  const basis = chartResizeBasis(rectangle, {
    width: frame.width || 1,
    height: frame.height || 1,
  });
  return basis && { ...basis, ...placement };
}

/** Handles need a painted box that is the stored size, which a rotated shape does not have. */
export function objectResizeBasis(rectangle, frame) {
  const around = rectangle && (rectangle.width - hwpUnitPixels(frame.width)) / 2;
  // The painted box of a line has the same space for its stroke on every side.
  if (around >= 1 && Math.abs(around - (rectangle.height - hwpUnitPixels(frame.height)) / 2) < 0.01)
    return chartResizeBasis(
      {
        ...rectangle,
        x: rectangle.x + around,
        y: rectangle.y + around,
        width: rectangle.width - around * 2,
        height: rectangle.height - around * 2,
      },
      frame,
    );
  return rectangle &&
    Math.abs(rectangle.width - hwpUnitPixels(frame.width)) <= 1.5 &&
    Math.abs(rectangle.height - hwpUnitPixels(frame.height)) <= 1.5
    ? chartResizeBasis(rectangle, frame)
    : null;
}

/** The boxes of the objects in a painted group. Null when one of them tells no box. */
export function groupPartBoxes(frame) {
  if (!frame) return null;
  const { rectangles = [], pictures = [], lines = [], ellipses = [], curves = [] } = frame;
  const boxes = [
    ...[...rectangles, ...lines, ...ellipses, ...curves].map((item) => item.rectangle),
    ...pictures.map(pictureMoveRectangle),
  ];
  const known = (box) => box && [box.x, box.y, box.width, box.height].every(Number.isFinite);
  return boxes.length && boxes.every(known) ? boxes : null;
}

/** Room around a part for its outline, in pixels of the document. */
const EDGE = 2;
/**
 * Copy of the pixels an object covers, taken before selection marks are painted over it. With
 * `parts` it leaves out what stands between them, which belongs to other objects.
 */
export function captureObjectImage(ctx, rectangle, scrollTop, parts = null) {
  const source = ctx.canvas,
    matrix = ctx.getTransform?.();
  if (!source || !matrix || matrix.b || matrix.c || typeof OffscreenCanvas !== 'function')
    return null;
  const left = Math.max(0, Math.floor(matrix.e + rectangle.x * matrix.a)),
    top = Math.max(0, Math.floor(matrix.f + (rectangle.y - scrollTop) * matrix.d)),
    right = Math.min(
      source.width,
      Math.ceil(matrix.e + (rectangle.x + rectangle.width) * matrix.a),
    ),
    bottom = Math.min(
      source.height,
      Math.ceil(matrix.f + (rectangle.y - scrollTop + rectangle.height) * matrix.d),
    );
  if (!(right > left && bottom > top)) return null;
  const image = new OffscreenCanvas(right - left, bottom - top);
  const copy = image.getContext('2d');
  if (!copy) return null;
  if (parts) {
    copy.beginPath();
    for (const { x, y, width, height } of parts)
      copy.rect(
        matrix.e + (x - EDGE) * matrix.a - left,
        matrix.f + (y - scrollTop - EDGE) * matrix.d - top,
        (width + EDGE * 2) * matrix.a,
        (height + EDGE * 2) * matrix.d,
      );
    copy.clip();
  }
  copy.drawImage(source, -left, -top);
  return {
    image,
    x: (left - matrix.e) / matrix.a,
    y: (top - matrix.f) / matrix.d + scrollTop,
    width: (right - left) / matrix.a,
    height: (bottom - top) / matrix.d,
  };
}

/** Dashed frame, and the picture itself, at the size a dragged corner asks for. */
export function paintPictureResizeGuide(ctx, basis, geometry, scrollTop, paintPreview) {
  const { origin, x, y, point } = geometry;
  if (!basis.x[1] && !basis.y[0] && basis.x[0] > 0 && basis.y[1] > 0)
    paintPreview(
      { x: basis.origin[0], y: basis.origin[1], width: basis.x[0], height: basis.y[1] },
      { x: origin[0], y: origin[1], width: x[0], height: y[1] },
    );
  ctx.save();
  try {
    ctx.strokeStyle = ctx.fillStyle = '#145b96';
    ctx.setLineDash([4, 2]);
    ctx.beginPath();
    ctx.moveTo(origin[0], origin[1] - scrollTop);
    ctx.lineTo(origin[0] + x[0], origin[1] + x[1] - scrollTop);
    ctx.lineTo(origin[0] + x[0] + y[0], origin[1] + x[1] + y[1] - scrollTop);
    ctx.lineTo(origin[0] + y[0], origin[1] + y[1] - scrollTop);
    ctx.closePath();
    ctx.stroke();
    ctx.fillRect(point[0] - 3, point[1] - scrollTop - 3, 6, 6);
  } finally {
    ctx.restore();
  }
}

/** The object follows the pointer while its place in the document fades. */
export function paintObjectPreview(ctx, preview, from, to, scrollTop) {
  if (!preview) return false;
  const horizontal = to.width / from.width,
    vertical = to.height / from.height;
  ctx.save();
  try {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.fillRect(from.x, from.y - scrollTop, from.width, from.height);
    ctx.globalAlpha = 0.85;
    // White paper around a round or empty shape must not hide the text under it.
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(
      preview.image,
      to.x + (preview.x - from.x) * horizontal,
      to.y + (preview.y - from.y) * vertical - scrollTop,
      preview.width * horizontal,
      preview.height * vertical,
    );
  } finally {
    ctx.restore();
  }
  return true;
}
