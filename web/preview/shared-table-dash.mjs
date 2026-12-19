import { boundedDashPerimeter } from './nested-table-dash.mjs';
import { tableBorderPlanForBox } from './table-border-plan.mjs';
import { sharedDottedBorder, verticalDotBorder } from './table-border-stroke.mjs';

const epsilon = 1e-7;
const same = (a, b) => Math.abs(a - b) <= epsilon;
const yAtEdge = (box, edge) => box.y + (edge === 3 ? box.height : 0);
const inside = (bounds, x, y, right) =>
  x >= bounds.x &&
  y - sharedDottedBorder.width / 2 >= bounds.y &&
  right <= bounds.x + bounds.width &&
  y + sharedDottedBorder.width / 2 <= bounds.y + bounds.height;

function validEdge(box, y, sheet) {
  const left = box.x - sharedDottedBorder.startExtension;
  const right = box.x + box.width + sharedDottedBorder.startExtension;
  return (
    [box.x, box.y, box.width, box.height, y, right].every(Number.isFinite) &&
    [box.section, box.pageOrdinal, box.tableNode, box.listNode].every(Number.isSafeInteger) &&
    box.width > 0 &&
    box.height > 0 &&
    !box.createdCell &&
    box.transform === undefined &&
    !box.continuesBefore &&
    !box.continuesAfter &&
    (!box.pageClip || inside(box.pageClip, left, y, right)) &&
    (!sheet ||
      (sheet.ordinal === box.pageOrdinal &&
        sheet.section === box.section &&
        inside(sheet, left, y, right)))
  );
}

const sameLayer = (a, b) =>
  a.tablePaintLayer === b.tablePaintLayer && a.tablePaintZOrder === b.tablePaintZOrder;

const xAtEdge = (box, edge) => box.x + (edge === 1 ? box.width : 0);

function validVerticalEdge(box, x, sheet) {
  const inBounds = (bounds) =>
    x - verticalDotBorder.width / 2 >= bounds.x &&
    x + verticalDotBorder.width / 2 <= bounds.x + bounds.width &&
    box.y >= bounds.y &&
    box.y + box.height <= bounds.y + bounds.height;
  return (
    [box.x, box.y, box.width, box.height, x].every(Number.isFinite) &&
    [box.section, box.pageOrdinal, box.tableNode, box.listNode].every(Number.isSafeInteger) &&
    box.width > 0 &&
    box.height > 0 &&
    !box.createdCell &&
    box.transform === undefined &&
    !box.continuesBefore &&
    !box.continuesAfter &&
    (!box.pageClip || inBounds(box.pageClip)) &&
    (!sheet ||
      (sheet.ordinal === box.pageOrdinal &&
        sheet.section === (box.sheetSection ?? box.section) &&
        inBounds(sheet)))
  );
}

function collectVerticalDotOverrides(cells, sheet, omitted, overrides) {
  for (const [index, { box, plan }] of cells.entries()) {
    for (const stroke of plan.strokes ?? []) {
      if (stroke.pattern !== 'vertical-dot') continue;
      const opposite = 1 - stroke.edge;
      const x = xAtEdge(box, stroke.edge);
      const neighbors = cells.filter(
        ({ box: other }) =>
          other !== box &&
          same(xAtEdge(other, opposite), x) &&
          Math.min(box.y + box.height, other.y + other.height) - Math.max(box.y, other.y) > epsilon,
      );
      const [neighbor] = neighbors;
      const other = neighbor?.box;
      const theirStroke = neighbor?.plan.strokes?.find((item) => item.edge === opposite);
      const theirIndex = cells.indexOf(neighbor);
      const pairedDots = theirStroke?.pattern === 'vertical-dot';
      const laterDotOverSolid =
        theirStroke?.pattern === undefined &&
        theirStroke?.compound === undefined &&
        stroke.edge === 0 &&
        theirIndex < index;
      if (
        neighbors.length !== 1 ||
        other.listNode === box.listNode ||
        !sameLayer(box, other) ||
        !same(box.y, other.y) ||
        !same(box.height, other.height) ||
        !validVerticalEdge(box, x, sheet) ||
        !validVerticalEdge(other, x, sheet) ||
        theirStroke?.width !== stroke.width ||
        theirStroke?.color.toUpperCase() !== stroke.color.toUpperCase() ||
        (!pairedDots && !laterDotOverSolid)
      ) {
        overrides.set(box, { ...plan, state: 'unavailable', error: 'UnverifiedSharedTableDot' });
        continue;
      }
      // The final internal DOT in the authored row repeats at the same phase.
      const rightCell = stroke.edge === 0 ? box : other;
      const terminal = !cells.some(
        ({ box: candidate }) =>
          candidate.x > rightCell.x &&
          same(candidate.y, rightCell.y) &&
          same(candidate.height, rightCell.height),
      );
      if (pairedDots && !terminal && theirIndex > index) {
        const skip = omitted.get(box) ?? [];
        skip.push(stroke);
        omitted.set(box, skip);
      }
    }
  }
}

