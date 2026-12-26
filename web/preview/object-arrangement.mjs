import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { floatingEquationSource } from './floating-equation.mjs';

const offsetDirection = (alignment) => (alignment === 2 ? -1 : 1);
const signedOffset = (value) => value >= -0x80000000 && value <= 0x7fffffff;

/**
 * The new offsets of a floating object that moves by a distance on the page, in document pixels.
 * `placement` tells what its offsets are measured from. Null when nothing changes.
 */
export function objectOffsetPatch(placement, dx, dy) {
  if (!placement) return null;
  const patch = {};
  for (const [offset, alignment, distance] of [
    ['horizontalOffset', 'horizontalAlignment', dx],
    ['verticalOffset', 'verticalAlignment', dy],
  ]) {
    const units = Math.round(distance * 75) * offsetDirection(placement[alignment]);
    const value = placement[offset] + units;
    if (units && signedOffset(value)) patch[offset] = value;
  }
  return Object.keys(patch).length ? patch : null;
}

const edges = {
  left: ({ x }) => x,
  center: ({ x, width }) => x + width / 2,
  right: ({ x, width }) => x + width,
  top: ({ y }) => y,
  middle: ({ y, height }) => y + height / 2,
  bottom: ({ y, height }) => y + height,
};
export const OBJECT_ALIGNMENTS = Object.freeze(Object.keys(edges));

/** How far each box moves to stand on one line with the others, within the room they take together. */
export function alignedMoves(boxes, alignment) {
  const edge = edges[alignment];
  if (!edge || boxes.length < 2) return [];
  const x = Math.min(...boxes.map((box) => box.x)),
    y = Math.min(...boxes.map((box) => box.y));
  const line = edge({
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  });
  const upright = ['top', 'middle', 'bottom'].includes(alignment);
  return boxes.map((box) => {
    const distance = line - edge(box);
    return upright ? { dx: 0, dy: distance } : { dx: distance, dy: 0 };
  });
}

/**
 * How far each object moves, in HWPUNIT, to lie beside the others as it did once one paragraph
 * holds all of them. Only an object that is measured from its paragraph has to move.
 */
export function sharedAnchorShifts(objects) {
  const bases = objects.map(({ box, placement }) => {
    if (!box || !placement) return {};
    const { verticalReference, horizontalReference } = placement;
    return {
      ...(verticalReference === 2 &&
        placement.verticalAlignment === 0 && {
          y: Math.round(box.y * 75) - placement.verticalOffset,
        }),
      ...(horizontalReference === 3 &&
        placement.horizontalAlignment === 0 && {
          x: Math.round(box.x * 75) - placement.horizontalOffset,
        }),
    };
  });
  const first = (axis) => Math.min(...bases.map((base) => base[axis] ?? Infinity));
  const origin = { x: first('x'), y: first('y') };
  return bases.map((base) => ({
    x: base.x === undefined ? 0 : base.x - origin.x,
    y: base.y === undefined ? 0 : base.y - origin.y,
  }));
}

const ASIDE = 10;
/**
 * How far, in pixels to the right and down, objects that come in have to go so that none lies
 * exactly on another of its size. Boxes that are not painted cover nothing.
 */
export function stepAside(objects, others) {
  const own = objects.flatMap(({ box, shift }) =>
    box ? [{ ...box, x: box.x + shift.x / 75, y: box.y + shift.y / 75 }] : [],
  );
  const covers = (aside) =>
    own.some((box) =>
      others.some(
        (other) =>
          other &&
          ['x', 'y', 'width', 'height'].every(
            (key) => Math.abs(box[key] + (key === 'x' || key === 'y' ? aside : 0) - other[key]) < 1,
          ),
      ),
    );
  let aside = 0;
  while (covers(aside)) aside += ASIDE;
  return aside;
}

/** Lines, ellipses and shapes with text keep the values of their place in different parts. */
const values = (row) => [
  row,
  row.source,
  row.frame,
  row.placement,
  row.source?.placement,
  row.source?.common,
];
function painted(row) {
  if (!row || row.source?.group_context || row.source?.common?.group_context) return null;
  const parts = values(row).filter(Boolean);
  // Ellipses and lines keep their points under the same name.
  const geometry = parts
      .map((part) => part.geometry)
      .find((item) => (item?.treat_as_character ?? item?.treatAsCharacter) !== undefined),
    flow = parts.map((part) => part.flow).find(Boolean);
  const order = flow?.z_order ?? flow?.zOrder;
  return Number.isInteger(order) &&
    (geometry?.treat_as_character ?? geometry?.treatAsCharacter) === false
    ? { order, behind: (flow.text_wrap ?? flow.textWrap) === 2 }
    : null;
}
const shapes = [
  ['drawings', (row) => row.drawingNode],
  ['rectangles', (row) => row.drawingNode],
  ['polygons', (row) => row.drawingNode],
  ['lines', (row) => row.anchorNode],
  ['ellipses', (row) => row.source?.node],
  ['containers', (row) => row.containerNode],
];

const chartRow = (content, target) =>
  target.kind === 'hwp5-chart'
    ? content?.hwp5ChartTargets?.find(
        (row) => row.section === target.section && row.controlNode === target.controlNode,
      )
    : content?.oles?.find(
        (row) => row.section === target.section && row.chartWrapper === target.wrapper,
      );
const layers = { behind: 2, front: 3 };
/** The place in the order of a chart behind or in front of the text. Null for one that is not there. */
export function chartLayerOrder(content, target, layer) {
  const row = target && chartRow(content, target),
    place = painted(row);
  const flow = place && values(row).find((part) => part?.flow)?.flow;
  return flow && (flow.text_wrap ?? flow.textWrap) === layers[layer] ? place.order : null;
}

