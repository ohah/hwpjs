import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { drawingHasNoShadow } from './drawing-shadow-policy.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { groupedPaintOrder } from './grouped-paint-order.mjs';
import { groupShapeChildren } from './group-shape-children.mjs';
import { lineCollisionFootprint } from './line-collision-footprint.mjs';
import { placeGroupedRoot } from './grouped-root-placement.mjs';
import { projectGroupedRectangle } from './grouped-rectangle-page-projection.mjs';
import { printBoundsContain } from './print-page-scene.mjs';

const frameFields = ['x', 'y', 'width', 'height'];
const identity = [1, 0, 0, 0, 1, 0];
const isIdentity = (matrix) =>
  matrix?.length === 6 && identity.every((value, index) => value === matrix[index]);
const sameFields = (a, b, fields) => fields.every((field) => a?.[field] === b?.[field]);
const contains = (sheet, { x, y, width, height }) =>
  printBoundsContain(sheet, x, y, x + width, y + height);

export function printGroupSource(content) {
  const h5 = content.format === 'hwp5';
  const roots = content.containers ?? [];
  const error = () => Error('PrintObjectCoverageUnverified:containers');
  if (content.containerSourceErrors?.length) throw error();
  if (!roots.length) return null;
  if (
    (!h5 && content.format !== 'hwpx') ||
    roots.length !== 1 ||
    content.rectangles?.length !== 1 ||
    content.lines?.length !== 1 ||
    [
      'drawings',
      'pictures',
      'polygons',
      'ellipses',
      'curves',
      'groupCurves',
      'chartTargets',
      'containerCaptionErrors',
      'groupRectangleErrors',
      'groupCurveErrors',
      'groupCurveOwnerErrors',
      'rectangleSourceErrors',
      'lineErrors',
    ].some((key) => content[key]?.length)
  )
    throw error();
  const [root] = roots;
  const { source, section, containerNode, hostParagraph, anchorUnit } = root;
  const hosts = ((h5 ? content.currentParagraphFlows : content.paragraphFlows) ?? []).filter(
    (flow) => flow.section === section && flow.paragraph === hostParagraph,
  );
  const [rectangle] = content.rectangles;
  const [line] = content.lines;
  const child = rectangle.source;
  const group = child?.group_context;
  const transform = h5 ? source?.rendering : source?.transform;
  const relations = source?.position?.relations;
  const lineNode = h5 ? line.anchorNode : line.lineNode;
  const rootOwner = h5 ? content.hwp5Drawings?.[0] : null;
  const h5LineBound =
    line.groupContext?.rootAnchor === containerNode &&
    line.groupContext.parentContainer === containerNode &&
    line.rawSource?.component_node === lineNode &&
    line.rawSource.owner_node === containerNode &&
    line.rawSource.line_node === line.lineNode &&
    line.rawSource.attributes === 0 &&
    line.rawSource.extra_nonzero === false;
  if (
    source?.container_node !== containerNode ||
    source.group_context !== null ||
    source.has_caption !== false ||
    source.geometry?.treat_as_character !== false ||
    source.flow?.text_wrap !== 3 ||
    relations?.length !== 4 ||
    [1, 1, 0, 1].some((value, index) => value !== relations[index]) ||
    transform?.angle !== 0 ||
    transform.flip?.length !== 2 ||
    transform.flip.some((value) => value !== false) ||
    (h5
      ? transform.reverse !== null ||
        !isIdentity(transform.matrix) ||
        content.hwp5Drawings?.length !== 1 ||
        rootOwner.section !== section ||
        rootOwner.hostParagraph !== hostParagraph ||
        rootOwner.anchorUnit !== anchorUnit ||
        rootOwner.componentNode !== containerNode ||
        rootOwner.controlNode !== source.component?.owner_node ||
        rootOwner.source?.kind_id !== 0x24636f6e
      : transform.unknown_matrix_nodes !== 0 ||
        transform.matrices?.length !== 3 ||
        transform.matrices.some(({ values }) => !isIdentity(values))) ||
    hosts.length !== 1 ||
    hosts[0].host !== 'body' ||
    hosts[0].top_level !== true ||
    rectangle.section !== section ||
    rectangle.hostParagraph !== hostParagraph ||
    rectangle.anchorUnit !== anchorUnit ||
    (h5
      ? child?.component?.owner_node !== containerNode
      : rectangle.anchorNode !== containerNode) ||
    group?.root_anchor !== containerNode ||
    group.parent_container !== containerNode ||
    group.depth !== 1 ||
    child.text != null ||
    child.caption != null ||
    child.hwpxPolygon === true ||
    child.stroke?.style !== 0 ||
    child.rectangle_ratio_invalid ||
    (h5 ? child.round_rate : (child.rectangle_ratio ?? 0)) !== 0 ||
    !drawingHasNoShadow(child.paint) ||
    line.section !== section ||
    line.paragraph !== hostParagraph ||
    line.anchorUnit !== anchorUnit ||
    line.state !== 'located' ||
    (h5
      ? !h5LineBound
      : line.anchorNode !== containerNode ||
        line.sourceStroke?.attributes?.endCap !== 'FLAT' ||
        line.sourceStroke.attributes.headStyle !== 'NORMAL' ||
        line.sourceStroke.attributes.tailStyle !== 'NORMAL')
  )
    throw error();
  let children;
  try {
    children = groupShapeChildren(source).filter(({ kind }) => kind !== 'metadata');
  } catch {
    throw error();
  }
  if (
    children.length !== 2 ||
    children[0].kind !== 'rectangle' ||
    children[0].node !== rectangle.drawingNode ||
    children[1].kind !== 'line' ||
    children[1].node !== lineNode
  )
    throw error();
  const fill = drawingFillPlan(content, rectangle);
  if (fill.state !== 'solid') throw error();
  return { root, rectangle, fill, line };
}