/** Keep verified opposing border paint in source layer order. */
export function sharedTableDashPlans(scene, tableBorders, sheet) {
  const overrides = new Map();
  if (!tableBorders.hasSharedDashes) return overrides;
  const tables = new Map();
  for (const command of scene) {
    if (command.kind !== 'box') continue;
    const box = command.item;
    const key = `${box.section}:${box.tableNode}:${box.pageOrdinal}`;
    const data = tables.get(key) ?? [];
    data.push({ box, plan: tableBorderPlanForBox(tableBorders, box) });
    tables.set(key, data);
  }
  for (const cells of tables.values()) {
    for (const { box, plan } of cells) {
      if (
        plan.perimeter &&
        (cells.length !== 1 || !boundedDashPerimeter(box, plan.perimeter, sheet))
      )
        overrides.set(box, { state: 'unavailable', error: 'UnverifiedTableDashPerimeter' });
    }
    const edges = cells.flatMap(({ box, plan }) =>
      (plan.strokes ?? [])
        .filter((stroke) => stroke.pattern === 'dotted')
        .map((stroke) => ({ box, plan, stroke, y: yAtEdge(box, stroke.edge) })),
    );
    const omitted = new Map();
    for (const [index, edge] of edges.entries()) {
      const { box, plan, stroke, y } = edge;
      const fail = () =>
        overrides.set(box, {
          ...plan,
          state: 'unavailable',
          error: 'UnverifiedSharedTableDash',
        });
      if (!validEdge(box, y, sheet)) {
        fail();
        continue;
      }
      const neighbors = cells.filter(
        ({ box: other }) =>
          box !== other &&
          same(yAtEdge(other, stroke.edge === 2 ? 3 : 2), y) &&
          Math.min(box.x + box.width, other.x + other.width) - Math.max(box.x, other.x) > epsilon,
      );
      const other = neighbors.length === 1 ? neighbors[0].box : null;
      const paired =
        other &&
        edges.findIndex(
          ({ box: candidate, stroke: opposite }) =>
            candidate === other &&
            opposite.edge !== stroke.edge &&
            opposite.width === stroke.width &&
            opposite.color.toUpperCase() === stroke.color.toUpperCase(),
        );
      if (
        !other ||
        paired < 0 ||
        other.listNode === box.listNode ||
        !sameLayer(box, other) ||
        !same(box.x, other.x) ||
        !same(box.width, other.width) ||
        !validEdge(other, yAtEdge(other, edges[paired].stroke.edge), sheet)
      ) {
        fail();
        continue;
      }
      if (paired > index) {
        const skip = omitted.get(box) ?? [];
        skip.push(stroke);
        omitted.set(box, skip);
      }
    }
    collectVerticalDotOverrides(cells, sheet, omitted, overrides);
    for (const [box, skip] of omitted) {
      if (overrides.has(box)) continue;
      const original = tableBorderPlanForBox(tableBorders, box);
      const strokes = original.strokes.filter((stroke) => !skip.includes(stroke));
      overrides.set(box, { ...original, state: strokes.length ? 'strokes' : 'none', strokes });
    }
  }
  return overrides;
}
