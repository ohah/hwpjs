import { equationObjectAtPoint } from './equation-object-selection.mjs';
import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { currentHwp5ChartSelectionTarget, sameHwp5ChartOwner } from './hwp5-chart-resources.mjs';
import { rowAtPoint } from './row-geometry.mjs';
const uint = (n) => Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
const contains = (r, x, y) =>
  r &&
  [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
  r.width > 0 &&
  r.height > 0 &&
  x >= r.x &&
  y >= r.y &&
  x < r.x + r.width &&
  y < r.y + r.height;

/** Actual painted object frames only; this query grants no mutation authority. */
export function objectActivationTarget(
  {
    content,
    layout,
    charts,
    equations,
    picture,
    outlines,
    filledRectangles,
    strokeFrames,
    filledShapes,
    borderTolerance = 5,
    behindTextOnly = false,
  },
  x,
  y,
) {
  if (![x, y].every(Number.isFinite)) return null;
  const explicitBehind = behindTextOnly === true;
  if (
    explicitBehind &&
    content?.format !== 'hwpx' &&
    !(
      content?.format === 'hwp5' &&
      strokeFrames?.some((frame) => frame.polygonBehind && frame.source?.hwp5Polygon === true)
    )
  )
    return null;
  const hits = new Map();
  const add = (target) => {
    if (!uint(target.section)) return;
    const node =
      target.kind === 'chart'
        ? target.wrapper
        : target.kind === 'hwp5-chart'
          ? target.controlNode
          : target.kind === 'picture'
            ? target.pictureNode
            : target.drawingNode;
    if (uint(node)) hits.set(`${target.kind}:${target.section}:${node}`, Object.freeze(target));
  };
  if (explicitBehind && picture?.picture) return null;
  if (picture?.picture)
    add({
      kind: 'picture',
      section: picture.picture.section,
      pictureNode: picture.picture.pictureNode,
    });
  // Match direct input's existing picture selection, including pictures inside text boxes.
  if (hits.size === 1) return hits.values().next().value;
  for (const item of charts ?? []) {
    if (!contains(item, x, y)) continue;
    if (item.target?.kind === 'hwp5-chart') {
      const row = currentHwp5ChartSelectionTarget(content, item.target);
      if (!item.provisional && row && sameHwp5ChartOwner(row.owner, item.target.owner))
        add({ kind: 'hwp5-chart', section: row.section, controlNode: row.controlNode });
    } else add({ kind: 'chart', section: item.target.section, wrapper: item.target.wrapper });
  }
  if (hits.size) return !explicitBehind && hits.size === 1 ? hits.values().next().value : null;
  const equation = !explicitBehind && equationObjectAtPoint(equations, x, y);
  if (equation) return equation;
  const query = createDrawingSelectionObservationQuery(content);
  const behindOwners = new Set(
    (layout.placedDrawings ?? [])
      .filter((p) => p.behindTextbox === true)
      .map((p) => `${p.section}:${p.drawingNode}`),
  );
  for (const item of strokeFrames ?? [])
    if (item.polygonBehind) behindOwners.add(`${item.drawing.section}:${item.drawing.drawingNode}`);
  let hitRow,
    hitRowReady = false,
    foregroundBorder = false;
  const border = (rectangle) =>
    contains(rectangle, x, y) &&
    Number.isFinite(borderTolerance) &&
    borderTolerance > 0 &&
    Math.min(
      x - rectangle.x,
      y - rectangle.y,
      rectangle.x + rectangle.width - x,
      rectangle.y + rectangle.height - y,
    ) <= borderTolerance;
  const drawing = (item, rectangle, geometryHit) => {
    const observed = query.get(item.section, item.drawingNode);
    const owner = observed?.row;
    if (
      !owner ||
      owner.hostParagraph !== item.hostParagraph ||
      owner.anchorUnit !== item.anchorUnit ||
      !observed.activationSafe ||
      !(geometryHit ? geometryHit(x, y, borderTolerance) : border(rectangle))
    )
      return;
    if (explicitBehind && !behindOwners.has(`${item.section}:${item.drawingNode}`)) {
      foregroundBorder = true;
      return;
    }
    if (!explicitBehind && behindOwners.has(`${item.section}:${item.drawingNode}`)) {
      if (!hitRowReady) {
        hitRow = layout.rows[rowAtPoint(layout, x, y)];
        hitRowReady = true;
      }
      if (
        hitRow &&
        hitRow.drawingPaintLayer !== 'behind' &&
        (hitRow.section !== item.section || hitRow.drawingNode !== item.drawingNode)
      )
        return;
    }
    add({ kind: 'drawing', section: owner.section, drawingNode: owner.drawingNode });
  };
  for (const item of layout.placedDrawings ?? []) drawing(item, item.rectangle);
  for (const item of [...(outlines?.front ?? []), ...(outlines?.behind ?? [])])
    drawing(item.drawing, item.origin);
  for (const item of filledRectangles ?? []) drawing(item.drawing, item.rectangle);
  if (Number.isFinite(borderTolerance) && borderTolerance > 0)
    for (const item of strokeFrames ?? [])
      if (!explicitBehind || item.polygonBehind) drawing(item.drawing, item.rectangle, item.hit);
  // No border is near. The colour of a shape without text belongs to the shape itself.
  if (
    !explicitBehind &&
    !hits.size &&
    filledShapes?.length &&
    // A text box is placed with rows of its own; pressing there edits its text.
    !(layout.placedDrawings ?? []).some(
      (item) =>
        contains(item.rectangle, x, y) &&
        (layout.rows ?? []).some(
          (row) => row.section === item.section && row.drawingNode === item.drawingNode,
        ),
    )
  ) {
    const shape = filledShapes.findLast((item) => item.inside(x, y));
    if (shape) drawing(shape.drawing, null, shape.inside);
  }
  // An overlapping different object is ambiguous; do not open a different owner's dialog.
  return !foregroundBorder && hits.size === 1 ? hits.values().next().value : null;
}
