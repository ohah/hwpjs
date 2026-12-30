import { hwpUnitPixels } from './hwp-units.mjs';
import { projectGroupedEllipse } from './grouped-ellipse-page-projection.mjs';
import { withPaint } from './ellipse-body-layout.mjs';
import { nextTextRow } from './next-text-row.mjs';

// The snapshot for rectangle text cannot describe inset or alignment on an
// ellipse. In the displayed-page fallback a ring and its invisible label
// can still show their one source letter. Keep this approximation explicit.
export function inlineEllipseLabels(content, layout, measure, maxRows = 20000) {
  if (
    content.format !== 'hwpx' ||
    !content.ellipses?.length ||
    !content.drawingTextSnapshotErrors?.length
  )
    return layout;
  const labels = [],
    rings = [];
  const owners = new Set();
  const candidates = new Set(
    content.drawingTextSnapshotErrors
      .filter((e) => e.error === 'UnsupportedDrawingTextAnchor')
      .map((e) => e.section + ':' + e.drawingNode),
  );
  const eligible = content.ellipses.filter((e) => candidates.has(e.section + ':' + e.source?.node));
  if (!eligible.length) return layout;
  const rootsWithLabel = new Set(
    eligible.map((e) => e.section + ':' + e.source?.common?.group_context?.root_anchor),
  );

  for (const object of layout.objectPlaceholders ?? []) {
    const { rectangle, pageOrdinal } = object;
    if (layout.rows.length + labels.length >= maxRows) break;
    if (object.kind !== 'containers' || !object.inCell || !rectangle || object.nodes?.length !== 3)
      continue;
    const { section, node } = object;
    if (
      !rootsWithLabel.has(section + ':' + node) ||
      new Set(object.nodes).size !== 3 ||
      !object.nodes.includes(node)
    )
      continue;
    const roots = content.containers?.filter(
      (x) => x.section === section && x.containerNode === node,
    );
    if (roots?.length !== 1 || roots[0].source?.geometry?.treat_as_character !== true) continue;
    const children = content.ellipses.filter(
      (e) => e.section === section && e.source?.common?.group_context?.root_anchor === node,
    );
    if (
      children.length !== 2 ||
      children.some(
        (e) =>
          e.source.common.group_context.depth !== 1 ||
          !object.nodes.includes(e.source.node) ||
          e.source.owner?.paragraph !== object.paragraph + 1 ||
          e.source.owner.anchor_unit !== object.anchorUnit,
      )
    )
      continue;
    const members = content.paragraphs.filter(
      (p) =>
        p.section === section && children.some((e) => p.drawingText?.drawingNode === e.source.node),
    );
    if (members.length !== 1) continue;
    const [p] = members;
    if (
      !Number.isSafeInteger(p.drawingText?.listNode) ||
      !Number.isSafeInteger(p.drawingText?.textNode) ||
      owners.has(p)
    )
      continue;
    const { drawingNode, listNode } = p.drawingText;
    if (
      p.clipped ||
      !/^[\p{L}\p{N}]$/u.test(p.text) ||
      p.automaticNumbers?.length ||
      !candidates.has(section + ':' + drawingNode) ||
      layout.rows.some((r) => r.section === section && r.paragraph === p.paragraph) ||
      layout.placedEllipses?.some((e) => e.section === section && object.nodes.includes(e.node))
    )
      continue;
    const shapes = children.map((e) => {
      const shape = projectGroupedEllipse(
        section,
        e.source,
        roots[0].source,
        content.paragraphs,
        layout.rows,
      );
      return shape.state === 'placed' && shape.pageOrdinal === pageOrdinal
        ? withPaint(content, e, shape)
        : null;
    });
    if (shapes.some((s) => s?.paintPlan?.state !== 'planned' || s.paintPlan.fill?.state !== 'none'))
      continue;
    const ring = shapes.find((s) => s.node !== drawingNode),
      label = shapes.find((s) => s.node === drawingNode);
    if (
      !ring ||
      !label ||
      ring.paintPlan.strokeEnabled === false ||
      label.paintPlan.strokeEnabled !== false
    )
      continue;
    const [x, y] = ring.center,
      { width, height } = ring.bounds;
    const tolerance = hwpUnitPixels(0.5);
    if (
      ring.bounds.x < rectangle.x - tolerance ||
      ring.bounds.y < rectangle.y - tolerance ||
      ring.bounds.x + width > rectangle.x + rectangle.width + tolerance ||
      ring.bounds.y + height > rectangle.y + rectangle.height + tolerance
    )
      continue;
    if (Math.abs(x - label.center[0]) > width / 4 || Math.abs(y - label.center[1]) > height / 4)
      continue;
    const row = nextTextRow(p, 0, width, measure, { minimumTextHeight: 0 });
    const advance = row.boundaries.at(-1).x;
    if (
      row.text !== p.text ||
      row.numberPrefix ||
      !(advance > 0 && advance <= width && row.textHeight > 0 && row.textHeight <= height)
    )
      continue;
    labels.push({
      ...row,
      x: x - advance / 2,
      y: y - row.textHeight / 2,
      width: advance,
      height: row.textHeight,
      drawingNode,
      listNode,
      pageOrdinal,
      columnOrdinal: 0,
      approximateEllipseLabel: true,
    });
    rings.push(ring);
    owners.add(p);
  }
  return labels.length
    ? {
        ...layout,
        rows: [...layout.rows, ...labels],
        placedEllipses: [...(layout.placedEllipses ?? []), ...rings],
      }
    : layout;
}
