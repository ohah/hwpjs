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

/** The boxes whose text holds this paragraph, from the inner to the outer one. */
function boxesAround(content, section, paragraph) {
  const boxes = new Set();
  while (paragraph !== undefined) {
    const box = content.paragraphs?.find(
      (row) => row.section === section && row.paragraph === paragraph,
    )?.drawingText?.drawingNode;
    if (box === undefined || boxes.has(box)) break;
    boxes.add(box);
    paragraph = content.drawings?.find(
      (row) => row.section === section && row.drawingNode === box,
    )?.hostParagraph;
  }
  return boxes;
}

/** A box and an object in its text share the border there. The press means the inner one. */
function innermost(content, hits, hosts) {
  if (hits.size < 2) return hits;
  const outer = new Set();
  for (const [key, { section }] of hits)
    for (const box of boxesAround(content, section, hosts.get(key)))
      outer.add(`drawing:${section}:${box}`);
  return new Map([...hits].filter(([key]) => !outer.has(key)));
}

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
  const hits = new Map(),
    hosts = new Map();
  const add = (target, host) => {
    if (!uint(target.section)) return;
    const node =
      target.kind === 'chart'
        ? target.wrapper
        : target.kind === 'hwp5-chart'
          ? target.controlNode
          : target.kind === 'picture'
            ? target.pictureNode
            : target.drawingNode;
    if (!uint(node)) return;
    const key = `${target.kind}:${target.section}:${node}`;
    hits.set(key, Object.freeze(target));
    hosts.set(key, host);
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
    add(
      { kind: 'drawing', section: owner.section, drawingNode: owner.drawingNode },
      owner.hostParagraph,
    );
  };
  for (const item of layout.placedDrawings ?? []) drawing(item, item.rectangle);
  for (const item of [...(outlines?.front ?? []), ...(outlines?.behind ?? [])])
    drawing(item.drawing, item.origin);
  for (const item of filledRectangles ?? []) drawing(item.drawing, item.rectangle);
  if (Number.isFinite(borderTolerance) && borderTolerance > 0)
    for (const item of strokeFrames ?? [])
      if (!explicitBehind || item.polygonBehind) drawing(item.drawing, item.rectangle, item.hit);
  // No border is near. The colour of a shape without text belongs to the shape itself.
  if (!explicitBehind && !hits.size && filledShapes?.length) {
    const shape = filledShapes.findLast((item) => item.inside(x, y));
    const around =
      shape && boxesAround(content, shape.drawing.section, shape.drawing.hostParagraph);
    // A text box is placed with rows of its own; pressing there edits its text.
    const inText = (layout.placedDrawings ?? []).some(
      (item) =>
        !(item.section === shape?.drawing.section && around?.has(item.drawingNode)) &&
        contains(item.rectangle, x, y) &&
        (layout.rows ?? []).some(
          (row) => row.section === item.section && row.drawingNode === item.drawingNode,
        ),
    );
    if (shape && !inText) drawing(shape.drawing, null, shape.inside);
  }
  // An overlapping different object is ambiguous; do not open a different owner's dialog.
  const chosen = innermost(content, hits, hosts);
  return !foregroundBorder && chosen.size === 1 ? chosen.values().next().value : null;
}