/** The stored width and height of an object in HWPUNIT, or null. */
export function objectSize(content, target) {
  const { section } = target;
  const row =
    target.kind === 'picture'
      ? content?.pictures?.find(
          (one) => one.section === section && one.pictureNode === target.pictureNode,
        )
      : target.kind === 'drawing'
        ? shapes
            .flatMap(([name, read]) =>
              (content?.[name] ?? []).filter(
                (one) => one?.section === section && read(one) === target.drawingNode,
              ),
            )
            .find((one) => values(one).some((part) => part?.geometry?.width >= 0))
        : chartRow(content, target);
  const geometry =
    row?.resizeGeometry ?? (row && values(row).find((part) => part?.geometry)?.geometry);
  return Number.isInteger(geometry?.width) && Number.isInteger(geometry.height)
    ? { width: geometry.width, height: geometry.height }
    : null;
}

/** Floating objects of a section outside groups, with what decides which one covers another. */
export function floatingObjects(content, section) {
  const found = new Map();
  const add = (target, node, row) => {
    const place = Number.isInteger(node) && !found.has(node) && painted(row);
    if (place) found.set(node, { target, node, ...place });
  };
  const rows = (name) => (content?.[name] ?? []).filter((row) => row?.section === section);
  for (const row of rows('pictures'))
    if (
      row.owner?.anchorNode === undefined ||
      row.owner.anchorNode === row.pictureNode ||
      content.format === 'hwp5'
    )
      add({ kind: 'picture', section, pictureNode: row.pictureNode }, row.pictureNode, row);
  const query = createDrawingSelectionObservationQuery(content);
  for (const [name, read] of shapes)
    for (const row of rows(name)) {
      const node = read(row);
      if (Number.isInteger(node))
        add(
          { kind: 'drawing', section, drawingNode: node },
          node,
          query.get(section, node)?.row ?? row,
        );
    }
  for (const row of rows('oles')) {
    const wrapper = row.chartWrapper;
    if (Number.isInteger(wrapper)) add({ kind: 'chart', section, wrapper }, wrapper, row);
  }
  for (const chart of rows('hwp5ChartTargets')) {
    const target = { kind: 'hwp5-chart', section, controlNode: chart.controlNode };
    add(target, chart.controlNode, chart);
  }
  for (const row of rows('paragraphs'))
    for (const { node, place } of row.floatingEquationFrames ?? []) {
      const target = { kind: 'equation', section, equationNode: node };
      if (place) add(target, node, floatingEquationSource(content, target));
    }
  return [...found.values()].sort((a, b) => a.order - b.order || a.node - b.node);
}

/** The same with the tables and OLE objects of the page, which take part in the order as well. */
export function objectsInOrder(content, section) {
  const found = floatingObjects(content, section),
    known = new Set(found.map(({ node }) => node));
  const add = (kind, node, flow) => {
    const inLine = flow?.geometry?.treat_as_character !== false;
    if (!inLine && Number.isInteger(flow.z_order) && !known.has(node))
      found.push({
        target: { kind, section, node },
        node,
        order: flow.z_order,
        behind: flow.text_wrap === 2,
      });
  };
  for (const table of content?.tables ?? [])
    if (table.section === section && table.parentTableNode == null)
      add('table', table.tableNode, table.sourceGeometry);
  for (const ole of content?.oles ?? [])
    if (ole.section === section && ole.chartWrapper == null)
      add('ole', ole.oleNode, { ...ole.source?.flow, geometry: ole.source?.geometry });
  return found.sort((a, b) => a.order - b.order || a.node - b.node);
}

const isGroup = (content, section, node) =>
  (content?.containers ?? []).some(
    (row) =>
      row?.section === section && row.containerNode === node && row.source?.group_context === null,
  );
/** Whether an object belongs to a group, which it only leaves when the group is taken apart. */
export const insideGroup = (content, section, node) =>
  !isGroup(content, section, node) && groupAround(content, section, node);
/** Whether an object is a group or belongs to one. */
export function groupAround(content, section, node) {
  const rows = (name) => (content?.[name] ?? []).filter((row) => row?.section === section);
  if (rows('containers').some((row) => row.containerNode === node)) return true;
  const grouped = (row) =>
    row?.source?.group_context != null || row?.source?.common?.group_context != null;
  if (shapes.some(([name, read]) => rows(name).some((row) => read(row) === node && grouped(row))))
    return true;
  if (content?.format === 'hwp5') return hwp5Grouped(content, section, node);
  const picture = rows('pictures').find((row) => row.pictureNode === node);
  return picture?.owner?.anchorNode !== undefined && picture.owner.anchorNode !== node;
}
const hwp5Grouped = (content, section, node) =>
  Object.values(content.hwp5GroupGeometry ?? {}).some(
    (rows) =>
      Array.isArray(rows) &&
      rows.some(
        (row) =>
          row?.section === section &&
          [
            row.containerNode,
            row.drawingNode,
            row.pictureNode,
            row.lineNode,
            row.ellipseNode,
          ].includes(node),
      ),
  );

const overlap = (a, b) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/**
 * The object that a single step in the order goes past: the nearest one over or under this object
 * that touches it. Without one, the nearest that is painted at all. Null when there is none.
 */
export function neighbourInOrder(objects, node, forward, boxOf) {
  const at = objects.findIndex((object) => object.node === node);
  const own = objects[at] && boxOf(objects[at].target);
  if (!own) return null;
  const onward = forward ? objects.slice(at + 1) : objects.slice(0, at).reverse();
  const seen = onward
    .filter((object) => object.behind === objects[at].behind)
    .map((object) => ({ node: object.node, box: boxOf(object.target) }))
    .filter(({ box }) => box);
  return (seen.find(({ box }) => overlap(own, box)) ?? seen[0])?.node ?? null;
}