export function indexPrintGroups(content, group, layout, pages, rectangles, lines) {
  const result = pages.map(() => ({ commands: [], anchor: null }));
  if (!group) return result;
  const { root, rectangle, fill, line } = group;
  const error = () => Error(`PrintGroupPaintIncomplete:${root.section}:${root.containerNode}`);
  if (
    rectangles.behind.length ||
    rectangles.unavailable.length ||
    rectangles.front.length !== 1 ||
    lines.behind.length ||
    lines.unavailable.length ||
    lines.front.length !== 1
  )
    throw error();
  const [rectItem] = rectangles.front;
  const [lineItem] = lines.front;
  const anchor = drawingPageAnchor(rectangle, content.paragraphs, layout.rows);
  if (anchor.state !== 'selected') throw error();
  const { host } = anchor;
  const page = pages[host.pageOrdinal];
  if (
    !page ||
    page.section !== root.section ||
    page.ordinal !== host.pageOrdinal ||
    host.pageClip !== undefined ||
    host.transform !== undefined ||
    host.text?.[root.anchorUnit - host.startUnit] !== '\ufffc' ||
    rectItem.drawing !== rectangle ||
    lineItem.line !== line ||
    rectItem.pageOrdinal !== page.ordinal ||
    lineItem.pageOrdinal !== page.ordinal ||
    rectItem.pageClip !== undefined ||
    lineItem.pageClip !== undefined ||
    rectItem.transform !== undefined ||
    lineItem.transform !== undefined
  )
    throw error();
  const placedRoot = placeGroupedRoot(root.source, host.referenceBoxes, host, {
    section: root.section,
    paragraph: root.hostParagraph,
    unit: root.anchorUnit,
  });
  const placedRect = projectGroupedRectangle(
    rectangle,
    root.source,
    content.paragraphs,
    layout.rows,
  );
  const footprint = lineCollisionFootprint(line, lineItem);
  if (
    placedRoot.state !== 'placed' ||
    placedRect.state !== 'placed' ||
    !sameFields(rectItem.origin, placedRect.origin, ['x', 'y']) ||
    !sameFields(rectItem.rectangle, placedRect.rectangle, frameFields) ||
    !sameFields(lineItem.origin, placedRoot.rectangle, frameFields) ||
    rectItem.fill?.state !== 'solid' ||
    rectItem.fill.color !== fill.color ||
    !footprint ||
    !contains(page, rectItem.rectangle) ||
    !contains(page, footprint.rectangle)
  )
    throw error();
  const commands = groupedPaintOrder(content, layout, rectangles, { front: [] }, lines);
  if (commands.length !== 2 || commands[0].item !== rectItem || commands[1].item !== lineItem)
    throw error();
  result[page.ordinal] = { commands, anchor: { row: host, unit: root.anchorUnit } };
  return result;
}
