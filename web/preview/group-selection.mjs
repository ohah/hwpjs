import { isHwp5FloatingGroupCaption } from './hwp5-floating-group-caption.mjs';
import { paintedEllipseHitGeometry, paintedLineHitGeometry } from './drawing-stroke-selection.mjs';
import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { placeGroupedRoot } from './grouped-root-placement.mjs';
import { groupedPaintLayer, reservesGroup } from './grouped-paint-layer.mjs';
import { hitPictureLayers } from './picture-hit-test.mjs';
import { rowsOfParagraph } from './paragraph-row-index.mjs';

const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

export function directGroupOwner(content, section, node) {
  const h5 = content?.format === 'hwp5';
  if ((!h5 && content?.format !== 'hwpx') || content.limited || content.window) return null;
  const matches = (content.containers ?? []).filter(
    (row) => row.section === section && row.containerNode === node,
  );
  if (matches.length !== 1 || !uint(section) || !uint(node)) return null;
  const [row] = matches;
  if (
    row.source?.container_node !== node ||
    row.source?.group_context !== null ||
    row.error ||
    row.sourceError ||
    row.error_name ||
    groupedPaintLayer(row.source, !h5 || isHwp5FloatingGroupCaption(content, row)) !== 'front' ||
    !uint(row.hostParagraph) ||
    !uint(row.anchorUnit)
  )
    return null;
  const hosts = rowsOfParagraph(content.paragraphs ?? [], section, row.hostParagraph);
  if (
    hosts.length !== 1 ||
    hosts[0].clipped ||
    hosts[0].tableCell ||
    hosts[0].drawingText ||
    hosts[0].drawingCaption ||
    hosts[0].text?.[row.anchorUnit] !== '\ufffc'
  )
    return null;
  if (h5 && !matchesHwp5GroupRoot(content, row)) return null;
  return row;
}

function matchesHwp5GroupRoot(content, row) {
  const { section, containerNode, hostParagraph, anchorUnit } = row;
  const kind = 0x24636f6e;
  const roots = (content.hwp5Drawings ?? []).filter(
    (item) => item.section === section && item.componentNode === containerNode,
  );
  const components = (content.hwp5DrawingComponents ?? []).filter(
    (item) => item.section === section && item.component_node === containerNode,
  );
  if (roots.length !== 1 || components.length !== 1) return false;
  const [root] = roots,
    [component] = components;
  const projected = row.source.component;
  return (
    uint(root.controlNode) &&
    root.controlNode < containerNode &&
    root.hostParagraph === hostParagraph &&
    root.anchorUnit === anchorUnit &&
    root.source?.control_node === root.controlNode &&
    root.source?.component_node === containerNode &&
    root.source?.kind_id === kind &&
    root.anchor?.control_node === root.controlNode &&
    root.anchor?.component_node === containerNode &&
    root.anchor?.paragraph === hostParagraph &&
    component.owner_node === root.controlNode &&
    component.kind_id === kind &&
    component.second_id === kind &&
    projected?.component_node === containerNode &&
    projected.owner_node === root.controlNode &&
    projected.kind_id === kind &&
    projected.second_id === kind
  );
}

export function paintedGroupFrames(
  content,
  layout,
  rectangles,
  pictures,
  lines = [],
  ellipses = [],
  curves = [],
) {
  if (!['hwp5', 'hwpx'].includes(content.format)) return [];
  const groups = new Map();
  const add = (section, node, child, field) => {
    const key = `${section}:${node}`;
    if (!groups.has(key)) {
      const root = directGroupOwner(content, section, node);
      const selected = drawingPageAnchor(root, content.paragraphs, layout.rows);
      if (
        selected.state !== 'selected' ||
        groupedPaintLayer(root.source, reservesGroup(selected.host, node)) !== 'front'
      )
        return;
      const { source, hostParagraph, anchorUnit } = root;
      const placed = placeGroupedRoot(source, selected.host.referenceBoxes, selected.host, {
        section,
        paragraph: hostParagraph,
        unit: anchorUnit,
      });
      if (placed.state !== 'placed') return;
      groups.set(key, {
        target: { kind: 'drawing', section, drawingNode: node },
        source,
        rectangle: placed.rectangle,
        pageOrdinal: selected.host.pageOrdinal,
        rectangles: [],
        pictures: [],
        lines: [],
        ellipses: [],
        curves: [],
      });
    }
    const frame = groups.get(key);
    if (child.pageOrdinal === frame.pageOrdinal) frame[field].push(child);
  };
  for (const item of rectangles) {
    const { drawing } = item;
    const root = drawing.source?.group_context?.root_anchor;
    if (uint(root) && root !== drawing.drawingNode) add(drawing.section, root, item, 'rectangles');
  }
  for (const item of pictures) {
    const { picture } = item;
    const root = picture.owner?.anchorNode;
    if (uint(root) && root !== picture.pictureNode) add(picture.section, root, item, 'pictures');
  }
  for (const item of lines) {
    const line = item.line;
    const root = content.format === 'hwp5' ? line.groupContext?.rootAnchor : line.anchorNode;
    if (
      !uint(root) ||
      root === line.lineNode ||
      (content.format === 'hwp5' && root === line.anchorNode)
    )
      continue;
    const geometry = paintedLineHitGeometry(item);
    if (geometry) add(line.section, root, { ...item, ...geometry }, 'lines');
  }
  for (const item of ellipses) {
    if (!uint(item.rootNode) || item.node === item.rootNode) continue;
    const geometry = paintedEllipseHitGeometry(item);
    if (geometry) add(item.section, item.rootNode, { ...item, ...geometry }, 'ellipses');
  }
  for (const item of curves) {
    if (!uint(item.rootNode) || item.curveNode === item.rootNode) continue;
    add(item.section, item.rootNode, item, 'curves');
  }
  return [...groups.values()].filter(
    (frame) =>
      frame.rectangles.length ||
      frame.pictures.length ||
      frame.lines.length ||
      frame.ellipses.length ||
      frame.curves.length,
  );
}

export function groupAtPaintedChild(frames, pictures, paintOrder, x, y, tolerance) {
  if (![x, y, tolerance].every(Number.isFinite) || tolerance <= 0) return null;
  const picture = hitPictureLayers(pictures, x, y, () => true, { paintOrder });
  const hits = frames.filter((frame) => {
    if (picture) return frame.pictures.includes(picture);
    return (
      frame.curves?.some((curve) => curve.hit(x, y, tolerance)) ||
      frame.ellipses?.some((ellipse) => ellipse.hit(x, y, tolerance) || ellipse.inside?.(x, y)) ||
      frame.lines?.some((line) => line.hit(x, y, tolerance)) ||
      frame.rectangles.some(({ rectangle: r, filled, hit, inside }) => {
        if (hit) return hit(x, y, tolerance) || inside?.(x, y) === true;
        if (x < r.x || y < r.y || x > r.x + r.width || y > r.y + r.height) return false;
        return (
          filled || Math.min(x - r.x, y - r.y, r.x + r.width - x, r.y + r.height - y) <= tolerance
        );
      })
    );
  });
  return hits.length === 1 ? hits[0].target : null;
}
