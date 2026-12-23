import { directGroupOwner } from './group-selection.mjs';
import { groupedDescendants } from './grouped-descendants.mjs';

/** Select an exact opaque solid brush; other variants are not flattened. */
export function selectDrawingBrush(content, drawing) {
  const fail = (error) => ({ state: 'unavailable', error });
  const fillNode = drawing.source?.paint?.fill_node;
  if (fillNode === null) return { state: 'none' };
  const reports = (content.fillBrushReports ?? []).filter((r) => r.section === drawing.section);
  if (reports.length !== 1 || content.fillBrushErrors?.some((r) => r.section === drawing.section))
    return fail('MissingDrawingFillSource');
  const report = reports[0].report;
  const matches = report.brushes
    .map((b, i) => ({ b, i }))
    .filter(
      ({ b }) =>
        b.element_index === fillNode &&
        b.parent_element_index === drawing.drawingNode &&
        b.part_kind === 'section' &&
        b.section_ordinal === drawing.section,
    );
  if (matches.length !== 1) return fail('AmbiguousDrawingFillSource');
  const { b, i } = matches[0];
  const nodes = report.nodes.filter((n) => n.brush_index === i);
  return { state: 'selected', brush: b, nodes, report };
}

export function drawingSolidFill(content, drawing) {
  const selected = selectDrawingBrush(content, drawing);
  return selectedSolidFill(selected);
}

/** Hangul writes "no color" as the word or as a color with the reserved high byte. */
const noColor = (raw) => raw === 'none' || /^#ff[0-9a-f]{6}$/i.test(raw ?? '');
/** The schema makes alpha optional; without it the brush is opaque. */
export const opaqueAlpha = (raw) => raw === null || raw === '0';

/** Shared exact opaque brush policy for drawings and table cells. */
export function selectedSolidFill(selected) {
  if (selected.state !== 'selected') return selected;
  const fail = (error) => ({ state: 'unavailable', error });
  const b = selected.brush,
    nodes = selected.nodes;
  if (
    b.direct_children !== 1 ||
    b.other_attributes !== 0 ||
    nodes.length !== 1 ||
    nodes[0].kind !== 'win_brush'
  )
    return fail('UnsupportedDrawingFillVariant');
  const n = nodes[0];
  // With no hatch style, hatchColor is retained source metadata, not a paint
  // input. Its `none`/eight-digit spelling must not reject a valid solid face.
  if (
    n.direct_children !== 0 ||
    n.other_attributes !== 0 ||
    n.unknown_enums !== 0 ||
    n.raw[2] !== null ||
    !opaqueAlpha(n.raw[3])
  )
    return fail('UnsupportedDrawingSolidFill');
  if (noColor(n.raw[0])) return { state: 'none' };
  if (!/^#[0-9a-f]{6}$/i.test(n.raw[0] ?? '')) return fail('UnsupportedDrawingSolidFill');
  return { state: 'solid', color: n.raw[0] };
}

/** Current direct child owner and its own opaque solid brush. */
export function groupedBareDrawingSolidFill(content, target) {
  if (target?.kind !== 'drawing' || !['hwp5', 'hwpx'].includes(content?.format)) return null;
  const { section, drawingNode } = target;
  const matches = (row) => row?.section === section && row.drawingNode === drawingNode;
  const rectangles = (content.rectangles ?? []).filter(matches);
  if (rectangles.length !== 1 || content.drawings?.some(matches)) return null;
  const [drawing] = rectangles;
  const source = drawing.source;
  const group = source?.group_context;
  if (
    group?.depth !== 1 ||
    group.parent_container !== group.root_anchor ||
    source.stroke?.style !== 0 ||
    source.text != null ||
    source.caption != null ||
    source.paint?.shadow_type !== 0 ||
    source.hwpxPolygon ||
    source.hwp5Polygon ||
    source.rectangle_ratio_invalid ||
    (source.rectangle_ratio ?? source.round_rate ?? 0) !== 0
  )
    return null;
  const root = directGroupOwner(content, section, group.root_anchor);
  if (
    !root ||
    root.hostParagraph !== drawing.hostParagraph ||
    root.anchorUnit !== drawing.anchorUnit ||
    groupedDescendants(root, content.containers)?.filter(
      ({ node, kind, parent }) =>
        node === drawingNode && kind === 'rectangle' && parent === group.root_anchor,
    ).length !== 1
  )
    return null;
  const fill = content.format === 'hwp5' ? drawing.fillPlan : drawingSolidFill(content, drawing);
  return fill?.state === 'solid' && /^#[0-9a-f]{6}$/i.test(fill.color) ? { drawing, fill } : null;
}

/** Bind an existing opaque brush to one completed fill-only rectangle frame. */
export function paintedBareDrawingSolidFill(content, frames, target) {
  const h5 = content?.format === 'hwp5';
  if (
    (!h5 && content?.format !== 'hwpx') ||
    target?.kind !== 'drawing' ||
    !Array.isArray(content.drawings) ||
    !Array.isArray(frames)
  )
    return null;
  const matches = (row) =>
    row?.section === target.section && row.drawingNode === target.drawingNode;
  const grouped = groupedBareDrawingSolidFill(content, target);
  if (grouped) {
    const matching = frames.filter((frame) => matches(frame?.drawing));
    return matching.length === 1 &&
      matching[0].source === grouped.drawing.source &&
      matching[0].solidFillColor === grouped.fill.color
      ? grouped.fill
      : null;
  }
  const owners = h5 ? content.drawings : content.rectangles;
  if (!Array.isArray(owners)) return null;
  const rectangles = owners.filter(matches);
  if (rectangles.length !== 1 || (!h5 && content.drawings.some(matches))) return null;
  const [drawing] = rectangles;
  const painted = frames.filter((frame) => matches(frame?.drawing));
  if (
    painted.length !== 1 ||
    painted[0].source !== drawing.source ||
    !/^#[0-9a-f]{6}$/i.test(painted[0].solidFillColor ?? '') ||
    drawing.source?.group_context !== null ||
    drawing.source?.stroke?.style !== 0
  )
    return null;
  if (h5) {
    const roots = content.hwp5Drawings?.filter(
      (row) => row.section === target.section && row.componentNode === target.drawingNode,
    );
    if (
      roots?.length !== 1 ||
      roots[0].controlNode !== drawing.controlNode ||
      roots[0].source?.kind_id !== 0x24726563 ||
      drawing.source.text !== null ||
      drawing.source.caption !== null
    )
      return null;
  } else if (drawing.anchorNode !== target.drawingNode) return null;
  const fill = h5 ? drawing.fillPlan : drawingSolidFill(content, drawing);
  return fill?.state === 'solid' && fill.color === painted[0].solidFillColor ? fill : null;
}
